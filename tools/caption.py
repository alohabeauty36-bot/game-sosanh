"""Write platform captions for a story. usage: caption.py <story-id> <out.txt>"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT, RENDER, OUT, URL, MODEL_DIR, launch
import sys, json
sid, out = sys.argv[1], sys.argv[2]
s = json.load(open(f'{ROOT}/stories/{sid}.json', encoding='utf-8'))
title = s.get('title', 'Game So Sánh')
cap = s.get('caption') or title
tags = s.get('hashtags') or ['#gamesosanh', '#chibi', '#sosanh', '#xuhuong', '#fyp']
q = (s.get('ending') or {}).get('question', 'Bạn chọn phe nào?')
credit = s.get('credit')
lines = [
 '=== TIKTOK ===', f'{cap}' + (f' (Ý tưởng của {credit})' if credit else ''), ' '.join(tags), '',
 '=== YOUTUBE SHORTS ===', f'Tiêu đề: {title} #Shorts'[:100], f'Mô tả: {cap}\n{q} Bình luận bên dưới nhé!', ' '.join(tags + ['#Shorts']), '',
 '=== FACEBOOK / INSTAGRAM REELS ===', f'{cap}\n👉 {q}', ' '.join(t for t in tags if t != '#fyp') + ' #reels', '',
 '=== GHIM BÌNH LUẬN ===', f'{q} Gõ tên phe bạn chọn 👇 Ý tưởng tiếp theo? Comment để được làm video!',
]
open(out, 'w', encoding='utf-8').write('\n'.join(lines))
print('caption ->', out)
