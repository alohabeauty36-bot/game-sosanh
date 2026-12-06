"""Synthesize background music + SFX, mix with voiceover. usage: audio.py <scenario-id> [duration]
(không ghi duration → đọc render/<id>/duration.txt do capture.py ghi = độ dài thật của video)"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT, RENDER, OUT, URL, MODEL_DIR, launch
import sys, json, numpy as np, soundfile as sf
SR = 44100
sid = sys.argv[1]
def _dur():
    if len(sys.argv) > 2: return float(sys.argv[2])
    try: return float(open(os.path.join(RENDER, sid, 'duration.txt')).read())
    except (OSError, ValueError): raise SystemExit(f'Thiếu render/{sid}/duration.txt — chạy tools/capture.py {sid} trước (hoặc ghi độ dài: audio.py {sid} 63)')
DUR = _dur()
rng = np.random.default_rng(7 if sid == 'toan-ly' else 11)
N = int(DUR * SR)

def env_ad(n, a=.005, d=.3):
    t = np.arange(n) / SR
    return np.minimum(1, t / a) * np.exp(-t / d)

def pluck(freq, dur, bright=.5):
    n = int(dur * SR); p = max(2, int(SR / freq))
    buf = rng.uniform(-1, 1, p) * .5
    out = np.zeros(n)
    # Karplus-Strong vectorized-ish
    y = np.zeros(n + p); y[:p] = buf
    for i in range(p, n + p):
        y[i] = .996 * (bright * y[i - p] + (1 - bright) * y[i - p + 1] if i - p + 1 < i else y[i - p])
    return y[p:] * np.exp(-np.arange(n) / SR / 1.2)

def tone(freq, dur, harm=(1, .3, .1), d=.25):
    n = int(dur * SR); t = np.arange(n) / SR
    s = sum(a * np.sin(2 * np.pi * freq * (k + 1) * t) for k, a in enumerate(harm))
    return s * env_ad(n, .003, d)

def put(buf, x, t, g=1.0):
    i = int(t * SR)
    if i >= len(buf): return
    x = x[: len(buf) - i]; buf[i:i + len(x)] += x * g

def midi(m): return 440 * 2 ** ((m - 69) / 12)

# ---------- music (mood-aware)
events_all = json.load(open(f'{RENDER}/{sid}/sfx.json'))
moods = sorted([(e['t'], e['mood']) for e in events_all if e['type'] == 'mood'])
def mood_at(t):
    m = 'happy'
    for mt, mm in moods:
        if mt <= t + 1e-3: m = mm
    return m
BPM = 112 if sid == 'toan-ly' else 118
beat = 60 / BPM; bar = beat * 4
PROG = {'happy': [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]], 'epic': [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
        'tense': [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]], 'sad': [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]}
CHORD_ROOT = {'happy': [48, 43, 45, 41], 'epic': [48, 43, 45, 41], 'tense': [45, 41, 38, 40], 'sad': [45, 41, 36, 43]}
music = np.zeros(N + SR * 2)
pluck_cache = {}
def pl(m):
    if m not in pluck_cache: pluck_cache[m] = pluck(midi(m), 1.2, .5)
    return pluck_cache[m]
def kick(t, g=.45):
    n = int(.18 * SR); tt = np.arange(n) / SR; put(music, np.sin(2 * np.pi * (110 * np.exp(-tt * 30) + 45) * tt) * np.exp(-tt * 18), t, g)
def hat(t, g=.07):
    hn = int(.05 * SR); put(music, rng.uniform(-1, 1, hn) * np.exp(-np.arange(hn) / SR * 90), t, g)
def snare(t, g=.09):
    sn = int(.15 * SR); put(music, rng.uniform(-1, 1, sn) * np.exp(-np.arange(sn) / SR * 25), t, g)
def pad(freqs, t, dur, g):
    n = int(dur * SR); tt = np.arange(n) / SR; env = np.minimum(1, tt / .4) * np.minimum(1, (dur - tt) / .5)
    put(music, sum(np.sin(2 * np.pi * midi(m) * tt) + .3 * np.sin(4 * np.pi * midi(m) * tt) for m in freqs) * env, t, g)
pent = {'happy': [72, 74, 76, 79, 81, 84], 'epic': [72, 74, 76, 79, 81, 84], 'tense': [69, 71, 72, 76, 77], 'sad': [69, 72, 74, 76]}
nb = int(DUR / bar) + 1
for b in range(nb):
    t0 = b * bar; md = mood_at(t0 + .05); ch = PROG[md][b % 4]; r = CHORD_ROOT[md][b % 4]
    if md in ('happy', 'epic'):
        pat = [(0, 0), (1, 0), (1.5, 1), (2.5, 1), (3, 0), (3.5, 1)] if md == 'happy' else [(x / 2, x % 2) for x in range(8)]
        for pos, up in pat:
            for j, m in enumerate(ch[::-1] if up else ch): put(music, pl(m), t0 + pos * beat + j * .012, (.16 if not up else .1) * (1.15 if md == 'epic' else 1))
        for q in range(4):
            put(music, tone(midi(r if q % 2 == 0 else r + 7), beat * .9, (1, .5, .2), .18), t0 + q * beat, .32 if md == 'happy' else .42)
            if md == 'epic' or q in (0, 2): kick(t0 + q * beat, .5 if md == 'epic' else .45)
            hat(t0 + (q + .5) * beat)
            if q in (1, 3): snare(t0 + q * beat, .09 if md == 'happy' else .16)
        if md == 'epic': pad([m + 12 for m in ch], t0, bar, .05)
    elif md == 'tense':
        pad([m - 12 for m in ch], t0, bar, .07)
        for e in range(8): put(music, tone(midi(r), beat * .45, (1, .6, .3), .1), t0 + e * beat / 2, .3)
        for q in range(4):
            kick(t0 + q * beat, .4)
            for h in range(4): hat(t0 + (q + h / 4) * beat, .04)
    else:  # sad
        pad(ch, t0, bar, .09); put(music, tone(midi(r), bar * .9, (1, .4), .9), t0, .22)
    nmel = {'happy': 8, 'epic': 8, 'tense': 4, 'sad': 3}[md]
    for e in range(nmel):
        if rng.random() < (.55 if md != 'sad' else .8):
            m = int(rng.choice(pent[md])) - (12 if rng.random() < .2 else 0)
            put(music, tone(midi(m), .5 if md != 'sad' else 1.2, (1, 0, .25, 0, .08), .14 if md != 'sad' else .5), t0 + e * bar / nmel, .12)
music = music[:N]
fade = int(1.2 * SR); music[-fade:] *= np.linspace(1, 0, fade)
music[: int(.3 * SR)] *= np.linspace(0, 1, int(.3 * SR))

# ---------- sfx
sfx = np.zeros(N + SR * 3)
def noise(n): return rng.uniform(-1, 1, n)
def lp(x, a):  # one-pole lowpass
    y = np.zeros_like(x); acc = 0; arr = np.broadcast_to(a, x.shape)
    for i in range(len(x)): acc += arr[i] * (x[i] - acc); y[i] = acc
    return y
def S_pop():
    n = int(.12 * SR); t = np.arange(n) / SR; f = 500 + 900 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 28)
def S_blip():
    n = int(.09 * SR); t = np.arange(n) / SR; return np.sin(2 * np.pi * (900 + 600 * t / .09) * t) * np.exp(-t * 35)
def S_whoosh():
    n = int(.45 * SR); t = np.arange(n) / SR; e = np.sin(np.pi * t / .45) ** 2
    return lp(noise(n), .12) * e * 2.2
def S_slam():
    n = int(.35 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * (90 * np.exp(-t * 8) + 50) * t) * np.exp(-t * 9) + lp(noise(n), .3) * np.exp(-t * 25) * .6)
def S_crash():
    n = int(1.1 * SR); t = np.arange(n) / SR
    s = lp(noise(n), .25) * np.exp(-t * 3.5)
    for k in range(6): s += np.roll(np.sin(2 * np.pi * (180 + 90 * k) * t) * np.exp(-t * 14), int(k * .08 * SR)) * .4
    return s
def S_splash():
    n = int(.9 * SR); t = np.arange(n) / SR; return lp(noise(n), .5) * np.exp(-t * 4) * (1 - np.exp(-t * 60))
def S_boing():
    n = int(.4 * SR); t = np.arange(n) / SR; f = 220 + 160 * np.sin(t * 40) * np.exp(-t * 6)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7)
def S_thunder():
    n = int(2.2 * SR); t = np.arange(n) / SR; return lp(noise(n), .04) * np.exp(-t * 1.6) * (1 - np.exp(-t * 40)) * 4
def S_firework():
    n = int(1.0 * SR); t = np.arange(n) / SR; s = lp(noise(n), .6) * np.exp(-t * 7) * 1.2
    cr = noise(n) * (rng.random(n) < .004) * np.exp(-t * 2.5); return s + cr * 1.5
def S_rocket():
    n = int(2.6 * SR); t = np.arange(n) / SR; return lp(noise(n), .08 + .1 * t / 2.6) * np.minimum(1, t * 2) * np.exp(-np.maximum(0, t - 1.6) * 3) * 3
def S_build():
    out = np.zeros(int(1.0 * SR))
    for k in range(4):
        n = int(.08 * SR); t = np.arange(n) / SR; h = (np.sin(2 * np.pi * 700 * t) + lp(noise(n), .5)) * np.exp(-t * 60)
        put(out, h, k * .22, .8)
    return out
def S_rewind():
    n = int(.55 * SR); t = np.arange(n) / SR; f = 1800 * np.exp(-t * 4) + 120
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * .5 + lp(noise(n), .3) * .6) * np.minimum(1, t * 20) * np.exp(-t * 2)
def S_impact():
    n = int(1.2 * SR); t = np.arange(n) / SR
    return np.sin(2 * np.pi * (55 + 30 * np.exp(-t * 8)) * t) * np.exp(-t * 2.2) * 1.3 + lp(noise(n), .2) * np.exp(-t * 12) * .5
def S_babble(n, pitch, seed):
    r = np.random.default_rng(seed); out = np.zeros(int((n * .11 + .2) * SR))
    for k in range(n):
        d = .07 + r.random() * .05; m = int(d * SR); t = np.arange(m) / SR
        f0 = (330 + r.random() * 180) * pitch; f = f0 * (1 + .25 * np.sin(2 * np.pi * (6 + r.random() * 4) * t))
        ph = 2 * np.pi * np.cumsum(f) / SR; v = np.sin(ph) + .45 * np.sin(2 * ph) + .2 * np.sign(np.sin(ph)) * .5
        env = np.sin(np.pi * np.arange(m) / m) ** .7
        put(out, v * env * .5, k * .105, 1)
    return out
def S_upgrade():
    out = np.zeros(int(.9 * SR))
    for k, m in enumerate([72, 76, 79, 84]): put(out, tone(midi(m), .5, (1, .3, .15), .25), k * .08, .5)
    return out
def S_whistle():
    n = int(1.3 * SR); t = np.arange(n) / SR; f = 1400 * np.exp(-t * 1.1) + 300
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * .35 * np.minimum(1, t * 5) + lp(noise(n), .4) * .25 * t
def S_explosion():
    n = int(2.0 * SR); t = np.arange(n) / SR
    return lp(noise(n), .12) * np.exp(-t * 2.2) * 3 + np.sin(2 * np.pi * (60 * np.exp(-t * 3) + 30) * t) * np.exp(-t * 2.5) * 1.2
def S_rumble(d):
    n = int(d * SR); t = np.arange(n) / SR
    return lp(noise(n), .03) * 5 * np.minimum(1, t * 3) * np.minimum(1, (d - t) / .8)
def S_flood(d):
    n = int(d * SR); t = np.arange(n) / SR
    return lp(noise(n), .25) * .8 * np.sin(np.pi * t / d) ** .5
def S_powerdown():
    n = int(.9 * SR); t = np.arange(n) / SR; f = 600 * np.exp(-t * 3) + 40
    return np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * .25 * np.exp(-t * 2)
def S_squish():
    n = int(.25 * SR); t = np.arange(n) / SR; f = 180 + 300 * np.exp(-t * 20)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 14) * .8
# tiếng lao động & sự sống nền (khớp src/audio.js)
def S_hammer():
    n = int(.1 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 1250 * t) + .5 * np.sin(2 * np.pi * 2600 * t)) * np.exp(-t * 45) + lp(noise(n), .6) * np.exp(-t * 90) * .5
def S_chop():
    n = int(.18 * SR); t = np.arange(n) / SR; f = 90 + 100 * np.exp(-t * 20)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 22) + lp(noise(n), .2) * np.exp(-t * 30) * .8
def S_mine():
    n = int(.32 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 1900 * t) + .6 * np.sin(2 * np.pi * 2900 * t)) * np.exp(-t * 35) * .8 + lp(noise(n), .15) * np.exp(-t * 10) * .5
def S_shovel():
    n = int(.34 * SR); t = np.arange(n) / SR; scrape = (noise(n) - lp(noise(n), .3)) * np.sin(np.pi * np.minimum(1, t / .24)) * (t < .24)
    return scrape * .8 + lp(noise(n), .05) * np.exp(-np.maximum(0, t - .2) * 25) * (t > .2) * 1.5
def S_saw():
    n = int(.22 * SR); t = np.arange(n) / SR; x = noise(n) - lp(noise(n), .45)
    return x * np.sin(np.pi * t / .22) * .7
def S_chirp(seed):
    r = np.random.default_rng(seed); out = np.zeros(int(.45 * SR))
    for k in range(3):
        m = int(.07 * SR); t = np.arange(m) / SR; f0 = 2600 + r.random() * 900; f = f0 * (1 + .5 * t / .07)
        put(out, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t / .07), k * .11, .5)
    return out
def S_plop():
    n = int(.22 * SR); t = np.arange(n) / SR; f = 650 * (1 + t / .08) * (t < .08) + 1300 * (t >= .08)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 30) + lp(noise(n), .4) * np.exp(-t * 15) * .3
def S_moo():
    n = int(.95 * SR); t = np.arange(n) / SR; f = 150 + 15 * np.sin(np.pi * t / .95) - 30 * t
    ph = np.cumsum(f) / SR; saw = 2 * (ph % 1) - 1
    return lp(saw, .08) * np.minimum(1, t / .12) * np.exp(-np.maximum(0, t - .6) * 6) * 2.5
def S_cart():
    out = np.zeros(int(.6 * SR))
    for k in range(6): m = int(.05 * SR); x = noise(m) * np.exp(-np.arange(m) / SR * 80); put(out, x - lp(x, .3), k * .08, .5)
    return out
def S_tick(hi):
    n = int(.05 * SR); t = np.arange(n) / SR; f = 2400 if hi else 1500
    x = noise(n); return np.sign(np.sin(2 * np.pi * f * t)) * np.exp(-t * 120) * .5 + (x - lp(x, .5)) * np.exp(-t * 160)
LIB = {'rewind': (S_rewind(), .6), 'impact': (S_impact(), .7), 'pop': (S_pop(), .5), 'blip': (S_blip(), .25), 'whoosh': (S_whoosh(), .55), 'slam': (S_slam(), .6), 'crash': (S_crash(), .7), 'splash': (S_splash(), .6),
       'boing': (S_boing(), .3), 'thunder': (S_thunder(), .9), 'firework': (S_firework(), .45), 'rocket': (S_rocket(), .6), 'build': (S_build(), .4)}
WCACHE = {}
events = [e for e in events_all if e['type'] != 'mood']
events = [e for e in events if e['t'] == e['t']]
for e in events:
    if e['type'] == 'rain':
        n = int(e['dur'] * SR); t = np.arange(n) / SR
        r = lp(noise(n), .35) * .22 * np.minimum(1, t / .5) * np.minimum(1, (e['dur'] - t) / .6)
        put(sfx, r, e['t'], 1)
        continue
    ty = e['type']
    if ty == 'babble': put(sfx, S_babble(e.get('n', 5), e.get('pitch', 1), e.get('seed', 1)), e['t'], .32); continue
    if ty in ('eruption', 'quake'): put(sfx, S_rumble(e.get('dur', 2)), e['t'], .7); continue
    if ty == 'flood': put(sfx, S_flood(e.get('dur', 3)), e['t'], .6); continue
    work = {'hammer': (S_hammer, .22), 'chop': (S_chop, .32), 'mine': (S_mine, .22), 'shovel': (S_shovel, .25), 'saw': (S_saw, .14), 'plop': (S_plop, .12), 'moo': (S_moo, .22), 'cart': (S_cart, .12)}
    if ty in work:
        if ty not in WCACHE: WCACHE[ty] = work[ty][0]()
        put(sfx, WCACHE[ty], e['t'], work[ty][1] * e.get('g', 1)); continue
    if ty == 'tick':
        k = 'tick%d' % (1 if e.get('hi') else 0)
        if k not in WCACHE: WCACHE[k] = S_tick(e.get('hi'))
        put(sfx, WCACHE[k], e['t'], .2 * e.get('g', 1)); continue
    if ty == 'chirp': put(sfx, S_chirp(e.get('seed', 1)), e['t'], .1); continue
    extra = {'upgrade': (S_upgrade, .5), 'whistle': (S_whistle, .5), 'explosion': (S_explosion, .9), 'powerdown': (S_powerdown, .5), 'squish': (S_squish, .5)}
    if ty in extra: put(sfx, extra[ty][0](), e['t'], extra[ty][1]); continue
    if ty not in LIB: continue
    x, g = LIB[ty]; put(sfx, x, e['t'], g)
sfx = sfx[:N]

vo, vsr = sf.read(f'{ROOT}/audio/{sid}_vo.wav')
if vsr != SR:
    import numpy as _n
    idx = _n.arange(int(len(vo) * SR / vsr)) * vsr / SR
    vo = _n.interp(idx, _n.arange(len(vo)), vo)
vo = np.pad(vo, (0, max(0, N - len(vo))))[:N]
# ducking envelope from VO
envv = np.abs(vo); win = int(.15 * SR)
envv = np.convolve(envv, np.ones(win) / win, mode='same'); duck = 1 - .55 * np.clip(envv / .05, 0, 1)
mix = music * .55 * duck + sfx * .55 + vo * 1.0
mix = mix / max(1e-6, np.max(np.abs(mix))) * .95
sf.write(f'{RENDER}/{sid}/mix.wav', np.stack([mix, mix], 1).astype(np.float32), SR)
print('ok', len(events), 'sfx events')
