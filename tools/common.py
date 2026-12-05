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
    """Start Chromium for frame capture. CHROME_PATH = custom browser; GSS_GPU=1 = use the real GPU instead of SwiftShader."""
    args = [] if os.environ.get('GSS_GPU') == '1' else ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    exe = os.environ.get('CHROME_PATH')
    return await p.chromium.launch(executable_path=exe, args=args) if exe else await p.chromium.launch(args=args)
