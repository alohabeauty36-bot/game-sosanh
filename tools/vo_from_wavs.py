"""Build VO track + caption timing from VieNeu wavs. usage: vo_from_wavs.py <id> <zip_or_dir>"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT, RENDER, OUT, URL, MODEL_DIR, launch
import sys, json, zipfile, os, subprocess, tempfile, numpy as np, soundfile as sf, soxr
sid, src = sys.argv[1], sys.argv[2]
d = src
if src.endswith('.zip'):
    d = tempfile.mkdtemp(prefix='vo_'); zipfile.ZipFile(src).extractall(d)
man = json.load(open(os.path.join(d, 'manifest.json'), encoding='utf-8'))
scenes = json.load(open(f'{ROOT}/timing/{sid}.lines.json'))
SR = 44100
def load(fn, tempo=1.0):
    p = os.path.join(d, fn)
    if tempo > 1.001:
        q = p + f'.t{tempo:.2f}.wav'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-af', f'atempo={tempo:.3f}', q], check=True); p = q
    x, sr = sf.read(p, dtype='float32')
    if x.ndim > 1: x = x.mean(1)
    if sr != SR: x = soxr.resample(x, sr, SR)
    idx = np.where(np.abs(x) > .01)[0]
    if len(idx): x = x[max(0, idx[0] - int(.02 * SR)): idx[-1] + int(.06 * SR)]
    return x
total = sum(s['dur'] for s in scenes)
track = np.zeros(int((total + 1) * SR), np.float32); out = {'scenes': []}; start = 0.0
byscene = {}
for f in man['files']: byscene.setdefault(f['scene'], []).append(f)
for si, s in enumerate(scenes):
    files = sorted(byscene.get(si, []), key=lambda f: f['k'])
    delay = s.get('delay') if s.get('delay') is not None else (.25 if si == 0 else .45)
    clips = [load(f['file']) for f in files]
    gaps = [(.24 if f['say'].rstrip().endswith(('.', '?', '!', '…', ':')) else .1) for f in files]
    avail = s['dur'] - .25 - delay
    need = sum(len(c) / SR for c in clips) + sum(gaps[:-1])
    tempo = 1.0
    if need > avail:
        gaps = [.06] * len(gaps); need = sum(len(c) / SR for c in clips) + .06 * (len(clips) - 1)
        if need > avail:
            tempo = min(1.35, need / avail); clips = [load(f['file'], tempo) for f in files]
    t = delay; chunks = []
    for c, f, g in zip(clips, files, gaps):
        i0 = int((start + t) * SR); n = min(len(c), len(track) - i0); track[i0:i0 + n] += c[:n]
        chunks.append({'text': f['show'], 't0': round(t, 3), 't1': round(t + len(c) / SR, 3)}); t += len(c) / SR + g
    for k in range(len(chunks) - 1): chunks[k]['t1'] = chunks[k + 1]['t0']
    if chunks: chunks[-1]['t1'] = round(min(s['dur'] - .05, chunks[-1]['t1'] + .6), 3)
    print(f'scene {si}: dur {s["dur"]} speech end {t:.2f} tempo {tempo:.2f}')
    out['scenes'].append({'chunks': chunks}); start += s['dur']
peak = np.max(np.abs(track)) or 1; track = track / peak * .95
sf.write(f'{ROOT}/audio/{sid}_vo.wav', track[:int(total * SR)], SR)
json.dump(out, open(f'{ROOT}/timing/{sid}.json', 'w'), ensure_ascii=False, indent=1)
print('voice:', man.get('voice'))
