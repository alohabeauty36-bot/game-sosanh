import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT, RENDER, OUT, URL, MODEL_DIR, launch
import sys, json, asyncio
from playwright.async_api import async_playwright
sid=sys.argv[1]
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        pg = await b.new_page(viewport={'width':1080,'height':1920})
        await pg.goto(f'{URL}?s={sid}&capture=1')
        await pg.wait_for_function('window.ready===true', timeout=60000)
        json.dump(await pg.evaluate('window.lines()'), open(os.path.join(ROOT, 'timing', f'{sid}.lines.json'),'w'), ensure_ascii=False)
        await b.close()
asyncio.run(main())
