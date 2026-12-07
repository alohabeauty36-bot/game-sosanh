"""🤖 Agent tự làm video — bộ não Claude cho kênh "Game So Sánh" (dùng bởi tools/gss.py).

Hai chế độ (ô "Chế độ" ở thẻ 🤖):
  • 📅 Mỗi ngày: N video vào giờ đặt trên trang (mặc định 01:30 — máy bật trễ thì chạy bù ngay khi phần mềm mở trong ngày).
  • ♾️ Liên tục: làm xong video này là làm tiếp video sau, không giới hạn số video — chỉ giới hạn số video ĐĂNG TikTok mỗi ngày
    (📤 Đăng TikTok). Mỗi vòng 1 video; ý tưởng lấy từ sổ, sổ cạn mới gọi bước tìm ý tưởng (mỗi lần ~10 ý tưởng → đỡ tiền API);
    lỗi liên tiếp thì nghỉ 5 → 10 → 20 → 40 → 60 phút rồi thử lại (xem loop_due, loop_wait).
Mỗi lượt:
  1. TÌM Ý TƯỞNG: Claude (có công cụ tìm kiếm web) xem đang có gì hot với khán giả Việt Nam — trend TikTok,
     mùa thi, lễ Tết, chủ đề tranh cãi vui… rồi đề xuất 2N+4 ý tưởng so sánh, chấm điểm khả năng viral 1–10.
  2. CHỐNG TRÙNG: Claude được đưa danh sách mọi ý tưởng/kịch bản đã làm; máy còn tự so lại từng ý tưởng
     (bỏ dấu, bỏ từ vô nghĩa, so cặp đối đầu "X vs Y") — giống quá thì loại. Chọn N ý tưởng điểm cao nhất, khác thể loại nhau.
  3. VIẾT KỊCH BẢN đúng prompt đạo diễn của trang web (src/prompt.js, qua tools/agent_prompt.mjs) + tuỳ chọn bước
     ĐẠO DIỄN DUYỆT; kiểm tra kịch bản bằng chính engine (compileStory) — lỗi thì viết lại một lần.
  4. LÀM VIDEO: lưu stories/<id>.json, đưa vào hàng đợi xuất MP4 giọng VieNeu (kèm bảng phân cảnh),
     xong tự vào hàng chờ 📤 đăng TikTok theo giờ vàng.

Gọi thẳng Claude API (https://api.anthropic.com) bằng API key lưu trên máy (.runtime/agent/agent.json),
có bộ nhớ đệm prompt (system prompt dài ~10k token chỉ tính đủ tiền lần đầu mỗi giờ) và giới hạn chi tiêu theo tháng.
"""
import json, os, re, time, hashlib, unicodedata, urllib.request, urllib.error, datetime as dt, threading
import hoctro   # 🎓 học trò: học viết kịch bản từ thầy ChatGPT, đủ giỏi thì tự viết bằng AI trên máy (tools/hoctro.py)

API_URL = 'https://api.anthropic.com/v1/messages'
MODELS = {   # USD / 1 triệu token: vào, ra, ghi cache 1 giờ, đọc cache (bảng giá platform.claude.com, 12/2026)
    'claude-sonnet-5-5': {'label': 'Claude Sonnet 5.5 — cân bằng (khuyên dùng)', 'in': 2.0, 'out': 10.0, 'cw': 4.0, 'cr': 0.10},
    'claude-opus-5-5': {'label': 'Claude Opus 5.5 — viết hay nhất, đắt gấp đôi', 'in': 4.0, 'out': 20.0, 'cw': 8.0, 'cr': 0.20},
    'claude-haiku-5-5': {'label': 'Claude Haiku 5.5 — rẻ nhất, kịch bản đơn giản hơn', 'in': 0.10, 'out': 0.50, 'cw': 0.20, 'cr': 0.01},
}
SEARCH_USD = 0.01                                  # $10 / 1.000 lượt tìm kiếm web
SEARCH_TOOLS = ['web_search_20260209', 'web_search_20250305']
GENRES = ['sinh tồn/xây dựng', 'thi đấu/cuộc đua', 'học tập/thi cử', 'tính cách & thói quen', 'tiền bạc/làm ăn', 'nghề nghiệp',
          'khoa học/thử thách', 'động vật/thú cưng', 'hài đời thường', 'gia đình/tình bạn', 'lịch sử/tưởng tượng', 'công nghệ/AI', 'thể thao', 'ẩm thực']
BRAINS = {'claude': 'Claude API (tốn tiền API)', 'chatgpt': 'ChatGPT Plus trên Chrome (không tốn tiền API)'}
DEFAULTS = {'idea_brain': 'claude', 'script_brain': 'chatgpt', 'brief': True, 'cg_show': False, 'debug': False, 'enabled': False, 'per_day': 2, 'run_at': '01:30', 'model': 'claude-sonnet-5-5', 'review': True, 'research': True,
            'auto_post': True, 'voice': '', 'direction': '', 'avoid': '', 'budget': 20.0, 'mode': 'daily'}
MODES = {'daily': '📅 Mỗi ngày N video vào giờ hẹn', 'loop': '♾️ Liên tục — làm xong video là làm tiếp, không giới hạn'}
LOOP_REFILL = 3                                    # sổ ý tưởng cạn → tìm 2×3+4 = 10 ý tưởng mới một lần
LOOP_WAIT = [5, 10, 20, 40, 60]                    # phút nghỉ sau 1, 2, 3, 4, ≥5 lần lỗi liên tiếp (chế độ liên tục)
MADE = ('queued_pending', 'writing', 'queued', 'done')   # trạng thái = ý tưởng đã/đang được làm thành video
STATE_VI = {'proposed': '💡 Đề xuất', 'writing': '✍️ Đang viết', 'queued': '🎬 Đang làm video', 'done': '✅ Đã có video',
            'error': '❌ Lỗi', 'dropped': '✖ Đã bỏ', 'dup': '♻️ Trùng'}

H = {}                                             # hàm của gss.py: say, progress, node, stories, save_story, enqueue, default_voice, voices, root
LOCK = threading.RLock()
STATE = {'state': 'idle', 'msg': '', 'started': None}
CANCEL = threading.Event()                        # ⏹ Dừng agent (trang web) — kiểm tra giữa các bước
class AgentError(Exception): pass

def setup(**hooks):
    H.update(hooks)
    if H.get('chatgpt'): H['chatgpt'] = hoctro.wrap_teacher(H['chatgpt'])   # 📒 lưu mọi bài thầy viết
    hoctro.setup(root=H.get('root'), say=lambda m: say(m), node=lambda *a: H['node'](*a), norm=lambda t: norm(t))
def _dir(): return os.path.join(H['root'], '.runtime', 'agent')
def _file(): return os.path.join(_dir(), 'agent.json')
def say(m): H['say'](m)
def step(m): STATE['msg'] = m; H['say'](f'  🤖 {m}')

# ---------------------------------------------------------------- lưu trữ
def load():
    try: d = json.load(open(_file(), encoding='utf-8'))
    except Exception: d = {}
    for k, v in DEFAULTS.items(): d.setdefault(k, v)
    if d['model'] not in MODELS: d['model'] = DEFAULTS['model']
    for k in ('idea_brain', 'script_brain'):
        if d[k] not in BRAINS: d[k] = DEFAULTS[k]
    if d['mode'] not in MODES: d['mode'] = DEFAULTS['mode']
    for k in ('ideas', 'runs', 'known', 'lessons'): d.setdefault(k, [])
    d.setdefault('spent', {}); d.setdefault('key', ''); d.setdefault('bible', '')
    if d.get('v', 1) < 2:   # 12/2026: chủ kênh chọn — Claude chỉ lên ý tưởng; lập prompt + viết + duyệt kịch bản đều bằng ChatGPT
        d.update(idea_brain='claude', script_brain='chatgpt', brief=True, v=2)
    return d

def save(d):
    with LOCK:
        os.makedirs(_dir(), exist_ok=True)
        # không bao giờ xoá khỏi sổ: ý tưởng đã/đang làm và danh sách của chủ kênh (để chống trùng mãi mãi); chỉ tỉa đề xuất cũ
        keep = lambda x: x.get('src') == 'list' or x.get('state') in MADE
        rest = {id(x) for x in [x for x in d['ideas'] if not keep(x)][-500:]}
        d['ideas'] = [x for x in d['ideas'] if keep(x) or id(x) in rest]; d['runs'] = d['runs'][:60]; d['known'] = d['known'][-3000:]
        tmp = _file() + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f: json.dump(d, f, ensure_ascii=False, indent=1)
        os.replace(tmp, _file())

def update(fn):
    """Đọc – sửa – ghi trong một khoá."""
    with LOCK: d = load(); r = fn(d); save(d); return r

def needs_key(d): return 'claude' in (d['idea_brain'], d['script_brain'])
def ready(d): return bool(d['key']) or not needs_key(d)
def check_can_run(d):
    if needs_key(d) and not d['key']: raise AgentError('Chưa có API key Claude — nhập ở thẻ 🤖 Agent, hoặc chọn bộ não ChatGPT cho cả hai bước.')
    if needs_key(d) and spent(d) >= float(d['budget']): raise AgentError(f'Đã tiêu ${spent(d):.2f} tiền API trong tháng, chạm giới hạn ${float(d["budget"]):.2f} — nâng giới hạn ở thẻ 🤖 Agent nếu muốn chạy tiếp.')

def month(): return time.strftime('%Y-%m')
def spent(d): return float(d['spent'].get(month(), 0))
def add_cost(usd):
    if usd: update(lambda d: d['spent'].__setitem__(month(), round(spent(d) + usd, 4)))

def mask(k): return (k[:10] + '…' + k[-4:]) if k else ''

# ---------------------------------------------------------------- Claude API
def _explain(code, body):
    msg = ''
    try: msg = json.loads(body).get('error', {}).get('message', '')
    except Exception: msg = (body or '')[:200]
    if code == 401: return AgentError('API key sai hoặc đã bị thu hồi — nhập lại ở thẻ 🤖 Agent.')
    if code == 403: return AgentError('API key không có quyền dùng model này. ' + msg)
    if code == 404: return AgentError('Không tìm thấy model — chọn model khác. ' + msg)
    if code == 400 and re.search(r'credit|billing|balance', msg, re.I): return AgentError('Tài khoản API hết tín dụng — nạp thêm ở console.anthropic.com (Plans & Billing).')
    e = AgentError(f'Lỗi Claude API ({code}): {msg or "không rõ"}'); e.code = code; e.raw = msg; return e

def _request(key, body, stream):
    req = urllib.request.Request(API_URL, data=json.dumps(body).encode('utf-8'), method='POST', headers={
        'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01'})
    for attempt in range(4):
        try: return urllib.request.urlopen(req, timeout=120 if stream else 360)   # luồng: 2 phút không nhận được chữ nào = treo
        except urllib.error.HTTPError as ex:
            text = ex.read().decode('utf-8', 'replace')
            if ex.code in (429, 500, 502, 503, 529) and attempt < 3:
                wait = 20 * (attempt + 1); say(f'  ⏳ Claude đang bận ({ex.code}) — thử lại sau {wait} giây…'); time.sleep(wait); continue
            raise _explain(ex.code, text)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as ex:
            if attempt < 3: time.sleep(15); continue
            raise AgentError(f'Không kết nối được tới Claude API hoặc Claude không trả lời ({ex}) — kiểm tra Internet/tường lửa.')

def _system(text):
    return [{'type': 'text', 'text': text, 'cache_control': {'type': 'ephemeral', 'ttl': '1h'}}] if text else None

def cost_of(model, u):
    p = MODELS.get(model, MODELS[DEFAULTS['model']])
    return (u.get('input_tokens', 0) * p['in'] + u.get('output_tokens', 0) * p['out'] + u.get('cache_creation_input_tokens', 0) * p['cw']
            + u.get('cache_read_input_tokens', 0) * p['cr']) / 1e6 + u.get('searches', 0) * SEARCH_USD

def _merge(a, b):
    for k in ('input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'):
        if isinstance(b.get(k), int): a[k] = a.get(k, 0) + b[k]
    a['searches'] = a.get('searches', 0) + int((b.get('server_tool_use') or {}).get('web_search_requests') or 0)
    return a

def _lines(r):
    """Đọc từng dòng SSE; 2 phút không nhận được gì (Claude treo) → AgentError thay vì chờ mãi."""
    try:
        for raw in r: yield raw
    except TimeoutError: raise AgentError('Claude ngừng gửi chữ quá 2 phút — thử lại sau.')

def stream_text(key, model, system, user, max_tokens=32000):
    """Gửi 1 yêu cầu dạng luồng (kịch bản dài vài phút) → (chữ, lý do dừng, usage)."""
    mt = max_tokens
    while True:
        body = {'model': model, 'max_tokens': mt, 'stream': True, 'messages': [{'role': 'user', 'content': user}]}
        if system: body['system'] = _system(system)
        try: r = _request(key, body, True)
        except AgentError as ex:
            m = re.search(r'max_tokens:\s*\d+\s*>\s*(\d+)', getattr(ex, 'raw', '') or '')
            if getattr(ex, 'code', 0) == 400 and m and int(m[1]) < mt: mt = int(m[1]); continue
            raise
        text, stop, usage, got = [], None, {}, 0
        for raw in _lines(r):
            line = raw.decode('utf-8', 'replace').strip()
            if not line.startswith('data:'): continue
            try: ev = json.loads(line[5:])
            except Exception: continue
            t = ev.get('type')
            if t == 'content_block_delta' and ev['delta'].get('type') == 'text_delta':
                text.append(ev['delta']['text']); got += len(ev['delta']['text'])
                if got > 4000: got = 0; STATE['chars'] = sum(map(len, text))
            elif t == 'message_start': _merge(usage, ev['message'].get('usage') or {})
            elif t == 'message_delta':
                stop = (ev.get('delta') or {}).get('stop_reason') or stop
                u = ev.get('usage') or {}; usage['output_tokens'] = u.get('output_tokens', usage.get('output_tokens', 0))
            elif t == 'error': raise AgentError('Claude báo lỗi giữa chừng: ' + str((ev.get('error') or {}).get('message', ''))[:200])
        STATE.pop('chars', None)
        return ''.join(text), stop, usage

def ask_with_search(key, model, system, user, max_tokens=8000, search=True):
    """Yêu cầu ngắn, có thể dùng công cụ tìm kiếm web (tự xử lý pause_turn). → (chữ, usage)."""
    msgs = [{'role': 'user', 'content': user}]; usage = {}
    tools = [SEARCH_TOOLS[0]] if search else []
    for _ in range(5):
        body = {'model': model, 'max_tokens': max_tokens, 'messages': msgs}
        if system: body['system'] = _system(system)
        if tools: body['tools'] = [{'type': tools[0], 'name': 'web_search', 'max_uses': 6, 'user_location': {'type': 'approximate', 'country': 'VN', 'timezone': 'Asia/Ho_Chi_Minh'}}]
        try: r = _request(key, body, False)
        except AgentError as ex:
            if tools and getattr(ex, 'code', 0) == 400:   # bản công cụ mới không dùng được với model này → bản cũ, rồi không tìm
                i = SEARCH_TOOLS.index(tools[0]) if tools[0] in SEARCH_TOOLS else len(SEARCH_TOOLS)
                tools = [SEARCH_TOOLS[i + 1]] if i + 1 < len(SEARCH_TOOLS) else []
                if not tools: say('  ⚠️ Không dùng được tìm kiếm web — Claude đề xuất ý tưởng không cần tra mạng.')
                continue
            raise
        j = json.loads(r.read().decode('utf-8')); _merge(usage, j.get('usage') or {})
        if j.get('stop_reason') == 'pause_turn': msgs = msgs + [{'role': 'assistant', 'content': j['content']}]; continue
        return ''.join(b.get('text', '') for b in j.get('content', []) if b.get('type') == 'text'), usage
    raise AgentError('Claude tìm kiếm quá lâu, chưa trả lời.')

def test_key(key, model):
    if not re.match(r'^sk-ant-', key or ''): raise AgentError('API key phải bắt đầu bằng "sk-ant-" (lấy ở console.anthropic.com → API Keys).')
    r = _request(key, {'model': model, 'max_tokens': 8, 'messages': [{'role': 'user', 'content': 'Trả lời đúng một chữ: OK'}]}, False)
    return json.loads(r.read().decode('utf-8')).get('model') or model

def parse_json(text):
    s = re.sub(r'```\s*$', '', re.sub(r'^```(?:json)?\s*', '', (text or '').strip(), flags=re.I))
    a, b = s.find('{'), s.rfind('}')
    if a < 0 or b <= a: raise AgentError('Claude không trả về JSON.')
    body = s[a:b + 1]
    for cand in (body, re.sub(r',(\s*[}\]])', r'\1', body)):
        try: return json.loads(cand)
        except Exception: pass
    raise AgentError('JSON của Claude bị lỗi hoặc bị cắt ngang.')

def parse_pasted(text):
    """JSON từ câu trả lời của ChatGPT: chấp nhận khối ```json, chữ thừa, dấu ngoặc kép cong, chú thích //, dấu phẩy thừa."""
    s = str(text or '').replace('\ufeff', '').replace('\u00a0', ' ').strip()
    m = re.search(r'```(?:json|JSON)?\s*([\s\S]*?)```', s)
    if m and '{' in m[1]: s = m[1]
    a, b = s.find('{'), s.rfind('}')
    if a < 0 or b <= a: raise AgentError('Không thấy kịch bản JSON trong câu trả lời của ChatGPT.')
    body = s[a:b + 1]
    for cand in (body, re.sub(r',(\s*[}\]])', r'\1', re.sub(r'^\s*//.*$', '', body, flags=re.M)),
                 re.sub(r',(\s*[}\]])', r'\1', re.sub(r'^\s*//.*$', '', body, flags=re.M)).replace('“', '"').replace('”', '"')):
        try: return json.loads(cand)
        except Exception: pass
    raise AgentError('JSON ChatGPT viết bị lỗi hoặc thiếu đoạn cuối.')

# ---------------------------------------------------------------- chống trùng
STOP = set('''vs va voi sau truoc ai hon nao gi la co khong the nhu nhung cac mot hai ba nam muoi tram nghin ngay thang tuan nam gio phut
nguoi phe ben doi team nhom tren duoi trong ngoai cua cho de duoc se da dang khi thi ma neu vay day do nay kia sao bao nhieu
cung lai ra vao len xuong di den toi tu ve rat qua nhat moi tat ca song tot thang thua game so sanh hoi'''.split())

def norm(s):
    s = unicodedata.normalize('NFD', str(s or '').replace('đ', 'd').replace('Đ', 'D'))
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn').lower()
    return re.sub(r'[^a-z0-9 ]+', ' ', s)

def words(s): return {w for w in norm(s).split() if w not in STOP and not w.isdigit() and len(w) > 1}

def pair(s):
    """'100 Toán vs 100 Lý trên đảo' → ({'toan'}, {'ly'}): vài từ ngay trước và ngay sau "vs". Không có "vs" → None."""
    parts = re.split(r'\bvs\b|\bdau voi\b|\bdoi dau\b', norm(s))
    if len(parts) < 2: return None
    left, right = words(' '.join(parts[0].split()[-4:])), words(' '.join(parts[1].split()[:4]))
    return (left, right) if left and right else None

def similar(a, b):
    """0–1: hai ý tưởng giống nhau cỡ nào (cùng cặp đối đầu ≈ 1)."""
    pa, pb = pair(a), pair(b)
    if pa and pb:
        for x, y in ((pb[0], pb[1]), (pb[1], pb[0])):
            if pa[0] == x and pa[1] == y: return 1.0
            if pa[0] & x and pa[1] & y: return .9
    wa, wb = words(a), words(b)
    if not wa or not wb: return 0.0
    inter = len(wa & wb)
    return max(inter / len(wa | wb), inter / min(len(wa), len(wb)) * .85)

def past_ideas(d, proposals=True):
    """Mọi thứ kênh đã làm (và, nếu proposals, các ý tưởng đang chờ trong sổ): (chữ, nguồn)."""
    mine = [x for x in d['ideas'] if x.get('state') != 'dup' and (proposals or x.get('state') != 'proposed')]
    out = [(x.get('idea') or '', 'agent') for x in mine] + [(x.get('title') or '', 'agent') for x in mine if x.get('title')]
    out += [(t, 'kịch bản') for _, t, _ in H['stories']()]
    out += [(t, 'trang web') for t in d['known']]
    seen, res = set(), []
    for t, src in out:
        k = norm(t).strip()
        if k and k not in seen: seen.add(k); res.append((t, src))
    return res

def made_ideas(d, skip=None):
    """Mọi thứ ĐÃ (hoặc đang) làm thành video: ý tưởng agent đã làm, kịch bản trong stories/, kịch bản & ý tưởng viết trên trang.
    skip = id mục đang xét (không tự so với chính nó)."""
    mine = [x for x in d['ideas'] if x.get('id') != skip and x.get('state') in MADE]
    out = [x.get('idea') or '' for x in mine] + [x.get('title') or '' for x in mine if x.get('title')]
    out += [t for _, t, _ in H['stories']()] + list(d['known'])
    seen, res = set(), []
    for t in out:
        k = norm(t).strip()
        if k and k not in seen: seen.add(k); res.append((t, ''))
    return res

def dup_of(idea, past, limit=.62):
    best = max(((similar(idea, t), t) for t, _ in past), default=(0, ''))
    return best[1] if best[0] >= limit else None

# ---------------------------------------------------------------- bước 1: tìm ý tưởng
def research_prompt(d, n, past, hint):
    today = dt.date.today()
    made = '\n'.join(f'- {t}' for t, _ in past[-250:]) or '(chưa có)'
    return f'''Bạn là CHUYÊN GIA NỘI DUNG VIRAL TikTok Việt Nam kiêm biên tập viên kênh "Game So Sánh": video hoạt hình 3D chibi dài 1–3 phút, các phe (2–4 nhóm) sống/thi đấu cạnh nhau trên một hòn đảo chia đôi để SO SÁNH xem sau một khoảng thời gian ai hơn — kiểu "100 người tiết kiệm vs 100 người tiêu hoang, 1 năm sau ai giàu hơn?". Kênh làm đủ thể loại: {", ".join(GENRES)}. Kết video luôn là câu hỏi lưỡng nan để khán giả cãi nhau trong bình luận.

Hôm nay là {today:%d/%m/%Y} ({['thứ 2','thứ 3','thứ 4','thứ 5','thứ 6','thứ 7','chủ nhật'][today.weekday()]}).

NHIỆM VỤ:
1. {"Dùng công cụ tìm kiếm web (3–6 lượt, tiếng Việt) để xem NGAY LÚC NÀY khán giả Việt Nam đang quan tâm gì: trend/thử thách TikTok Việt Nam mới nhất, chủ đề đang được bàn tán, sự kiện sắp tới trong 1–3 tuần (lễ, Tết, mùa thi, nghỉ hè, mùa cưới, giải đấu thể thao, phim/game đang hot…). Chỉ lấy cảm hứng chủ đề — không nhắc tên người thật, thương hiệu hay tác phẩm có bản quyền." if d['research'] else "Dựa vào hiểu biết của bạn về khán giả TikTok Việt Nam và mùa/sự kiện quanh ngày hôm nay (không tra mạng)."}
2. Đề xuất {2 * n + 4} Ý TƯỞNG MỚI cho kênh. Ý tưởng hay = (a) cặp so sánh ai cũng có phe để đứng về, (b) dính tới đời sống/trend người Việt, (c) diễn được bằng hình ảnh chibi vui nhộn, (d) có sẵn cú lật và câu hỏi lưỡng nan gây tranh cãi, (e) tiêu đề đọc 1 giây là hiểu.
3. Mỗi ý tưởng KHÁC HẲN mọi thứ trong danh sách ĐÃ LÀM bên dưới — không cùng cặp đối đầu, không cùng tiền đề đổi tên. Các ý tưởng phải trải đều nhiều thể loại khác nhau (không quá 2 ý tưởng cùng thể loại).
4. Chấm "score" 1–10 = khả năng viral thật (khắt khe: 9–10 chỉ khi vừa hợp trend vừa gây tranh cãi mạnh).

CẤM: chính trị, tôn giáo, vùng miền/dân tộc theo hướng định kiến, người thật có tên, bạo lực/máu me, nội dung người lớn, khai thác thảm kịch có thật, cờ bạc, chất cấm.
{f"ĐỊNH HƯỚNG CỦA CHỦ KÊNH (ưu tiên): {d['direction'][:1500]}" if d['direction'].strip() else ''}
{f"CHỦ KÊNH KHÔNG MUỐN: {d['avoid'][:1500]}" if d['avoid'].strip() else ''}
{f"BÀI HỌC TỪ SỐ LIỆU KÊNH: " + ' | '.join(d['lessons'][:8]) if d['lessons'] else ''}
{f"ĐA DẠNG: {hint}" if hint else ''}

ĐÃ LÀM / ĐÃ ĐỀ XUẤT (tuyệt đối không lặp lại):
{made}

Trả lời bằng MỘT JSON duy nhất (không kèm chữ nào khác):
{{"trends": ["2–5 điều nổi bật bạn thấy, mỗi điều ≤ 100 ký tự"], "ideas": [{{"idea": "ý tưởng viết thành 1–2 câu đầy đủ như chủ kênh gõ vào ô ý tưởng: ai vs ai (số người), ở đâu, sau bao lâu, so cái gì", "title": "tiêu đề video ≤ 50 ký tự", "genre": "một trong: {' | '.join(GENRES)}", "hook": "câu hỏi mở đầu ≤ 60 ký tự", "dilemma": "câu hỏi lưỡng nan cuối video ≤ 60 ký tự", "trend": "trend/sự kiện liên quan, rỗng nếu không có", "why": "vì sao dễ viral ≤ 140 ký tự", "score": 1–10}}]}}'''

RELAY = '''

QUAN TRỌNG — cách trả lời (bạn là ChatGPT): bật tìm kiếm web nếu có để xem xu hướng mới nhất. Chỉ trả lời bằng MỘT khối mã ```json … ``` chứa đúng một đối tượng JSON hợp lệ (dấu ngoặc kép thẳng, không chú thích, không dấu phẩy thừa), không viết gì trước hay sau khối mã.'''

def pick(cands, n):
    """Chọn n ý tưởng điểm cao nhất, khác thể loại nhau và khác nhau."""
    chosen = []
    for strict in (True, False):
        for c in sorted(cands, key=lambda x: -x['score']):
            if len(chosen) >= n: break
            if c in chosen or any(similar(c['idea'], x['idea']) >= .5 for x in chosen): continue
            if strict and any(c['genre'] == x['genre'] for x in chosen): continue
            chosen.append(c)
    return chosen

def find_ideas(d, n):
    past = past_ideas(d)
    hint = H['node']('hint', {'recent': recent_stories(5)}).get('hint', '')
    via = 'ChatGPT' if d['idea_brain'] == 'chatgpt' else 'Claude'
    step(f'Tìm ý tưởng bằng {via} {"(tra xu hướng trên mạng) " if d["research"] else ""}— so với {len(past)} ý tưởng đã có…')
    prompt = research_prompt(d, n, past, hint)
    if via == 'ChatGPT':
        text = H['chatgpt'](prompt + RELAY, 'Tìm ý tưởng'); usage = {}; j = parse_pasted(text)
    else:
        text, usage = ask_with_search(d['key'], d['model'], '', prompt, search=d['research']); j = parse_json(text)
    usd = cost_of(d['model'], usage) if usage else 0; add_cost(usd)
    cands, dups, again = [], [], []
    made = past_ideas(d, proposals=False); props = [x for x in d['ideas'] if x.get('state') == 'proposed']
    for x in j.get('ideas') or []:
        if not isinstance(x, dict) or not str(x.get('idea', '')).strip(): continue
        c = {'idea': str(x['idea']).strip()[:400], 'title': str(x.get('title') or '')[:60], 'genre': str(x.get('genre') or '')[:30],
             'hook': str(x.get('hook') or '')[:80], 'dilemma': str(x.get('dilemma') or '')[:80], 'trend': str(x.get('trend') or '')[:120],
             'why': str(x.get('why') or '')[:200], 'score': max(1, min(10, int(float(x.get('score') or 5))))}
        same = dup_of(c['idea'], made) or (c['title'] and dup_of(c['title'], made))
        if same: c['dup_of'] = same; dups.append(c); continue
        old = next((x for x in props if similar(c['idea'], x['idea']) >= .62), None)
        if old: again.append((old['id'], c['score'])); continue   # Claude đề xuất lại ý tưởng đang chờ trong sổ → không thêm bản mới
        cands.append(c)
    for c in dups: say(f'  ♻️ Loại (trùng «{c["dup_of"][:60]}»): {c["idea"][:90]}')
    trends = [str(t)[:120] for t in (j.get('trends') or [])][:5]
    if trends: say('  📈 Xu hướng: ' + ' · '.join(trends))
    say(f'  💡 {len(cands)} ý tưởng mới{f", {len(again)} trùng ý tưởng đang chờ trong sổ" if again else ""}, {len(dups)} bị loại vì trùng video cũ — chi phí ~${usd:.3f} ({usage.get("searches", 0)} lượt tìm kiếm)')
    return cands, dups, again, trends, usd

# ---------------------------------------------------------------- bước 2: viết kịch bản
def recent_stories(n):
    root = H['root']; items = []
    for sid, _, st in H['stories']():
        try: items.append((os.path.getmtime(os.path.join(root, 'stories', sid + '.json')), st))
        except OSError: pass
    return [s for _, s in sorted(items, key=lambda x: -x[0])[:n]]

SHORTER = '\n\nLƯU Ý: lần trước câu trả lời quá dài nên bị cắt ngang. Lần này viết GỌN: JSON liền một dòng, không thụt lề; rút các đoạn mô tả dài (shot.prompt ≤ 300 ký tự, shot.visual ≤ 150 ký tự) còn khoảng một nửa; notes tối đa 2 ý; variants tối đa 1. Giữ đủ mọi trường bắt buộc.'

def _story_call(d, req, label):
    if d['script_brain'] == 'chatgpt':   # req = {prompt}: dán vào ChatGPT
        for attempt in range(2):
            text = H['chatgpt'](req['prompt'] + (SHORTER if attempt else ''), label)
            try: return parse_pasted(text), 0
            except AgentError as ex:
                if attempt: raise
                step(f'{label}: {ex} — nhờ ChatGPT viết lại gọn hơn…')
    usd = 0
    for attempt in range(2):
        text, stop, usage = stream_text(d['key'], d['model'], req['system'], req['user'] + (SHORTER if attempt else ''))
        c = cost_of(d['model'], usage); usd += c; add_cost(c)
        if stop == 'max_tokens': step(f'{label}: bị cắt ngang vì quá dài — viết lại gọn hơn…'); continue
        try: return parse_json(text), usd
        except AgentError:
            if attempt: raise
            step(f'{label}: JSON lỗi — viết lại…')
    raise AgentError('Kịch bản vẫn quá dài dù đã viết gọn.')

BRIEF = '''Bạn là BIÊN KỊCH kiêm ĐẠO DIỄN HOẠT HÌNH 3D của kênh TikTok "Game So Sánh" (video 1–3 phút — dài vừa đủ để trọn cảm xúc, chibi 3D dễ thương, các phe 2–4 nhóm sống/thi đấu cạnh nhau trên một hòn đảo chia đôi để SO SÁNH; kết video là câu hỏi lưỡng nan để khán giả cãi nhau trong bình luận).
Nhiệm vụ: từ Ý TƯỞNG dưới đây, viết một PROMPT KỊCH BẢN thật chi tiết (bằng tiếng Việt) để bước sau dùng nó viết kịch bản. Prompt phải nêu rõ:
1. Thể loại và giọng điệu (hài, căng thẳng, cảm động…) — chỉ dùng xây dựng/lao động/thảm họa khi ý tưởng thật sự nói về chúng.
2. Các phe: tên phe ngắn IN HOA, số người, ngoại hình (màu áo, phụ kiện), tính cách; TÊN nhân vật chính dễ nhớ của từng phe.
3. Bối cảnh hợp ý tưởng: đảo xanh / sa mạc / băng tuyết / rừng rậm / đảo núi lửa / sao Hỏa; ranh giới: sông / hàng rào / dãy núi / tường thành; mốc thời gian (ngày/tháng/năm).
4. Câu HOOK 3 giây đầu và câu chữ lớn teaser (cảnh cao trào chiếu trước).
5. 7–16 nhịp cảnh (ý tưởng đơn giản ~8, câu chuyện nhiều biến cố ~12–16), mỗi nhịp 1–3 câu, ghi nhịp nào là cảnh cảm xúc cần dài: chuyện gì xảy ra, ai làm gì THẤY ĐƯỢC bằng hình, mức cược tăng dần; có câu "mở vòng" khoảng cảnh 3–4, khoảnh khắc "tưởng thua chắc" khoảng 60%, CÚ LẬT bất ngờ khoảng 75–85%, các phe tương tác qua ranh giới (buôn bán, do thám, trêu chọc, vẫy chào).
6. Có hạn chót thật không (giờ thi, hết tiền, bão tới…) — nếu có thì nêu để đặt đồng hồ đếm ngược.
7. KẾT MỞ: tình thế lưỡng nan cuối, câu hỏi kết không có đáp án hiển nhiên, các lựa chọn cho từng phe.
8. 2–3 ý tưởng hình ảnh "đắt giá" cho đạo diễn.
Không xúc phạm, không máu me, không nội dung người lớn, không người thật có tên.

Trả lời bằng MỘT khối mã ```json … ``` duy nhất: {"prompt": "toàn bộ prompt kịch bản, có thể nhiều dòng (dùng \\n)"} — không viết gì ngoài khối mã.
'''

def make_brief(d, it):
    """Bước 1 (ChatGPT): biến ý tưởng (kèm hook, câu hỏi kết, trend Claude đã tìm) thành prompt kịch bản chi tiết."""
    extra = [f'{k}: {it[f]}' for k, f in (('Tiêu đề gợi ý', 'title'), ('Thể loại', 'genre'), ('Hook gợi ý', 'hook'), ('Câu hỏi lưỡng nan gợi ý', 'dilemma'), ('Trend liên quan', 'trend'), ('Vì sao dễ viral', 'why')) if it.get(f)]
    prompt = BRIEF + (f"\nNHÂN VẬT & BỐI CẢNH CỐ ĐỊNH CỦA KÊNH (giữ nguyên):\n{d['bible'][:2000]}\n" if d['bible'].strip() else '') + f"\nÝ TƯỞNG: {it['idea']}\n" + '\n'.join(extra)
    text = H['chatgpt'](prompt, 'Lập prompt kịch bản')
    try: j = parse_pasted(text); brief = str(j.get('prompt') or j.get('brief') or '').strip()
    except AgentError:   # ChatGPT hay xuống dòng thật trong chuỗi JSON → lấy thẳng phần chữ
        m = re.search(r'"(?:prompt|brief)"\s*:\s*"([\s\S]*)"\s*}', text)
        brief = (m[1] if m else re.sub(r'^```\w*|```$', '', text.strip())).replace('\\n', '\n').replace('\\"', '"').strip()
    if len(brief) < 80: raise AgentError('ChatGPT trả về prompt kịch bản quá ngắn.')
    return brief[:6000]

# ---------------------------------------------------------------- 📝 prompt mẫu của chủ kênh (màn hình 📝 Prompt mẫu)
# .runtime/prompt-mau.json: {on, short, last, items: [{id, name, text, on, uses, created}]} — trang web sửa qua /api/templates.
TPL_LOCK = threading.RLock()
def _tpl_file(): return os.path.join(H['root'], '.runtime', 'prompt-mau.json')
def tpl_load():
    try: c = json.load(open(_tpl_file(), encoding='utf-8'))
    except Exception: c = {}
    c.setdefault('on', True); c.setdefault('short', True); c.setdefault('last', None)
    c['items'] = [x for x in (c.get('items') or []) if isinstance(x, dict) and x.get('id')]
    return c
def tpl_save(c):
    with TPL_LOCK:
        os.makedirs(os.path.dirname(_tpl_file()), exist_ok=True)
        tmp = _tpl_file() + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f: json.dump(c, f, ensure_ascii=False, indent=1)
        os.replace(tmp, _tpl_file())
def tpl_used(tid):
    with TPL_LOCK:
        c = tpl_load()
        for x in c['items']:
            if x['id'] == tid: x['uses'] = int(x.get('uses') or 0) + 1; x['last_used'] = time.time()
        c['last'] = tid; tpl_save(c)
def tpl_active(): c = tpl_load(); return c['on'] and any(x.get('on', True) and len(str(x.get('text') or '').strip()) >= 40 for x in c['items'])

def tpl_story(d, it):
    """Viết CÂU CHUYỆN theo một prompt mẫu ngẫu nhiên (đã điền ý tưởng). → (tên prompt, ý tưởng kèm câu chuyện, câu chuyện, chi phí)."""
    t = H['node']('tpl', {'cfg': tpl_load(), 'idea': it['idea']})
    if not t.get('prompt'): raise AgentError('Không có prompt mẫu nào đang bật.')
    step(f'📝 Viết câu chuyện theo prompt mẫu «{t["name"]}»…'); usd = 0
    if d['script_brain'] == 'chatgpt': text = H['chatgpt'](t['prompt'], f'Prompt mẫu «{t["name"][:30]}»')
    else:
        text, usage = stream_text(d['key'], d['model'], '', t['prompt'], max_tokens=12000); usd = cost_of(d['model'], usage); add_cost(usd)
    j = H['node']('tpl_idea', {'idea': it['idea'], 'story': text, 'name': t['name']})
    if len(j.get('story') or '') < 120: raise AgentError('Câu chuyện viết theo prompt mẫu quá ngắn.')
    tpl_used(t['id'])
    return t['name'], j['idea'], j['story'], usd

def write_story(d, it, stage=None):
    """→ (story, bảng phân cảnh, chi phí). stage(key, state, msg): báo tiến độ từng bước cho màn hình 🧪 Chạy thử.
    🎓 Có học trò (AI trên máy qua Ollama) và đang viết bằng ChatGPT:
      đã tốt nghiệp → học trò viết, thầy LUÔN chấm: ≥ điểm duyệt (mặc định 9) mới dùng; hỏng / dưới điểm → thầy viết lại;
      đang học việc → thầy viết (lưu thành bài mẫu), cứ vài video học trò làm bài thi trên cùng ý tưởng, thầy chấm."""
    S = stage or (lambda *a: None)
    use = isinstance(it, dict) and d['script_brain'] == 'chatgpt' and hoctro.ready()
    if use and hoctro.load()['level'] == 'tot':
        c = hoctro.load(); hoctro.tick(); need = float(c['pass_score'])
        S('brief', 'skip', '🎓 Học trò tự viết'); S('write', 'run', f'🎓 Học trò ({c["model"]}, AI trên máy) đang viết kịch bản…')
        try:
            story, _, _ = student_run(d, it); board = H['node']('check', {'story': story}).get('storyboard', '')
        except Exception as ex:
            say(f'  🎓 Bài học trò chưa đạt ({ex}) — nhờ thầy ChatGPT viết lại.'); hoctro.stat('fallback'); S('write', 'warn', f'Học trò: {ex} — nhờ thầy viết lại')
        else:
            # ✅ thầy LUÔN chấm bài học trò: đủ điểm duyệt mới làm video
            S('review', 'run', f'Thầy ChatGPT đang chấm bài học trò (cần ≥ {need:g} điểm)…')
            try:
                score, j = hoctro.grade(H['chatgpt'], it['idea'], story)
                ok = score >= need; hoctro.record('kiemtra', it['idea'], score, j, 'hoc_tro' if ok else 'thay')
                say(f'  🎓 Thầy chấm bài học trò: {score:g}/10 — {"✅ DUYỆT, làm video" if ok else f"❌ chưa đạt {need:g}, thầy viết lại"}. {j.get("yeu", "")}')
                if not ok: S('review', 'warn', f'Thầy chấm {score:g}/10 (< {need:g}) — {j.get("yeu", "")[:140]} → thầy viết lại'); story = None
            except Exception as ex:   # không chấm được thì không duyệt
                say(f'  ⚠️ Thầy chấm lỗi ({ex}) — chưa duyệt bài học trò, nhờ thầy viết lại.'); S('review', 'warn', f'Thầy chấm lỗi: {ex} → thầy viết lại'); story = None
            if story is None: hoctro.stat('fallback')
            else:
                hoctro.stat('student'); it['author'] = 'hoc_tro'
                S('write', 'ok', f'🎓 Học trò viết «{story.get("title", "")}» · {len(story.get("scenes") or [])} cảnh'); S('review', 'ok', f'✅ Thầy chấm {score:g}/10 — duyệt')
                return story, board, 0
    story, board, usd = teacher_write(d, it, S)
    if isinstance(it, dict) and d['script_brain'] == 'chatgpt':
        it['author'] = 'thay'
        try: hoctro.lesson(it['idea'], story, it.get('_tale', ''), it.get('template', '')); hoctro.stat('teacher')
        except Exception as ex: say(f'  ⚠️ Không lưu được bài thầy ({ex}).')
        if use and hoctro.load()['level'] == 'hoc' and not CANCEL.is_set(): exam_after(d, it)
    return story, board, usd

def student_run(d, it, label='Học trò viết'):
    """Học trò viết từ ý tưởng (kèm bước prompt mẫu nếu đang bật). → (story, ý tưởng đã dùng, câu chuyện)."""
    tale_prompt = None
    if tpl_active():
        t = H['node']('tpl', {'cfg': tpl_load(), 'idea': it['idea']})
        if t.get('prompt'): tale_prompt = t['prompt']; it['template'] = t['name']; tpl_used(t['id'])
    req = lambda idea: H['node']('external', {'idea': idea, 'recent': recent_stories(5), 'bible': d['bible'], 'lessons': d['lessons']})['prompt']
    return hoctro.student_write(d, it['idea'], req, tale_prompt, label=label)

def exam_after(d, it):
    """Học việc: cứ exam_every video, học trò thi trên cùng ý tưởng thầy vừa viết; thầy chấm (bài thi không dùng làm video)."""
    c = hoctro.load(); n = hoctro.tick()
    if hoctro._count('bai.jsonl') < 3 or not c['exam_every'] or n % int(c['exam_every']): return
    step('🎓 Học trò làm bài thi trên cùng ý tưởng…')
    try:
        story, _, _ = student_run(d, dict(it), 'Học trò thi')
        score, j = hoctro.grade(H['chatgpt'], it['idea'], story); hoctro.record('thi', it['idea'], score, j)
        say(f'  🎓 Bài thi học trò: {score}/10 — {j.get("manh", "")} | Cần sửa: {j.get("yeu", "")}')
    except Exception as ex:
        hoctro.record('thi', it['idea'], 0.0, {'yeu': f'Bài không nộp được: {ex}'[:300]}); say(f'  🎓 Học trò thi trượt — bài không dùng được ({ex}).')

def teacher_write(d, it, stage=None):
    """Thầy (ChatGPT) hoặc Claude viết như trước. → (story, bảng phân cảnh, chi phí)."""
    S = stage or (lambda *a: None)
    brain = 'ChatGPT' if d['script_brain'] == 'chatgpt' else 'Claude'
    idea = it['idea'] if isinstance(it, dict) else str(it); usd = 0
    if isinstance(it, dict) and tpl_active():   # 📝 có prompt mẫu đang bật → bước 1 = viết câu chuyện theo prompt mẫu ngẫu nhiên
        S('brief', 'run', f'{brain} đang viết câu chuyện theo prompt mẫu…')
        try:
            name, idea, tale, usd = tpl_story(d, it); it['template'] = name; it['_tale'] = tale
            say(f'  📝 Câu chuyện theo prompt mẫu «{name}»:\n' + '\n'.join('     │ ' + l for l in tale.splitlines()[:40]))
            S('brief', 'ok', f'Prompt mẫu «{name}» · {len(tale.split()):,} chữ — {tale[:160]}…'.replace(',', '.'))
        except Exception as ex:
            say(f'  ⚠️ Bước prompt mẫu lỗi ({ex}) — viết thẳng từ ý tưởng.'); S('brief', 'warn', f'Lỗi: {ex} — viết thẳng từ ý tưởng')
    elif d['script_brain'] == 'chatgpt' and d.get('brief') and isinstance(it, dict):
        step('📝 ChatGPT lập prompt kịch bản chi tiết…'); S('brief', 'run', 'ChatGPT đang lập prompt kịch bản…')
        try:
            brief = make_brief(d, it)
            idea = f"{it['idea']}\n\nPROMPT KỊCH BẢN CHI TIẾT (biên kịch đã lập — bám theo, chỉ sửa khi trái với cấu trúc JSON / giá trị cho phép):\n{brief}"
            say('  📝 Prompt kịch bản ChatGPT lập:\n' + '\n'.join('     │ ' + l for l in brief.splitlines()[:40]))
            S('brief', 'ok', f'{len(brief):,} ký tự — {brief[:160]}…'.replace(',', '.'))
        except Exception as ex:
            say(f'  ⚠️ Bước lập prompt kịch bản lỗi ({ex}) — viết thẳng từ ý tưởng.'); S('brief', 'warn', f'Lỗi: {ex} — viết thẳng từ ý tưởng')
    else: S('brief', 'skip', 'Đang tắt' if d['script_brain'] == 'chatgpt' else 'Chỉ dùng khi viết kịch bản bằng ChatGPT')
    if CANCEL.is_set(): raise AgentError('Đã dừng agent theo yêu cầu.')
    S('write', 'run', f'{brain} đang viết kịch bản JSON…')
    story = None
    for attempt in range(2):
        req = H['node']('external' if d['script_brain'] == 'chatgpt' else 'write', {'idea': idea, 'recent': recent_stories(5), 'bible': d['bible'], 'lessons': d['lessons']})
        story, c = _story_call(d, req, 'Viết kịch bản'); usd += c
        chk = H['node']('check', {'story': story})
        if chk.get('ok'): break
        step(f'Kịch bản lỗi ({chk.get("error")}) — viết lại…'); S('write', 'run', f'Kịch bản lỗi ({chk.get("error")}) — nhờ {brain} viết lại…'); story = None
    if not story: S('write', 'error', f'{brain} viết kịch bản lỗi 2 lần liền.'); raise AgentError(f'{brain} viết kịch bản lỗi 2 lần liền.')
    S('write', 'ok', f'«{story.get("title", "")}» · {len(story.get("scenes") or [])} cảnh · engine đọc được')
    if d['review'] and not CANCEL.is_set():
        step('🎬 Đạo diễn duyệt & nâng cấp kịch bản…'); S('review', 'run', f'{brain} đang duyệt & nâng cấp…')
        try:
            better, c = _story_call(d, H['node']('external_review' if d['script_brain'] == 'chatgpt' else 'review', {'story': story, 'bible': d['bible']}), 'Đạo diễn duyệt'); usd += c
            if H['node']('check', {'story': better}).get('ok'):
                story = better; rv = better.get('review') or {}
                S('review', 'ok', ('Điểm sau khi sửa: ' + ', '.join(f'{k} {v}' for k, v in rv.items())) if isinstance(rv, dict) and rv else 'Đã nâng cấp')
            else: say('  ⚠️ Bản duyệt bị lỗi — giữ bản viết đầu.'); S('review', 'warn', 'Bản duyệt lỗi — giữ bản viết đầu')
        except AgentError as ex: say(f'  ⚠️ Bước đạo diễn duyệt lỗi ({ex}) — giữ bản viết đầu.'); S('review', 'warn', f'Lỗi: {ex} — giữ bản viết đầu')
    else: S('review', 'skip', 'Đang tắt')
    return story, H['node']('check', {'story': story}).get('storyboard', ''), usd

# ---------------------------------------------------------------- điều phối
def new_id(text): return hashlib.sha1(f'{text}{time.time()}'.encode()).hexdigest()[:10]

def new_map(story):
    """Bản đồ cho kịch bản mới: src/mapgen.js newMap (qua agent_prompt.mjs map) — tránh kiểu bản đồ của 6 video gần nhất."""
    try:
        m = H['node']('map', {'biome': story.get('biome') or 'island', 'recent': recent_stories(6)})
        if int(m.get('seed') or 0) > 0: return {'seed': int(m['seed'])}
    except Exception as ex: say(f'  ⚠️ Không chọn được bản đồ khác kiểu ({ex}) — dùng bản đồ ngẫu nhiên.')
    return {'seed': int.from_bytes(os.urandom(4), 'big') or 1}

def make_video(d, it, stage=None, **enq):
    """Viết kịch bản cho mục `it` (trong d['ideas']) rồi đưa vào hàng đợi xuất video. Cập nhật sổ ý tưởng.
    enq: tuỳ chọn thêm cho việc xuất (kind='tam', ref={} nhận mục hàng đợi, tiktok=…) — dùng bởi 🧪 Chạy thử."""
    iid = it['id']
    def setf(**kw): update(lambda dd: next((x.update(kw) for x in dd['ideas'] if x['id'] == iid), None))
    same = dup_of(it['idea'], made_ideas(load(), skip=iid))   # chốt chặn cuối: không bao giờ làm lại ý tưởng đã làm
    if same:
        setf(state='dup', dup_of=same); say(f'  ♻️ Không làm «{it["idea"][:70]}» — trùng video đã làm «{same[:60]}».')
        if stage: raise AgentError(f'Ý tưởng trùng video đã làm «{same[:80]}».')
        return False
    setf(state='writing', error=None)
    step(f'✍️ Viết kịch bản bằng {"ChatGPT" if d["script_brain"] == "chatgpt" else "Claude"}: {it.get("title") or it["idea"][:60]}')
    try:
        story, board, usd = write_story(d, it, stage)
        voice = d['voice'] if d['voice'] in H['voices']() else H['default_voice']()
        story['voice'] = voice
        story['map'] = new_map(story)   # luôn bản đồ mới, khác kiểu địa hình/cây/cảnh xa của các video gần đây (AI không được tự chọn seed)
        story['agent'] = {'idea': it['idea'], 'at': time.strftime('%Y-%m-%d %H:%M'), 'score': it.get('score'), **({'template': it['template']} if it.get('template') else {}), **({'author': it['author']} if it.get('author') else {})}
        sid = H['save_story'](story)
        name = H['enqueue'](sid, story, voice, board, iid, enq.pop('tiktok', d['auto_post']), **enq)
        setf(state='queued', made_at=time.time(), template=it.get('template'), author=it.get('author'), story=sid, title=str(story.get('title') or it.get('title') or '')[:80], video=name, cost=round(it.get('cost', 0) + usd, 4))
        say(f'  🎬 Đã đưa vào hàng đợi xuất video: {name} (kịch bản ~${usd:.3f})')
        return True
    except Exception as ex:
        setf(state='error', error=str(ex)[:300]); say(f'  ❌ Agent: {ex}')
        if stage: raise
        return False

def pipeline(stage, idea=None, cancel=lambda: False, **enq):
    """🧪 Chạy thử trọn quy trình cho MỘT video: tìm ý tưởng (hoặc dùng ý tưởng bạn nhập) → lập prompt → viết → duyệt
    → lưu kịch bản + đưa vào hàng đợi xuất. Báo từng bước qua stage(key, state, msg). Trả về mục ý tưởng trong sổ."""
    with LOCK:
        if STATE['state'] == 'running': raise AgentError('Agent đang chạy một lượt khác — đợi xong rồi thử lại.')
        STATE.update(state='running', msg='🧪 Chạy thử trọn quy trình…', started=time.time()); CANCEL.clear()
    try:
        d = load(); check_can_run(d); now = time.time()
        if idea:
            it = {'idea': idea.strip()[:400], 'title': '', 'genre': '', 'score': None, 'id': new_id(idea), 'at': now, 'state': 'proposed', 'source': 'chạy thử'}
            update(lambda dd: dd['ideas'].append(dict(it))); stage('idea', 'skip', 'Dùng ý tưởng bạn nhập: ' + it['idea'][:160])
        else:
            lst = update(lambda dd: take_fresh(dd, list_pending(dd), 1))   # 📋 danh sách của chủ kênh trước
            if not lst: stage('idea', 'run', f'{"ChatGPT" if d["idea_brain"] == "chatgpt" else "Claude"} đang tìm ý tưởng{" (tra xu hướng trên mạng)" if d["research"] else ""}…')
            cands, dups, again, trends, usd = ([], [], [], [], 0) if lst else find_ideas(d, 1)
            rows = [dict(c, id=new_id(c['idea']), at=now, state='proposed') for c in cands] + [dict(c, id=new_id(c['idea']), at=now, state='dup') for c in dups]
            def add(dd):
                if lst: return lst
                dd['ideas'].extend(rows)
                pool = pool_of(dd, now)
                return take_fresh(dd, pick(pool, len(pool)), 1)
            chosen = update(add)
            if not chosen: raise AgentError('Không còn ý tưởng nào mới sau khi lọc trùng.')
            it = chosen[0]
            stage('idea', 'ok', (f'📋 Từ danh sách của bạn — {it["idea"][:200]}' if it.get('src') == 'list' else f'«{it.get("title") or it["idea"][:50]}» 🔥 {it.get("score")}/10 · {it.get("genre") or ""} — {it["idea"][:200]}')
                  + (f' · {len(cands)} ý tưởng mới, loại {len(dups)} trùng' if cands or dups else '') + (f' · ~${usd:.3f}' if usd else ''))
        if cancel(): raise AgentError('Đã dừng theo yêu cầu.')
        make_video(load(), it, stage, **enq)
        return next((x for x in load()['ideas'] if x['id'] == it['id']), it)
    finally: STATE.update(state='idle', msg='', started=None)

def pool_of(d, now):
    """Ý tưởng Claude đề xuất còn chờ trong sổ (≤ 21 ngày) — nguồn chọn video sau danh sách của chủ kênh."""
    return [x for x in d['ideas'] if x.get('state') == 'proposed' and x.get('src') != 'list' and now - (x.get('at') or 0) < 21 * 86400]

# ---------------------------------------------------------------- 📋 danh sách ý tưởng của chủ kênh (làm trước, theo thứ tự)
def list_pending(d):
    return sorted((x for x in d['ideas'] if x.get('src') == 'list' and x.get('state') == 'proposed'), key=lambda x: x.get('order', 0))

def clean_line(t):
    t = re.sub(r'^\s*(?:[-*•–]|\d{1,3}[.)])\s*', '', str(t or '')).strip()   # bỏ gạch đầu dòng / số thứ tự
    return re.sub(r'\s+', ' ', t)[:400]

def add_list(text):
    """Thêm ý tưởng (mỗi dòng 1 ý tưởng) vào cuối danh sách. Loại ý tưởng trùng video đã làm hoặc trùng ý tưởng đang chờ."""
    now = time.time()
    def f(d):
        made = made_ideas(d)
        waiting = [(x['idea'], '') for x in list_pending(d)]
        order = max([x.get('order', 0) for x in d['ideas'] if x.get('src') == 'list'], default=0)
        added, done_dups, wait_dups, short = [], [], [], 0
        for line in str(text or '').splitlines():
            t = clean_line(line)
            if not t: continue
            if len(t) < 8: short += 1; continue
            m = dup_of(t, made)
            if m: done_dups.append({'idea': t, 'dup_of': m}); continue
            m = dup_of(t, waiting)
            if m: wait_dups.append({'idea': t, 'dup_of': m}); continue
            order += 1
            d['ideas'].append({'idea': t, 'title': '', 'genre': '', 'score': None, 'id': new_id(t + str(order)), 'at': now, 'state': 'proposed', 'src': 'list', 'order': order, 'source': 'danh sách'})
            waiting.append((t, '')); added.append(t)
        for x in done_dups:   # ghi lại để chủ kênh thấy vì sao bị loại
            d['ideas'].append({'idea': x['idea'], 'id': new_id(x['idea']), 'at': now, 'state': 'dup', 'src': 'list', 'dup_of': x['dup_of'], 'order': 0})
        return {'added': added, 'done_dups': done_dups, 'wait_dups': wait_dups, 'short': short}
    r = update(f)
    say(f'📋 Danh sách ý tưởng: thêm {len(r["added"])}, loại {len(r["done_dups"])} trùng video đã làm, {len(r["wait_dups"])} trùng ý tưởng đang chờ.')
    return r

def move_list(iid, step_):
    def f(d):
        lst = list_pending(d); i = next((k for k, x in enumerate(lst) if x['id'] == iid), None)
        if i is None: return
        j = 0 if step_ == 'top' else max(0, min(len(lst) - 1, i + int(step_)))
        x = lst.pop(i); lst.insert(j, x)
        for k, y in enumerate(lst): y['order'] = k + 1
    update(f)

def take_fresh(dd, cands, n):
    """Lấy tối đa n mục trong cands (đã xếp ưu tiên) KHÔNG trùng video đã làm; mục trùng → đánh dấu ♻️ trùng. Trả về các mục lấy được."""
    out = []
    for x in cands:
        if len(out) >= n: break
        m = dup_of(x['idea'], made_ideas(dd, skip=x['id']))
        if m: x.update(state='dup', dup_of=m); say(f'  ♻️ Bỏ «{x["idea"][:70]}» — trùng video đã làm «{m[:60]}»'); continue
        x['state'] = 'queued_pending'; out.append(x)
    return out

def recent_genres(d, k=2):
    """Thể loại của k video agent làm gần nhất (chế độ liên tục: video kế tiếp chọn thể loại khác)."""
    made = sorted((x for x in d['ideas'] if x.get('made_at') and x.get('genre')), key=lambda x: -x['made_at'])
    return {x['genre'] for x in made[:k]}

def run(n=None, propose_only=False, reason='hẹn giờ', loop=False):
    """Một lượt agent. Gọi trong luồng riêng; trả về số video đã đưa vào hàng đợi.
    loop=True (chế độ ♾️ liên tục): 1 video; chỉ tìm ý tưởng mới khi sổ cạn; ghi lỗi liên tiếp để nghỉ dần (loop_due)."""
    with LOCK:
        if STATE['state'] == 'running': return 0
        STATE.update(state='running', msg='Bắt đầu…', started=time.time()); CANCEL.clear()
    d = load(); n = 1 if loop else max(1, min(3, int(n or d['per_day']))); made = 0; usd0 = spent(d); res = {'msg': ''}; chosen = []
    say(f'\n🤖 AGENT ({reason}): {"đề xuất" if propose_only else "làm"} {n} video — ý tưởng: {d["idea_brain"]}, kịch bản: {d["script_brain"]}' + (f' (model {d["model"]})' if needs_key(d) else ''))
    try:
        check_can_run(d)
        now = time.time()
        # 1) 📋 danh sách của chủ kênh trước, theo thứ tự (mục trùng video đã làm tự bị loại)
        pre = [] if propose_only else update(lambda dd: take_fresh(dd, list_pending(dd), n))
        need = n - len(pre)
        if pre: say('  📋 Làm theo danh sách ý tưởng của bạn: ' + ' · '.join('«' + x['idea'][:50] + '»' for x in pre))
        if not propose_only and need <= 0:
            cands, dups, again, trends = [], [], [], []
        elif loop and pool_of(load(), now):   # sổ còn ý tưởng → làm luôn, không tốn lượt tìm
            cands, dups, again, trends = [], [], [], []
            say(f'  📒 Lấy ý tưởng có sẵn trong sổ ({len(pool_of(load(), now))} ý tưởng đang chờ) — không cần tìm mới.')
        else:
            if not propose_only: say('  📋 Danh sách ý tưởng của bạn đã hết — tìm ý tưởng mới.')
            cands, dups, again, trends, _ = find_ideas(d, LOOP_REFILL if loop else (n if propose_only else need))
            now = time.time()
        rows = [dict(c, id=new_id(c['idea']), at=now, state='proposed') for c in cands] + [dict(c, id=new_id(c['idea']), at=now, state='dup') for c in dups]
        def add(dd):
            dd['ideas'].extend(rows)
            for iid, sc in again:   # được đề xuất lại = vẫn hợp thời → làm mới điểm & thời gian
                for x in dd['ideas']:
                    if x['id'] == iid: x.update(score=max(x.get('score') or 0, sc), at=now)
            if propose_only: return []
            # 2) còn thiếu thì ý tưởng mới + ý tưởng chờ trong sổ (≤ 21 ngày): điểm cao nhất, khác thể loại
            by = {x['id']: x for x in dd['ideas']}; chosen = [by[p['id']] for p in pre if p['id'] in by]
            if len(chosen) < n:
                pool = pool_of(dd, now)
                if loop:   # liên tục: tránh thể loại của 2 video vừa làm (nếu còn lựa chọn khác)
                    avoid = recent_genres(dd); pool = [x for x in pool if x.get('genre') not in avoid] or pool
                chosen += take_fresh(dd, pick(pool, len(pool)), n - len(chosen))
            return chosen
        chosen = update(add)
        if not propose_only:
            for r in chosen:
                d = load()
                if CANCEL.is_set(): say('  ⏹ Đã dừng agent theo yêu cầu.'); break
                if needs_key(d) and spent(d) >= float(d['budget']): say('  ⛔ Chạm giới hạn chi tiêu tháng — dừng.'); break
                made += make_video(d, r)
            if not chosen: res['msg'] = 'Không còn ý tưởng nào mới sau khi lọc trùng.'
            elif loop and not made and not CANCEL.is_set():   # ghi rõ lỗi thật (ChatGPT hết lượt, mất mạng…) cho thông báo nghỉ
                err = next((x.get('error') for x in load()['ideas'] if x['id'] == chosen[-1]['id']), None)
                res['msg'] = '❌ ' + str(err or 'không viết được kịch bản')[:300]
        res['msg'] = res['msg'] or (f'Đã đề xuất {len(cands)} ý tưởng.' if propose_only else f'Đã viết {made}/{len(chosen)} kịch bản, đang làm video.')
        res['trends'] = trends
    except Exception as ex:
        res['msg'] = '❌ ' + str(ex)[:300]; say(f'  ❌ Agent: {ex}')
    finally:
        d = load(); cost = round(spent(d) - usd0, 4)
        run_row = {'at': time.time(), 'date': time.strftime('%Y-%m-%d'), 'reason': reason, 'n': n, 'made': made, 'propose': propose_only,
                   'cost': max(0, cost), 'msg': res['msg'], 'trends': res.get('trends', [])}
        def fin(dd):
            dd['runs'].insert(0, run_row)
            if loop:   # chế độ liên tục: không làm được video nào → đếm lỗi liên tiếp để nghỉ dần; làm được → xoá đếm
                if made: dd.pop('loop_fail', None)
                elif not CANCEL.is_set(): note_fail(dd, res['msg'] or 'Không làm được video nào.')
            if reason == 'hẹn giờ':
                if res['msg'].startswith('❌') and not made:   # lỗi (mất mạng, API bận…) → thử lại sau 1 giờ, tối đa 3 lần/ngày
                    f = dd.get('auto_fail') or {}
                    f = {'date': run_row['date'], 'n': (f.get('n', 0) if f.get('date') == run_row['date'] else 0) + 1, 'at': time.time()}
                    dd['auto_fail'] = f
                    if f['n'] >= 3: dd['last_auto'] = run_row['date']
                else: dd['last_auto'] = run_row['date']
            for x in dd['ideas']:
                if x.get('state') == 'queued_pending': x['state'] = 'proposed'
        update(fin)
        say(f'🤖 Agent xong: {res["msg"]} — chi phí lượt này ~${max(0, cost):.3f}, tháng này ${spent(load()):.2f}/{float(load()["budget"]):.0f}')
        STATE.update(state='idle', msg='', started=None)
    return made

def make_one(iid):
    """Làm video từ một ý tưởng đề xuất (nút 🎬 trên trang)."""
    with LOCK:
        if STATE['state'] == 'running': return
        STATE.update(state='running', msg='Bắt đầu…', started=time.time()); CANCEL.clear()
    try:
        d = load(); it = next((x for x in d['ideas'] if x['id'] == iid), None)
        if not it: return
        check_can_run(d)
        make_video(d, it)
    except Exception as ex: say(f'  ❌ Agent: {ex}')
    finally: STATE.update(state='idle', msg='', started=None)

def mark_video(iid, ok, outs=None, error=None):
    """Worker xuất video báo kết quả cho mục của agent."""
    def f(d):
        for x in d['ideas']:
            if x['id'] == iid:
                if ok: x.update(state='done', video=(outs or [x.get('video')])[0], error=None)
                else: x.update(state='error', error=('Xuất video lỗi: ' + str(error or ''))[:300])
        if d['mode'] == 'loop' and d['enabled']:   # xuất video hỏng liên tục (VieNeu lỗi, hết ổ đĩa…) → vòng lặp nghỉ dần, không đốt ý tưởng
            if ok: d.pop('loop_fail', None)
            else: note_fail(d, 'Xuất video lỗi: ' + str(error or ''))
    update(f)

def note_fail(d, msg):
    f = d.get('loop_fail') or {}
    d['loop_fail'] = {'n': f.get('n', 0) + 1, 'at': time.time(), 'msg': str(msg)[:200]}

def loop_wait(d):
    """Số giây còn phải nghỉ trước vòng kế tiếp (chế độ liên tục) — 0 nếu chạy được ngay."""
    f = d.get('loop_fail') or {}
    if not f.get('n'): return 0
    mins = LOOP_WAIT[min(f['n'], len(LOOP_WAIT)) - 1]
    return max(0, int(f.get('at', 0) + mins * 60 - time.time()))

def loop_due(d):
    """Chế độ liên tục: đang bật, đủ điều kiện chạy, hết thời gian nghỉ sau lỗi, chưa chạm giới hạn chi tiêu tháng."""
    if not (d['enabled'] and d['mode'] == 'loop' and ready(d)): return False
    if needs_key(d) and spent(d) >= float(d['budget']): return False
    return loop_wait(d) == 0

def due(d, now=None):
    """Đến giờ chạy tự động hôm nay chưa (máy bật trễ trong ngày thì chạy bù)."""
    now = now or dt.datetime.now()
    m = re.fullmatch(r'(\d{1,2}):(\d{2})', str(d.get('run_at') or ''))
    h, mi = (int(m[1]), int(m[2])) if m else (1, 30)
    f = d.get('auto_fail') or {}
    if f.get('date') == now.strftime('%Y-%m-%d') and time.time() - f.get('at', 0) < 3600: return False
    return bool(d['enabled'] and d['mode'] == 'daily' and ready(d)) and d.get('last_auto') != now.strftime('%Y-%m-%d') and (now.hour, now.minute) >= (h, mi)

def view():
    d = load()
    ideas = sorted(d['ideas'], key=lambda x: -(x.get('at') or 0))
    return {k: d[k] for k in DEFAULTS} | {
        'key': mask(d['key']), 'has_key': bool(d['key']), 'needs_key': needs_key(d), 'ready': ready(d), 'brains': BRAINS, 'cg': d.get('cg') or {},
        'models': {k: v['label'] for k, v in MODELS.items()},
        'spent': round(spent(d), 3), 'month': month(), 'state': dict(STATE), 'last_auto': d.get('last_auto'), 'modes': MODES,
        'loop_fail': d.get('loop_fail'), 'loop_wait': loop_wait(d), 'pool': len(pool_of(d, time.time())),
        'made_today': len([x for x in d['ideas'] if x.get('made_at') and time.strftime('%Y-%m-%d', time.localtime(x['made_at'])) == time.strftime('%Y-%m-%d')]),
        'ideas': [{k: x.get(k) for k in ('id', 'idea', 'title', 'genre', 'hook', 'dilemma', 'trend', 'why', 'score', 'state', 'video', 'error', 'cost', 'dup_of', 'at', 'template')}
                  for x in ideas if x.get('state') != 'dup' and x.get('src') != 'list'][:40],
        'list': [{k: x.get(k) for k in ('id', 'idea', 'title', 'state', 'video', 'error', 'dup_of', 'at', 'order', 'made_at', 'template')}
                 for x in list_pending(d)] + [{k: x.get(k) for k in ('id', 'idea', 'title', 'state', 'video', 'error', 'dup_of', 'at', 'order', 'made_at', 'template')}
                 for x in sorted((x for x in d['ideas'] if x.get('src') == 'list' and x.get('state') != 'proposed'), key=lambda x: -(x.get('made_at') or x.get('at') or 0))][:300],
        'list_pending': len(list_pending(d)),
        'dups': len([x for x in ideas if x.get('state') == 'dup']), 'runs': d['runs'][:10], 'states': STATE_VI,
        'made_total': len([x for x in d['ideas'] if x.get('state') in ('done', 'queued')]), 'genres': GENRES,
        'synced': {'known': len(d['known']), 'lessons': len(d['lessons']), 'bible': bool(d['bible'].strip())}}
