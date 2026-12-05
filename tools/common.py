"""Shared paths/settings for the Python tools. Override with environment variables if needed."""
import os
ROOT = os.environ.get('GSS_ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RENDER = os.path.join(ROOT, 'render')
OUT = os.path.join(ROOT, 'out')
PORT = int(os.environ.get('GSS_PORT', '8123'))
URL = f'http://localhost:{PORT}/index.html'
MODEL_DIR = os.environ.get('GSS_TTS_MODEL', os.path.join(ROOT, 'models', 'vits-piper-vi_VN-vais1000-medium'))
for d in (RENDER, OUT, os.path.join(ROOT, 'timing'), os.path.join(ROOT, 'audio')): os.makedirs(d, exist_ok=True)

async def launch(p):
    """Start Chromium for frame capture.
    CHROME_PATH = browser executable; GSS_CHANNEL = installed browser channel (msedge, chrome);
    GSS_GPU=1 = prefer the real GPU (falls back to SwiftShader), otherwise force SwiftShader (servers without GPU)."""
    if os.environ.get('GSS_GPU') == '1': args = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-webgl']
    else: args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    exe, ch = os.environ.get('CHROME_PATH'), os.environ.get('GSS_CHANNEL')
    if exe: return await p.chromium.launch(executable_path=exe, args=args)
    if ch: return await p.chromium.launch(channel=ch, args=args)
    return await p.chromium.launch(args=args)
