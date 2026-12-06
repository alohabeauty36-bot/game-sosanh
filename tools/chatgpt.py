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
    'composer': ['#prompt-textarea', 'div[contenteditable="true"][id*="prompt"]', 'div.ProseMirror[contenteditable="true"]', 'textarea'],
    'send': ['[data-testid="send-button"]', '#composer-submit-button', 'button[aria-label*="Send" i]', 'button[aria-label*="Gửi" i]'],
    'stop': ['[data-testid="stop-button"]', 'button[aria-label*="Stop" i]', 'button[aria-label*="Dừng" i]'],
    'assistant': ['[data-message-author-role="assistant"]'],
    'login': ['[data-testid="login-button"]', 'button:has-text("Log in")', 'button:has-text("Đăng nhập")'],
    'profile': ['[data-testid="accounts-profile-button"]', '[data-testid="profile-button"]', 'nav [aria-label*="profile" i]'],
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
async def last_answer(page):
    msgs = None
    for s in SEL['assistant']:
        loc = page.locator(s)
        if await loc.count(): msgs = loc; break
    if not msgs: return 0, '', ''
    n = await msgs.count(); m = msgs.nth(n - 1)
    text = (await m.inner_text()).strip()
    codes = [((await c.text_content()) or '').strip() for c in await m.locator('pre code, pre').all()]
    code = max([c for c in codes if '{' in c] or [''], key=len)
    return n, text, code

async def do_ask(p, res, prompt, out, show, timeout):
    ctx = await open_ctx(p, headless=HEADLESS, show=show, profile=PROFILE, busy=BUSY)
    try:
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        step('Mở ChatGPT (chat mới)…')
        await page.goto(CHAT_URL, wait_until='domcontentloaded', timeout=90000)
        if await wait_ready(page) != 'in': raise Fail('login', 'Chưa đăng nhập ChatGPT (hoặc phiên đã hết hạn) — bấm 🔑 Đăng nhập ChatGPT ở thẻ 🤖 Agent.')
        box = None
        for _ in range(30):
            box = await first(page, 'composer')
            if box: break
            await asyncio.sleep(1)
        if not box: raise Fail('before', 'Không thấy ô nhập tin nhắn của ChatGPT (giao diện có thể đã đổi).')
        n0, _, _ = await last_answer(page)
        step(f'Dán prompt ({len(prompt):,} ký tự)…'.replace(',', '.'))
        await box.click()
        await page.keyboard.insert_text(prompt)
        await asyncio.sleep(1.5)
        sent = False; t0 = time.time()
        while time.time() - t0 < 90:          # nút Gửi bật sau khi ChatGPT nhận xong (prompt dài có thể thành tệp đính kèm)
            b = await first(page, 'send')
            if b and await b.is_enabled(): await b.click(); sent = True; break
            await asyncio.sleep(1)
        if not sent: await box.press('Enter')
        step('Đã gửi — chờ ChatGPT viết…')
        t0 = time.time(); last, stable, shown = '', 0, 0
        while time.time() - t0 < timeout:
            await asyncio.sleep(2)
            n, text, code = await last_answer(page)
            stop = await first(page, 'stop')
            try:
                c = page.get_by_role('button', name=CONTINUE)
                if not stop and await c.count() and await c.first.is_visible(): step('ChatGPT dừng giữa chừng — bấm "Tiếp tục tạo"…'); await c.first.click(); stable = 0; continue
            except Exception: pass
            if n <= n0 or not text:
                try:
                    body = await page.locator('main').inner_text(timeout=2000)
                    if LIMIT.search(body[-1500:]) and time.time() - t0 > 20 and not stop: raise Fail('limit', 'ChatGPT báo lỗi hoặc hết lượt dùng: ' + LIMIT.search(body[-1500:])[0])
                except Fail: raise
                except Exception: pass
                continue
            if len(text) - shown > 3000: shown = len(text); step(f'ChatGPT đang viết… {len(text):,} ký tự'.replace(',', '.'))
            if stop or text != last: last, stable = text, 0; continue
            stable += 1
            if stable >= 3: break          # không đổi ~6 giây và không còn nút Dừng → viết xong
        else: raise Fail('limit', f'ChatGPT viết quá {timeout // 60} phút chưa xong.')
        n, text, code = await last_answer(page)
        ans = code or text
        if LIMIT.search(text[:300]) and '{' not in ans: raise Fail('limit', 'ChatGPT báo: ' + text[:200])
        open(out, 'w', encoding='utf-8').write(ans)
        res.update(ok=True, stage='done', msg=f'ChatGPT trả lời {len(ans)} ký tự', chars=len(ans), url=page.url)
        step(f'✅ ChatGPT viết xong ({len(ans):,} ký tự).'.replace(',', '.'))
        await asyncio.sleep(1)
    finally: await ctx.close()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['login', 'check', 'ask'])
    ap.add_argument('--prompt-file'); ap.add_argument('--out'); ap.add_argument('--result', required=True)
    ap.add_argument('--show', action='store_true'); ap.add_argument('--timeout', type=int, default=900)
    a = ap.parse_args()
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
