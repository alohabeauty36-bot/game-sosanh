#!/usr/bin/env python3
"""Game So Sánh — trình chạy 1 chạm.

Tự kiểm tra và cài mọi thứ phần mềm cần (môi trường Python riêng, Node.js, ffmpeg, trình duyệt
để quay, giọng đọc tạm), build game, rồi mở menu tiếng Việt.

    python tools/gss.py            # kiểm tra/cài đặt rồi mở menu
    python tools/gss.py setup      # chỉ kiểm tra/cài đặt
    python tools/gss.py make <id> ["Ten video.mp4"]      # xuất video từ stories/<id>.json
    python tools/gss.py vieneu <id> ["Giọng"] ["Ten.mp4"]  # xuất video với giọng VieNeu-TTS
    python tools/gss.py ab <id>    # thử nhiều hook
    python tools/gss.py web        # mở xưởng phim trong trình duyệt

Mọi thứ cài thêm nằm gọn trong .runtime/ và .venv/ của thư mục phần mềm (không cần quyền admin,
không đụng tới cài đặt của máy). Xoá 2 thư mục đó là gỡ sạch.
"""
import os, sys, subprocess, shutil, json, platform, zipfile, tarfile, urllib.request, hashlib, threading, time, webbrowser, glob, re, tempfile, socket

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RT = os.path.join(ROOT, '.runtime')
VENV = os.path.join(ROOT, '.venv')
IS_WIN, IS_MAC = os.name == 'nt', sys.platform == 'darwin'
ARCH = platform.machine().lower()
VBIN = os.path.join(VENV, 'Scripts' if IS_WIN else 'bin')
VPY = os.path.join(VBIN, 'python.exe' if IS_WIN else 'python')
SETTINGS = os.path.join(RT, 'settings.json')
REPO_ZIP = 'https://github.com/alohabeauty36-bot/game-sosanh/archive/refs/heads/main.zip'
NODE_VER = '22.12.0'
MODEL_URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-vi_VN-vais1000-medium.tar.bz2'
MODEL_DIR = os.path.join(ROOT, 'models', 'vits-piper-vi_VN-vais1000-medium')

try: sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
except Exception: pass

# ---------------------------------------------------------------- helpers
def say(msg=''): print(msg, flush=True)
def ok(msg): say(f'  ✅ {msg}')
def work(msg): say(f'  ⏳ {msg}')
def bad(msg): say(f'  ❌ {msg}')

def load_settings():
    try: return json.load(open(SETTINGS, encoding='utf-8'))
    except Exception: return {}
def save_settings(s):
    os.makedirs(RT, exist_ok=True); json.dump(s, open(SETTINGS, 'w', encoding='utf-8'), indent=1)

def env():
    e = dict(os.environ)
    extra = [VBIN, os.path.join(RT, 'node') if IS_WIN else os.path.join(RT, 'node', 'bin'), os.path.join(RT, 'ffmpeg', 'bin')]
    e['PATH'] = os.pathsep.join([p for p in extra if os.path.isdir(p)] + [e.get('PATH', '')])
    e['PYTHONUTF8'] = '1'; e['PYTHONIOENCODING'] = 'utf-8'
    s = load_settings()
    for k in ('CHROME_PATH', 'GSS_CHANNEL', 'GSS_GPU', 'GSS_PORT'):
        if s.get(k): e[k] = str(s[k])
    if 'GSS_GPU' not in e: e['GSS_GPU'] = '1' if (IS_WIN or IS_MAC or os.environ.get('DISPLAY')) else '0'
    return e

def run(cmd, check=True, quiet=False, cwd=ROOT, **kw):
    if quiet: kw.setdefault('stdout', subprocess.DEVNULL); kw.setdefault('stderr', subprocess.DEVNULL)
    r = subprocess.run(cmd, cwd=cwd, env=env(), shell=False, **kw)
    if check and r.returncode != 0: raise RuntimeError(f'Lệnh lỗi ({r.returncode}): {" ".join(map(str, cmd))[:200]}')
    return r

def out(cmd):
    try: return subprocess.run(cmd, cwd=ROOT, env=env(), capture_output=True, text=True, timeout=60).stdout.strip()
    except Exception: return ''

def tool(name):
    """Full path of an executable, looking in .runtime and .venv first."""
    p = shutil.which(name, path=env()['PATH'])
    return p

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
            if total and time.time() - last > 1: last = time.time(); print(f'\r     {got * 100 // total}% ({got >> 20}/{total >> 20} MB)   ', end='', flush=True)
    print('\r' + ' ' * 40 + '\r', end=''); os.replace(tmp, dest)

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

# ---------------------------------------------------------------- stage 0: own Python environment
def ensure_venv():
    if os.path.abspath(sys.prefix) == os.path.abspath(VENV): return
    if sys.version_info < (3, 10): bad('Cần Python 3.10 trở lên.'); sys.exit(1)
    if not os.path.exists(VPY):
        work('Tạo môi trường Python riêng (.venv)…')
        r = subprocess.run([sys.executable, '-m', 'venv', VENV])
        if r.returncode != 0 or not os.path.exists(VPY):
            bad('Không tạo được môi trường Python. Trên Ubuntu/Debian hãy chạy: sudo apt install python3-venv'); sys.exit(1)
    e = dict(os.environ, PYTHONUTF8='1', PYTHONIOENCODING='utf-8')
    sys.exit(subprocess.call([VPY, os.path.abspath(__file__)] + sys.argv[1:], env=e))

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

def setup():
    say('\n🔧 KIỂM TRA & CÀI ĐẶT MÔI TRƯỜNG'); say(f'   Thư mục phần mềm: {ROOT}')
    os.makedirs(RT, exist_ok=True); st = load_settings().get('state', {})
    steps = [('Python', lambda: ensure_pip(st)), ('Node.js', ensure_node), ('ffmpeg', ensure_ffmpeg), ('Game', lambda: ensure_build(st)),
             ('Trình duyệt', lambda: ensure_browser(st)), ('Giọng đọc', ensure_model)]
    failed = []
    for name, fn in steps:
        try: fn()
        except Exception as ex: bad(f'{name}: {ex}'); failed.append(name)
        s = load_settings(); s['state'] = st; save_settings(s)
    if failed:
        say(f'\n⚠️  Chưa cài xong: {", ".join(failed)}. Kiểm tra kết nối Internet rồi chạy lại file này.'); return False
    say('\n🎉 Môi trường đã sẵn sàng.'); return True

# ---------------------------------------------------------------- local web server
PORT = None
def start_server():
    global PORT
    if PORT: return PORT
    import http.server, functools
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
    for port in range(8123, 8160):
        try: srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Quiet, directory=ROOT)); break
        except OSError: continue
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    PORT = port; os.environ['GSS_PORT'] = str(port); return port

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

def safe_name(s): return re.sub(r'[^\w \-.]', '', s, flags=re.UNICODE).strip()[:80] or 'video'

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
    t0 = time.time(); say(f'\n🎬 Xuất "{name}" (quay khoảng 1.800 khung hình — vài phút đến ~15 phút tuỳ máy)…')
    tj = os.path.join(ROOT, 'timing', sid + '.json')
    if os.path.exists(tj): os.remove(tj)
    py('dumplines.py', sid)
    py('vo_from_wavs.py', sid, voice_zip) if voice_zip else py('vo.py', sid)
    py('capture.py', sid, *(['0,1'] if only_teaser else []))
    py('audio.py', sid, 60)
    dest = final(sid, name)
    try: py('caption.py', sid, os.path.splitext(dest)[0] + ' - caption.txt')
    except Exception: pass
    say(f'✅ Xong sau {int(time.time() - t0) // 60} phút: {dest}'); return dest

def make_variants(sid, base=None):
    st = dict((s, d) for s, _, d in stories())[sid]
    if not st.get('variants'): say('Kịch bản này chưa có "variants" (phương án hook khác).'); return
    base = base or safe_name(st.get('title', sid))
    nsc = len(glob.glob(os.path.join(ROOT, 'render', sid, 's*.mp4')))
    if nsc < 4: make_video(sid, f'{base} - hook 1.mp4')
    for i, v in enumerate(st['variants']):
        vid = f'{sid}__v{i + 2}'; t = dict(st); t.pop('variants', None)
        for k in ('teaser', 'hook', 'climax'):
            if k in v: t[k] = {**st.get(k, {}), **v[k]} if isinstance(v[k], dict) else v[k]
        json.dump(t, open(os.path.join(ROOT, 'stories', vid + '.json'), 'w', encoding='utf-8'), ensure_ascii=False)
        make_video_part = os.path.join(ROOT, 'render', vid); os.makedirs(make_video_part, exist_ok=True)
        start_server(); py('dumplines.py', vid); py('vo.py', vid); py('capture.py', vid, '0,1')
        for f in glob.glob(os.path.join(ROOT, 'render', sid, 's*.mp4')):
            b = os.path.basename(f)
            if b not in ('s00.mp4', 's01.mp4') and not b.endswith('.tmp.mp4'): shutil.copy(f, os.path.join(make_video_part, b))
        py('audio.py', vid, 60); dest = final(vid, f'{base} - hook {i + 2}.mp4'); say(f'✅ {dest}')

def ensure_vieneu():
    if run([VPY, '-c', 'import vieneu'], check=False, quiet=True).returncode == 0: return
    work('Cài VieNeu-TTS (lần đầu, có thể mất vài phút)…'); run([VPY, '-m', 'pip', 'install', '-q', 'vieneu'])

def vieneu_video(sid, voice='Thiện Minh', name=None):
    ensure_vieneu(); start_server(); py('make_job.py', sid)
    work(f'Tạo giọng VieNeu "{voice}" (lần đầu sẽ tải mô hình từ HuggingFace)…')
    run([VPY, os.path.join(ROOT, 'vieneu', 'lam_giong.py'), os.path.join('jobs', sid + '.json'), '--voice', voice], cwd=os.path.join(ROOT, 'vieneu'))
    return make_video(sid, name, voice_zip=os.path.join(ROOT, 'vieneu', f'giong_{sid}.zip'))

def compile_long(files, name):
    tmp = os.path.join(ROOT, 'render', '_long'); shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    parts, chapters, t = [], [], 0
    for i, f in enumerate(files, 1):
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
        parts += [card, vid]; chapters.append(f'{t // 60:02d}:{t % 60:02d} {title}'); t += 62
    lst = os.path.join(tmp, 'list.txt'); open(lst, 'w', encoding='utf-8').write(''.join(f"file '{p.replace(chr(92), '/')}'\n" for p in parts))
    dest = os.path.join(ROOT, 'out', name)
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', dest])
    open(os.path.splitext(dest)[0] + ' - chuong.txt', 'w', encoding='utf-8').write('\n'.join(chapters) + '\n')
    say(f'✅ {dest}\n' + '\n'.join(chapters))

def paste_story():
    text = ''
    try:
        import tkinter; r = tkinter.Tk(); r.withdraw(); text = r.clipboard_get(); r.destroy()
    except Exception: pass
    if not text.strip().startswith('{'):
        say('Không thấy kịch bản JSON trong clipboard. Trên trang xưởng phim, bấm "📋 Chép kịch bản JSON" rồi chọn lại mục này.'); return None
    try: d = json.loads(text)
    except Exception as ex: say(f'JSON không hợp lệ: {ex}'); return None
    if 'scenes' not in d or 'teams' not in d: say('Đây không phải kịch bản Game So Sánh.'); return None
    slug = re.sub(r'[^a-z0-9]+', '-', strip_accents(d.get('title', 'kich-ban')).lower()).strip('-')[:40] or 'kich-ban'
    p = os.path.join(ROOT, 'stories', slug + '.json'); n = 2
    while os.path.exists(p): p = os.path.join(ROOT, 'stories', f'{slug}-{n}.json'); n += 1
    json.dump(d, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    sid = os.path.splitext(os.path.basename(p))[0]; say(f'✅ Đã lưu stories/{sid}.json — "{d.get("title", "")}"'); return sid

def strip_accents(s):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFD', s.replace('đ', 'd').replace('Đ', 'D')) if unicodedata.category(c) != 'Mn')

def update_app():
    work('Tải bản mới nhất từ GitHub…')
    tmp = tempfile.mkdtemp(); arc = os.path.join(tmp, 'main.zip'); download(REPO_ZIP, arc, 'bản cập nhật')
    extract(arc, tmp); src = [os.path.join(tmp, d) for d in os.listdir(tmp) if os.path.isdir(os.path.join(tmp, d))][0]
    for dp, dns, fns in os.walk(src):
        rel = os.path.relpath(dp, src)
        for fn in fns:
            dst = os.path.join(ROOT, rel, fn)
            if rel.split(os.sep)[0] == 'stories' and os.path.exists(dst): continue   # giữ kịch bản của bạn
            os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(os.path.join(dp, fn), dst)
    shutil.rmtree(tmp, ignore_errors=True); ok('Đã cập nhật. Khởi động lại…')
    sys.exit(subprocess.call([VPY, os.path.abspath(__file__)] + sys.argv[1:], env=env()))

def open_path(p):
    try:
        if IS_WIN: os.startfile(p)
        elif IS_MAC: subprocess.run(['open', p])
        else: subprocess.run(['xdg-open', p], stderr=subprocess.DEVNULL)
    except Exception: say(p)

# ---------------------------------------------------------------- menu
def pick_story(prompt='Chọn kịch bản số'):
    items = stories()
    for i, (sid, title, d) in enumerate(items, 1):
        tag = ' 🎲' if d.get('sim') else ''; tag += f' 🔀{len(d["variants"]) + 1}' if d.get('variants') else ''
        say(f'   {i:2d}. {title}{tag}   [{sid}]')
    v = input(f'{prompt} (Enter = quay lại): ').strip()
    if not v.isdigit() or not 1 <= int(v) <= len(items): return None
    return items[int(v) - 1][0]

VOICES = ['Thiện Minh', 'Adam bựa', 'Trúc Ly', 'Hải Đăng', 'Mai Anh', 'Thùy Dung', 'Quang Sơn', 'Ngọc Trân', 'Ngọc Huyền', 'Thái Sơn']

def menu():
    port = start_server()
    while True:
        say('\n' + '═' * 56)
        say('  🎮 GAME SO SÁNH — XƯỞNG PHIM CHIBI 3D')
        say('═' * 56)
        say('  1. Mở xưởng phim trong trình duyệt (xem game diễn)')
        say('  2. Xuất video từ kịch bản (giọng đọc tạm)')
        say('  3. Xuất video với giọng VieNeu-TTS (giọng xuất bản)')
        say('  4. Thử nhiều hook (A/B) cho một kịch bản')
        say('  5. Lấy kịch bản vừa chép từ trang web (clipboard)')
        say('  6. Xuất hàng loạt nhiều kịch bản')
        say('  7. Ghép nhiều video thành bản YouTube 16:9')
        say('  8. Mở thư mục video đã xuất')
        say('  9. Kiểm tra / cài lại môi trường')
        say('  U. Cập nhật phần mềm từ GitHub')
        say('  0. Thoát')
        c = input('Chọn: ').strip().lower()
        try:
            if c == '1':
                url = f'http://localhost:{port}/web/'; say(f'Mở {url}  (cửa sổ này phải mở trong lúc dùng)'); webbrowser.open(url)
            elif c == '2':
                sid = pick_story()
                if sid: make_video(sid); open_path(os.path.join(ROOT, 'out'))
            elif c == '3':
                sid = pick_story()
                if not sid: continue
                for i, v in enumerate(VOICES, 1): say(f'   {i:2d}. {v}')
                v = input('Chọn giọng (Enter = Thiện Minh, hoặc gõ tên giọng khác): ').strip()
                voice = VOICES[int(v) - 1] if v.isdigit() and 1 <= int(v) <= len(VOICES) else (v or 'Thiện Minh')
                vieneu_video(sid, voice); open_path(os.path.join(ROOT, 'out'))
            elif c == '4':
                sid = pick_story()
                if sid: make_variants(sid); open_path(os.path.join(ROOT, 'out'))
            elif c == '5':
                sid = paste_story()
                if sid and input('Xuất video ngay? (c/k): ').strip().lower() in ('c', 'y', 'co', 'có'): make_video(sid); open_path(os.path.join(ROOT, 'out'))
            elif c == '6':
                items = stories()
                for i, (sid, title, _) in enumerate(items, 1): say(f'   {i:2d}. {title}')
                v = input('Các số cách nhau dấu phẩy, hoặc "all": ').strip().lower()
                idx = range(1, len(items) + 1) if v == 'all' else [int(x) for x in re.findall(r'\d+', v)]
                for i in idx:
                    if 1 <= i <= len(items): make_video(items[i - 1][0])
                open_path(os.path.join(ROOT, 'out'))
            elif c == '7':
                vids = sorted(glob.glob(os.path.join(ROOT, 'out', '*.mp4')))
                for i, f in enumerate(vids, 1): say(f'   {i:2d}. {os.path.basename(f)}')
                idx = [int(x) for x in re.findall(r'\d+', input('Các số theo thứ tự muốn ghép: '))]
                files = [vids[i - 1] for i in idx if 1 <= i <= len(vids)]
                if files: compile_long(files, safe_name(input('Tên video (Enter = Tuyen tap): ').strip() or 'Tuyen tap') + '.mp4'); open_path(os.path.join(ROOT, 'out'))
            elif c == '8': open_path(os.path.join(ROOT, 'out'))
            elif c == '9': s = load_settings(); s['state'] = {}; save_settings(s); setup()
            elif c == 'u': update_app()
            elif c in ('0', 'q', 'exit'): return
        except KeyboardInterrupt: say('\n(Đã dừng)')
        except Exception as ex: bad(str(ex))

def main():
    ensure_venv()
    args = sys.argv[1:]
    cmd = args[0] if args else 'menu'
    if cmd == 'update': update_app()
    ready = setup()
    if cmd == 'setup': return
    if not ready and cmd == 'menu' and input('Vẫn mở menu? (c/k): ').strip().lower() not in ('c', 'y'): return
    if cmd == 'make': make_video(args[1], args[2] if len(args) > 2 else None)
    elif cmd == 'vieneu': vieneu_video(args[1], args[2] if len(args) > 2 else 'Thiện Minh', args[3] if len(args) > 3 else None)
    elif cmd == 'ab': make_variants(args[1])
    elif cmd == 'web': port = start_server(); webbrowser.open(f'http://localhost:{port}/web/'); input('Đang chạy xưởng phim. Enter để thoát…')
    else: menu()

if __name__ == '__main__':
    try: main()
    except KeyboardInterrupt: pass
