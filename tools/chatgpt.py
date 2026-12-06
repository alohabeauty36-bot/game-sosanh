"""Nhờ ChatGPT (tài khoản ChatGPT Plus của bạn, trên Chrome) viết kịch bản / tìm ý tưởng — không tốn tiền API.

tools/gss.py gọi file này trong tiến trình riêng (🤖 Agent dùng khi chọn "bộ não: ChatGPT"); người dùng không cần chạy tay.

    python tools/chatgpt.py login --result r.json                       # mở Chrome để đăng nhập ChatGPT (1 lần)
    python tools/chatgpt.py check --result r.json                       # đã đăng nhập chưa
    python tools/chatgpt.py ask   --prompt-file p.txt --out a.txt --result r.json [--show] [--timeout 900]

"ask": mở chat MỚI trên chatgpt.com, dán prompt, bấm Gửi, chờ ChatGPT viết xong (tự bấm "Tiếp tục tạo" nếu bị
ngắt giữa chừng), lấy khối mã dài nhất có "{" trong câu trả lời cuối (không có thì lấy cả câu trả lời) ghi vào --out.

Giống trình đăng TikTok, dùng hồ sơ Chrome RIÊNG (.runtime/chatgpt-chrome): Chrome khoá hồ sơ đang mở và từ bản 136
chặn điều khiển tự động hồ sơ mặc định. Lần đầu bấm "🔑 Đăng nhập ChatGPT" và đăng nhập tài khoản Plus trong cửa sổ
đó — hồ sơ nhớ đăng nhập cho các lần sau; Chrome thường của bạn không bị đụng tới.

Kết quả --result (JSON): {ok, stage, msg, chars?, url?}; stage = 'login' (chưa đăng nhập) | 'blocked' (màn hình
xác minh "bạn có phải người không") | 'limit' (hết lượt dùng / ChatGPT báo lỗi) | 'before' (lỗi khác) | 'done'.
Giao diện ChatGPT hay đổi: bộ chọn nằm ở SEL bên dưới; thử nghiệm với trang giả bằng CG_URL, CG_PROFILE, TT_CHANNEL.
"""
import os, sys, json, re, time, asyncio, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tiktok import open_ctx, Fail, step

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILE = os.environ.get('CG_PROFILE') or os.path.join(ROOT, '.runtime', 'chatgpt-chrome')
CHAT_URL = os.environ.get('CG_URL') or 'https://chatgpt.com/'
HEADLESS = os.environ.get('CG_HEADLESS') == '1'      # chỉ để thử nghiệm: ChatGPT thật hay chặn trình duyệt ẩn
BUSY = 'Cửa sổ Chrome của ChatGPT đang mở (cửa sổ đăng nhập?). Đóng nó rồi thử lại.'
SEL = {
    'composer': ['#prompt-textarea', '#pending-conversation-input', 'textarea[aria-label="Hỏi ChatGPT"]', 'textarea[aria-label*="Ask" i]', 'textarea[placeholder*="ChatGPT"]', 'div[contenteditable="true"][id*="prompt"]', 'div.ProseMirror[contenteditable="true"]', 'textarea'],
    'send': ['[data-testid="send-button"]', '#composer-submit-button', 'button[aria-label="Gửi"]', 'button[aria-label="Send"]', 'button[data-testid*="send" i]', 'button[aria-label*="Send prompt" i]',
             'button[aria-label*="Send message" i]', 'button[aria-label*="Gửi lời nhắc" i]', 'button[aria-label*="Gửi tin nhắn" i]', 'form button[type="submit"]'],
    'stop': ['[data-testid="stop-button"]', 'button[aria-label*="Stop" i]', 'button[aria-label*="Dừng" i]'],
    'assistant': ['[data-message-author-role="assistant"]'],
    'login': ['[data-testid="login-button"]', 'button:has-text("Log in")', 'button:has-text("Đăng nhập")'],
    'profile': ['[data-testid="accounts-profile-button"]', 'button[aria-label="Mở menu hồ sơ"]:not([aria-busy="true"])', 'button[aria-label*="profile menu" i]:not([aria-busy="true"])', '[data-testid="profile-button"]', 'nav [aria-label*="profile" i]'],
}
CONTINUE = re.compile(r'^\s*(Continue generating|Tiếp tục tạo|Continue|Tiếp tục)\s*$', re.I)
LIMIT = re.compile(r"(you'?ve (hit|reached) (your|the) .*limit|usage limit|đã đạt giới hạn|hết lượt|too many requests|something went wrong|đã xảy ra lỗi)", re.I)

try: sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception: pass

async def first(page, key, visible=True):
    """Phần tử đầu tiên khớp một trong các bộ chọn của SEL[key] (None nếu không có)."""
    for s in SEL[key]:
        loc = page.locator(s)
        try:
            n = await loc.count()
            for i in range(min(n, 5)):
                el = loc.nth(i)
                if not visible or await el.is_visible(): return el
        except Exception: pass
    return None

async def cookie_login(ctx):
    for c in await ctx.cookies(['https://chatgpt.com']):
        if c['name'].startswith('__Secure-next-auth.session-token') and c.get('value'): return True
    return False

async def wait_ready(page, timeout=90):
    """Chờ trang chat sẵn sàng; trả về 'in' (đã đăng nhập) | 'out' (chưa). Kẹt ở trang xác minh → Fail('blocked')."""
    t0 = time.time(); said = False
    while time.time() - t0 < timeout:
        title = (await page.title() or '').lower()
        challenge = 'just a moment' in title or 'chờ một chút' in title or await page.locator('iframe[src*="challenges.cloudflare.com"]').count()
        if challenge:
            if not said: step('ChatGPT đang hiện màn hình xác minh — chờ tự qua…'); said = True
        else:
            if await first(page, 'profile') or await cookie_login(page.context): return 'in'
            if await first(page, 'login'): return 'out'
            if await first(page, 'composer') and time.time() - t0 > 8: return 'in' if await cookie_login(page.context) else 'out'
        await asyncio.sleep(1.5)
    if said: raise Fail('blocked', 'ChatGPT bắt xác minh "bạn có phải người không" — bấm 🔑 Đăng nhập ChatGPT, xác minh trong cửa sổ rồi thử lại.')
    raise Fail('before', 'Không mở được trang ChatGPT (quá lâu) — kiểm tra Internet.')

# ---------------------------------------------------------------- đăng nhập / kiểm tra
async def do_login(p, res):
    ctx = await open_ctx(p, headless=False, show=True, profile=PROFILE, busy=BUSY)
    page = ctx.pages[0] if ctx.pages else await ctx.new_page()
    await page.goto(CHAT_URL, wait_until='domcontentloaded', timeout=90000)
    try: st = await wait_ready(page, 300)
    except Fail: st = 'out'
    if st == 'in':   # đã đăng nhập sẵn: để cửa sổ mở cho bạn xem / đổi tài khoản, đóng cửa sổ là xong
        step('Hồ sơ Chrome này đã đăng nhập ChatGPT sẵn. Muốn đổi tài khoản thì đăng xuất rồi đăng nhập lại trong cửa sổ này. Đóng cửa sổ khi xong (tự đóng sau 10 phút).')
        t0 = time.time()
        while time.time() - t0 < 600 and ctx.pages and not page.is_closed(): await asyncio.sleep(1.5)
        try: ok = await cookie_login(ctx) or bool(await first(page, 'profile'))
        except Exception: ok = True      # bạn đã đóng cả cửa sổ Chrome: giữ trạng thái "đã đăng nhập" lúc mở
        try: await ctx.close()
        except Exception: pass
        res.update(ok=ok, stage='done' if ok else 'login', msg='Đã đăng nhập ChatGPT' if ok else 'Chưa đăng nhập ChatGPT (đã đăng xuất?)')
        return
    if st != 'in':
        step('Đăng nhập tài khoản ChatGPT (Plus) trong cửa sổ Chrome vừa mở. Đợi tối đa 15 phút…')
        t0 = time.time()
        while time.time() - t0 < 900:
            if not ctx.pages: raise Fail('login', 'Cửa sổ đã đóng trước khi đăng nhập xong.')
            if await cookie_login(ctx) or await first(page, 'profile'): break
            await asyncio.sleep(2)
        else: raise Fail('login', 'Quá 15 phút chưa đăng nhập xong.')
        await asyncio.sleep(4)
    step('✅ Đã đăng nhập ChatGPT. Cửa sổ sẽ tự đóng.'); await asyncio.sleep(2)
    await ctx.close()
    res.update(ok=True, stage='done', msg='Đã đăng nhập ChatGPT')

async def do_check(p, res, show):
    ctx = await open_ctx(p, headless=HEADLESS, show=show, profile=PROFILE, busy=BUSY)
    try:
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        await page.goto(CHAT_URL, wait_until='domcontentloaded', timeout=90000)
        ok = await wait_ready(page) == 'in'
        res.update(ok=ok, stage='done' if ok else 'login', msg='Đã đăng nhập ChatGPT' if ok else 'Chưa đăng nhập ChatGPT')
    finally: await ctx.close()

# ---------------------------------------------------------------- hỏi
# ---------------------------------------------------------------- gỡ rối: ảnh chụp trực tiếp, lưu trang khi lỗi, lệnh từ trang web
RT = os.path.join(ROOT, '.runtime')
LIVE = os.path.join(RT, 'chatgpt-live.png')            # trang 🧪 Chạy thử hiện ảnh này (cập nhật vài giây/lần)
DUMPS = os.path.join(RT, 'chatgpt-loi')                # ảnh + HTML lúc lỗi để gỡ rối
CTRL = os.path.join(RT, 'chatgpt-lenh.txt')            # trang web ghi "take" (lấy câu trả lời đang có) | "abort" (huỷ)
DEBUG = False

def command():
    try:
        c = open(CTRL, encoding='utf-8').read().strip(); os.remove(CTRL); return c
    except OSError: return None

async def snap(page):
    try:
        await page.screenshot(path=LIVE + '.tmp.png', timeout=8000); os.replace(LIVE + '.tmp.png', LIVE)
    except Exception: pass

async def dump(page, tag):
    """Lưu ảnh chụp + HTML trang ChatGPT để xem vì sao bị kẹt."""
    try:
        os.makedirs(DUMPS, exist_ok=True); base = os.path.join(DUMPS, time.strftime('%Y%m%d-%H%M%S') + '-' + tag)
        await page.screenshot(path=base + '.png', full_page=True, timeout=15000)
        open(base + '.html', 'w', encoding='utf-8').write(await page.content())
        step(f'📸 Đã lưu ảnh + HTML gỡ rối: .runtime/chatgpt-loi/{os.path.basename(base)}.png')
        return '/.runtime/chatgpt-loi/' + os.path.basename(base) + '.png'
    except Exception as ex: print(f'(không lưu được ảnh gỡ rối: {ex})', flush=True)

def json_done(t):
    """Khối JSON đã viết xong chưa (đủ ngoặc và đọc được)."""
    t = (t or '').strip(); a = t.find('{')
    if a < 0 or not t.endswith('}'): return False
    try: json.loads(t[a:]); return True
    except Exception: pass
    depth, ins, esc = 0, False, False
    for ch in t[a:]:
        if ins:
            if esc: esc = False
            elif ch == '\\': esc = True
            elif ch == '"': ins = False
        elif ch == '"': ins = True
        elif ch in '{[': depth += 1
        elif ch in '}]': depth -= 1
    return depth == 0 and not ins

# Thanh nút dưới câu trả lời (Sao chép · 👍 · 👎 · 🔊 · Chia sẻ · …) chỉ hiện khi ChatGPT viết xong — tín hiệu "xong" chắc nhất
DONE_SEL = ['[data-testid="copy-turn-action-button"]', '[data-testid="good-response-turn-action-button"]', '[data-testid="voice-play-turn-action-button"]',
            'button[aria-label="Sao chép"]', 'button[aria-label="Copy"]', 'button[aria-label*="Phản hồi tốt" i]', 'button[aria-label*="Good response" i]']
ANSWER_SEL = ['[data-message-author-role="assistant"]', 'article[data-turn="assistant"]', '[data-testid^="conversation-turn"] .markdown', 'div.markdown']
USER_SEL = ['[data-message-author-role="user"]', 'article[data-turn="user"]']

async def count_of(page, sels):
    for s in sels:
        try:
            n = await page.locator(s).count()
            if n: return n, s
        except Exception: pass
    return 0, None

async def last_answer(page):
    """(số câu trả lời, chữ, khối mã JSON dài nhất, bộ chọn dùng được) của câu trả lời cuối."""
    for s in ANSWER_SEL:
        loc = page.locator(s)
        try:
            n = await loc.count()
            if not n: continue
            m = loc.nth(n - 1)
            text = (await m.inner_text(timeout=5000)).strip()
            codes = [((await c.text_content()) or '').strip() for c in await m.locator('pre code, pre, .cm-content, [class*="code-block"] code').all()]
            code = max([c for c in codes if '{' in c] or [''], key=len)
            return n, text, code, s
        except Exception: continue
    return 0, '', '', None

POPUP_BTN = re.compile(r'^\s*(Stay logged out|Maybe later|Not now|No thanks|Dismiss|Close|Got it|Okay|OK|Accept all|Reject non-essential|Để sau|Không, cảm ơn|Bỏ qua|Đóng|Đã hiểu|Chấp nhận tất cả|Từ chối)\s*$', re.I)

async def dismiss_popups(page):
    """Đóng hộp thoại / thông báo che ô chat (cookie, gợi ý gói, tính năng mới…)."""
    try:
        for _ in range(2):
            dlg = page.locator('[role="dialog"]:visible, [data-testid="modal"]:visible')
            if not await dlg.count(): break
            b = dlg.first.get_by_role('button', name=POPUP_BTN)
            if await b.count(): step('Đóng hộp thoại đang che ô chat…'); await b.first.click(timeout=3000)
            else: await page.keyboard.press('Escape')
            await asyncio.sleep(0.8)
        b = page.get_by_role('button', name=re.compile(r'^\s*(Accept all|Chấp nhận tất cả)\s*$', re.I))
        if await b.count() and await b.first.is_visible(): await b.first.click(timeout=3000)
    except Exception: pass

async def composer(page, wait=0):
    """Ô nhập tin nhắn đang hiện (tìm lại mỗi lần — ChatGPT hay vẽ lại ô này)."""
    t0 = time.time()
    while True:
        c = await first(page, 'composer')
        if c or time.time() - t0 >= wait: return c
        await asyncio.sleep(1)

async def composer_text(page):
    c = await composer(page)
    if not c: return -1
    try: return len((await c.inner_text(timeout=3000)) or await c.input_value(timeout=1000))
    except Exception:
        try: return len(await c.input_value(timeout=1000))
        except Exception: return -1

async def focus_composer(page):
    c = await composer(page, wait=10)
    if not c: return False
    try: await c.click(timeout=5000)
    except Exception:
        try: await c.focus(timeout=3000)
        except Exception: await c.evaluate('e => e.focus()')
    return True

async def type_prompt(page, prompt):
    """Gõ prompt vào ô chat; ô không nhận đủ chữ thì thử dán qua clipboard."""
    if not await focus_composer(page): raise Fail('before', 'Không bấm được vào ô nhập tin nhắn của ChatGPT.')
    await page.keyboard.insert_text(prompt); await asyncio.sleep(1.5)
    got = await composer_text(page)
    attach = await page.locator('[data-testid*="attachment"], [data-testid*="file-tile"], [aria-label*="Pasted" i]').count()
    step(f'🔎 Ô chat nhận {got:,} / {len(prompt):,} ký tự'.replace(',', '.') + (' (+ tệp đính kèm)' if attach else ''))
    if got >= 0 and got < len(prompt) * 0.5 and not attach:
        step('Ô chat chưa nhận đủ — thử dán bằng clipboard…')
        try:
            await page.context.grant_permissions(['clipboard-read', 'clipboard-write'], origin=page.url.split('/c/')[0].rstrip('/') or None)
            await page.evaluate('t => navigator.clipboard.writeText(t)', prompt)
            await focus_composer(page)
            await page.keyboard.press(('Meta' if sys.platform == 'darwin' else 'Control') + '+A'); await page.keyboard.press('Delete')
            await page.keyboard.press(('Meta' if sys.platform == 'darwin' else 'Control') + '+V'); await asyncio.sleep(2.5)
            step(f'🔎 Sau khi dán: ô chat có {await composer_text(page):,} ký tự'.replace(',', '.'))
        except Exception as ex: step(f'⚠️ Dán bằng clipboard không được: {str(ex).splitlines()[0][:120]}')

async def sent_ok(page, u0, url0):
    """Tin nhắn đã đi chưa: có tin nhắn của bạn, có nút Dừng, hoặc trang đã chuyển sang cuộc trò chuyện /c/…"""
    u, _ = await count_of(page, USER_SEL)
    return u > u0 or bool(await first(page, 'stop')) or ('/c/' in page.url and '/c/' not in url0)

async def send_message(page, prompt, u0, url0):
    """Gửi tin nhắn, thử lần lượt nhiều cách; cách nào xong thì dừng. Không cách nào được → lưu ảnh + báo lỗi."""
    async def wait_sent(sec):
        for _ in range(int(sec * 2)):
            if await sent_ok(page, u0, url0): return True
            await asyncio.sleep(0.5)
        return False
    async def click_send():
        t0, seen = time.time(), False
        while time.time() - t0 < 45:            # prompt dài / tệp đính kèm: nút Gửi bật sau vài giây
            if not seen and time.time() - t0 > 8: return None      # 8 giây không thấy nút Gửi nào → thử cách khác ngay
            for sel in SEL['send']:
                loc = page.locator(sel)
                try:
                    vis = await loc.count() and await loc.first.is_visible(); seen = seen or bool(vis)
                    if vis and await loc.first.is_enabled():
                        try: await loc.first.click(timeout=5000)
                        except Exception: await loc.first.evaluate('e => e.click()')
                        return sel
                except Exception: pass
            await asyncio.sleep(1)
        return None
    async def key_enter():
        await focus_composer(page); await page.keyboard.press('End'); await page.keyboard.press('Enter'); return 'phím Enter'
    async def ctrl_enter():
        await focus_composer(page); await page.keyboard.press(('Meta' if sys.platform == 'darwin' else 'Control') + '+Enter'); return 'Ctrl+Enter'
    async def form_submit():
        ok = await page.evaluate("""() => { const e = document.querySelector('#prompt-textarea, [contenteditable=true]'); const f = e && e.closest('form');
                                            if (f && f.requestSubmit) { f.requestSubmit(); return true } return false }""")
        return 'gửi form' if ok else None
    for name, fn in (('nút Gửi', click_send), ('phím Enter', key_enter), ('Ctrl+Enter', ctrl_enter), ('gửi form', form_submit)):
        try: how = await fn()
        except Exception as ex: step(f'⚠️ Gửi bằng {name} lỗi: {str(ex).splitlines()[0][:120]}'); continue
        if not how: step(f'🔎 Không gửi được bằng {name} (không thấy / chưa bật)'); continue
        if await wait_sent(12): step(f'Đã gửi bằng {how}.'); return
        step(f'🔎 Đã thử {how} nhưng chưa thấy tin nhắn đi — thử cách khác…')
    await snap(page)
    raise Fail('send', 'Không gửi được tin nhắn cho ChatGPT (đã thử nút Gửi, Enter, Ctrl+Enter, gửi form) — xem ảnh chụp gỡ rối để biết trang đang hiện gì.')

API_JS = """async (cid) => {
  try {
    if (!window.__gssTok) { const s = await fetch('/api/auth/session', {credentials: 'include'}).then(r => r.json()); window.__gssTok = s && s.accessToken; }
    if (!window.__gssTok) return {err: 'không lấy được phiên đăng nhập'};
    const r = await fetch('/backend-api/conversation/' + cid, {headers: {Authorization: 'Bearer ' + window.__gssTok}, credentials: 'include'});
    if (!r.ok) { if (r.status === 401) window.__gssTok = null; return {err: 'HTTP ' + r.status}; }
    const j = await r.json(), m = j.mapping || {}; let id = j.current_node;
    while (id && m[id]) {
      const msg = m[id].message;
      if (msg && msg.author && msg.author.role === 'assistant' && msg.content && (msg.content.content_type === 'text' || msg.content.content_type === 'code') && (!msg.recipient || msg.recipient === 'all')) {
        const t = (msg.content.parts || []).filter(x => typeof x === 'string').join('\\n') || msg.content.text || '';
        return {text: t, status: msg.status || '', end_turn: msg.end_turn};
      }
      id = m[id].parent;
    }
    return {text: '', status: 'none'};
  } catch (e) { return {err: String(e).slice(0, 120)}; }
}"""

def conv_id(page_url, attr=None):
    m = re.search(r'/c/([0-9a-f]{8}-[0-9a-f-]{27,})', page_url or '')
    return m[1] if m else (attr or None)

async def api_answer(page):
    """Đọc câu trả lời qua chính API của trang ChatGPT (cùng phiên đăng nhập) — không phụ thuộc giao diện.
    → {text, status, end_turn} | {err} | None (chưa có mã cuộc trò chuyện)."""
    attr = None
    try: attr = await page.locator('[data-conversation-id]').first.get_attribute('data-conversation-id', timeout=1000)
    except Exception: pass
    cid = conv_id(page.url, attr)
    if not cid: return None
    try: return await page.evaluate(API_JS, cid)
    except Exception as ex: return {'err': str(ex).splitlines()[0][:120]}

def last_json(t):
    """Đối tượng JSON ngoài cùng nằm CUỐI trong một đoạn chữ (vd câu trả lời nằm sau prompt có JSON mẫu); '' nếu không có."""
    spans, depth, start, ins, esc = [], 0, 0, False, False
    for i, ch in enumerate(t):
        if depth and ins:
            if esc: esc = False
            elif ch == '\\': esc = True
            elif ch == '"': ins = False
            continue
        if ch == '"' and depth: ins = True
        elif ch == '{':
            if not depth: start = i
            depth += 1
        elif ch == '}' and depth:
            depth -= 1
            if not depth: spans.append((start, i + 1))
    for a_, b_ in reversed(spans):
        cand = t[a_:b_]
        try:
            if isinstance(json.loads(cand), dict) and len(cand) > 40: return cand
        except ValueError: pass
    return ''

async def dom_json(page):
    """JSON cuối cùng trong chữ của khung trò chuyện — cách đọc dự phòng khi không biết cấu trúc trang."""
    try: return last_json(await page.locator('main').inner_text(timeout=4000))
    except Exception: return ''

async def page_code(page):
    """Chữ của khối mã cuối cùng (có "{") trong khung trò chuyện — đọc thẳng DOM, không phụ thuộc bộ chọn câu trả lời."""
    try:
        return await page.evaluate("""() => {
            const els = [...document.querySelectorAll('main pre, main .cm-content, main [class*="code-block"] code, main code')];
            for (let i = els.length - 1; i >= 0; i--) { const t = (els[i].textContent || '').trim(); if (t.length > 20 && t.includes('{')) return t; }
            return ''; }""") or ''
    except Exception: return ''

async def first_sel(page, key):
    """Như first() nhưng trả thêm bộ chọn đã khớp (để gỡ rối nhận nhầm nút)."""
    for s in SEL[key]:
        loc = page.locator(s)
        try:
            for i in range(min(await loc.count(), 5)):
                if await loc.nth(i).is_visible(): return loc.nth(i), s
        except Exception: pass
    return None, None

async def copy_answer(page):
    """Bấm nút Sao chép của khối mã / câu trả lời cuối rồi đọc clipboard (None nếu không được)."""
    try:
        await page.context.grant_permissions(['clipboard-read', 'clipboard-write'])
        for sel in ANSWER_SEL:
            msgs = page.locator(sel)
            if not await msgs.count(): continue
            m = msgs.nth(await msgs.count() - 1)
            btns = m.locator('button[aria-label*="Copy" i], button[aria-label*="Sao chép" i], button:has-text("Copy code"), button:has-text("Sao chép mã")')
            if not await btns.count():   # nút Sao chép của cả câu trả lời nằm ngay dưới câu trả lời
                btns = page.locator('[data-testid="copy-turn-action-button"]')
            if not await btns.count(): return None
            await page.evaluate('() => navigator.clipboard.writeText("")')
            await btns.last.click(timeout=5000); await asyncio.sleep(0.8)
            t = await page.evaluate('() => navigator.clipboard.readText()')
            return (t or '').strip() or None
    except Exception as ex: step(f'🔎 Không lấy được bằng nút Sao chép: {str(ex).splitlines()[0][:100]}')
    return None

async def do_ask(p, res, prompt, out, show, timeout):
    """Gửi prompt, chờ ChatGPT viết xong. Chống treo:
      - xong khi: hết nút Dừng + chữ đứng yên 6 giây; HOẶC khối JSON đã đủ ngoặc + đứng yên 10 giây (kể cả còn nút Dừng);
      - chữ đứng yên STALL giây → lấy câu trả lời đang có; 4 phút không thấy câu trả lời → báo lỗi kèm ảnh chụp;
      - trang web gửi lệnh "take" (lấy câu trả lời hiện có) / "abort" (huỷ) qua .runtime/chatgpt-lenh.txt;
      - quá `timeout` giây: có chữ thì lấy, không thì báo lỗi."""
    STALL, NOANS = 180, 240
    try: os.remove(CTRL)
    except OSError: pass
    ctx = await open_ctx(p, headless=HEADLESS, show=show, profile=PROFILE, busy=BUSY)
    page = None
    try:
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        step('Mở ChatGPT (chat mới)…')
        await page.goto(CHAT_URL, wait_until='domcontentloaded', timeout=90000)
        if await wait_ready(page) != 'in': raise Fail('login', 'Chưa đăng nhập ChatGPT (hoặc phiên đã hết hạn) — bấm 🔑 Đăng nhập ChatGPT ở ⚙️ Cài đặt.')
        await snap(page)
        await dismiss_popups(page)
        if not await composer(page, wait=30): raise Fail('before', 'Không thấy ô nhập tin nhắn của ChatGPT (giao diện có thể đã đổi) — xem ảnh chụp gỡ rối.')
        n0, _, _, _ = await last_answer(page); u0, _ = await count_of(page, USER_SEL); url0 = page.url; a0, _ = await count_of(page, DONE_SEL)
        step(f'Dán prompt ({len(prompt):,} ký tự)…'.replace(',', '.'))
        await type_prompt(page, prompt)
        await send_message(page, prompt, u0, url0)
        step('Đã gửi — chờ ChatGPT viết…')
        t0 = time.time(); last, t_change, stable, shown, t_diag, t_snap, sel_used, why, dumped = '', time.time(), 0, 0, 0, 0, None, '', False
        t_api, api, djs, final = 0, None, '', None
        while True:
            await asyncio.sleep(2)
            now = time.time(); el = now - t0
            n, text, code, sel_used = await last_answer(page)
            pcode = await page_code(page)                                          # khối mã cuối trên trang (không phụ thuộc bộ chọn câu trả lời)
            if now - t_api >= 5:                                                    # API của chính trang ChatGPT: chữ chính xác + trạng thái "xong"
                t_api = now; api = await api_answer(page)
                if not (code or pcode): djs = await dom_json(page)
            api_txt = api.get('text', '') if api and not api.get('err') else ''
            ans = code or pcode or djs or api_txt or (text if n > n0 else '')
            has = bool(ans)
            stop, stop_sel = await first_sel(page, 'stop')
            bar = (await count_of(page, DONE_SEL))[0] > a0                          # thanh nút (Sao chép · 👍 · 🔊 · Chia sẻ) dưới câu trả lời = viết xong
            if has and ans != last: last, t_change, stable = ans, now, 0
            idle = now - t_change
            if now - t_snap >= (4 if DEBUG else 10): t_snap = now; await snap(page)
            if DEBUG and has and not dumped and el > 30: dumped = True; await dump(page, 'dang-viet')   # 1 bản HTML để gỡ rối bộ chọn
            if api_txt and api.get('status') == 'finished_successfully' and api.get('end_turn') is not False:
                final = api_txt; break                                              # API báo xong — chắc chắn nhất
            if now - t_diag >= (10 if DEBUG else 30):
                t_diag = now
                step(f'🔎 {int(el)}s · câu trả lời: {"có" if has else "chưa"} ({len(ans)} ký tự{", JSON đủ" if has and json_done(ans) else ""})'
                     f' · nút Dừng: {"có" if stop else "không"}{f" ({stop_sel})" if DEBUG and stop else ""} · thanh nút dưới câu trả lời: {"có" if bar else "chưa"}'
                     f' · chữ đứng yên {int(idle) if has else "-"}s · API: ' + (('lỗi ' + api['err']) if api and api.get('err') else (f'{api.get("status") or "?"} ({len(api_txt)} ký tự)' if api else 'chưa có mã cuộc trò chuyện'))
                     + (f' · đọc theo: {sel_used if code or (text and n > n0) else ("khối mã" if pcode else "JSON trong trang" if djs else "API" if api_txt else "-")}' if DEBUG else ''))
            cmd = command()
            if cmd == 'abort': raise Fail('abort', 'Bạn đã huỷ bước ChatGPT.')
            if cmd == 'dump': await dump(page, 'tay')
            if cmd == 'take':
                if has or bar: why = 'bạn bấm "Lấy câu trả lời hiện có"'; break
                step('⚠️ Chưa có câu trả lời nào để lấy — tiếp tục chờ.')
            try:
                c = page.get_by_role('button', name=CONTINUE)
                if not stop and await c.count() and await c.first.is_visible(): step('ChatGPT dừng giữa chừng — bấm "Tiếp tục tạo"…'); await c.first.click(); t_change = now; continue
            except Exception: pass
            if bar and (has or el > 20) and idle >= 3:                               # tín hiệu chắc nhất — không cần biết nút Dừng
                if stop: why = 'thanh nút dưới câu trả lời đã hiện (dù vẫn thấy nút Dừng)'
                break
            if not has:
                try:
                    body = await page.locator('main').inner_text(timeout=2000)
                    if LIMIT.search(body[-1500:]) and el > 20 and not stop: raise Fail('limit', 'ChatGPT báo lỗi hoặc hết lượt dùng: ' + LIMIT.search(body[-1500:])[0])
                except Fail: raise
                except Exception: pass
                if el > NOANS:
                    raise Fail('stall', f'Sau {NOANS // 60} phút không đọc được câu trả lời của ChatGPT (có thể giao diện đã đổi) — đã lưu ảnh + HTML để gỡ rối.')
                continue
            if len(ans) - shown > 3000: shown = len(ans); step(f'ChatGPT đang viết… {len(ans):,} ký tự'.replace(',', '.'))
            if stop: stable = 0
            else:
                stable += 1
                if stable >= 3: break                                               # hết nút Dừng + đứng yên ~6 giây
            if json_done(ans) and idle >= 8: why = 'khối JSON đã đủ và đứng yên' + (' (nút Dừng vẫn hiện)' if stop else ''); break
            if idle >= STALL: why = f'chữ đứng yên {STALL // 60} phút'; break
            if el > timeout: why = f'quá {timeout // 60} phút'; break
        if why: step(f'⚠️ Lấy câu trả lời hiện có vì {why}.')
        n, text, code, _ = await last_answer(page)
        if final is None:
            api = await api_answer(page); api_txt = api.get('text', '') if api and not api.get('err') else ''
            final = code or await page_code(page) or await dom_json(page) or api_txt or (text if n > n0 else '')
        ans = final
        if not json_done(ans):   # khối mã kiểu mới (trình soạn mã) có thể không lộ hết chữ → bấm nút Sao chép của câu trả lời
            got = await copy_answer(page)
            if got and len(got) > len(ans) * 0.8: step(f'🔎 Lấy câu trả lời bằng nút Sao chép ({len(got):,} ký tự).'.replace(',', '.')); ans = got
        if not ans.strip(): raise Fail('read', 'ChatGPT đã viết xong nhưng phần mềm không đọc được câu trả lời (giao diện đổi?) — đã lưu ảnh + HTML để gỡ rối.')
        if LIMIT.search(text[:300]) and '{' not in ans: raise Fail('limit', 'ChatGPT báo: ' + text[:200])
        open(out, 'w', encoding='utf-8').write(ans)
        res.update(ok=True, stage='done', msg=f'ChatGPT trả lời {len(ans)} ký tự' + (f' (lấy sớm: {why})' if why else ''), chars=len(ans), url=page.url)
        step(f'✅ ChatGPT viết xong ({len(ans):,} ký tự).'.replace(',', '.'))
        await snap(page); await asyncio.sleep(1)
    except Fail as ex:
        if page and ex.stage not in ('login',): res['shot'] = await dump(page, ex.stage)
        raise
    except Exception:
        if page: res['shot'] = await dump(page, 'loi')
        raise
    finally:
        try: await ctx.close()
        except Exception: pass

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['login', 'check', 'ask'])
    ap.add_argument('--prompt-file'); ap.add_argument('--out'); ap.add_argument('--result', required=True)
    ap.add_argument('--show', action='store_true'); ap.add_argument('--timeout', type=int, default=600); ap.add_argument('--debug', action='store_true')
    a = ap.parse_args()
    global DEBUG; DEBUG = a.debug
    res = {'ok': False, 'stage': 'before', 'msg': ''}
    from playwright.async_api import async_playwright
    async def run():
        async with async_playwright() as p:
            if a.cmd == 'login': await do_login(p, res)
            elif a.cmd == 'check': await do_check(p, res, a.show)
            else: await do_ask(p, res, open(a.prompt_file, encoding='utf-8').read(), a.out, a.show, a.timeout)
    try: asyncio.run(run())
    except Fail as ex: res.update(ok=False, stage=ex.stage, msg=str(ex)); print('❌ ' + str(ex), flush=True)
    except Exception as ex: res.update(ok=False, msg=f'Lỗi: {str(ex).splitlines()[0][:300]}'); print('❌ ' + res['msg'], flush=True)
    json.dump(res, open(a.result, 'w', encoding='utf-8'), ensure_ascii=False)

if __name__ == '__main__': main()
