import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT, RENDER, OUT, URL, MODEL_DIR, launch
import sys, asyncio, base64, json, subprocess, os, time
from playwright.async_api import async_playwright
scn = sys.argv[1]; out = os.path.join(RENDER, scn); os.makedirs(out, exist_ok=True)
only = [int(x) for x in sys.argv[2].split(',')] if len(sys.argv) > 2 else None
FPS = 30
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        pg = await b.new_page(viewport={'width':1080,'height':1920})
        pg.on('pageerror', lambda e: print('PAGEERR', e, flush=True))
        await pg.goto(f'{URL}?s={scn}&capture=1')
        await pg.wait_for_function('window.ready===true', timeout=60000)
        json.dump(await pg.evaluate('window.sfx()'), open(f'{out}/sfx.json','w'))
        open(f'{out}/duration.txt', 'w').write(str(await pg.evaluate('window.duration')))   # audio.py đọc để trộn đúng độ dài
        scenes = await pg.evaluate('window.engine.scn.scenes.map(s=>[s.start,s.dur])')
        for si,(st,dur) in enumerate(scenes):
            if only is not None and si not in only: continue
            tmp=f'{out}/s{si:02d}.tmp.mp4'; fin=f'{out}/s{si:02d}.mp4'
            ff = subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-framerate',str(FPS),'-c:v','mjpeg','-i','-',
                '-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-r',str(FPS),tmp], stdin=subprocess.PIPE)
            n=round(dur*FPS); t0=time.time()
            for f in range(n):
                t = st + f/FPS
                d = await pg.evaluate(f'window.renderFrame({t:.5f}, .92)')
                ff.stdin.write(base64.b64decode(d[23:]))
            ff.stdin.close(); rc=ff.wait()
            if rc==0: os.replace(tmp,fin)
            print(f'{scn} scene {si} {n} frames {time.time()-t0:.0f}s rc={rc}', flush=True)
        await b.close()
asyncio.run(main())
