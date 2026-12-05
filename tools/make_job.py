"""Tạo file job cho VieNeu-TTS (vieneu/jobs/<id>.json) từ một kịch bản. usage: make_job.py <story-id>"""
import os, sys, json, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT
sid = sys.argv[1]
lines = os.path.join(ROOT, 'timing', f'{sid}.lines.json')
if not os.path.exists(lines): subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'dumplines.py'), sid], check=True)
os.makedirs(os.path.join(ROOT, 'vieneu', 'jobs'), exist_ok=True)
out = os.path.join(ROOT, 'vieneu', 'jobs', f'{sid}.json')
json.dump({'id': sid, 'scenes': json.load(open(lines))}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('job ->', out)
