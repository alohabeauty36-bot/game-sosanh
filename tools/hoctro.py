"""🎓 Học trò: agent học viết kịch bản từ "thầy" ChatGPT, tới khi đủ giỏi thì tự viết bằng AI chạy trên máy (Ollama).

Ba giai đoạn:
  📒 Sổ bài thầy — mọi lượt hỏi–đáp với ChatGPT (nhatky.jsonl) + mọi kịch bản hoàn chỉnh thầy viết, kèm điểm đạo diễn (bai.jsonl).
  📚 Học việc  — thầy viết như cũ. Cứ `exam_every` video, học trò làm bài THI trên cùng ý tưởng (đọc bài mẫu hay nhất của thầy),
                 thầy CHẤM điểm 1–10 + lời khuyên; lời khuyên được ghi vào "lời dặn" để học trò viết tốt hơn lần sau.
  🎓 Tốt nghiệp — đủ `min_lessons` bài thầy và điểm thi trung bình (≥ 5 bài thi gần nhất, tối đa 10) ≥ `pass_score`:
                 học trò viết trước. Bài hỏng / không qua kiểm tra trên máy → thầy viết lại. Bài qua kiểm tra trên máy
                 LUÔN được thầy chấm: ≥ `pass_score` (mặc định 9) mới DUYỆT làm video, dưới đó → thầy viết lại;
                 điểm trung bình tụt → quay lại học việc.

Ollama (https://ollama.com) chạy model trên máy, mặc định http://127.0.0.1:11434. Mọi thứ lưu ở .runtime/hoctro/.
agent.py gọi: setup(), wrap_teacher(), lesson(), want_exam()/exam(), student_write(), graded().
"""
import json, os, re, threading, time, urllib.request, urllib.error

H = {}                      # root, say, node, norm (từ agent.setup)
LOCK = threading.RLock()    # ghi file
GPU = threading.Lock()      # mỗi lúc chỉ một việc chạy model
STATE = {'state': 'idle', 'msg': '', 'pull': None}
MODELS = {'qwen2.5:14b': 'Qwen 2.5 14B — tiếng Việt tốt, cần ~10 GB (khuyên dùng)', 'qwen2.5:7b': 'Qwen 2.5 7B — nhanh hơn, ~5 GB, văn kém hơn',
          'gemma3:12b': 'Gemma 3 12B — đa ngôn ngữ, ~8 GB', 'qwen3:14b': 'Qwen 3 14B — mới hơn, ~9 GB'}
DEFAULTS = {'on': True, 'model': 'qwen2.5:14b', 'host': 'http://127.0.0.1:11434', 'min_lessons': 20, 'pass_score': 9.0, 'exam_every': 3,
            'level': 'hoc', 'forced': None, 'n': 0, 'exams': [], 'advice': [], 'stats': {'student': 0, 'fallback': 0, 'teacher': 0}}
CTX = 24576

def setup(**hooks): H.update(hooks)
def _dir(): return os.path.join(H['root'], '.runtime', 'hoctro')
def _p(name): return os.path.join(_dir(), name)
def say(m): (H.get('say') or print)(m)

def load():
    try: c = json.load(open(_p('hoctro.json'), encoding='utf-8'))
    except Exception: c = {}
    for k, v in DEFAULTS.items(): c.setdefault(k, json.loads(json.dumps(v)))
    return c
def save(c):
    with LOCK:
        os.makedirs(_dir(), exist_ok=True)
        c['exams'] = c['exams'][-200:]; c['advice'] = c['advice'][-12:]
        tmp = _p('hoctro.json.tmp')
        with open(tmp, 'w', encoding='utf-8') as f: json.dump(c, f, ensure_ascii=False, indent=1)
        os.replace(tmp, _p('hoctro.json'))
def update(fn):
    with LOCK:
        c = load(); r = fn(c); save(c); return r
def _append(name, row):
    with LOCK:
        os.makedirs(_dir(), exist_ok=True)
        with open(_p(name), 'a', encoding='utf-8') as f: f.write(json.dumps(row, ensure_ascii=False) + '\n')
def _rows(name):
    try:
        with open(_p(name), encoding='utf-8') as f: return [json.loads(l) for l in f if l.strip()]
    except FileNotFoundError: return []
def _count(name):
    try:
        with open(_p(name), encoding='utf-8') as f: return sum(1 for l in f if l.strip())
    except FileNotFoundError: return 0

# ---------------------------------------------------------------- 📒 sổ bài thầy
def wrap_teacher(ask):
    """Bọc hàm hỏi ChatGPT: lưu MỌI lượt hỏi–đáp vào nhatky.jsonl."""
    if ask is None or getattr(ask, '_hoctro', False): return ask
    def f(prompt, label=''):
        ans = ask(prompt, label)
        try: _append('nhatky.jsonl', {'at': time.time(), 'label': label, 'prompt': prompt, 'answer': ans})
        except Exception: pass
        return ans
    f._hoctro = True
    return f

def review_score(story):
    rv = story.get('review') if isinstance(story, dict) else None
    v = [float(x) for x in (rv or {}).values() if isinstance(x, (int, float))] if isinstance(rv, dict) else []
    return round(sum(v) / len(v), 2) if v else None

def _slim(story):
    return {k: v for k, v in story.items() if k not in ('map', 'agent', 'review', 'notes', 'idea', 'template')}

def lesson(idea, story, tale='', template='', score=None):
    """Ghi một bài hoàn chỉnh của thầy (ý tưởng → [câu chuyện] → kịch bản JSON)."""
    _append('bai.jsonl', {'at': time.time(), 'idea': idea, 'tale': tale or '', 'template': template or '', 'score': score if score is not None else review_score(story),
                          'story': _slim(story)})

def _words(t): return set(w for w in H['norm'](t).split() if len(w) > 1)
def examples(idea, k=1):
    """Bài mẫu của thầy hợp nhất với ý tưởng: giống ý tưởng + điểm cao."""
    w = _words(idea); best = []
    for r in _rows('bai.jsonl'):
        x = _words(r.get('idea') or ''); sim = len(w & x) / (len(w | x) or 1)
        best.append((sim * 6 + (r.get('score') or 7), r))
    best.sort(key=lambda t: -t[0])
    return [r for _, r in best[:k]]

# ---------------------------------------------------------------- Ollama
def _http(c, path, body=None, timeout=10):
    req = urllib.request.Request(c['host'].rstrip('/') + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Content-Type': 'application/json'}, method='POST' if body is not None else 'GET')
    return urllib.request.urlopen(req, timeout=timeout)

def status(c=None):
    """{ok, models, has_model, error}: Ollama có chạy không, model đã tải chưa."""
    c = c or load()
    try:
        with _http(c, '/api/tags', timeout=4) as r: tags = [m.get('name') for m in json.load(r).get('models') or []]
        has = any(t == c['model'] or t.split(':')[0] == c['model'] and c['model'].endswith(':latest') for t in tags)
        return {'ok': True, 'models': tags, 'has_model': has}
    except Exception as ex: return {'ok': False, 'models': [], 'has_model': False, 'error': str(ex)[:200]}

def pull(model):
    """Tải model (chạy trong luồng riêng); tiến độ ở STATE['pull']."""
    c = load(); STATE['pull'] = {'model': model, 'pct': 0, 'msg': 'Bắt đầu tải…', 'done': False}
    try:
        with _http(c, '/api/pull', {'model': model, 'stream': True}, timeout=7200) as r:
            for line in r:
                try: j = json.loads(line)
                except Exception: continue
                if j.get('error'): raise RuntimeError(j['error'])
                tot, got = j.get('total') or 0, j.get('completed') or 0
                STATE['pull'] = {'model': model, 'pct': round(got * 100 / tot, 1) if tot else STATE['pull']['pct'], 'msg': j.get('status', ''), 'done': False}
        STATE['pull'] = {'model': model, 'pct': 100, 'msg': '✅ Đã tải xong', 'done': True}; say(f'🎓 Đã tải model {model} cho học trò.')
    except Exception as ex:
        STATE['pull'] = {'model': model, 'pct': 0, 'msg': f'❌ {ex}', 'done': True, 'error': True}

def ask_model(prompt, system='', as_json=False, c=None, label=''):
    c = c or load()
    msgs = ([{'role': 'system', 'content': system}] if system else []) + [{'role': 'user', 'content': prompt}]
    body = {'model': c['model'], 'messages': msgs, 'stream': True, 'options': {'num_ctx': CTX, 'temperature': .8, 'num_predict': 9000}}
    if as_json: body['format'] = 'json'
    out, t0, last = [], time.time(), 0
    with GPU:
        STATE.update(state='running', msg=f'{label}…')
        try:
            with _http(c, '/api/chat', body, timeout=3600) as r:
                for line in r:
                    try: j = json.loads(line)
                    except Exception: continue
                    if j.get('error'): raise RuntimeError(j['error'])
                    out.append((j.get('message') or {}).get('content') or '')
                    n = sum(len(x) for x in out)
                    if time.time() - last > 5: last = time.time(); STATE['msg'] = f'{label}… {n:,} ký tự ({int(time.time() - t0)} giây)'.replace(',', '.')
                    if j.get('done'): break
        finally: STATE.update(state='idle', msg='')
    text = ''.join(out)
    return re.sub(r'<think>.*?</think>', '', text, flags=re.S).strip()   # model "suy nghĩ" (qwen3) → bỏ phần nháp

# ---------------------------------------------------------------- ✍️ học trò viết
STUDENT_SYS = ('Bạn là HỌC TRÒ biên kịch của kênh TikTok "Game So Sánh", đang học viết theo thầy. Viết tiếng Việt tự nhiên, có dấu đầy đủ, '
               'giàu cảm xúc, kể bằng hình ảnh. Làm đúng yêu cầu định dạng của đề bài.')

def _advice(c):
    a = [x for x in c['advice'] if x][-6:]
    return ('\n\nLỜI DẶN CỦA THẦY sau các bài thi trước (nhớ sửa):\n' + '\n'.join('- ' + x for x in a)) if a else ''

def _shot(r, tale=False):
    if tale: return f'BÀI MẪU CỦA THẦY (ý tưởng: {r["idea"][:300]}):\n{r["tale"][:5000]}'
    return f'BÀI MẪU CỦA THẦY — kịch bản thầy đã viết cho ý tưởng «{r["idea"][:300]}» (điểm {r.get("score") or "?"}/10). Học cách thầy dựng hook, nhịp cảnh, lời đọc và kết, nhưng KHÔNG chép nội dung:\n' + json.dumps(r['story'], ensure_ascii=False, separators=(',', ':'))[:12000]

def parse_obj(text):
    t = re.sub(r'^```(?:json)?\s*|\s*```$', '', text.strip())
    s, e = t.find('{'), t.rfind('}')
    if s < 0 or e <= s: raise ValueError('học trò không trả về JSON')
    return json.loads(t[s:e + 1])

def check_quality(story):
    """Kiểm tra trên máy (không cần thầy): trả về danh sách lỗi nặng ([] = đạt)."""
    bad = []
    sc = story.get('scenes') or []
    if len(sc) < 6: bad.append(f'chỉ có {len(sc)} cảnh')
    if sum(1 for s in sc if not s.get('vo')) > 1: bad.append('nhiều cảnh không có lời đọc')
    text = ' '.join(str(l[0]) for s in sc for l in (s.get('vo') or []) if isinstance(l, list) and l)
    if len(text) < 300: bad.append('lời đọc quá ít')
    vi = len(re.findall(r'[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]', text.lower()))
    if text and vi / max(1, len(text)) < .06: bad.append('lời đọc không giống tiếng Việt có dấu')
    lines = [str(l[0]).strip().lower() for s in sc for l in (s.get('vo') or []) if isinstance(l, list) and l]
    if lines and len(set(lines)) < len(lines) * .8: bad.append('lời đọc lặp lại nhiều')
    end = story.get('ending') or {}
    if not end.get('question') and '?' not in json.dumps(end.get('vo') or '', ensure_ascii=False): bad.append('kết thiếu câu hỏi cho khán giả')
    if not (story.get('hook') or {}).get('vo') and not (story.get('hook') or {}).get('question'): bad.append('thiếu hook mở đầu')
    return bad

def student_write(d, idea, req_prompt, tale_prompt=None, c=None, label='Học trò viết'):
    """Học trò viết: (tuỳ chọn) câu chuyện theo prompt mẫu → kịch bản JSON. → (story, idea_dùng, tale). Lỗi → ValueError."""
    c = c or load(); tale = ''
    if tale_prompt:
        ex = [r for r in examples(idea, 3) if r.get('tale')][:1]
        tale = ask_model((('\n\n'.join(_shot(r, True) for r in ex) + '\n\n') if ex else '') + tale_prompt + _advice(c), STUDENT_SYS, False, c, f'{label}: câu chuyện')
        if len(tale) < 120: raise ValueError('câu chuyện học trò viết quá ngắn')
        j = H['node']('tpl_idea', {'idea': idea, 'story': tale, 'name': 'học trò'}); tale, idea = j['story'], j['idea']
        req_prompt = req_prompt(idea) if callable(req_prompt) else req_prompt
    elif callable(req_prompt): req_prompt = req_prompt(idea)
    ex = examples(idea, 1)
    full = (('\n\n'.join(_shot(r) for r in ex) + '\n\n———\nĐỀ BÀI CỦA BẠN:\n') if ex else '') + req_prompt + _advice(c)
    err = ''
    for attempt in range(2):
        text = ask_model(full + (f'\n\nLẦN TRƯỚC BÀI CỦA BẠN BỊ LỖI: {err} — sửa lỗi đó.' if err else ''), STUDENT_SYS, True, c, f'{label}: kịch bản JSON' + (' (viết lại)' if attempt else ''))
        try: story = parse_obj(text)
        except Exception as ex_: err = str(ex_); continue
        if isinstance(story.get('story'), dict) and story['story'].get('scenes'): story = story['story']
        chk = H['node']('check', {'story': story})
        if not chk.get('ok'): err = chk.get('error') or 'engine không đọc được'; continue
        bad = check_quality(story)
        if bad: err = '; '.join(bad); continue
        return story, idea, tale
    raise ValueError(f'bài học trò chưa đạt: {err}')

# ---------------------------------------------------------------- ✅ thầy chấm
GRADE = '''Bạn là THẦY — biên kịch & đạo diễn khó tính của kênh TikTok "Game So Sánh" (hoạt hình chibi 3D, video 1–3 phút, so sánh các phe, kết bằng câu hỏi lưỡng nan).
HỌC TRÒ vừa viết kịch bản dưới đây từ Ý TƯỞNG: «{idea}».
Chấm thật nghiêm, thang 10 (cho phép số lẻ .5), xét: hook 3 giây đầu; bám đúng ý tưởng; câu chuyện có nhân quả, biến cố, cú lật hợp lý; nhân vật & cảm xúc; lời đọc tiếng Việt tự nhiên, không lặp, không sai; kể bằng hình ảnh (dễ dựng hoạt hình); kết mở & câu hỏi khiến khán giả muốn bình luận.
8 điểm = đủ hay để đăng lên kênh không cần sửa.
Trả lời bằng MỘT khối ```json … ``` duy nhất: {{"diem": số, "manh": "điểm mạnh (1 câu)", "yeu": "điểm yếu lớn nhất (1–2 câu)", "dan": "MỘT lời dặn cụ thể, ngắn để học trò viết tốt hơn ở bài sau"}}

KỊCH BẢN CỦA HỌC TRÒ:
{story}'''

def grade(ask, idea, story):
    text = ask(GRADE.format(idea=idea[:600], story=json.dumps(_slim(story), ensure_ascii=False, separators=(',', ':'))[:30000]), 'Thầy chấm bài học trò')
    j = parse_obj(text)
    score = max(0.0, min(10.0, float(j.get('diem') or 0)))
    return score, j

def avg_recent(c, kinds=('thi', 'kiemtra')):
    e = [x['score'] for x in c['exams'] if x.get('kind') in kinds and isinstance(x.get('score'), (int, float))][-10:]
    return (round(sum(e) / len(e), 2), len(e)) if e else (None, 0)

def _relevel(c):
    """Lên lớp / xuống lớp theo số bài thầy & điểm thi (trừ khi chủ kênh đã ép)."""
    if c.get('forced') in ('hoc', 'tot'): c['level'] = c['forced']; return
    avg, n = avg_recent(c); lessons = _count('bai.jsonl'); old = c['level']
    if old == 'hoc' and lessons >= c['min_lessons'] and n >= 5 and avg >= c['pass_score']: c['level'] = 'tot'
    elif old == 'tot' and n >= 3 and avg < c['pass_score'] - .5: c['level'] = 'hoc'
    if c['level'] != old:
        say(f'🎓 HỌC TRÒ ĐÃ TỐT NGHIỆP — từ giờ học trò viết kịch bản bằng AI trên máy; thầy ChatGPT chấm, ≥ {c["pass_score"]:g} điểm mới làm video.' if c['level'] == 'tot'
            else f'📚 Điểm học trò tụt (trung bình {avg}) — quay lại học việc, thầy viết tiếp.')

def record(kind, idea, score, j=None, used=None):
    """Ghi một lần thầy chấm (thi = bài thi lúc học việc, kiemtra = chấm kiểm tra sau tốt nghiệp)."""
    def f(c):
        c['exams'].append({'at': time.time(), 'kind': kind, 'idea': idea[:300], 'score': score, 'manh': (j or {}).get('manh', '')[:300],
                           'yeu': (j or {}).get('yeu', '')[:400], 'dan': (j or {}).get('dan', '')[:300], 'used': used})
        a = str((j or {}).get('dan') or '').strip()[:300]
        if a:   # lời dặn mới nhất lên cuối, không giữ bản trùng
            c['advice'] = [x for x in c['advice'] if H['norm'](x) != H['norm'](a)] + [a]
        _relevel(c)
    update(f)

def ready(c=None):
    c = c or load()
    return bool(c['on']) and status(c).get('has_model', False)

def tick():
    """Đếm video; → số thứ tự video (để biết tới lượt thi / chấm kiểm tra)."""
    return update(lambda c: c.__setitem__('n', c['n'] + 1) or c['n'])

def stat(key):
    update(lambda c: c['stats'].__setitem__(key, c['stats'].get(key, 0) + 1))

def view():
    c = load(); st = status(c); avg, n = avg_recent(c)
    return {k: c[k] for k in ('on', 'model', 'host', 'min_lessons', 'pass_score', 'exam_every', 'level', 'forced', 'stats', 'advice')} | {
        'models': MODELS, 'ollama': st, 'lessons': _count('bai.jsonl'), 'archive': _count('nhatky.jsonl'), 'avg': avg, 'n_exams': n,
        'exams': list(reversed(c['exams'][-30:])), 'state': dict(STATE), 'pull': STATE.get('pull')}

def export_jsonl():
    """Dữ liệu học dạng chat (system / user = ý tưởng / assistant = kịch bản) — để sau này tinh chỉnh model nếu muốn."""
    out = []
    for r in _rows('bai.jsonl'):
        out.append(json.dumps({'messages': [{'role': 'system', 'content': STUDENT_SYS}, {'role': 'user', 'content': 'Ý TƯỞNG: ' + r['idea']},
                                             {'role': 'assistant', 'content': json.dumps(r['story'], ensure_ascii=False, separators=(',', ':'))}], 'score': r.get('score')}, ensure_ascii=False))
    return '\n'.join(out) + ('\n' if out else '')
