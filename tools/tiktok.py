"""Đăng video lên TikTok bằng Chrome trên máy (TikTok Studio, giống hệt bạn tự bấm).

tools/gss.py gọi file này trong tiến trình riêng; người dùng không cần chạy tay.

    python tools/tiktok.py login  --result r.json          # mở Chrome để đăng nhập TikTok (1 lần)
    python tools/tiktok.py check  --result r.json          # đã đăng nhập chưa, tài khoản nào
    python tools/tiktok.py post   --video out/X.mp4 --caption-file c.txt --result r.json [--dry] [--show] [--shot anh.png]

Vì sao dùng một hồ sơ Chrome RIÊNG (.runtime/tiktok-chrome) mà không dùng thẳng hồ sơ Chrome bạn đang mở:
  - Chrome khoá hồ sơ đang mở, phần mềm khác không dùng chung được;
  - từ Chrome 136, Google chặn điều khiển tự động trên hồ sơ mặc định (để chống mã độc lấy cookie).
Nên lần đầu bấm "🔑 Đăng nhập TikTok": một cửa sổ Chrome mở ra, bạn đăng nhập (quét QR bằng app TikTok là nhanh nhất)
— hồ sơ này nhớ đăng nhập cho các lần đăng sau, Chrome thường của bạn không bị ảnh hưởng.

Kết quả ghi vào --result (JSON): {ok, stage, msg, user?, shot?}
  stage = 'login'  → chưa đăng nhập / phiên hết hạn (chưa đăng gì)
          'before' → lỗi trước khi bấm Đăng (an toàn để thử lại)
          'after'  → đã bấm Đăng nhưng không thấy xác nhận (KHÔNG tự thử lại, kẻo đăng trùng)
          'done'   → đăng xong;  'dry' → chạy thử: điền xong nhưng không bấm Đăng
Biến môi trường để thử nghiệm: TT_UPLOAD_URL, TT_LOGIN_URL, TT_PROFILE, TT_CHANNEL (chrome|msedge|chromium).
"""
import os, sys, json, re, time, asyncio, argparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILE = os.environ.get('TT_PROFILE') or os.path.join(ROOT, '.runtime', 'tiktok-chrome')
UPLOAD_URL = os.environ.get('TT_UPLOAD_URL') or 'https://www.tiktok.com/tiktokstudio/upload?from=webapp&lang=vi-VN'
LOGIN_URL = os.environ.get('TT_LOGIN_URL') or 'https://www.tiktok.com/login'
ACCOUNT_URL = 'https://www.tiktok.com/passport/web/account/info/'
MOD = 'Meta' if sys.platform == 'darwin' else 'Control'

try: sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception: pass

def step(msg): print('» ' + msg, flush=True)          # gss.py hiện dòng "» …" lên trang làm tiến độ

class Fail(Exception):
    def __init__(self, stage, msg): super().__init__(msg); self.stage = stage

# ---------------------------------------------------------------- mở Chrome
async def open_ctx(p, headless=False, show=True, profile=None, busy='Cửa sổ Chrome đăng TikTok đang mở (cửa sổ đăng nhập?). Đóng nó rồi thử lại.'):
    profile = profile or PROFILE
    args = ['--disable-blink-features=AutomationControlled', '--no-first-run', '--no-default-browser-check',
            # cửa sổ nằm ngoài màn hình / bị che vẫn chạy đủ tốc độ (Chrome mặc định làm chậm tab bị che)
            '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
            '--disable-features=CalculateNativeWinOcclusion']
    if not headless: args += ['--window-size=1280,900'] + ([] if show else ['--window-position=-2400,-2400'])
    kw = dict(user_data_dir=profile, headless=headless, args=args, ignore_default_args=['--enable-automation'],
              locale='vi-VN', accept_downloads=False)
    if headless: kw['viewport'] = {'width': 1280, 'height': 900}
    else: kw['no_viewport'] = True
    os.makedirs(profile, exist_ok=True)
    want = os.environ.get('TT_CHANNEL')
    order = [want] if want else ['chrome', 'msedge', 'chromium']
    errs = []
    for ch in order:
        try:
            if ch == 'chromium':
                exe = os.environ.get('CHROME_PATH')
                return await p.chromium.launch_persistent_context(**kw, **({'executable_path': exe} if exe else {}))
            return await p.chromium.launch_persistent_context(channel=ch, **kw)
        except Exception as ex:
            m = str(ex)
            if re.search(r'ProcessSingleton|already in use|SingletonLock|profile.*in use', m, re.I):
                raise Fail('before', busy)
            errs.append(f'{ch}: {m.splitlines()[0][:120]}')
    raise Fail('before', 'Không mở được Chrome/Edge: ' + ' | '.join(errs))

async def session_ok(ctx):
    for c in await ctx.cookies(['https://www.tiktok.com']):
        if c['name'] in ('sessionid', 'sessionid_ss') and c.get('value'): return True
    return False

async def account(ctx):
    """Tên tài khoản đang đăng nhập (None nếu không hỏi được)."""
    try:
        r = await ctx.request.get(ACCOUNT_URL, timeout=15000)
        d = (await r.json()).get('data') or {}
        return d.get('username') or d.get('screen_name')
    except Exception: return None

# ---------------------------------------------------------------- đăng nhập / kiểm tra
async def do_login(p, res):
    ctx = await open_ctx(p, headless=False, show=True)
    page = ctx.pages[0] if ctx.pages else await ctx.new_page()
    if await session_ok(ctx):
        step('Hồ sơ Chrome này đã đăng nhập TikTok sẵn.')
    else:
        await page.goto(LOGIN_URL, wait_until='domcontentloaded', timeout=90000)
        step('Đăng nhập TikTok trong cửa sổ Chrome vừa mở (quét QR bằng app TikTok là nhanh nhất). Đợi tối đa 15 phút…')
        t0 = time.time()
        while time.time() - t0 < 900:
            if await session_ok(ctx): break
            if not ctx.pages: raise Fail('login', 'Cửa sổ đăng nhập đã đóng trước khi đăng nhập xong.')
            await asyncio.sleep(2)
        else: raise Fail('login', 'Quá 15 phút chưa đăng nhập xong.')
        await asyncio.sleep(3)   # để TikTok ghi xong cookie
    res['user'] = await account(ctx)
    step('✅ Đã đăng nhập' + (f' @{res["user"]}' if res['user'] else '') + '. Cửa sổ sẽ tự đóng.')
    try:
        await page.goto(UPLOAD_URL, wait_until='domcontentloaded', timeout=60000); await asyncio.sleep(4)
    except Exception: pass
    await ctx.close()
    res.update(ok=True, stage='done', msg='Đã đăng nhập TikTok' + (f' @{res["user"]}' if res['user'] else ''))

async def do_check(p, res):
    ctx = await open_ctx(p, headless=True)
    ok = await session_ok(ctx)
    res['user'] = await account(ctx) if ok else None
    await ctx.close()
    res.update(ok=ok, stage='done' if ok else 'login', msg=('Đã đăng nhập' + (f' @{res["user"]}' if res['user'] else '')) if ok else 'Chưa đăng nhập TikTok')

# ---------------------------------------------------------------- đăng video
POST_BTN = 'button[data-e2e="post_video_button"]'
POST_NAME = re.compile(r'^\s*(Post|Đăng|Đăng video|Publish)\s*$', re.I)
CONFIRM_NAME = re.compile(r'^\s*(Post now|Đăng ngay|Vẫn đăng|Continue|Tiếp tục)\s*$', re.I)
DISMISS_NAME = re.compile(r'^\s*(Got it|Đã hiểu|OK|Turn on|Bật)\s*$', re.I)
SUCCESS_TEXT = re.compile(r'(video (của bạn )?đã được (đăng|tải lên)|your video (has been|is being) (uploaded|posted)|đã đăng|manage your posts|quản lý bài đăng)', re.I)

async def upload_frame(page, timeout=60):
    """Trang (hoặc iframe cũ) có ô chọn file video."""
    t0 = time.time()
    while time.time() - t0 < timeout:
        for fr in page.frames:
            try:
                if await fr.locator('input[type=file]').count(): return fr
            except Exception: pass
        if re.search(r'/login', page.url): raise Fail('login', 'TikTok đòi đăng nhập lại — bấm 🔑 Đăng nhập TikTok.')
        await asyncio.sleep(1)
    raise Fail('before', 'Không thấy ô tải video trên TikTok Studio (trang đổi giao diện hoặc mạng chậm).')

async def dismiss(fr):
    """Đóng các thông báo hướng dẫn / hộp "bật kiểm tra nội dung" nếu có (không đụng nút Huỷ/Bỏ)."""
    try:
        for dlg in await fr.locator('[role=dialog], .TUXModal, [class*="modal" i], [class*="joyride" i]').all():
            if not await dlg.is_visible(): continue
            b = dlg.get_by_role('button', name=DISMISS_NAME)
            if await b.count() and await b.first.is_visible(): await b.first.click(timeout=3000); await asyncio.sleep(.5)
    except Exception: pass

async def post_button(fr):
    b = fr.locator(POST_BTN)
    if await b.count(): return b.first
    b = fr.get_by_role('button', name=POST_NAME)
    if await b.count(): return b.last
    return None

async def enabled(b):
    try:
        if not await b.is_visible() or not await b.is_enabled(): return False
        for a in ('aria-disabled', 'data-disabled'):
            if (await b.get_attribute(a) or '').lower() == 'true': return False
        return True
    except Exception: return False

async def uploading(fr):
    """Còn thanh tiến độ tải lên chưa xong?"""
    try:
        for bar in await fr.locator('[role=progressbar]').all():
            if not await bar.is_visible(): continue
            v = await bar.get_attribute('aria-valuenow')
            if v is None or float(v) < 100: return True
    except Exception: pass
    return False

TO_END = '''e => { e.focus(); const r = document.createRange(); r.selectNodeContents(e); r.collapse(false);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r); const t = e.innerText.replace(/\\n$/, ''); return t.slice(-1); }'''

async def write_caption(page, fr, caption):
    ed = fr.locator('div[contenteditable="true"]').first
    await ed.wait_for(state='visible', timeout=180000)
    await ed.click(); await asyncio.sleep(.3)
    await page.keyboard.press(f'{MOD}+A'); await page.keyboard.press('Backspace'); await asyncio.sleep(.3)
    kb = page.keyboard
    lines = caption.strip().split('\n')
    for li, line in enumerate(lines):
        if li: await kb.press('Enter')
        picked = False                                       # vừa chọn gợi ý hashtag → TikTok đã tự thêm dấu cách
        for tok in re.split(r'(\s+)', line):
            if not tok: continue
            if tok.isspace():
                if not picked: await kb.insert_text(' ')
                picked = False; continue
            picked = False
            if re.fullmatch(r'#[^\s#]+', tok):
                await kb.type(tok, delay=60)                 # gõ từng chữ để TikTok hiện gợi ý hashtag
                await asyncio.sleep(1.5)
                pick = fr.get_by_text(re.compile('^' + re.escape(tok) + r'$', re.I))
                done = False
                try:
                    for i in range(await pick.count()):
                        it = pick.nth(i)
                        if await it.is_visible() and not await it.evaluate('e => !!e.closest("[contenteditable=true]")'):
                            await it.click(timeout=2000); done = True; break
                except Exception: pass
                if done:                                     # chọn gợi ý có thể làm ô chú thích mất focus → đưa con trỏ về cuối
                    await asyncio.sleep(.4)
                    tail = await ed.evaluate(TO_END)
                    picked = bool(tail) and tail.isspace()
                else: await kb.press('Escape')               # đóng ô gợi ý, giữ nguyên chữ đã gõ
            else:
                await kb.insert_text(tok)
    await asyncio.sleep(.5)
    got = (await ed.inner_text()).strip()
    need = re.findall(r'\w+', caption.split('#')[0], re.U)[:3] + re.findall(r'#[^\s#]+', caption)
    miss = [w for w in need if w.lower() not in got.lower()]
    if miss: raise Fail('before', f'Chú thích điền thiếu {", ".join(miss[:4])} (ô chú thích đang có: "{got[:100]}")')

async def do_post(p, res, video, caption, dry=False, show=False, shot=None):
    video = os.path.abspath(video)
    if not os.path.isfile(video): raise Fail('before', f'Không thấy file video: {video}')
    ctx = await open_ctx(p, headless=False, show=show)
    page = ctx.pages[0] if ctx.pages else await ctx.new_page()
    try:
        if not await session_ok(ctx): raise Fail('login', 'Chưa đăng nhập TikTok — bấm 🔑 Đăng nhập TikTok trên trang.')
        step('Mở TikTok Studio…')
        await page.goto(UPLOAD_URL, wait_until='domcontentloaded', timeout=90000)
        fr = await upload_frame(page)
        await dismiss(fr)
        step(f'Tải video lên: {os.path.basename(video)} ({os.path.getsize(video) >> 20} MB)…')
        await fr.locator('input[type=file]').first.set_input_files(video)
        step('Điền chú thích + hashtag…')
        await asyncio.sleep(3); await dismiss(fr)
        await write_caption(page, fr, caption)
        step('Đợi TikTok tải xong video…')
        t0 = time.time(); b = None
        while time.time() - t0 < 900:
            await dismiss(fr)
            b = await post_button(fr)
            if b and await enabled(b) and not await uploading(fr): break
            await asyncio.sleep(2)
        else: raise Fail('before', 'Quá 15 phút TikTok chưa tải xong video (mạng chậm?).')
        await asyncio.sleep(2)
        if dry:
            res.update(ok=True, stage='dry', msg='Chạy thử xong: đã tải video + điền chú thích, KHÔNG bấm Đăng. Xem ảnh chụp.')
            step('🧪 ' + res['msg']); return
        step('Bấm Đăng…')
        await b.scroll_into_view_if_needed(); await b.click(timeout=10000)
        res['stage'] = 'after'
        t0 = time.time()
        while time.time() - t0 < 240:
            c = page.get_by_role('button', name=CONFIRM_NAME)
            try:
                if await c.count() and await c.first.is_visible(): step('Xác nhận "Đăng ngay"…'); await c.first.click(timeout=5000)
            except Exception: pass
            if re.search(r'/tiktokstudio/content|/manage', page.url): break
            try:
                if await page.get_by_text(SUCCESS_TEXT).first.is_visible(): break
            except Exception: pass
            await asyncio.sleep(2)
        else: raise Fail('after', 'Đã bấm Đăng nhưng không thấy TikTok xác nhận — mở TikTok kiểm tra video đã lên chưa.')
        await asyncio.sleep(3)
        res.update(ok=True, stage='done', msg='Đã đăng lên TikTok'); step('✅ Đã đăng lên TikTok.')
    finally:
        if shot:
            try: os.makedirs(os.path.dirname(shot), exist_ok=True); await page.screenshot(path=shot); res['shot'] = shot
            except Exception: pass
        await ctx.close()

# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['login', 'check', 'post'])
    ap.add_argument('--video'); ap.add_argument('--caption-file'); ap.add_argument('--result', required=True)
    ap.add_argument('--dry', action='store_true'); ap.add_argument('--show', action='store_true'); ap.add_argument('--shot')
    a = ap.parse_args()
    res = {'ok': False, 'stage': 'before', 'msg': ''}
    from playwright.async_api import async_playwright
    async def run():
        async with async_playwright() as p:
            if a.cmd == 'login': await do_login(p, res)
            elif a.cmd == 'check': await do_check(p, res)
            else:
                cap = open(a.caption_file, encoding='utf-8').read() if a.caption_file else ''
                await do_post(p, res, a.video, cap, a.dry, a.show, a.shot)
    try: asyncio.run(run())
    except Fail as ex: res.update(ok=False, stage=ex.stage if res['stage'] != 'after' else 'after', msg=str(ex)); print('❌ ' + str(ex), flush=True)
    except Exception as ex:
        res.update(ok=False, msg=f'Lỗi: {str(ex).splitlines()[0][:300]}'); print('❌ ' + res['msg'], flush=True)
    json.dump(res, open(a.result, 'w', encoding='utf-8'), ensure_ascii=False)

if __name__ == '__main__': main()
