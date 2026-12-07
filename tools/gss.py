#!/usr/bin/env python3
"""Game So Sánh — trình chạy 1 chạm. Mọi thao tác làm trên TRÌNH DUYỆT.

Bấm đúp CHAY_GAME.bat (Windows) / CHAY_GAME.command (Mac) → file này:
  1. tạo môi trường Python riêng (.venv) nếu chưa có;
  2. mở máy chủ nội bộ http://localhost:8123 và mở trình duyệt vào trang khởi động;
  3. kiểm tra/cài Node.js, ffmpeg, trình duyệt quay video, giọng đọc tạm, build game — tiến độ hiện trên trang;
  4. chuyển sang trang xưởng phim. Từ đó mọi việc (viết kịch bản, chọn giọng, xuất MP4, hàng loạt, thử hook,
     ghép bản YouTube, mở thư mục video, cập nhật, cài lại, tắt phần mềm) đều bấm trên trang (xem /api/... ở dưới).

Từ lần thứ 2 trên Windows, phần mềm chạy ngầm (không hiện cửa sổ đen); nhật ký ở .runtime/nhat-ky.txt và
xem được trên trang /web/nhat-ky.html (🖥 Máy của bạn → 📜 Xem nhật ký). Tự tắt sau 20 phút không mở trang (nếu không có video đang xuất
và không bật 📤 tự động đăng TikTok — khi bật, phần mềm chạy ngầm chờ tới giờ vàng rồi đăng video đầu hàng chờ, xem tools/lich_dang.py).
🤖 Agent (tools/agent.py): mỗi ngày tự tìm ý tưởng mới bằng Claude, viết kịch bản, đưa vào hàng đợi xuất video → hàng chờ đăng TikTok.

Lệnh cho người rành máy tính (không bắt buộc):
    python tools/gss.py              # = app: như trên
    python tools/gss.py hien         # như trên nhưng giữ cửa sổ dòng lệnh (xem log trực tiếp)
    python tools/gss.py setup        # chỉ kiểm tra/cài đặt
    python tools/gss.py make <id> ["Ten video.mp4"]          # xuất video từ stories/<id>.json (giọng tạm)
    python tools/gss.py vieneu <id> ["Giọng"] ["Ten.mp4"]   # xuất video giọng VieNeu-TTS
    python tools/gss.py ab <id>      # thử nhiều hook

Mọi thứ cài thêm nằm gọn trong .runtime/ và .venv/ của thư mục phần mềm (không cần quyền admin,
không đụng tới cài đặt của máy). Xoá 2 thư mục đó là gỡ sạch.
"""
import os, sys, subprocess, shutil, json, platform, zipfile, tarfile, urllib.request, urllib.parse, hashlib, threading, time, webbrowser, glob, re, tempfile, socket, importlib.util, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RT = os.path.join(ROOT, '.runtime')
VENV = os.path.join(ROOT, '.venv')
IS_WIN, IS_MAC = os.name == 'nt', sys.platform == 'darwin'
ARCH = platform.machine().lower()
VBIN = os.path.join(VENV, 'Scripts' if IS_WIN else 'bin')
VPY = os.path.join(VBIN, 'python.exe' if IS_WIN else 'python')
SETTINGS = os.path.join(RT, 'settings.json')
LOG = os.path.join(RT, 'nhat-ky.txt')
REPO_ZIP = 'https://github.com/alohabeauty36-bot/game-sosanh/archive/refs/heads/main.zip'
NODE_VER = '22.12.0'
MODEL_URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-vi_VN-vais1000-medium.tar.bz2'
MODEL_DIR = os.path.join(ROOT, 'models', 'vits-piper-vi_VN-vais1000-medium')
NO_WINDOW = 0x08000000 if IS_WIN else 0          # subprocess không bật cửa sổ đen trên Windows

# Chạy bằng pythonw (không có cửa sổ) → stdout là None; GSS_HIDDEN=1 khi được khởi động lại ngầm.
HIDDEN = sys.stdout is None or os.environ.get('GSS_HIDDEN') == '1'
if sys.stdout is None: sys.stdout = open(os.devnull, 'w', encoding='utf-8')
if sys.stderr is None: sys.stderr = sys.stdout
try: sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception: pass

# ---------------------------------------------------------------- helpers
LOG_LOCK = threading.Lock()
TAIL = collections.deque(maxlen=3000)         # (số thứ tự, 'HH:MM:SS dòng') — trang web đọc qua /api/log?since=…
LOG_SEQ = [0]
LAST_SAY = [time.time()]                      # lúc ghi dòng nhật ký gần nhất (🧪 Chạy thử dùng để báo "im lặng bao lâu")
def say(msg=''):
    msg = str(msg); LAST_SAY[0] = time.time()
    try: print(msg, flush=True)
    except Exception: pass
    with LOG_LOCK:
        day, clock = time.strftime('%Y-%m-%d '), time.strftime('%H:%M:%S ')
        lines = msg.splitlines() or ['']
        for line in lines: LOG_SEQ[0] += 1; TAIL.append((LOG_SEQ[0], clock + line))
        try:
            os.makedirs(RT, exist_ok=True)
            with open(LOG, 'a', encoding='utf-8') as f: f.write(''.join(day + clock + line + '\n' for line in lines))
        except Exception: pass

def log_since(since=None, limit=300):
    """Dòng nhật ký mới hơn số thứ tự `since` (không có → `limit` dòng cuối). gap=True khi đã trôi mất dòng."""
    with LOG_LOCK: items = list(TAIL)
    first = items[0][0] if items else LOG_SEQ[0] + 1
    if since is None: pick = items[-limit:]
    else: pick = [x for x in items if x[0] > since][-limit:]
    gap = since is not None and since < first - 1 and since < LOG_SEQ[0]
    return {'lines': [t for _, t in pick], 'seq': LOG_SEQ[0], 'gap': gap, 'boot': BOOT}

def log_file_text(old=False, max_bytes=3_000_000):
    """Nội dung file nhật ký (kèm bản cũ .cu nếu old=True), tối đa max_bytes cuối."""
    data = b''
    for p in ([LOG + '.cu'] if old else []) + [LOG]:
        try: data += open(p, 'rb').read()
        except OSError: pass
    if len(data) > max_bytes: data = data[-max_bytes:]; data = data[data.find(b'\n') + 1:]
    return data.decode('utf-8', 'replace')
def ok(msg): say(f'  ✅ {msg}')
def work(msg): say(f'  ⏳ {msg}'); setup_msg(msg)
def bad(msg): say(f'  ❌ {msg}')

def rotate_log():
    try:
        if os.path.getsize(LOG) > 2_000_000: os.replace(LOG, LOG + '.cu')
    except Exception: pass

def load_settings():
    try: return json.load(open(SETTINGS, encoding='utf-8'))
    except Exception: return {}
SETTINGS_LOCK = threading.Lock()
def save_settings(s):
    with SETTINGS_LOCK:
        os.makedirs(RT, exist_ok=True); json.dump(s, open(SETTINGS, 'w', encoding='utf-8'), indent=1)

def env():
    e = dict(os.environ)
    extra = [VBIN, os.path.join(RT, 'node') if IS_WIN else os.path.join(RT, 'node', 'bin'), os.path.join(RT, 'ffmpeg', 'bin')]
    e['PATH'] = os.pathsep.join([p for p in extra if os.path.isdir(p)] + [e.get('PATH', '')])
    e['PYTHONUTF8'] = '1'; e['PYTHONIOENCODING'] = 'utf-8'; e.pop('GSS_HIDDEN', None)
    s = load_settings()
    for k in ('CHROME_PATH', 'GSS_CHANNEL', 'GSS_GPU', 'GSS_PORT'):
        if s.get(k): e[k] = str(s[k])
    if PORT: e['GSS_PORT'] = str(PORT)
    if 'GSS_GPU' not in e: e['GSS_GPU'] = '1' if (IS_WIN or IS_MAC or os.environ.get('DISPLAY')) else '0'
    return e

def run(cmd, check=True, quiet=False, cwd=ROOT, **kw):
    """Chạy lệnh. Đầu ra được chép vào nhật ký (và cửa sổ nếu có); lỗi kèm dòng cuối để hiện trên trang."""
    kw.setdefault('creationflags', NO_WINDOW)
    if quiet: kw.setdefault('stdout', subprocess.DEVNULL); kw.setdefault('stderr', subprocess.DEVNULL)
    if 'stdout' in kw or kw.get('capture_output'):
        r = subprocess.run(cmd, cwd=cwd, env=env(), shell=False, **kw)
        if check and r.returncode != 0: raise RuntimeError(f'Lệnh lỗi ({r.returncode}): {" ".join(map(str, cmd))[:200]}')
        return r
    p = subprocess.Popen(cmd, cwd=cwd, env=env(), shell=False, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                         text=True, encoding='utf-8', errors='replace', **kw)
    if CUR.get('thread') == threading.current_thread().name: CUR['proc'] = p     # để nút ⛔ Huỷ bước dừng được việc đang xuất
    last = collections.deque(maxlen=6)
    for line in p.stdout:
        line = line.rstrip()
        if line: say('     ' + line); last.append(line)
    p.wait()
    r = subprocess.CompletedProcess(cmd, p.returncode)
    if check and r.returncode != 0:
        hint = (' — ' + last[-1][:220]) if last else ''
        raise RuntimeError(f'Bước "{os.path.basename(str(cmd[1] if len(cmd) > 1 else cmd[0]))}" bị lỗi (mã {r.returncode}){hint}')
    return r

def out(cmd):
    try: return subprocess.run(cmd, cwd=ROOT, env=env(), capture_output=True, text=True, timeout=60, creationflags=NO_WINDOW).stdout.strip()
    except Exception: return ''

def tool(name):
    """Full path of an executable, looking in .runtime and .venv first."""
    return shutil.which(name, path=env()['PATH'])

def download(url, dest, label):
    work(f'Đang tải {label}…')
    tmp = dest + '.part'
    req = urllib.request.Request(url, headers={'User-Agent': 'game-sosanh-setup'})
    with urllib.request.urlopen(req, timeout=60) as r, open(tmp, 'wb') as f:
        total = int(r.headers.get('Content-Length') or 0); got = 0; last = 0
        while True:
            b = r.read(1 << 16)
            if not b: break
            f.write(b); got += len(b)
            if total and time.time() - last > 1:
                last = time.time(); setup_msg(f'Đang tải {label}… {got * 100 // total}% ({got >> 20}/{total >> 20} MB)')
                if not HIDDEN: print(f'\r     {got * 100 // total}% ({got >> 20}/{total >> 20} MB)   ', end='', flush=True)
    if not HIDDEN: print('\r' + ' ' * 40 + '\r', end='')
    os.replace(tmp, dest)

def extract(archive, dest):
    os.makedirs(dest, exist_ok=True)
    if archive.endswith('.zip'):
        with zipfile.ZipFile(archive) as z: z.extractall(dest)
    else:
        with tarfile.open(archive) as t:
            try: t.extractall(dest, filter='tar')
            except TypeError: t.extractall(dest)

def flatten_into(src_parent, target):
    """Move the single top folder inside src_parent to target."""
    inner = [os.path.join(src_parent, d) for d in os.listdir(src_parent)]
    top = inner[0] if len(inner) == 1 and os.path.isdir(inner[0]) else src_parent
    if os.path.exists(target): shutil.rmtree(target)
    shutil.move(top, target)

def file_hash(*paths):
    h = hashlib.sha1()
    for p in paths:
        if os.path.exists(p): h.update(open(p, 'rb').read())
    return h.hexdigest()[:16]

def strip_accents(s):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFD', s.replace('đ', 'd').replace('Đ', 'D')) if unicodedata.category(c) != 'Mn')

def safe_name(s): return re.sub(r'\s+', ' ', re.sub(r'[^\w \-.()]', ' ', s, flags=re.UNICODE)).strip()[:80] or 'video'

def open_path(p):
    try:
        if IS_WIN: os.startfile(p)
        elif IS_MAC: subprocess.run(['open', p])
        else: subprocess.run(['xdg-open', p], stderr=subprocess.DEVNULL)
    except Exception: say(p)

# ---------------------------------------------------------------- giọng VieNeu (dùng chung với trang web)
def load_voices():
    try: return json.load(open(os.path.join(ROOT, 'vieneu', 'giong.json'), encoding='utf-8'))
    except Exception: return [{'name': 'Thiện Minh', 'gender': 'nam', 'region': 'Bắc', 'style': 'kể chuyện', 'featured': True}]
VOICES = load_voices()                       # 25 giọng VieNeu-TTS v3 Turbo
VOICE_NAMES = [v['name'] for v in VOICES]
def default_voice(): v = load_settings().get('voice'); return v if v in VOICE_NAMES else 'Thiện Minh'
def remember_voice(v): s = load_settings(); s['voice'] = v; save_settings(s)

PORT = None

# ---------------------------------------------------------------- stage 0: own Python environment
def ensure_venv():
    if os.path.abspath(sys.prefix) == os.path.abspath(VENV): return
    if sys.version_info < (3, 10): bad('Cần Python 3.10 trở lên.'); sys.exit(1)
    if not os.path.exists(VPY):
        work('Tạo môi trường Python riêng (.venv)…')
        r = subprocess.run([sys.executable, '-m', 'venv', VENV], creationflags=NO_WINDOW)
        if r.returncode != 0 or not os.path.exists(VPY):
            bad('Không tạo được môi trường Python. Trên Ubuntu/Debian hãy chạy: sudo apt install python3-venv'); sys.exit(1)
    e = dict(os.environ, PYTHONUTF8='1', PYTHONIOENCODING='utf-8')
    if HIDDEN: e['GSS_HIDDEN'] = '1'
    sys.exit(subprocess.call([VPY, os.path.abspath(__file__)] + sys.argv[1:], env=e, creationflags=NO_WINDOW if HIDDEN else 0))

# ---------------------------------------------------------------- stage 1: setup
def ensure_pip(st):
    h = file_hash(os.path.join(ROOT, 'requirements.txt'))
    if st.get('pip') == h and run([VPY, '-c', 'import sherpa_onnx, playwright, numpy, soundfile, soxr'], check=False, quiet=True).returncode == 0:
        ok('Thư viện Python'); return
    work('Cài thư viện Python (lần đầu mất vài phút)…')
    run([VPY, '-m', 'pip', 'install', '-q', '--upgrade', 'pip'], check=False)
    run([VPY, '-m', 'pip', 'install', '-q', '-r', os.path.join(ROOT, 'requirements.txt')])
    r = run([VPY, '-c', 'import sherpa_onnx, onnxruntime'], check=False, capture_output=True, text=True)
    if r.returncode != 0 and IS_WIN and 'DLL' in (r.stderr or ''):
        exe = os.path.join(RT, 'vc_redist.x64.exe'); os.makedirs(RT, exist_ok=True)
        download('https://aka.ms/vs/17/release/vc_redist.x64.exe', exe, 'Microsoft Visual C++ Runtime')
        work('Cài Visual C++ Runtime (Windows có thể hỏi quyền — chọn Yes)…')
        subprocess.run([exe, '/install', '/passive', '/norestart'])
    run([VPY, '-c', 'import sherpa_onnx, playwright, numpy, soundfile, soxr'])
    st['pip'] = h; ok('Thư viện Python')

def node_ok():
    v = out([tool('node') or 'node', '--version']) if tool('node') else ''
    m = re.match(r'v(\d+)', v or '')
    return bool(m and int(m.group(1)) >= 18)

def ensure_node():
    if node_ok(): ok(f'Node.js {out([tool("node"), "--version"])}'); return
    arch = 'arm64' if ARCH in ('arm64', 'aarch64') else 'x64'
    if IS_WIN: url, ext = f'https://nodejs.org/dist/v{NODE_VER}/node-v{NODE_VER}-win-{arch}.zip', '.zip'
    elif IS_MAC: url, ext = f'https://nodejs.org/dist/v{NODE_VER}/node-v{NODE_VER}-darwin-{arch}.tar.gz', '.tar.gz'
    else: url, ext = f'https://nodejs.org/dist/v{NODE_VER}/node-v{NODE_VER}-linux-{arch}.tar.xz', '.tar.xz'
    arc = os.path.join(RT, 'node' + ext); os.makedirs(RT, exist_ok=True)
    download(url, arc, f'Node.js {NODE_VER}')
    tmp = tempfile.mkdtemp(dir=RT); extract(arc, tmp); flatten_into(tmp, os.path.join(RT, 'node')); os.remove(arc); shutil.rmtree(tmp, ignore_errors=True)
    if not node_ok(): raise RuntimeError('Không cài được Node.js')
    ok(f'Node.js {out([tool("node"), "--version"])} (bản riêng trong .runtime)')

def ensure_ffmpeg():
    if tool('ffmpeg'): ok('ffmpeg'); return
    os.makedirs(RT, exist_ok=True); dest = os.path.join(RT, 'ffmpeg')
    if IS_MAC:
        os.makedirs(os.path.join(dest, 'bin'), exist_ok=True)
        for name in ('ffmpeg', 'ffprobe'):
            arc = os.path.join(RT, name + '.zip'); download(f'https://evermeet.cx/ffmpeg/getrelease/{name}/zip', arc, name)
            with zipfile.ZipFile(arc) as z: z.extractall(os.path.join(dest, 'bin'))
            os.chmod(os.path.join(dest, 'bin', name), 0o755); os.remove(arc)
    else:
        url = ('https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip' if IS_WIN else
               f'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux{"arm" if "arm" in ARCH or "aarch" in ARCH else ""}64-gpl.tar.xz')
        arc = os.path.join(RT, 'ffmpeg' + ('.zip' if IS_WIN else '.tar.xz')); download(url, arc, 'ffmpeg')
        tmp = tempfile.mkdtemp(dir=RT); extract(arc, tmp); flatten_into(tmp, dest); os.remove(arc); shutil.rmtree(tmp, ignore_errors=True)
    if not tool('ffmpeg'): raise RuntimeError('Không cài được ffmpeg')
    ok('ffmpeg (bản riêng trong .runtime)')

def ensure_build(st):
    npm = tool('npm.cmd' if IS_WIN else 'npm') or tool('npm')
    if not npm: raise RuntimeError('Không tìm thấy npm')
    h = file_hash(os.path.join(ROOT, 'package.json'), os.path.join(ROOT, 'package-lock.json'))
    if st.get('npm') != h or not os.path.isdir(os.path.join(ROOT, 'node_modules')):
        work('Cài thư viện game (three.js, esbuild, font)…')
        run([npm, 'install', '--no-audit', '--no-fund', '--loglevel=error']); st['npm'] = h
    run([npm, 'run', '-s', 'build'], quiet=True); run([npm, 'run', '-s', 'build:web'], quiet=True)
    ok('Build game')

BROWSER_TEST = r'''
import asyncio, sys, os
sys.path.insert(0, os.path.join(sys.argv[1], 'tools'))
from common import launch
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await launch(p); pg = await b.new_page()
        okgl = await pg.evaluate("!!document.createElement('canvas').getContext('webgl2')")
        await b.close(); print('WEBGL_OK' if okgl else 'NO_WEBGL')
asyncio.run(main())
'''
def browser_works(extra):
    s = load_settings(); s2 = {k: v for k, v in s.items() if k not in ('CHROME_PATH', 'GSS_CHANNEL')}; s2.update(extra); save_settings(s2)
    r = run([VPY, '-c', BROWSER_TEST, ROOT], check=False, capture_output=True, text=True)
    if 'WEBGL_OK' in (r.stdout or ''): return True
    save_settings(s); return False

def ensure_browser(st):
    if st.get('browser') and browser_works({k: v for k, v in load_settings().items() if k in ('CHROME_PATH', 'GSS_CHANNEL')}):
        ok(f'Trình duyệt quay video ({st["browser"]})'); return
    work('Tải trình duyệt Chromium để quay video…')
    if run([VPY, '-m', 'playwright', 'install', 'chromium'], check=False).returncode == 0 and browser_works({}):
        st['browser'] = 'Chromium'; ok('Trình duyệt quay video (Chromium)'); return
    cands = [({'GSS_CHANNEL': 'msedge'}, 'Microsoft Edge'), ({'GSS_CHANNEL': 'chrome'}, 'Google Chrome')]
    for exe in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'):
        p = shutil.which(exe) or (exe if os.path.exists(exe) else None)
        if p: cands.append(({'CHROME_PATH': p}, p))
    for extra, name in cands:
        if browser_works(extra): st['browser'] = name; ok(f'Trình duyệt quay video ({name})'); return
    raise RuntimeError('Không mở được trình duyệt có WebGL để quay video')

def ensure_model():
    if os.path.exists(os.path.join(MODEL_DIR, 'tokens.txt')): ok('Giọng đọc tạm tiếng Việt'); return
    os.makedirs(os.path.dirname(MODEL_DIR), exist_ok=True)
    arc = os.path.join(ROOT, 'models', 'vi.tar.bz2'); download(MODEL_URL, arc, 'giọng đọc tạm tiếng Việt (~67 MB)')
    extract(arc, os.path.join(ROOT, 'models')); os.remove(arc); ok('Giọng đọc tạm tiếng Việt')

SETUP = {'state': 'idle', 'steps': [], 'msg': ''}     # tiến độ cài đặt, trang khoi-dong.html đọc qua /api/setup
SETUP_STEPS = ['Thư viện Python', 'Node.js', 'ffmpeg', 'Build game', 'Trình duyệt quay video', 'Giọng đọc tạm']

def setup_msg(msg):
    if SETUP.get('state') == 'running' and SETUP.get('thread') == threading.current_thread().name: SETUP['msg'] = msg

def setup():
    say('\n🔧 KIỂM TRA & CÀI ĐẶT MÔI TRƯỜNG'); say(f'   Thư mục phần mềm: {ROOT}')
    os.makedirs(RT, exist_ok=True); st = load_settings().get('state', {})
    fns = [lambda: ensure_pip(st), ensure_node, ensure_ffmpeg, lambda: ensure_build(st), lambda: ensure_browser(st), ensure_model]
    SETUP.update(state='running', msg='', thread=threading.current_thread().name, started=time.time(),
                 steps=[{'name': n, 'state': 'wait'} for n in SETUP_STEPS])
    failed = []
    for step, fn in zip(SETUP['steps'], fns):
        step['state'] = 'running'; SETUP['msg'] = ''
        try: fn(); step['state'] = 'ok'
        except Exception as ex: bad(f'{step["name"]}: {ex}'); failed.append(step['name']); step.update(state='error', error=str(ex)[:300])
        s = load_settings(); s['state'] = st; save_settings(s)
    built = os.path.exists(os.path.join(ROOT, 'web', 'dist', 'game.js'))
    SETUP.update(state='ready' if not failed else ('partial' if built else 'error'), msg='', ended=time.time())
    with QCOND: QCOND.notify_all()
    if failed:
        say(f'\n⚠️  Chưa cài xong: {", ".join(failed)}. Kiểm tra kết nối Internet rồi bấm "Thử cài lại" trên trang.'); return False
    say('\n🎉 Môi trường đã sẵn sàng.'); return True

# ---------------------------------------------------------------- hàng đợi xuất video (trang web gửi việc vào đây)
QUEUE, CUR, HIST = [], {}, []        # việc chờ · việc đang chạy · kết quả gần nhất
QCOND = threading.Condition()
VN_LOCK = threading.Lock()
BOOT = f'{os.getpid()}-{int(time.time())}'      # đổi sau mỗi lần khởi động lại → trang biết để tải lại
QUIT = threading.Event()
LAST_SEEN = [time.time()]
SERVER = [None]
UPDATE = {'state': 'idle'}
LOCAL_HOSTS = ('localhost', '127.0.0.1')
OLD_SCENARIOS = {'toan-ly': 'Toán vs Lý - bản 1', 'gioi-kho': '10 Giỏi vs 100 Khờ - bản 1'}   # index.html?s=<id> dựng sẵn

def progress(msg):
    """Báo bước đang làm: ghi nhật ký và (nếu là việc trong hàng đợi) hiện trên trang."""
    if CUR.get('thread') == threading.current_thread().name: CUR['step'] = msg
    work(msg)

def enqueue(item):
    with QCOND: QUEUE.append(item); QCOND.notify_all()
    say(f'\n🌐 Trang web thêm việc: {item["title"]} [{item["kind"]}]')

def do_item(it):
    k = it['kind']
    if k == 'tam': return [make_video(it['sid'], it['name'])]
    if k == 'vieneu': return [vieneu_video(it['sid'], it['voice'], it['name'])]
    if k == 'ab': return make_variants(it['sid'])
    if k == 'long': return [compile_long([os.path.join(ROOT, 'out', f) for f in it['files']], it['name'])]
    raise RuntimeError('Loại việc lạ: ' + k)

def worker():
    while not QUIT.is_set():
        with QCOND:
            while not QUIT.is_set() and (not QUEUE or SETUP.get('state') not in ('ready', 'partial')): QCOND.wait(2)
            if QUIT.is_set(): return
            it = QUEUE.pop(0)   # lấy việc và đánh dấu "đang làm" trong cùng một khoá: trang web không bao giờ thấy khoảng trống
            CUR.clear(); CUR.update(it, step='Bắt đầu…', started=time.time(), thread=threading.current_thread().name)
        res = {k: it.get(k) for k in ('title', 'kind', 'voice')}
        try:
            outs = [p for p in do_item(it) if p]
            for p in outs:   # bảng phân cảnh (trang web gửi kèm) nằm cạnh video
                if it.get('storyboard'): open(os.path.splitext(p)[0] + ' - phan canh.md', 'w', encoding='utf-8').write(it['storyboard'])
            res.update(state='done', outs=[os.path.basename(p) for p in outs])
            if it['kind'] == 'vieneu':   # video giọng VieNeu = bản xuất bản → tự vào hàng chờ đăng TikTok (nếu bật)
                try:
                    if tt_load().get('auto_add') or it.get('tiktok'):
                        for p in outs: tt_add(os.path.basename(p), auto=True)
                except Exception as ex: bad(f'Không thêm được vào hàng chờ TikTok: {ex}')
        except Exception as ex: res.update(state='error', error=str(ex)[:400]); bad(str(ex))
        if it.get('agent_id'):   # video do 🤖 agent đặt làm → ghi kết quả vào sổ ý tưởng
            try: agent.mark_video(it['agent_id'], res['state'] == 'done', res.get('outs'), res.get('error'))
            except Exception as ex: bad(f'Agent: không ghi được kết quả video: {ex}')
        res.update(ended=time.time(), secs=round(time.time() - CUR.get('started', time.time())))
        with QCOND: HIST.insert(0, res); del HIST[12:]; CUR.clear()
        if it.get('evt'): it['res'] = res; it['evt'].set()

def job_view():
    with QCOND:
        run_ = None
        if CUR: run_ = {k: CUR.get(k) for k in ('title', 'kind', 'voice', 'step')}; run_['elapsed'] = round(time.time() - CUR.get('started', time.time()))
        return {'running': run_, 'queue': [{k: q.get(k) for k in ('title', 'kind', 'voice')} for q in QUEUE], 'history': HIST[:6]}

def busy(): return bool(CUR) or bool(QUEUE)

def vieneu_installed():
    try: return importlib.util.find_spec('vieneu') is not None and os.path.dirname(importlib.util.find_spec('vieneu').origin or '') != os.path.join(ROOT, 'vieneu')
    except Exception: return False

def voice_sample(voice):
    """Câu mẫu giọng VieNeu (có cache trong .runtime/giong_mau/)."""
    d = os.path.join(RT, 'giong_mau'); os.makedirs(d, exist_ok=True)
    path = os.path.join(d, safe_name(voice) + '.wav')
    if os.path.exists(path): return path
    with VN_LOCK:
        if os.path.exists(path): return path
        ensure_vieneu(); work(f'Tạo mẫu giọng VieNeu "{voice}" (lần đầu sẽ tải mô hình từ HuggingFace)…')
        tmp = path + '.tmp.wav'
        try: run([VPY, os.path.join(ROOT, 'vieneu', 'nghe_thu.py'), voice, tmp], cwd=os.path.join(ROOT, 'vieneu'))
        except RuntimeError as ex: raise RuntimeError(f'VieNeu không tạo được giọng: {ex}')
        if not os.path.exists(tmp): raise RuntimeError('VieNeu không tạo được file giọng')
        os.replace(tmp, path); ok(f'Mẫu giọng {voice}')
    return path

def list_videos():
    vids = []
    for p in glob.glob(os.path.join(ROOT, 'out', '*.mp4')):
        n = os.path.basename(p); base = os.path.splitext(p)[0]
        extra = [os.path.basename(x) for x in (base + ' - caption.txt', base + ' - chuong.txt', base + ' - phan canh.md') if os.path.exists(x)]
        vids.append({'name': n, 'size': os.path.getsize(p), 'mtime': os.path.getmtime(p), 'files': extra})
    return sorted(vids, key=lambda v: -v['mtime'])

def video_name(story, kind, voice, variant=0):
    base = safe_name(str(story.get('title', 'video')))
    if kind == 'ab': return base
    return base + (f' - hook {variant + 1}' if variant else '') + (f' ({voice})' if kind == 'vieneu' else ' (giong tam)') + '.mp4'

def git_cmd(*args, check=True, root=None):
    """Chạy git trong thư mục phần mềm (không bật cửa sổ). Lỗi → RuntimeError với dòng cuối của git."""
    exe = tool('git') or 'git'
    r = subprocess.run([exe, '-C', root or ROOT, *args], env=env(), capture_output=True, text=True, encoding='utf-8', errors='replace',
                       stdin=subprocess.DEVNULL, timeout=300, creationflags=NO_WINDOW)
    if check and r.returncode:
        msg = ((r.stderr or '') + (r.stdout or '')).strip().splitlines()
        raise RuntimeError(f'git {args[0]}: ' + (msg[-1][:220] if msg else f'mã lỗi {r.returncode}'))
    return (r.stdout or '').strip()

def is_git_install(root=None):
    """Thư mục phần mềm là bản clone Git (và máy có lệnh git) → cập nhật bằng git, không chép đè file zip."""
    return os.path.isdir(os.path.join(root or ROOT, '.git')) and bool(tool('git'))

def git_update(root=None, progress_=None):
    """Cập nhật bản clone Git lên bản mới nhất của nhánh đang theo dõi, không bao giờ làm mất việc của người dùng:
    - thay đổi trong file của phần mềm (vd do nút cập nhật kiểu cũ chép đè) → cất vào git stash;
    - file chưa theo dõi trùng tên với file sắp tải về: giống hệt thì bỏ, khác thì dời vào .runtime/sao-luu/<giờ>/;
    - chỉ fast-forward; thư mục có commit riêng thì dừng và báo.
    Trả về True nếu có bản mới, False nếu đã là bản mới nhất."""
    root = root or ROOT; note = progress_ or (lambda m: None); g = lambda *a, **k: git_cmd(*a, root=root, **k)
    note('Đang hỏi GitHub có bản mới không…')
    up = g('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}', check=False) or 'origin/main'
    g('fetch', '--quiet', up.split('/')[0])
    if int(g('rev-list', '--count', f'HEAD..{up}') or 0) == 0: return False
    mine = int(g('rev-list', '--count', f'{up}..HEAD') or 0)
    if mine: raise RuntimeError(f'Thư mục phần mềm có {mine} commit riêng chưa có trên GitHub — không tự cập nhật để khỏi mất việc của bạn. '
                                f'Mở PowerShell ở thư mục phần mềm và chạy: git pull')
    if g('status', '--porcelain', '--untracked-files=no'):
        name = 'tu-dong-truoc-cap-nhat-' + time.strftime('%Y%m%d-%H%M%S')
        g('stash', 'push', '-m', name)
        say(f'  📦 Đã cất thay đổi cũ trong file của phần mềm vào git stash "{name}" (lấy lại: git stash list / git stash pop).')
    bk = os.path.join(root, '.runtime', 'sao-luu', time.strftime('%Y%m%d-%H%M%S'))
    for rel in g('diff', '--name-only', '--diff-filter=A', 'HEAD', up).splitlines():
        p = os.path.join(root, *rel.split('/'))
        if not os.path.isfile(p): continue
        if g('hash-object', p) == g('rev-parse', f'{up}:{rel}'): os.remove(p); continue
        dst = os.path.join(bk, *rel.split('/')); os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.move(p, dst)
        say(f'  📦 File {rel} trùng tên với file mới — bản của bạn được dời vào {os.path.relpath(dst, root)}')
    note('Đang lấy bản mới bằng git…')
    g('merge', '--ff-only', '--quiet', up)
    say('  ✅ ' + g('log', '-1', '--format=Bản mới: %h %s'))
    return True

def zip_update():
    """Cách cũ cho bản tải bằng file zip (không có Git): chép đè file mới, giữ kịch bản đã có trong stories/."""
    tmp = tempfile.mkdtemp(); arc = os.path.join(tmp, 'main.zip'); download(REPO_ZIP, arc, 'bản cập nhật')
    UPDATE['msg'] = 'Đang chép file mới…'
    extract(arc, tmp); src = [os.path.join(tmp, d) for d in os.listdir(tmp) if os.path.isdir(os.path.join(tmp, d))][0]
    for dp, dns, fns in os.walk(src):
        rel = os.path.relpath(dp, src)
        for fn in fns:
            dst = os.path.join(ROOT, rel, fn)
            if rel.split(os.sep)[0] == 'stories' and os.path.exists(dst): continue   # giữ kịch bản của bạn
            os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(os.path.join(dp, fn), dst)
    shutil.rmtree(tmp, ignore_errors=True)

def do_update():
    """Tải bản mới từ GitHub (giữ kịch bản và video của bạn), rồi khởi động lại phần mềm.
    Bản clone Git → git_update(); bản tải zip → zip_update()."""
    UPDATE.update(state='running', msg='Đang tải bản mới nhất từ GitHub…', error=None)
    try:
        if is_git_install():
            say('\n⬆️ Cập nhật bằng git (thư mục phần mềm là bản clone Git)…')
            if not git_update(progress_=lambda m: UPDATE.update(msg=m)):
                ok('Đã là bản mới nhất.'); UPDATE.update(state='uptodate', msg='Đã là bản mới nhất — không cần cập nhật.'); return
        else: zip_update()
        ok('Đã cập nhật. Khởi động lại…')
        UPDATE.update(state='restarting', msg='Đã cập nhật — đang khởi động lại…')
        time.sleep(1); restart()
    except Exception as ex:
        UPDATE.update(state='error', error=str(ex)[:400]); bad(f'Cập nhật lỗi: {ex}')

def restart():
    """Tắt máy chủ này rồi chạy lại phần mềm ngầm (dùng sau khi cập nhật)."""
    srv = SERVER[0]
    if srv: srv.shutdown(); srv.server_close()
    e = dict(os.environ, PYTHONUTF8='1', PYTHONIOENCODING='utf-8', GSS_HIDDEN='1')
    exe = os.path.join(VBIN, 'pythonw.exe') if IS_WIN and os.path.exists(os.path.join(VBIN, 'pythonw.exe')) else VPY
    kw = {'creationflags': 0x00000008 | 0x00000200 | NO_WINDOW} if IS_WIN else {'start_new_session': True}
    subprocess.Popen([exe, os.path.abspath(__file__), 'app', '--restart', '--port', str(PORT)], cwd=ROOT, env=e, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **kw)
    if not HIDDEN: say('\nPhần mềm đã chạy lại ở chế độ ngầm — có thể đóng cửa sổ này.')
    QUIT.set()

# ---------------------------------------------------------------- tự động đăng TikTok theo giờ vàng
# tools/lich_dang.py = lịch giờ vàng (thuần tính toán); tools/tiktok.py = mở Chrome (hồ sơ riêng .runtime/tiktok-chrome)
# và đăng qua TikTok Studio. Dữ liệu: .runtime/dang-tiktok.json (cài đặt, hàng chờ, lịch sử, khung giờ đã đăng).
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import lich_dang
import datetime as dt
TT_FILE = os.path.join(RT, 'dang-tiktok.json')
TT_SHOTS = os.path.join(RT, 'tiktok-anh')
TT_LOCK = threading.RLock()                    # đọc/ghi dang-tiktok.json
TT_BUSY = threading.Lock()                     # mỗi lúc chỉ một cửa sổ Chrome đăng TikTok (hồ sơ Chrome bị khoá khi mở)
TT = {'state': 'idle', 'msg': '', 'video': None}
STARTUP_VBS = os.path.join(os.environ.get('APPDATA', ''), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Game So Sanh - tu dang TikTok.vbs')

def public(d):
    """Bản sao gửi cho trang web: bỏ đối tượng tiến trình (Popen) — không chuyển được sang JSON, làm hỏng cả trang."""
    return {k: v for k, v in d.items() if k not in ('proc', 'thread', 'evt')}

def tt_load():
    try: d = json.load(open(TT_FILE, encoding='utf-8'))
    except Exception: d = {}
    for k, v in lich_dang.DEFAULT_CFG.items(): d.setdefault(k, json.loads(json.dumps(v)))
    d['slots'] = lich_dang.clean_slots(d.get('slots'))
    for k in ('queue', 'history', 'done', 'posted'): d.setdefault(k, [])
    d.setdefault('account', {})
    if not d['posted']:   # bản cũ chưa có danh sách "đã đăng" → lấy từ lịch sử
        d['posted'] = list(dict.fromkeys(h['video'] for h in d['history'] if h.get('state') in ('done', 'manual') and h.get('video')))
    return d

def tt_mark_posted(d, video, on=True):
    """Ghi/bỏ ghi một video vào danh sách đã đăng (đăng tự động hoặc bạn đăng tay) — video đã đăng không tự vào hàng chờ nữa."""
    d['posted'] = [v for v in d['posted'] if v != video] + ([video] if on else [])

def tt_save(d):
    with TT_LOCK:
        os.makedirs(RT, exist_ok=True); d['done'] = d['done'][-300:]; d['history'] = d['history'][:80]; d['posted'] = d['posted'][-2000:]
        tmp = TT_FILE + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f: json.dump(d, f, ensure_ascii=False, indent=1)
        os.replace(tmp, TT_FILE)

def tt_caption(video):
    base = os.path.splitext(os.path.join(ROOT, 'out', video))[0]
    title = re.sub(r'\s*(\(giong tam\)|\([^)]*\)|- hook \d+)\s*', ' ', os.path.splitext(video)[0]).strip()
    try: txt = open(base + ' - caption.txt', encoding='utf-8').read()
    except OSError: txt = ''
    return lich_dang.tiktok_caption(txt, f'{title} — bạn chọn phe nào? 👇\n#gamesosanh #chibi #sosanh #xuhuong #fyp')

def tt_add(video, caption=None, quiet=False, auto=False):
    """Thêm video trong out/ vào cuối hàng chờ đăng. Trả về mục mới (hoặc mục đã có).
    auto=True (tự thêm sau khi xuất xong): video đã đăng rồi (tự động hoặc đăng tay) thì bỏ qua, trả về None."""
    if not video or os.path.basename(video) != video or not os.path.isfile(os.path.join(ROOT, 'out', video)): raise RuntimeError(f'Không có video "{video}" trong out/')
    with TT_LOCK:
        d = tt_load()
        for it in d['queue']:
            if it['video'] == video: return it
        if auto and video in d['posted']:
            say(f'📤 Không thêm "{video}" vào hàng chờ: video này đã được đăng rồi.'); return None
        it = {'id': hashlib.sha1(f'{video}{time.time()}'.encode()).hexdigest()[:10], 'video': video,
              'caption': (caption or tt_caption(video)).strip()[:2200], 'added': time.time(), 'tries': 0}
        if video in d['posted']: it['posted_before'] = True
        d['queue'].append(it); tt_save(d)
    if not quiet: say(f'📤 Thêm vào hàng chờ đăng TikTok: {video}')
    return it

def tt_run(cmd, *args, timeout=1800, script='tiktok', state=None):
    """Chạy tools/<script>.py (tiktok | chatgpt), chép đầu ra vào nhật ký, dòng "» …" hiện lên trang; trả về JSON kết quả."""
    state = TT if state is None else state
    os.makedirs(RT, exist_ok=True); res_path = os.path.join(RT, f'{script}-ket-qua-{cmd}.json')
    try: os.remove(res_path)
    except OSError: pass
    p = subprocess.Popen([VPY, os.path.join(ROOT, 'tools', script + '.py'), cmd, '--result', res_path, *args], cwd=ROOT, env=env(),
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, text=True, encoding='utf-8', errors='replace', creationflags=NO_WINDOW)
    killer = threading.Timer(timeout, p.kill); killer.start(); state['proc'] = p
    for line in p.stdout:
        line = line.rstrip()
        if not line: continue
        say('     ' + line)
        if line.startswith('» '): state['msg'] = line[2:]
    p.wait(); killer.cancel(); state.pop('proc', None)
    try: return json.load(open(res_path, encoding='utf-8'))
    except Exception: return {'ok': False, 'stage': 'before', 'msg': f'{"Trình đăng TikTok" if script == "tiktok" else "Trình điều khiển ChatGPT"} dừng bất thường (mã {p.returncode}) — xem 📜 nhật ký.'}

def tt_account(res):
    with TT_LOCK:
        d = tt_load(); d['account'] = {'ok': bool(res.get('ok')), 'user': res.get('user') or (d['account'].get('user') if res.get('ok') else None),
                                       'checked': time.time(), 'msg': res.get('msg')}
        tt_save(d)

def tt_login():
    if not TT_BUSY.acquire(blocking=False): return
    try:
        TT.update(state='login', msg='Đang mở Chrome để đăng nhập TikTok…', video=None); say('\n🔑 Mở Chrome để đăng nhập TikTok…')
        try: res = tt_run('login', timeout=1000)
        except Exception as ex: res = {'ok': False, 'msg': f'Không chạy được trình đăng TikTok: {ex}'}
        tt_account(res)
    finally: TT.update(state='idle', msg=''); TT_BUSY.release()

def tt_check():
    if not TT_BUSY.acquire(blocking=False): return
    try:
        TT.update(state='check', msg='Kiểm tra đăng nhập TikTok…', video=None)
        try: res = tt_run('check', timeout=120)
        except Exception as ex: res = {'ok': False, 'msg': f'Không chạy được trình đăng TikTok: {ex}'}
        tt_account(res)
    finally: TT.update(state='idle', msg=''); TT_BUSY.release()

def tt_post(item_id, dry=False, slot=None):
    """Đăng (hoặc chạy thử) một mục trong hàng chờ. Gọi trong luồng riêng."""
    if not TT_BUSY.acquire(blocking=False): return
    try:
        with TT_LOCK:
            d = tt_load(); it = next((x for x in d['queue'] if x['id'] == item_id), None)
        if not it: return
        video = os.path.join(ROOT, 'out', it['video'])
        os.makedirs(TT_SHOTS, exist_ok=True)
        capf = os.path.join(RT, 'tiktok-chu-thich.txt'); open(capf, 'w', encoding='utf-8').write(it['caption'])
        shot = os.path.join(TT_SHOTS, time.strftime('%Y%m%d-%H%M%S') + ('-chay-thu' if dry else '') + '.png')
        TT.update(state='posting', video=it['video'], dry=dry, msg='Mở Chrome…')
        say(f'\n{"🧪 Chạy thử đăng" if dry else "📤 Đăng TikTok"}: {it["video"]}')
        res = tt_run('post', '--video', video, '--caption-file', capf, '--shot', shot, *(['--dry'] if dry else []), *(['--show'] if dry or d['show'] else []), timeout=900)
        stage = res.get('stage')
        state = 'dry' if dry and res.get('ok') else 'done' if res.get('ok') else 'login' if stage == 'login' else 'check' if stage == 'after' else 'error'
        h = {'video': it['video'], 'caption': it['caption'], 'at': time.time(), 'state': state, 'msg': res.get('msg', ''), 'slot': slot,
             'shot': ('/.runtime/tiktok-anh/' + os.path.basename(shot)) if os.path.exists(shot) else None}
        with TT_LOCK:
            d = tt_load(); q = d['queue']; cur = next((x for x in q if x['id'] == item_id), None)
            if state in ('done', 'check') and cur: q.remove(cur)
            if state == 'done': d['last_post'] = time.time(); tt_mark_posted(d, it['video'])
            if state == 'error' and cur and not dry:
                cur['tries'] = cur.get('tries', 0) + 1
                if cur['tries'] >= 3: q.remove(cur); h['msg'] += ' — đã thử 3 lần, bỏ khỏi hàng chờ (thêm lại nếu muốn).'
            if state == 'login': d['account'] = {'ok': False, 'user': None, 'checked': time.time(), 'msg': res.get('msg')}
            d['history'].insert(0, h); tt_save(d)
        (ok if state in ('done', 'dry') else bad)(f'TikTok: {h["msg"]}')
        return h
    finally: TT.update(state='idle', msg='', video=None); TT_BUSY.release()

_AWAKE = [None]
def keep_awake(on):
    """Không cho máy ngủ khi đang bật tự động đăng (Windows: SetThreadExecutionState trong luồng lập lịch; Mac: caffeinate)."""
    try:
        if IS_WIN:
            import ctypes
            ctypes.windll.kernel32.SetThreadExecutionState(0x80000000 | (0x00000001 if on else 0))
        elif IS_MAC:
            if on and not _AWAKE[0]: _AWAKE[0] = subprocess.Popen(['caffeinate', '-i', '-w', str(os.getpid())])
            if not on and _AWAKE[0]: _AWAKE[0].terminate(); _AWAKE[0] = None
    except Exception as ex: say(f'  ⚠️ Không giữ máy thức được: {ex}')

def tt_autostart(on):
    """Windows: tạo/xoá lối tắt trong thư mục Startup để phần mềm tự chạy ngầm khi bật máy (không mở trình duyệt)."""
    if not IS_WIN: raise RuntimeError('Tự bật cùng máy hiện chỉ làm được trên Windows.')
    if not on:
        try: os.remove(STARTUP_VBS)
        except OSError: pass
        return
    pyw = os.path.join(VBIN, 'pythonw.exe')
    q = lambda s: '""' + s + '""'
    vbs = ('Set sh = CreateObject("WScript.Shell")\r\n'
           f'sh.CurrentDirectory = "{ROOT}"\r\n'
           'sh.Environment("Process")("PYTHONUTF8") = "1"\r\n'
           f'sh.Run "{q(pyw)} {q(os.path.join(ROOT, "tools", "gss.py"))} app --nobrowser", 0, False\r\n')
    os.makedirs(os.path.dirname(STARTUP_VBS), exist_ok=True)
    with open(STARTUP_VBS, 'w', encoding='utf-16') as f: f.write(vbs)

def tt_active():
    with TT_LOCK: return bool(tt_load().get('enabled')) or TT_BUSY.locked()

def tt_scheduler():
    """Mỗi 20 giây: tới giờ vàng (trễ tối đa `grace` phút, vd máy vừa bật) và hàng chờ có video → đăng video đầu hàng."""
    awake, warned = False, None
    while not QUIT.wait(20):
        try:
            with TT_LOCK: d = tt_load()
            want = bool(d['enabled'] and d['keep_awake'])
            if want != awake: keep_awake(want); awake = want
            if not d['enabled'] or TT_BUSY.locked(): continue
            acc = d.get('account') or {}
            if time.time() - (acc.get('checked') or 0) > 12 * 3600: tt_check(); continue
            due = lich_dang.due_slot(d, dt.datetime.now(), set(d['done']))
            if not due: continue
            key = due[0]
            if not d['queue']:
                if warned != key: say(f'📭 Tới giờ vàng {key} nhưng hàng chờ đăng TikTok đang trống.'); warned = key
                continue                                   # chưa đánh dấu: thêm video trong lúc còn hạn thì vẫn đăng
            with TT_LOCK:
                d = tt_load(); d['done'].append(key)
                gap = time.time() - (d.get('last_post') or 0) < int(d['min_gap']) * 60
                tt_save(d)
            if gap: say(f'⏭ Bỏ giờ {key}: vừa đăng video khác chưa tới {d["min_gap"]} phút.'); continue
            say(f'\n⏰ Giờ vàng {key} → đăng "{d["queue"][0]["video"]}"')
            tt_post(d['queue'][0]['id'], slot=key)
        except Exception as ex: bad(f'Lịch đăng TikTok lỗi: {ex}')
    if awake: keep_awake(False)

def tt_view():
    with TT_LOCK: d = tt_load()
    now = dt.datetime.now(); q = d['queue']
    have = {v['name'] for v in list_videos()}
    nxt = []
    for i, (k, t) in enumerate(lich_dang.upcoming(d, now, set(d['done']), 8)):
        nxt.append({'key': k, 'label': f'{lich_dang.DAYS[t.weekday()]} {t:%d/%m} lúc {t:%H:%M}', 'video': q[i]['video'] if i < len(q) else None})
    return {k: d[k] for k in ('enabled', 'per_day', 'slots', 'jitter', 'grace', 'min_gap', 'keep_awake', 'show', 'auto_add', 'account')} | {
        'queue': [dict(x, missing=x['video'] not in have) for x in q], 'history': d['history'][:20], 'posted': [v for v in d['posted'] if v in have], 'next': nxt, 'state': public(TT),
        'defaults': lich_dang.DEFAULT_SLOTS, 'why': lich_dang.WHY, 'days': lich_dang.DAYS, 'win': IS_WIN,
        'autostart': IS_WIN and os.path.exists(STARTUP_VBS), 'now': f'{lich_dang.DAYS[now.weekday()]} {now:%d/%m %H:%M}'}

# ---------------------------------------------------------------- 🤖 agent tự tìm ý tưởng + tự làm video (tools/agent.py)
import agent
AG_MAX_BACKLOG = 6          # chế độ 📅 mỗi ngày: đã có ≥ 6 video chờ đăng/chờ xuất thì lượt hẹn giờ không làm thêm (đỡ tốn tiền API)
                            # chế độ ♾️ liên tục: không giới hạn — chỉ giới hạn số video đăng TikTok mỗi ngày

def node_json(mode, payload):
    """Gọi tools/agent_prompt.mjs (prompt, kiểm tra kịch bản, bảng phân cảnh — dùng chung code với trang web)."""
    exe = tool('node') or 'node'
    r = subprocess.run([exe, os.path.join(ROOT, 'tools', 'agent_prompt.mjs'), mode], cwd=ROOT, env=env(), input=json.dumps(payload, ensure_ascii=False),
                       capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=120, creationflags=NO_WINDOW)
    if r.returncode: raise RuntimeError(f'agent_prompt.mjs {mode}: ' + ((r.stderr or '').strip().splitlines() or ['lỗi'])[-1][:220])
    return json.loads(r.stdout or '{}')

# ---- ChatGPT trên Chrome (tools/chatgpt.py): agent dùng làm bộ não miễn phí (tài khoản ChatGPT Plus của bạn)
CG = {'state': 'idle', 'msg': ''}
CG_BUSY = threading.Lock()                     # mỗi lúc một cửa sổ ChatGPT (hồ sơ Chrome bị khoá khi mở)

def cg_account(res):
    agent.update(lambda d: d.__setitem__('cg', {'ok': bool(res.get('ok')), 'checked': time.time(), 'msg': res.get('msg')}))

def cg_login_or_check(cmd):
    if not CG_BUSY.acquire(blocking=False): return
    try:
        CG.update(state=cmd, msg='Đang mở Chrome để đăng nhập ChatGPT…' if cmd == 'login' else 'Kiểm tra đăng nhập ChatGPT…')
        say('\n🔑 Mở Chrome để đăng nhập ChatGPT…' if cmd == 'login' else '\n↻ Kiểm tra đăng nhập ChatGPT…')
        try: res = tt_run(cmd, *([] if cmd == 'login' or not agent.load().get('cg_show') else ['--show']), timeout=1000 if cmd == 'login' else 240, script='chatgpt', state=CG)
        except Exception as ex: res = {'ok': False, 'msg': f'Không chạy được trình điều khiển ChatGPT: {ex}'}
        cg_account(res); (ok if res.get('ok') else bad)(f'ChatGPT: {res.get("msg")}')
    finally: CG.update(state='idle', msg=''); CG_BUSY.release()

def cg_ask(prompt, label='ChatGPT'):
    """Gửi prompt vào một chat mới trên ChatGPT, chờ viết xong, trả về câu trả lời (khối mã JSON nếu có)."""
    if not CG_BUSY.acquire(timeout=1800): raise agent.AgentError('Cửa sổ ChatGPT đang bận quá lâu.')
    try:
        d = agent.load(); os.makedirs(RT, exist_ok=True)
        pf, of = os.path.join(RT, 'chatgpt-prompt.txt'), os.path.join(RT, 'chatgpt-tra-loi.txt')
        open(pf, 'w', encoding='utf-8').write(prompt)
        try: os.remove(of)
        except OSError: pass
        CG.update(state='ask', msg=label, shot=None)
        dbg = bool(d.get('debug'))
        res = tt_run('ask', '--prompt-file', pf, '--out', of, '--timeout', '600', *(['--show'] if d.get('cg_show') or dbg else []), *(['--debug'] if dbg else []),
                     timeout=900, script='chatgpt', state=CG)
        if res.get('shot'): CG['shot'] = res['shot']
        if res.get('stage') in ('login', 'blocked'): cg_account(res)
        if not res.get('ok'): raise agent.AgentError('ChatGPT: ' + (res.get('msg') or 'lỗi không rõ (có thể đã bị huỷ hoặc quá giờ)'))
        if not (d.get('cg') or {}).get('ok'): cg_account({'ok': True, 'msg': 'Đã đăng nhập ChatGPT'})
        return open(of, encoding='utf-8').read()
    finally: CG.update(state='idle', msg=''); CG_BUSY.release()

def agent_enqueue(sid, story, voice, board, agent_id, tiktok, kind='vieneu', ref=None):
    kind = kind if kind in ('vieneu', 'tam') else 'vieneu'
    it = {'kind': kind, 'sid': sid, 'title': '🤖 ' + str(story.get('title', sid))[:78], 'voice': voice if kind == 'vieneu' else None,
          'name': video_name(story, kind, voice), 'storyboard': str(board or '')[:200_000], 'agent_id': agent_id, 'tiktok': bool(tiktok),
          'evt': threading.Event()}   # worker báo xong (🧪 Chạy thử chờ cái này)
    if ref is not None: ref['item'] = it
    enqueue(it); return it['name']

def agent_backlog():
    with TT_LOCK: q = len(tt_load()['queue'])
    with QCOND: return q + len(QUEUE) + (1 if CUR else 0)

def agent_waiting():
    """Số video của agent đang nằm chờ xuất (chưa tới lượt) — chế độ liên tục chỉ viết kịch bản tiếp khi con số này = 0,
    tức là viết video sau trong lúc video trước đang xuất: máy luôn bận nhưng hàng đợi xuất không phình ra."""
    with QCOND: return sum(1 for q in QUEUE if q.get('agent_id'))

agent.setup(root=ROOT, say=say, node=node_json, stories=lambda: stories(), save_story=lambda d: save_story(d), enqueue=agent_enqueue,
            default_voice=default_voice, voices=lambda: VOICE_NAMES, chatgpt=cg_ask)

def agent_active():
    return agent.STATE['state'] == 'running' or bool(agent.load().get('enabled'))

def agent_start(target, *args, **kw):
    if agent.STATE['state'] == 'running': raise RuntimeError('Agent đang chạy — đợi xong lượt hiện tại.')
    threading.Thread(target=target, args=args, kwargs=kw, daemon=True, name='agent').start()

def agent_scheduler():
    """Mỗi 30 giây (15 giây ở chế độ liên tục):
    📅 mỗi ngày — tới giờ hẹn (hoặc máy bật trễ trong ngày) → chạy một lượt agent. Lỗi thì thử lại sau 1 giờ, tối đa 3 lần/ngày.
    ♾️ liên tục — agent rảnh và không còn video nào của agent chờ xuất → làm video kế tiếp (lỗi liên tiếp thì nghỉ dần, xem agent.loop_due)."""
    awake, said_wait = False, None
    tick = lambda: 15 if (lambda d: d['enabled'] and d['mode'] == 'loop')(agent.load()) else 30
    while not QUIT.wait(tick()):
        try:
            d = agent.load()
            want = bool(d['enabled'] and tt_load().get('keep_awake'))
            if want != awake: keep_awake(want); awake = want
            if SETUP.get('state') not in ('ready', 'partial') or agent.STATE['state'] == 'running' or PIPE.get('state') == 'running': continue
            if d['enabled'] and d['mode'] == 'loop':
                if agent_waiting(): continue                     # video trước còn chờ xuất → đợi tới lượt nó rồi mới viết tiếp
                if not agent.loop_due(d):
                    w = agent.loop_wait(d)
                    if w and said_wait != (d.get('loop_fail') or {}).get('at'):
                        said_wait = (d.get('loop_fail') or {}).get('at')
                        say(f'🤖 ♾️ Chế độ liên tục: lỗi {d["loop_fail"]["n"]} lần liền ({d["loop_fail"].get("msg", "")[:120]}) — nghỉ {round(w / 60)} phút rồi làm tiếp.')
                    continue
                agent.run(reason='liên tục', loop=True); continue
            if not agent.due(d): continue
            if agent_backlog() >= AG_MAX_BACKLOG:
                say(f'🤖 Agent: đã có {agent_backlog()} video chờ đăng/chờ xuất — hôm nay không làm thêm (đỡ tốn tiền API).')
                agent.update(lambda dd: dd.__setitem__('last_auto', time.strftime('%Y-%m-%d'))); continue
            agent.run(reason='hẹn giờ')
        except Exception as ex: bad(f'Lịch agent lỗi: {ex}')
    if awake: keep_awake(False)

# ---------------------------------------------------------------- 🧪 chạy thử trọn quy trình (1 video, từ ý tưởng tới TikTok)
PIPE_STAGES = [('idea', '💡 Tìm ý tưởng'), ('brief', '📝 Prompt mẫu / lập prompt kịch bản'), ('write', '✍️ Viết kịch bản'), ('review', '🎬 Đạo diễn duyệt'),
               ('export', '🎞 Dựng game & xuất video'), ('post', '📤 Đăng TikTok')]
PIPE = {'state': 'idle'}
PIPE_STOP = threading.Event()

def pipe_stage(key, state, msg=''):
    st = next((x for x in PIPE.get('stages', []) if x['key'] == key), None)
    if not st: return
    if state == 'run' and st['state'] != 'run': st['t0'] = time.time()
    if state != 'run' and st.get('t0'): st['secs'] = round(time.time() - st['t0'])
    st.update(state=state, msg=str(msg)[:400])
    if state != 'run' or msg:
        icon = {'run': '⏳', 'ok': '✅', 'warn': '⚠️', 'error': '❌', 'skip': '⏭'}.get(state, '•')
        say(f'🧪 [{st["label"]}] {icon} {msg}')

def pipeline_run(opts):
    PIPE_STOP.clear()
    PIPE.clear(); PIPE.update(state='running', started=time.time(), log_from=LOG_SEQ[0], opts=opts, video=None, error=None, shot=None,
                              stages=[{'key': k, 'label': l, 'state': 'wait', 'msg': ''} for k, l in PIPE_STAGES])
    say('\n' + '═' * 60 + f'\n🧪 CHẠY THỬ TRỌN QUY TRÌNH — {time.strftime("%H:%M:%S %d/%m/%Y")}\n' + '═' * 60)
    try:
        if SETUP.get('state') not in ('ready', 'partial'): raise RuntimeError('Phần mềm chưa cài xong — đợi trang khởi động báo sẵn sàng.')
        ref = {}
        it = agent.pipeline(pipe_stage, idea=opts.get('idea') or None, cancel=PIPE_STOP.is_set, kind=opts['voice'], ref=ref, tiktok=False)
        PIPE['title'] = it.get('title') or it.get('idea', '')[:60]
        job = ref.get('item')
        if not job: raise RuntimeError('Không đưa được kịch bản vào hàng đợi xuất video.')
        # ---- xuất video: chờ worker làm xong (máy có thể đang xuất video khác trước đó)
        pipe_stage('export', 'run', f'Chờ tới lượt trong hàng đợi ({len(QUEUE)} việc phía trước)…' if QUEUE and QUEUE[0] is not job else 'Bắt đầu…')
        last = ''
        while not job['evt'].wait(2):
            if PIPE_STOP.is_set():
                with QCOND:
                    if job in QUEUE: QUEUE.remove(job); raise RuntimeError('Đã dừng — bỏ video khỏi hàng đợi.')
            with QCOND: gone = job not in QUEUE and CUR.get('name') != job['name']
            if gone and not job['evt'].wait(3): raise RuntimeError('Video đã bị xoá khỏi hàng đợi xuất.')
            if CUR.get('name') == job['name']:
                m = f'{CUR.get("step") or "…"} · {int(time.time() - CUR.get("started", time.time())) // 60} phút'
                if m != last: pipe_stage('export', 'run', m); last = m
        res = job.get('res') or {}
        if res.get('state') != 'done': raise RuntimeError('Xuất video lỗi: ' + str(res.get('error') or 'không rõ'))
        video = (res.get('outs') or [job['name']])[0]; PIPE['video'] = video
        pipe_stage('export', 'ok', f'{video} · {res.get("secs", 0) // 60} phút {res.get("secs", 0) % 60} giây')
        # ---- đăng TikTok ngay (không chờ giờ vàng)
        mode = opts['post']
        if mode == 'none': pipe_stage('post', 'skip', 'Bạn chọn không đăng — video nằm trong 🎞 Video & xuất')
        else:
            if PIPE_STOP.is_set(): raise RuntimeError('Đã dừng theo yêu cầu.')
            pipe_stage('post', 'run', 'Mở Chrome, tải video lên TikTok Studio…' + (' (CHẠY THỬ: không bấm Đăng)' if mode == 'dry' else ''))
            q = tt_add(video)
            t0 = time.time()
            while TT_BUSY.locked() and time.time() - t0 < 1800: pipe_stage('post', 'run', 'Chrome TikTok đang bận việc khác — chờ…'); time.sleep(5)
            h = tt_post(q['id'], dry=mode == 'dry', slot='chạy thử')
            if not h: raise RuntimeError('Không chạy được trình đăng TikTok (Chrome đang bận?).')
            PIPE['shot'] = h.get('shot')
            if h['state'] in ('done', 'dry'): pipe_stage('post', 'ok', h['msg'])
            else: pipe_stage('post', 'error', h['msg']); raise RuntimeError('Đăng TikTok: ' + h['msg'])
        PIPE['state'] = 'done'; say(f'🧪 ✅ XONG TRỌN QUY TRÌNH sau {int(time.time() - PIPE["started"]) // 60} phút.')
    except Exception as ex:
        cur = (next((x for x in PIPE['stages'] if x['state'] == 'run'), None) or next((x for x in PIPE['stages'] if x['state'] == 'error'), None)
               or next((x for x in PIPE['stages'] if x['state'] == 'wait'), None))
        if cur and cur['state'] != 'error': pipe_stage(cur['key'], 'error', str(ex))
        PIPE.update(state='error', error=str(ex)[:400]); bad(f'🧪 Chạy thử dừng ở bước "{cur["label"] if cur else "?"}": {ex}')
    finally:
        for x in PIPE['stages']:
            if x['state'] == 'wait': x['state'] = 'cancel'
        PIPE['ended'] = time.time()

def pipe_view():
    v = {k: PIPE.get(k) for k in ('state', 'started', 'ended', 'log_from', 'opts', 'video', 'error', 'shot', 'title', 'stages')}
    v['now'] = time.time(); v['job'] = job_view(); v['agent'] = agent.STATE.get('msg'); v['chatgpt'] = CG.get('msg'); v['tiktok'] = TT.get('msg')
    live = os.path.join(RT, 'chatgpt-live.png')
    v['quiet'] = round(time.time() - LAST_SAY[0]); v['debug'] = bool(agent.load().get('debug'))
    v['cg_live'] = os.path.getmtime(live) if os.path.exists(live) else None; v['cg_busy'] = CG.get('state') == 'ask'; v['cg_shot'] = CG.get('shot')
    v['export_busy'] = bool(CUR.get('proc')); v['tt_busy'] = bool(TT.get('proc'))
    return v

def pipe_step_action(act):
    """🧪 Gỡ rối bước đang chạy: take = lấy câu trả lời ChatGPT đang có; abort = huỷ bước (ChatGPT / xuất video / đăng TikTok)."""
    ctrl = os.path.join(RT, 'chatgpt-lenh.txt'); done = []
    if act == 'dump':
        if CG.get('state') != 'ask': raise RuntimeError('ChatGPT không chạy bước nào lúc này.')
        open(ctrl, 'w', encoding='utf-8').write('dump'); return 'Đang lưu ảnh + HTML trang ChatGPT vào .runtime/chatgpt-loi/ (xem nhật ký).'
    if act == 'take':
        if CG.get('state') != 'ask': raise RuntimeError('ChatGPT không chạy bước nào lúc này.')
        open(ctrl, 'w', encoding='utf-8').write('take'); say('🧪 Bạn bấm "Lấy câu trả lời hiện có" — ChatGPT dừng chờ và lấy phần đã viết.'); return 'Đã gửi lệnh lấy câu trả lời.'
    if CG.get('proc'):
        open(ctrl, 'w', encoding='utf-8').write('abort'); p = CG['proc']
        threading.Timer(20, lambda: p.poll() is None and p.kill()).start(); done.append('bước ChatGPT')
    if TT.get('proc'): TT['proc'].kill(); done.append('bước đăng TikTok')
    with QCOND: job = dict(CUR)
    if job.get('proc') and (job.get('agent_id') or PIPE.get('state') == 'running'): job['proc'].kill(); done.append(f'việc xuất "{job.get("name")}"')
    if not done: raise RuntimeError('Không có bước nào đang chạy để huỷ (bước tìm ý tưởng bằng Claude không huỷ giữa chừng được — bấm ⏹ Dừng).')
    say('🧪 ⛔ Bạn huỷ: ' + ', '.join(done)); return 'Đã huỷ ' + ', '.join(done) + '.'

# ---------------------------------------------------------------- máy chủ nội bộ + API cho trang web
def no_lone_surrogates(x):
    """Bỏ "nửa emoji" lẻ (\\ud83c…) trong dữ liệu trang web gửi lên: chúng không ghi được ra file UTF-8
    ('utf-8' codec can't encode character … surrogates not allowed). Emoji nguyên vẹn giữ nguyên."""
    if isinstance(x, str): return re.sub('[\ud800-\udfff]', '', x)
    if isinstance(x, list): return [no_lone_surrogates(v) for v in x]
    if isinstance(x, dict): return {no_lone_surrogates(k): no_lone_surrogates(v) for k, v in x.items()}
    return x

def start_server(wait_port=None):
    global PORT
    if PORT: return PORT
    import http.server, functools

    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
        def do_GET(self):
            if self.path.startswith('/api/'): return self.api('GET')
            if self.path in ('/', '/index.html?'): self.send_response(302); self.send_header('Location', '/web/'); self.end_headers(); return
            super().do_GET()
        def do_POST(self):
            if self.path.startswith('/api/'): return self.api('POST')
            self.send_error(405)

        def send_json(self, code, obj):
            b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
            self.send_response(code); self.send_header('Content-Type', 'application/json; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

        def allowed(self):
            # Chỉ nhận lệnh từ chính trang xưởng phim trên máy này: header riêng X-GSS (trang web lạ không gửi được
            # khi không có CORS), Host/Origin phải là localhost (chống DNS rebinding).
            if self.headers.get('X-GSS') != '1': return False
            if (self.headers.get('Host') or '').rsplit(':', 1)[0] not in LOCAL_HOSTS: return False
            o = self.headers.get('Origin')
            return not o or urllib.parse.urlparse(o).hostname in LOCAL_HOSTS

        def api(self, method):
            if not self.allowed(): return self.send_json(403, {'error': 'Từ chối: chỉ trang xưởng phim trên máy này được gọi.'})
            LAST_SEEN[0] = time.time()
            u = urllib.parse.urlparse(self.path); name = u.path[5:]; q = urllib.parse.parse_qs(u.query)
            body = {}
            if method == 'POST':
                n = int(self.headers.get('Content-Length') or 0)
                if n > 4_000_000: return self.send_json(413, {'error': 'Dữ liệu quá lớn'})
                try: body = no_lone_surrogates(json.loads(self.rfile.read(n) or b'{}'))
                except Exception: return self.send_json(400, {'error': 'JSON không hợp lệ'})
            try:
                h = getattr(self, f'{method.lower()}_{name.replace("-", "_")}', None)
                if not h: return self.send_json(404, {'error': 'Không có lệnh này'})
                return h(body if method == 'POST' else q)
            except Exception as ex:
                return self.send_json(500, {'error': str(ex)[:300]})

        # ---- GET
        def get_info(self, q):
            return self.send_json(200, {'app': 'game-sosanh', 'boot': BOOT, 'hidden': HIDDEN, 'root': ROOT, 'vieneu': vieneu_installed(), 'voices': VOICE_NAMES,
                                        'voice': default_voice(), 'setup': SETUP.get('state'), 'update': UPDATE, 'job': job_view()})
        def get_ping(self, q): return self.send_json(200, {'boot': BOOT})
        def get_setup(self, q): return self.send_json(200, {k: v for k, v in SETUP.items() if k != 'thread'})
        def get_job(self, q): return self.send_json(200, job_view())
        def get_videos(self, q): return self.send_json(200, {'videos': list_videos()})
        def get_stories(self, q): return self.send_json(200, {'stories': [{'id': sid, 'title': t, 'story': d} for sid, t, d in stories()]})
        def get_log(self, q):
            """?since=<seq> → chỉ dòng mới (trang nhật ký theo dõi trực tiếp); ?n= số dòng tối đa (≤3000)."""
            since = (q.get('since') or [None])[0]
            n = max(1, min(3000, int((q.get('n') or ['300'])[0] or 300)))
            return self.send_json(200, log_since(int(since) if since not in (None, '') else None, n))
        def get_log_file(self, q):
            """Toàn bộ file .runtime/nhat-ky.txt (?old=1 kèm bản cũ trước lần xoay vòng) dạng text."""
            b = log_file_text(old=(q.get('old') or ['0'])[0] == '1').encode('utf-8')
            self.send_response(200); self.send_header('Content-Type', 'text/plain; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
        def get_voice_sample(self, q):
            voice = (q.get('voice') or [''])[0]
            if voice not in VOICE_NAMES: return self.send_json(400, {'error': f'Không có giọng "{voice}"'})
            data = open(voice_sample(voice), 'rb').read()
            self.send_response(200); self.send_header('Content-Type', 'audio/wav'); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)

        # ---- POST
        def post_export(self, body):
            """{story, engine: vieneu|tam|ab, voice?, variant?} → thêm vào hàng đợi.
            {builtin: 'toan-ly'|'gioi-kho', engine: vieneu|tam} → xuất 2 kịch bản mẫu đời đầu (src/scenarios/, không có story JSON)."""
            story, kind = body.get('story'), body.get('engine')
            old = body.get('builtin')
            if old:
                if old not in OLD_SCENARIOS: return self.send_json(400, {'error': f'Không có kịch bản mẫu "{old}"'})
                if kind not in ('vieneu', 'tam'): return self.send_json(400, {'error': 'Kịch bản mẫu đời đầu chỉ xuất được giọng VieNeu hoặc giọng tạm'})
                voice = body.get('voice') or default_voice()
                if kind == 'vieneu':
                    if voice not in VOICE_NAMES: return self.send_json(400, {'error': f'Không có giọng "{voice}"'})
                    remember_voice(voice)
                it = {'kind': kind, 'sid': old, 'title': OLD_SCENARIOS[old], 'voice': voice if kind == 'vieneu' else None,
                      'name': video_name({'title': OLD_SCENARIOS[old]}, kind, voice)}
                enqueue(it)
                return self.send_json(200, {'ok': True, 'id': old, 'name': it['name'], 'position': len(QUEUE) + (1 if CUR else 0)})
            if not isinstance(story, dict) or 'scenes' not in story or 'teams' not in story: return self.send_json(400, {'error': 'Không phải kịch bản Game So Sánh'})
            if kind not in ('vieneu', 'tam', 'ab'): return self.send_json(400, {'error': 'engine phải là vieneu, tam hoặc ab'})
            if kind == 'ab' and not story.get('variants'): return self.send_json(400, {'error': 'Kịch bản này không có phương án hook khác'})
            voice = body.get('voice') or story.get('voice') or default_voice()
            if kind == 'vieneu':
                if voice not in VOICE_NAMES: return self.send_json(400, {'error': f'Không có giọng "{voice}"'})
                story['voice'] = voice; remember_voice(voice)
            sid = save_story(story); v = int(body.get('variant') or 0)
            it = {'kind': kind, 'sid': sid, 'title': str(story.get('title', sid))[:80], 'voice': voice if kind == 'vieneu' else None, 'name': video_name(story, kind, voice, v),
                  'storyboard': str(body.get('storyboard') or '')[:200_000]}
            enqueue(it)
            return self.send_json(200, {'ok': True, 'id': sid, 'name': it['name'], 'position': len(QUEUE) + (1 if CUR else 0)})
        def post_compile(self, body):
            have = {v['name'] for v in list_videos()}
            files = [f for f in body.get('files') or [] if f in have]
            if len(files) < 2: return self.send_json(400, {'error': 'Chọn ít nhất 2 video để ghép'})
            name = safe_name(str(body.get('name') or 'Tuyen tap')) + '.mp4'
            enqueue({'kind': 'long', 'files': files, 'title': f'Bản YouTube: {name}', 'name': name})
            return self.send_json(200, {'ok': True, 'name': name})
        def post_queue_clear(self, body):
            with QCOND: n = len(QUEUE); QUEUE.clear()
            return self.send_json(200, {'ok': True, 'removed': n})
        def post_setup(self, body):
            if SETUP.get('state') == 'running': return self.send_json(409, {'error': 'Đang cài đặt rồi'})
            if body.get('reset'): s = load_settings(); s['state'] = {}; save_settings(s)
            threading.Thread(target=setup, daemon=True, name='setup').start()
            return self.send_json(200, {'ok': True})
        def post_open_out(self, body):
            os.makedirs(os.path.join(ROOT, 'out'), exist_ok=True); open_path(os.path.join(ROOT, 'out')); return self.send_json(200, {'ok': True})
        def post_update(self, body):
            if busy(): return self.send_json(409, {'error': 'Đang xuất video — đợi xong (hoặc xoá hàng đợi) rồi cập nhật.'})
            if TT_BUSY.locked(): return self.send_json(409, {'error': 'Đang đăng TikTok — đợi xong rồi cập nhật.'})
            if agent.STATE['state'] == 'running': return self.send_json(409, {'error': '🤖 Agent đang chạy — đợi xong, hoặc bấm ⏹ Dừng agent ở màn hình 🤖 Agent rồi cập nhật.'})
            if UPDATE.get('state') == 'running': return self.send_json(409, {'error': 'Đang cập nhật'})
            threading.Thread(target=do_update, daemon=True, name='update').start()
            return self.send_json(200, {'ok': True})
        def post_quit(self, body):
            self.send_json(200, {'ok': True}); say('\n⏻ Trang web yêu cầu tắt phần mềm.')
            threading.Timer(.5, QUIT.set).start()

        # ---- tự động đăng TikTok
        def get_tiktok(self, q): return self.send_json(200, tt_view())
        def post_tiktok_settings(self, body):
            """{enabled?, per_day?, slots?, jitter?, keep_awake?, show?, auto_add?, autostart?, reset_slots?}"""
            if 'autostart' in body: tt_autostart(bool(body['autostart']))
            with TT_LOCK:
                d = tt_load()
                for k in ('enabled', 'keep_awake', 'show', 'auto_add'):
                    if k in body: d[k] = bool(body[k])
                if 'per_day' in body: d['per_day'] = max(1, min(3, int(body['per_day'] or 2)))
                if body.get('mode') in agent.MODES and body['mode'] != d['mode']: d['mode'] = body['mode']; d.pop('loop_fail', None)
                if 'jitter' in body: d['jitter'] = max(0, min(30, int(body['jitter'] or 0)))
                if 'slots' in body: d['slots'] = lich_dang.clean_slots(body['slots'])
                if body.get('reset_slots'): d['slots'] = lich_dang.clean_slots(lich_dang.DEFAULT_SLOTS)
                was = tt_load().get('enabled'); tt_save(d)
            if 'enabled' in body and bool(body['enabled']) != bool(was): say('📤 Tự động đăng TikTok: ' + ('BẬT' if d['enabled'] else 'TẮT'))
            return self.send_json(200, tt_view())
        def post_tiktok_add(self, body):
            it = tt_add(str(body.get('video') or ''), body.get('caption'))
            return self.send_json(200, {'ok': True, 'item': it, 'view': tt_view()})
        def post_tiktok_queue(self, body):
            """{id, action: remove|up|down|top|caption, caption?}"""
            act, iid = body.get('action'), body.get('id')
            with TT_LOCK:
                d = tt_load(); q = d['queue']; i = next((n for n, x in enumerate(q) if x['id'] == iid), None)
                if i is None: return self.send_json(404, {'error': 'Không còn video này trong hàng chờ'})
                if TT.get('state') == 'posting' and TT.get('video') == q[i]['video'] and act in ('remove', 'caption'):
                    return self.send_json(409, {'error': 'Video này đang được đăng'})
                if act == 'remove': q.pop(i)
                elif act == 'manual':   # bạn đã tự đăng video này → gỡ khỏi hàng chờ, ghi là đã đăng
                    it = q.pop(i); tt_mark_posted(d, it['video'])
                    d['history'].insert(0, {'video': it['video'], 'caption': it['caption'], 'at': time.time(), 'state': 'manual', 'msg': 'Bạn đã đăng tay — gỡ khỏi hàng chờ'})
                elif act == 'up' and i > 0: q[i - 1], q[i] = q[i], q[i - 1]
                elif act == 'down' and i < len(q) - 1: q[i + 1], q[i] = q[i], q[i + 1]
                elif act == 'top': q.insert(0, q.pop(i))
                elif act == 'caption': q[i]['caption'] = str(body.get('caption') or '').strip()[:2200] or q[i]['caption']
                tt_save(d)
            return self.send_json(200, tt_view())
        def post_tiktok_manual(self, body):
            """{videos: [...], posted: true|false} → đánh dấu (hoặc bỏ đánh dấu) "đã đăng tay": gỡ khỏi hàng chờ, không tự thêm lại."""
            on = body.get('posted', True) is not False
            have = {v['name'] for v in list_videos()}
            vids = [v for v in dict.fromkeys(str(x) for x in (body.get('videos') or [])) if v in have or not on]
            if not vids: return self.send_json(400, {'error': 'Chọn ít nhất một video'})
            with TT_LOCK:
                d = tt_load()
                if on and TT.get('state') == 'posting' and TT.get('video') in vids: return self.send_json(409, {'error': f'"{TT["video"]}" đang được đăng'})
                for v in vids:
                    was_q = any(x['video'] == v for x in d['queue'])
                    if on: d['queue'] = [x for x in d['queue'] if x['video'] != v]
                    tt_mark_posted(d, v, on)
                    d['history'].insert(0, {'video': v, 'at': time.time(), 'state': 'manual' if on else 'unmark',
                                            'msg': ('Bạn đã đăng tay' + (' — gỡ khỏi hàng chờ' if was_q else '')) if on else 'Bỏ đánh dấu "đã đăng"'})
                tt_save(d)
            say(f'✋ {"Đánh dấu đã đăng tay" if on else "Bỏ đánh dấu đã đăng"}: {", ".join(vids)}')
            return self.send_json(200, {'ok': True, 'view': tt_view()})
        def post_tiktok_post(self, body):
            """{id, dry?} → đăng ngay (hoặc chạy thử: điền hết nhưng không bấm Đăng)."""
            if TT_BUSY.locked(): return self.send_json(409, {'error': 'Chrome đăng TikTok đang bận — đợi xong việc hiện tại.'})
            threading.Thread(target=tt_post, args=(str(body.get('id')), bool(body.get('dry'))), daemon=True, name='tiktok').start()
            return self.send_json(200, {'ok': True})
        def post_tiktok_login(self, body):
            if TT_BUSY.locked(): return self.send_json(409, {'error': 'Chrome đăng TikTok đang bận — đợi xong việc hiện tại.'})
            threading.Thread(target=tt_login, daemon=True, name='tiktok').start()
            return self.send_json(200, {'ok': True})
        def post_tiktok_check(self, body):
            if TT_BUSY.locked(): return self.send_json(409, {'error': 'Chrome đăng TikTok đang bận.'})
            threading.Thread(target=tt_check, daemon=True, name='tiktok').start()
            return self.send_json(200, {'ok': True})

        # ---- 🤖 agent
        def get_agent(self, q):
            with TT_LOCK: tt = tt_load()
            live = os.path.join(RT, 'chatgpt-live.png')
            return self.send_json(200, agent.view() | {'cg_state': public(CG), 'cg_busy': CG.get('state') == 'ask', 'cg_live': os.path.getmtime(live) if os.path.exists(live) else None,
                                                       'cg_shot': CG.get('shot'), 'export_busy': bool(CUR.get('proc') and CUR.get('agent_id')), 'quiet': round(time.time() - LAST_SAY[0]),
                                                       'agent_job': CUR.get('name') if CUR.get('agent_id') else None, 'backlog': agent_backlog(), 'max_backlog': AG_MAX_BACKLOG, 'tt_per_day': tt['per_day'],
                                                       'tt_queue': len(tt['queue']), 'agent_waiting': agent_waiting(), 'tpl_on': agent.tpl_active(),
                                                       'tpl_n': len([x for x in agent.tpl_load()['items'] if x.get('on', True)]),
                                                       'tt_enabled': bool(tt['enabled']), 'voices': VOICE_NAMES, 'default_voice': default_voice()})
        def post_agent_settings(self, body):
            def f(d):
                for k in ('enabled', 'review', 'research', 'auto_post', 'cg_show', 'brief', 'debug'):
                    if k in body: d[k] = bool(body[k])
                if 'per_day' in body: d['per_day'] = max(1, min(3, int(body['per_day'] or 2)))
                if body.get('mode') in agent.MODES and body['mode'] != d['mode']: d['mode'] = body['mode']; d.pop('loop_fail', None)
                if 'run_at' in body and re.fullmatch(r'\d{1,2}:\d{2}', str(body['run_at'])): d['run_at'] = str(body['run_at'])
                if body.get('model') in agent.MODELS: d['model'] = body['model']
                for k in ('idea_brain', 'script_brain'):
                    if body.get(k) in agent.BRAINS: d[k] = body[k]
                if 'voice' in body: d['voice'] = body['voice'] if body['voice'] in VOICE_NAMES else ''
                for k in ('direction', 'avoid'):
                    if k in body: d[k] = str(body[k] or '')[:2000]
                if 'budget' in body: d['budget'] = max(0.0, min(1000.0, float(body['budget'] or 0)))
                return d['enabled']
            was = agent.load()['enabled']; on = agent.update(f)
            if on and not was: agent.update(lambda d: d.pop('loop_fail', None))   # bật lại = bắt đầu lại, không nghỉ vì lỗi cũ
            if ('enabled' in body and on != was) or 'mode' in body:
                say('🤖 Agent tự làm video: ' + ('BẬT' if on else 'TẮT') + (' — ♾️ chế độ liên tục (làm xong video là làm tiếp)' if agent.load()['mode'] == 'loop' else ' — 📅 mỗi ngày'))
            return self.get_agent({})
        def post_agent_key(self, body):
            if body.get('clear'):
                agent.update(lambda d: d.__setitem__('key', '')); return self.get_agent({})
            key = str(body.get('key') or '').strip(); model = agent.load()['model']
            try: agent.test_key(key, model)
            except agent.AgentError as ex: return self.send_json(400, {'error': str(ex)})
            agent.update(lambda d: d.__setitem__('key', key)); say('🤖 Agent: đã lưu API key Claude.')
            return self.get_agent({})
        def post_agent_sync(self, body):
            """Trang web gửi: tiêu đề kịch bản đã viết trong trình duyệt (chống trùng), nhân vật cố định, bài học kênh."""
            def f(d):
                if isinstance(body.get('titles'), list):
                    have = set(d['known'])
                    d['known'] += [t for t in (str(x)[:400] for x in body['titles'][:2000]) if t and t not in have]
                if 'bible' in body: d['bible'] = str(body.get('bible') or '')[:3000]
                if isinstance(body.get('lessons'), list): d['lessons'] = [str(x)[:200] for x in body['lessons'][:8]]
            agent.update(f); return self.send_json(200, {'ok': True})
        def post_agent_run(self, body):
            agent_start(agent.run, n=int(body.get('n') or 0) or None, propose_only=bool(body.get('propose')), reason='bấm trên trang')
            return self.send_json(200, {'ok': True})
        def post_agent_make(self, body):
            agent_start(agent.make_one, str(body.get('id') or '')); return self.send_json(200, {'ok': True})
        def get_pipeline(self, q): return self.send_json(200, pipe_view())
        def post_pipeline(self, body):
            """{idea?, voice: vieneu|tam, post: real|dry|none} → chạy thử 1 video từ ý tưởng tới TikTok."""
            if PIPE.get('state') == 'running': return self.send_json(409, {'error': 'Đang chạy thử rồi — xem tiến độ bên dưới.'})
            if agent.STATE['state'] == 'running': return self.send_json(409, {'error': 'Agent đang chạy một lượt khác — đợi xong rồi thử lại.'})
            opts = {'idea': str(body.get('idea') or '').strip()[:400], 'voice': 'tam' if body.get('voice') == 'tam' else 'vieneu',
                    'post': body.get('post') if body.get('post') in ('real', 'dry', 'none') else 'dry'}
            PIPE.update(state='running', stages=[])
            threading.Thread(target=pipeline_run, args=(opts,), daemon=True, name='pipeline').start()
            return self.send_json(200, {'ok': True})
        def post_agent_stop(self, body):
            """⏹ Dừng agent: không viết thêm kịch bản nào nữa trong lượt này; kèm huỷ bước ChatGPT đang chạy (nếu có)."""
            agent.CANCEL.set(); msg = 'Agent sẽ dừng sau bước đang chạy.'
            d = agent.load()
            if d['enabled'] and d['mode'] == 'loop':   # ♾️ không tắt thì vòng sau lại chạy → Dừng = tắt chế độ liên tục
                agent.update(lambda dd: dd.__setitem__('enabled', False)); msg += ' Đã TẮT chế độ ♾️ liên tục — tích lại "Bật agent" để chạy tiếp.'
            if CG.get('proc'):
                try: msg = pipe_step_action('abort') + ' ' + msg
                except RuntimeError: pass
            say('🤖 ⏹ Bạn bấm Dừng agent.'); return self.send_json(200, {'ok': True, 'msg': msg})
        def post_pipeline_step(self, body):
            return self.send_json(200, {'ok': True, 'msg': pipe_step_action(body.get('action'))})
        def post_pipeline_stop(self, body):
            PIPE_STOP.set(); agent.CANCEL.set(); say('🧪 Bạn bấm Dừng — dừng sau bước đang chạy.'); return self.send_json(200, {'ok': True})
        def post_chatgpt_login(self, body):
            if CG_BUSY.locked(): return self.send_json(409, {'error': 'Cửa sổ ChatGPT đang bận — đợi xong việc hiện tại.'})
            threading.Thread(target=cg_login_or_check, args=('check' if body.get('check') else 'login',), daemon=True, name='chatgpt').start()
            return self.send_json(200, {'ok': True})
        # 📝 prompt mẫu (lưu ở .runtime/prompt-mau.json — agent đọc cùng file)
        def get_templates(self, q): return self.send_json(200, agent.tpl_load())
        def post_templates(self, body):
            with agent.TPL_LOCK:
                c = agent.tpl_load()
                for k in ('on', 'short'):
                    if k in body: c[k] = bool(body[k])
                if isinstance(body.get('items'), list):
                    old = {x['id']: x for x in c['items']}; items = []
                    for x in body['items'][:200]:
                        if not isinstance(x, dict) or not x.get('id'): continue
                        o = old.get(str(x['id'])) or {}
                        items.append({'id': str(x['id'])[:40], 'name': str(x.get('name') or 'Prompt mẫu')[:60], 'text': str(x.get('text') or '')[:60000], 'on': bool(x.get('on', True)),
                                      'uses': int(o.get('uses') or x.get('uses') or 0), 'created': x.get('created') or o.get('created') or time.time(), **({'last_used': o['last_used']} if o.get('last_used') else {})})
                    c['items'] = items
                agent.tpl_save(c)
            return self.send_json(200, agent.tpl_load())
        def post_templates_use(self, body):
            agent.tpl_used(str(body.get('id') or '')); return self.send_json(200, agent.tpl_load())
        # 🎓 học trò (tools/hoctro.py)
        def get_hoctro(self, q): return self.send_json(200, agent.hoctro.view())
        def post_hoctro_settings(self, body):
            H_ = agent.hoctro
            def f(c):
                if 'on' in body: c['on'] = bool(body['on'])
                if body.get('model'): c['model'] = str(body['model']).strip()[:80]
                if body.get('host'): c['host'] = str(body['host']).strip()[:200]
                for k, lo, hi in (('min_lessons', 3, 500), ('exam_every', 0, 50), ('check_every', 0, 50)):
                    if k in body: c[k] = max(lo, min(hi, int(body[k] or 0)))
                if 'pass_score' in body: c['pass_score'] = max(5.0, min(10.0, float(body['pass_score'] or 8)))
                if 'forced' in body: c['forced'] = body['forced'] if body['forced'] in ('hoc', 'tot') else None
                H_._relevel(c)
            H_.update(f); return self.send_json(200, H_.view())
        def post_hoctro_pull(self, body):
            m = str(body.get('model') or agent.hoctro.load()['model']).strip()[:80]
            if (agent.hoctro.STATE.get('pull') or {}).get('done') is False: return self.send_json(409, {'error': 'Đang tải một model khác — đợi xong đã.'})
            threading.Thread(target=agent.hoctro.pull, args=(m,), daemon=True).start(); return self.send_json(200, agent.hoctro.view())
        def post_hoctro_exam(self, body):
            """📝 Thi thử: học trò viết lại một ý tưởng thầy đã viết (ngẫu nhiên), thầy chấm."""
            if agent.STATE['state'] == 'running' or agent.hoctro.STATE['state'] == 'running': return self.send_json(409, {'error': 'Agent / học trò đang bận — đợi xong lượt hiện tại.'})
            rows = agent.hoctro._rows('bai.jsonl')
            if not rows: return self.send_json(409, {'error': 'Chưa có bài nào của thầy để thi — cho agent làm vài video bằng ChatGPT trước.'})
            import random
            it = {'idea': random.choice(rows[-40:])['idea'], 'id': 'thi'}
            def go():
                with agent.LOCK:
                    if agent.STATE['state'] == 'running': return
                    agent.STATE.update(state='running', msg='🎓 Học trò thi thử…', started=time.time())
                try:
                    d = agent.load(); story, _, _ = agent.student_run(d, it, 'Học trò thi thử')
                    score, j = agent.hoctro.grade(agent.H['chatgpt'], it['idea'], story); agent.hoctro.record('thi', it['idea'], score, j)
                    say(f'🎓 Thi thử: {score}/10 — {j.get("manh", "")} | Cần sửa: {j.get("yeu", "")}')
                except Exception as ex:
                    agent.hoctro.record('thi', it['idea'], 0.0, {'yeu': f'Bài không nộp được: {ex}'[:300]}); say(f'🎓 Thi thử trượt: {ex}')
                finally: agent.STATE.update(state='idle', msg='')
            threading.Thread(target=go, daemon=True).start()
            return self.send_json(200, agent.hoctro.view() | {'idea': it['idea']})
        def get_hoctro_export(self, q): return self.send_json(200, {'jsonl': agent.hoctro.export_jsonl()})
        # 📋 danh sách ý tưởng của chủ kênh (agent làm trước, theo thứ tự)
        def post_idea_list(self, body):
            r = agent.add_list(str(body.get('text') or '')[:200_000]); return self.send_json(200, agent.view() | {'result': r})
        def post_idea_move(self, body):
            agent.move_list(str(body.get('id') or ''), body.get('step') if body.get('step') == 'top' else int(body.get('step') or 0)); return self.get_agent({})
        def post_idea_check(self, body):
            """{idea} → {dup_of}: ý tưởng gõ trên trang có trùng video đã làm không."""
            idea = agent.clean_line(body.get('idea') or ''); d = agent.load()
            return self.send_json(200, {'dup_of': agent.dup_of(idea, agent.made_ideas(d)) if len(idea) >= 8 else None})
        def post_agent_idea(self, body):
            """{id, action: drop|restore|delete} — delete: xoá hẳn ý tưởng CHƯA làm (ý tưởng đã làm luôn giữ lại để chống trùng)."""
            iid, act_ = str(body.get('id') or ''), body.get('action')
            def f(d):
                if act_ == 'delete':
                    d['ideas'] = [x for x in d['ideas'] if not (x['id'] == iid and x.get('state') in ('proposed', 'dropped', 'error', 'dup'))]; return
                for x in d['ideas']:
                    if x['id'] == iid and x.get('state') in ('proposed', 'dropped', 'error'): x['state'] = 'dropped' if act_ == 'drop' else 'proposed'
            agent.update(f); return self.get_agent({})

    srv = None
    for attempt in range(40 if wait_port else 1):
        for port in ([wait_port] if wait_port else range(8123, 8160)):
            try: srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=ROOT)); break
            except OSError: continue
        if srv: break
        time.sleep(.5)
    if not srv: raise RuntimeError('Không mở được cổng máy chủ nội bộ (8123–8159)')
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True, name='http').start()
    SERVER[0] = srv; PORT = port; os.environ['GSS_PORT'] = str(port)
    threading.Thread(target=worker, daemon=True, name='worker').start()
    threading.Thread(target=tt_scheduler, daemon=True, name='tiktok-lich').start()
    threading.Thread(target=agent_scheduler, daemon=True, name='agent-lich').start()
    return port

def find_running():
    """Cổng của phần mềm đang chạy sẵn (bấm đúp CHAY_GAME lần 2 → chỉ mở lại trình duyệt)."""
    for port in range(8123, 8160):
        try:
            with socket.create_connection(('127.0.0.1', port), timeout=.2): pass
        except OSError: continue
        try:
            r = urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{port}/api/info', headers={'X-GSS': '1'}), timeout=2)
            if json.load(r).get('app') == 'game-sosanh': return port
        except Exception: pass
    return None

IDLE_MIN = 20
def app(restarting=False, port=None, nobrowser=False):
    rotate_log()
    if not restarting:
        p = find_running()
        if p:
            say(f'Phần mềm đang chạy sẵn — http://localhost:{p}/web/')
            if not nobrowser: webbrowser.open(f'http://localhost:{p}/web/')
            return
    port = start_server(wait_port=port if restarting else None)
    say(f'\n▶▶ Phiên mới {time.strftime("%d/%m/%Y %H:%M")} — {"khởi động lại" if restarting else "bật phần mềm"}, cổng {port}, {"chạy ngầm" if HIDDEN else "có cửa sổ"}')
    threading.Thread(target=setup, daemon=True, name='setup').start()
    url = f'http://localhost:{port}/web/khoi-dong.html'
    if not restarting and not nobrowser: webbrowser.open(url)
    if nobrowser: say('  (tự bật cùng máy để đăng TikTok theo lịch — không mở trình duyệt)')
    say('\n' + '═' * 60)
    say('  🎮 GAME SO SÁNH đang chạy — MỌI THAO TÁC LÀM TRÊN TRÌNH DUYỆT')
    say(f'  {url}')
    say('  (trình duyệt tự mở; nếu không, chép địa chỉ trên dán vào trình duyệt)')
    if not HIDDEN: say('  Giữ cửa sổ này mở trong lúc dùng (có thể thu nhỏ). Đóng nó = tắt phần mềm.\n  Lần sau bấm CHAY_GAME, phần mềm sẽ chạy ngầm, không hiện cửa sổ này.')
    say('═' * 60)
    try:
        while not QUIT.wait(5):
            # chạy ngầm: tự tắt khi không mở trang lâu và không có việc
            # (đang bật tự động đăng TikTok thì không tự tắt: phải chờ tới giờ vàng)
            if HIDDEN and not busy() and SETUP.get('state') != 'running' and UPDATE.get('state') != 'running' and time.time() - LAST_SEEN[0] > IDLE_MIN * 60 and not tt_active() and not agent_active():
                say(f'Không mở trang trong {IDLE_MIN} phút — tự tắt.'); break
    except KeyboardInterrupt: pass
    QUIT.set()
    with QCOND: QCOND.notify_all()

# ---------------------------------------------------------------- video pipeline
def py(script, *args): run([VPY, os.path.join(ROOT, 'tools', script), *map(str, args)])

def stories():
    out_ = []
    for p in sorted(glob.glob(os.path.join(ROOT, 'stories', '*.json'))):
        sid = os.path.splitext(os.path.basename(p))[0]
        if '__v' in sid: continue
        try: d = json.load(open(p, encoding='utf-8'))
        except Exception: continue
        if 'scenes' in d and 'teams' in d: out_.append((sid, d.get('title', sid), d))
    return out_

def final(sid, name):
    d = os.path.join(ROOT, 'render', sid)
    files = sorted(f for f in glob.glob(os.path.join(d, 's*.mp4')) if not f.endswith('.tmp.mp4'))
    lst = os.path.join(d, 'list.txt')
    with open(lst, 'w', encoding='utf-8') as f:
        for x in files: f.write("file '" + x.replace('\\', '/').replace("'", "'\\''") + "'\n")
    os.makedirs(os.path.join(ROOT, 'out'), exist_ok=True)
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', os.path.join(d, 'video.mp4')])
    dest = os.path.join(ROOT, 'out', name)
    run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(d, 'video.mp4'), '-i', os.path.join(d, 'mix.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
         '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-shortest', '-movflags', '+faststart', dest])
    return dest

def make_video(sid, name=None, voice_zip=None, only_teaser=False):
    start_server()
    name = name or safe_name(dict((s, t) for s, t, _ in stories()).get(sid, sid)) + '.mp4'
    t0 = time.time(); say(f'\n🎬 Xuất "{name}" (quay khoảng 1.900 khung hình — vài phút đến ~15 phút tuỳ máy)…')
    tj = os.path.join(ROOT, 'timing', sid + '.json')
    if os.path.exists(tj): os.remove(tj)
    progress('Đọc lời thoại từ kịch bản…'); py('dumplines.py', sid)
    progress('Ghép giọng VieNeu, căn phụ đề…' if voice_zip else 'Tạo giọng đọc tạm…')
    py('vo_from_wavs.py', sid, voice_zip) if voice_zip else py('vo.py', sid)
    progress('Quay ~1.900 khung hình (bước lâu nhất)…'); py('capture.py', sid, *(['0,1'] if only_teaser else []))
    progress('Trộn nhạc, hiệu ứng, giọng…'); py('audio.py', sid)
    progress('Ghép video cuối…'); dest = final(sid, name)
    try: py('caption.py', sid, os.path.splitext(dest)[0] + ' - caption.txt')
    except Exception: pass
    say(f'✅ Xong sau {int(time.time() - t0) // 60} phút: {dest}'); return dest

def make_variants(sid, base=None):
    st = dict((s, d) for s, _, d in stories())[sid]
    if not st.get('variants'): raise RuntimeError('Kịch bản này chưa có "variants" (phương án hook khác).')
    base = base or safe_name(st.get('title', sid))
    nsc = len(glob.glob(os.path.join(ROOT, 'render', sid, 's*.mp4')))
    dests = [make_video(sid, f'{base} - hook 1.mp4')] if nsc < 4 else []
    for i, v in enumerate(st['variants']):
        vid = f'{sid}__v{i + 2}'; t = dict(st); t.pop('variants', None)
        for k in ('teaser', 'hook', 'climax'):
            if k in v: t[k] = {**st.get(k, {}), **v[k]} if isinstance(v[k], dict) else v[k]
        json.dump(t, open(os.path.join(ROOT, 'stories', vid + '.json'), 'w', encoding='utf-8'), ensure_ascii=False)
        make_video_part = os.path.join(ROOT, 'render', vid); os.makedirs(make_video_part, exist_ok=True)
        progress(f'Hook {i + 2}/{len(st["variants"]) + 1}: quay lại phần mở đầu…')
        start_server(); py('dumplines.py', vid); py('vo.py', vid); py('capture.py', vid, '0,1')
        for f in glob.glob(os.path.join(ROOT, 'render', sid, 's*.mp4')):
            b = os.path.basename(f)
            if b not in ('s00.mp4', 's01.mp4') and not b.endswith('.tmp.mp4'): shutil.copy(f, os.path.join(make_video_part, b))
        py('audio.py', vid); dest = final(vid, f'{base} - hook {i + 2}.mp4'); say(f'✅ {dest}'); dests.append(dest)
    return dests

def ensure_vieneu():
    # chạy ở thư mục tạm: ở ROOT, "import vieneu" sẽ nhầm sang thư mục vieneu/ của phần mềm
    if run([VPY, '-c', 'from vieneu import Vieneu'], check=False, quiet=True, cwd=tempfile.gettempdir()).returncode == 0: return
    work('Cài VieNeu-TTS (lần đầu, có thể mất vài phút)…'); run([VPY, '-m', 'pip', 'install', '-q', 'vieneu'])

def vieneu_video(sid, voice=None, name=None):
    voice = voice or default_voice()
    progress('Kiểm tra VieNeu-TTS…'); ensure_vieneu(); start_server(); py('make_job.py', sid)
    progress(f'Tạo giọng VieNeu "{voice}" (lần đầu sẽ tải mô hình từ HuggingFace)…')
    run([VPY, os.path.join(ROOT, 'vieneu', 'lam_giong.py'), os.path.join('jobs', sid + '.json'), '--voice', voice], cwd=os.path.join(ROOT, 'vieneu'))
    return make_video(sid, name, voice_zip=os.path.join(ROOT, 'vieneu', f'giong_{sid}.zip'))

def compile_long(files, name):
    tmp = os.path.join(ROOT, 'render', '_long'); shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    parts, chapters, t = [], [], 0
    for i, f in enumerate(files, 1):
        progress(f'Ghép phần {i}/{len(files)}…')
        title = os.path.splitext(os.path.basename(f))[0]
        open(os.path.join(tmp, f't{i}.txt'), 'w', encoding='utf-8').write(title)
        open(os.path.join(tmp, f'p{i}.txt'), 'w', encoding='utf-8').write(f'Phần {i}')
        card, vid = os.path.join(tmp, f'c{i}.mp4'), os.path.join(tmp, f'v{i}.mp4')
        font = 'tools/fonts/Montserrat.ttf'
        run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x10142a:s=1920x1080:d=2', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '2',
             '-vf', f"drawtext=fontfile={font}:textfile=render/_long/p{i}.txt:fontcolor=0xffd23f:fontsize=96:x=(w-tw)/2:y=h/2-130,drawtext=fontfile={font}:textfile=render/_long/t{i}.txt:fontcolor=white:fontsize=60:x=(w-tw)/2:y=h/2+10",
             '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30', '-c:a', 'aac', '-b:a', '192k', '-shortest', card])
        run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-filter_complex', '[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=30:5,eq=brightness=-0.15[bg];[0:v]scale=-2:1080[fg];[bg][fg]overlay=(W-w)/2:0',
             '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', vid])
        parts += [card, vid]; chapters.append(f'{t // 60:02d}:{t % 60:02d} {title}'); t += 2 + int(media_seconds(f))
    lst = os.path.join(tmp, 'list.txt'); open(lst, 'w', encoding='utf-8').write(''.join(f"file '{p.replace(chr(92), '/')}'\n" for p in parts))
    dest = os.path.join(ROOT, 'out', name)
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', dest])
    open(os.path.splitext(dest)[0] + ' - chuong.txt', 'w', encoding='utf-8').write('\n'.join(chapters) + '\n')
    say(f'✅ {dest}\n' + '\n'.join(chapters)); return dest

def media_seconds(path):
    """Độ dài (giây) của file video/âm thanh: ffprobe, không có thì đọc dòng "Duration:" của ffmpeg."""
    r = out(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path])
    try: return float(r)
    except ValueError: pass
    try: info = subprocess.run(['ffmpeg', '-i', path], cwd=ROOT, env=env(), capture_output=True, text=True, errors='replace', timeout=60, creationflags=NO_WINDOW).stderr
    except Exception: info = ''
    m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', info)
    return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]) if m else 63.0

def save_story(d):
    """Lưu kịch bản vào stories/<slug>.json; trùng nội dung với file cũ thì dùng lại file đó."""
    slug = re.sub(r'[^a-z0-9]+', '-', strip_accents(str(d.get('title', 'kich-ban'))).lower()).strip('-')[:40] or 'kich-ban'
    p = os.path.join(ROOT, 'stories', slug + '.json'); n = 2
    while os.path.exists(p):
        try:
            if json.load(open(p, encoding='utf-8')) == d: return os.path.splitext(os.path.basename(p))[0]
        except Exception: pass
        p = os.path.join(ROOT, 'stories', f'{slug}-{n}.json'); n += 1
    json.dump(d, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return os.path.splitext(os.path.basename(p))[0]


# ---------------------------------------------------------------- main
def main():
    args = sys.argv[1:]
    cmd = args[0] if args else 'app'
    ensure_venv()
    if cmd in ('app', 'hien', 'web'):
        port = int(args[args.index('--port') + 1]) if '--port' in args else None
        return app('--restart' in args, port, '--nobrowser' in args)
    ready = setup()
    if cmd == 'setup': return
    if cmd == 'make': make_video(args[1], args[2] if len(args) > 2 else None)
    elif cmd == 'vieneu': vieneu_video(args[1], args[2] if len(args) > 2 else None, args[3] if len(args) > 3 else None)
    elif cmd == 'ab': make_variants(args[1])
    else: say(f'Lệnh lạ: {cmd}. Bấm đúp CHAY_GAME để mở phần mềm trên trình duyệt.')

if __name__ == '__main__':
    try: main()
    except KeyboardInterrupt: pass
    except Exception as ex:
        bad(f'Lỗi: {ex}')
        if not HIDDEN and sys.stdin and sys.stdin.isatty(): input('Enter để đóng…')
