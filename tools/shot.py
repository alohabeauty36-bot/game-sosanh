import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT, RENDER, OUT, URL, MODEL_DIR, launch
import sys, asyncio, base64, time
from playwright.async_api import async_playwright
scn = sys.argv[1]; times = [float(x) for x in sys.argv[2].split(',')]; outp = sys.argv[3]
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        pg = await b.new_page(viewport={'width':1080,'height':1920})
        pg.on('console', lambda m: print('CONSOLE', m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: print('PAGEERR', e))
        await pg.goto(f'{URL}?s={scn}&capture=1')
        await pg.wait_for_function('window.ready===true', timeout=60000)
        for t in times:
            t0=time.time(); d = await pg.evaluate(f'window.renderFrame({t})'); 
            open(f'{outp}_{t:05.1f}.jpg','wb').write(base64.b64decode(d.split(',')[1])); print(t, round(time.time()-t0,2),'s')
        await b.close()
asyncio.run(main())
