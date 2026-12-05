import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT, RENDER, OUT, URL, MODEL_DIR, launch
import sys, json, numpy as np, sherpa_onnx, soundfile as sf
M=MODEL_DIR
tts=sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=sherpa_onnx.OfflineTtsVitsModelConfig(
  model=f"{M}/vi_VN-vais1000-medium.onnx",tokens=f"{M}/tokens.txt",data_dir=f"{M}/espeak-ng-data", noise_scale=.6, noise_scale_w=.7),num_threads=2)))
SR=tts.sample_rate
def say(text, speed):
    a=tts.generate(text, sid=0, speed=speed); x=np.array(a.samples, dtype=np.float32)
    # trim silence
    idx=np.where(np.abs(x)>0.01)[0]
    if len(idx): x=x[max(0,idx[0]-int(.02*SR)):idx[-1]+int(.05*SR)]
    return x
sid=sys.argv[1]
scenes=json.load(open(f'{ROOT}/timing/{sid}.lines.json'))
total=sum(s['dur'] for s in scenes)
track=np.zeros(int((total+1)*SR),dtype=np.float32)
out={'scenes':[]}; start=0.0
for si,s in enumerate(scenes):
    delay = s.get('delay') if s.get('delay') is not None else (.25 if si==0 else .45)
    if not s['lines']: out['scenes'].append({'chunks':[]}); start+=s['dur']; continue
    for speed in [1.08,1.15,1.22,1.3,1.38,1.5]:
        clips=[say(l[0],speed) for l in s['lines']]
        gaps=[(.24 if l[0].rstrip().endswith(('.','?','!','…',':')) else .1) for l in s['lines']]
        need=delay+sum(len(c)/SR for c in clips)+sum(gaps[:-1])
        if need <= s['dur']-.12: break
    t=delay; chunks=[]
    for k,(c,l) in enumerate(zip(clips,s['lines'])):
        i0=int((start+t)*SR); track[i0:i0+len(c)]+=c*0.95
        chunks.append({'text':l[1],'t0':round(t,3),'t1':round(t+len(c)/SR,3)})
        t+=len(c)/SR+gaps[k]
    for k in range(len(chunks)-1): chunks[k]['t1']=chunks[k+1]['t0']
    chunks[-1]['t1']=round(min(s['dur']-.05, chunks[-1]['t1']+.6),3)
    print(f"scene {si}: dur {s['dur']} speech end {t:.2f} speed {speed}")
    out['scenes'].append({'chunks':chunks}); start+=s['dur']
sf.write(f'{ROOT}/audio/{sid}_vo.wav', track[:int(total*SR)], SR)
json.dump(out, open(f'{ROOT}/timing/{sid}.json','w'), ensure_ascii=False, indent=1)
