// Compile a compact "story" (what Claude writes from any idea) into an engine scenario.
// Retention format: 1.6s cold open (climax teaser + rewind) → 6s hook → 6-8 fast scenes → 6s ending.
// Supports 2–4 teams, 6 biomes, technology eras and disasters.
import { simEvents } from './simulate.js';
import { storySeed, mapParams, riverFns, mapStyle, LANDS, FLORAS, BACKS } from './mapgen.js';
const BUILD_TYPES = ['home', 'hutMessy', 'hutNeat', 'house', 'farm', 'tent', 'lamppost', 'pile', 'crate', 'flag', 'tower', 'board', 'sign', 'campfire', 'tree', 'well', 'waterwheel'];
const ACTIONS = ['idle', 'wave', 'cheer', 'work', 'think', 'sit', 'eat', 'tired', 'panic', 'wander', 'dance', 'point', 'clap', 'study', 'sleep', 'cry', 'angry', 'dig', 'mine', 'carry', 'saw', 'chop', 'plant', 'fish', 'cook'];
const FACES = ['happy', 'cry', 'shock', 'love', 'angry', 'sleep', 'smug'];
const ACCS = ['glasses', 'cap', 'goggles', 'hardhat', 'sprout', 'crown', 'bow', 'tophat', 'helmet', 'headband'];
const TODS = ['day', 'sunset', 'night', 'storm'];
const MOODS = ['happy', 'tense', 'sad', 'epic'];
const BIOMES = ['island', 'desert', 'snow', 'jungle', 'volcano', 'mars'];
// Chuyển động máy quay đạo diễn chọn cho từng cảnh (áp lên góc máy theo "focus").
export const CAM_MOVES = ['static', 'dollyIn', 'dollyOut', 'pan', 'orbit', 'crane', 'lowAngle', 'topDown'];
const STRUCT = new Set(['home', 'hutMessy', 'hutNeat', 'house', 'tent']);
// cảnh "bình thường" của một phe → một phần dân làng làm việc thường ngày (không áp dụng khi ăn mừng, hoảng loạn, khóc…)
const CALM = new Set(['idle', 'work', 'think', 'wander', 'study', 'sit', 'eat', 'point', 'clap', 'dig', 'mine', 'saw', 'chop', 'plant', 'carry', 'fish', 'cook']);
const KEYS = ['A', 'B', 'C', 'D'];
const COLORS = ['#3d7dd8', '#ff8c1a', '#2fbf5f', '#c04bd8'];
// Độ dài video (12/2026): dài theo câu chuyện, từ hơn 1 phút (đủ điều kiện TikTok Creator Rewards) tới dưới 3 phút —
// mỗi cảnh tự dài đủ để đọc HẾT lời thong thả và để cảm xúc lắng (không bị cụt), xem validateStory().
export const VIDEO_SECONDS = 63;                     // độ dài 2 kịch bản viết tay đời đầu (padScenario)
export const MIN_SECONDS = 61, MAX_SECONDS = 178;    // cả video: > 1 phút, < 3 phút
export const MAX_SCENES = 16;
const VO_RATE = 1.05;                                // tốc độ đọc khi xếp thời lượng (1 = bình thường; trước đây bị ép tới 1,45 cho vừa 63 giây)
const TEASER = 1.6, HOOK = 6, END = 7;               // tối thiểu của mở đầu / kết; dài thêm nếu lời đọc dài
const r1 = x => Math.round(x * 10) / 10;

// Kéo dài cảnh cuối của kịch bản viết tay đời đầu (src/scenarios/, dài 60 s) cho đủ VIDEO_SECONDS.
// Không sửa đối tượng gốc: máy quay và chữ lớn của cảnh cuối giãn theo thời lượng mới.
export function padScenario(scn, total = VIDEO_SECONDS) {
  const cur = scn.scenes.reduce((a, s) => a + s.dur, 0), extra = Math.round((total - cur) * 100) / 100;
  if (extra <= 0) return scn;
  const last = scn.scenes.at(-1), d0 = last.dur, d1 = d0 + extra, k = d1 / d0;
  const end = { ...last, dur: d1 };
  if (Array.isArray(last.cam)) end.cam = last.cam.map(c => ({ ...c, t: c.t * k }));
  if (Array.isArray(last.big)) end.big = last.big.map(b => Array.isArray(b.at) && b.at[1] >= d0 - .5 ? { ...b, at: [b.at[0], d1 + .1] } : b);
  return { ...scn, scenes: [...scn.scenes.slice(0, -1), end] };
}

// Cắt chuỗi theo độ dài mà không chẻ đôi emoji (emoji = 2 đơn vị UTF-16; chẻ đôi sẽ để lại "nửa ký tự" như \ud83c
// làm máy lưu kịch bản báo lỗi "surrogates not allowed"). Bỏ luôn nửa emoji lẻ có sẵn trong chữ dán vào.
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export const cut = (s, n) => { s = String(s ?? '').replace(LONE, ''); if (s.length <= n) return s; s = s.slice(0, n); return /[\uD800-\uDBFF]$/.test(s) ? s.slice(0, -1) : s; };
const str = (v, n = 80, d = '') => cut((typeof v === 'string' ? v : d).replace(/[<>]/g, ''), n);
const num = (v, a, b, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d; };
const color = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
const pick = (v, list, d) => (list.includes(v) ? v : d);
const lines = v => (Array.isArray(v) ? v : []).slice(0, 6).map(l => Array.isArray(l) ? [str(l[0], 140), str(l[1] ?? l[0], 90)] : [str(l, 140), str(l, 90)]).filter(l => l[0]);
// Phân cảnh của đạo diễn: góc máy, mô tả hình ảnh, âm thanh, prompt AI tiếng Anh (chỉ để làm bảng phân cảnh, trừ "cam").
const shotOf = x => x && typeof x === 'object' ? { cam: pick(x.cam, CAM_MOVES, null), angle: str(x.angle, 120), visual: str(x.visual, 400), sfx: str(x.sfx, 200), prompt: str(x.prompt, 700) } : null;

export function validateStory(raw) {
  const s = raw || {};
  const keys = KEYS.filter(k => s.teams && s.teams[k]);
  if (keys.length < 2) throw new Error('Kịch bản cần ít nhất 2 phe (A, B)');
  const T = (k, i) => { const t = s.teams[k] || {};
    return { label: str(t.label, 16, 'PHE ' + k).toUpperCase(), icon: str(t.icon, 4, '⭐'), color: color(t.color, COLORS[i]),
      count: Math.round(num(t.count, 1, keys.length > 2 ? 80 : 150, 40)), look: pick(t.look, ['smart', 'derp'], 'smart'), acc: (Array.isArray(t.acc) ? t.acc : []).filter(a => ACCS.includes(a)).slice(0, 2),
      style: pick(t.style, ['neat', 'messy'], 'neat'), hero: str(t.hero, 18), era: t.era == null ? null : Math.round(num(t.era, 0, 4, 1)) }; };
  const teams = {}; keys.forEach((k, i) => teams[k] = T(k, i));
  const out = {
    lang: s.lang === 'en' ? 'en' : 'vi', title: str(s.title, 60, 'Game So Sánh'), biome: pick(s.biome, BIOMES, 'island'), credit: str(s.credit, 30), caption: str(s.caption, 220), hashtags: (Array.isArray(s.hashtags) ? s.hashtags : []).slice(0, 10).map(h => str(h, 30)),
    sim: s.sim && s.sim.winRate && Array.isArray(s.sim.timeline) ? { runs: Math.round(num(s.sim.runs, 1, 100000, 1000)), winRate: Object.fromEntries(keys.map(k => [k, num(s.sim.winRate[k], 0, 1, 0)])), timeline: s.sim.timeline.slice(0, 8) } : null,
    divider: pick(s.divider, ['river', 'fence', 'mountains', 'wall'], 'river'), keys, teams,
    map: s.map && Number(s.map.seed) > 0 ? { seed: Number(s.map.seed) >>> 0, ...(LANDS[s.map.land] ? { land: s.map.land } : {}), ...(FLORAS[s.map.flora] ? { flora: s.map.flora } : {}), ...(BACKS[s.map.back] ? { back: s.map.back } : {}) } : null,
    stats: (Array.isArray(s.stats) ? s.stats : []).slice(0, 2).map((x, i) => ({ name: str(x?.name, 16, 'Chỉ số'), icon: str(x?.icon, 4, i ? '⚡' : '🍖') })),
    teaser: { text: str(s.teaser?.text, 30), vo: lines(s.teaser?.vo).slice(0, 1) },
    climax: s.climax == null ? null : Math.round(num(s.climax, 0, 7, 0)),
    // ⏳ đồng hồ đếm ngược tới biến cố ở cảnh "scene" (0-based), vd {scene: 4, text: "BÃO TỚI"}
    countdown: s.countdown && typeof s.countdown === 'object' && s.countdown.scene != null ? { scene: Math.round(num(s.countdown.scene, 0, 7, 0)), text: str(s.countdown.text, 22).toUpperCase() } : null,
    hook: { top: str(s.hook?.top, 28), bottom: str(s.hook?.bottom, 28), q1: str(s.hook?.q1, 24), q2: str(s.hook?.q2, 24), vo: lines(s.hook?.vo) },
    bible: s.bible && typeof s.bible === 'object' ? { style: str(s.bible.style, 400), setting: str(s.bible.setting, 300), characters: Object.fromEntries(keys.map(k => [k, str(s.bible.characters?.[k], 300)])) } : null,
    notes: (Array.isArray(s.notes) ? s.notes : []).slice(0, 6).map(n => str(n, 220)).filter(Boolean),
    review: s.review && typeof s.review === 'object' ? Object.fromEntries(Object.entries(s.review).slice(0, 8).map(([k, v]) => [str(k, 20), num(v, 0, 10, 0)])) : null,
    shots: { teaser: shotOf(s.teaser?.shot), hook: shotOf(s.hook?.shot), ending: shotOf(s.ending?.shot) },
    // mood: 'open' = kết mở (không pháo hoa, nhạc căng, đám đông suy nghĩ, máy đẩy vào) | 'celebrate' = ăn mừng (kịch bản cũ chưa có mood)
    ending: { mood: pick(s.ending?.mood, ['open', 'celebrate'], 'celebrate'), question: str(s.ending?.question, 26, s.lang === 'en' ? 'WHICH SIDE ARE YOU?' : 'BẠN CHỌN PHE NÀO?'), options: keys.map(k => str(s.ending?.[k], 16)), big: str(s.ending?.big, 28), vo: lines(s.ending?.vo) },
    scenes: (Array.isArray(s.scenes) ? s.scenes : []).slice(0, MAX_SCENES).map(sc => {
      const side = k => { const x = sc?.[k] || {};
        return { action: pick(x.action, ACTIONS, 'idle'), then: pick(x.then, ACTIONS, null), face: pick(x.face, FACES, null), heroFace: pick(x.heroFace, FACES, null),
          era: x.era == null ? null : Math.round(num(x.era, 0, 4, 1)),
          symbols: (Array.isArray(x.symbols) ? x.symbols : []).slice(0, 8).map(c => str(c, 6)).filter(Boolean),
          build: (Array.isArray(x.build) ? x.build : []).slice(0, 4).map(b => ({ type: pick(b?.type, BUILD_TYPES, null), n: Math.round(num(b?.n, 1, 9, 1)), text: str(b?.text, 22) })).filter(b => b.type) }; };
      const sides = {}; keys.forEach(k => sides[k] = side(k));
      const st = {}; keys.forEach(k => st[k] = (sc?.stats?.[k] || [.5, .5]).slice(0, 2).map(v => num(v, 0, 1, .5)));
      const pop = {}; keys.forEach(k => pop[k] = num(sc?.pop?.[k], 0, 150, null));
      return { label: str(sc?.label, 14, ''), dur: num(sc?.dur, 4, 20, 6.5), tod: pick(sc?.tod, TODS, 'day'), mood: pick(sc?.mood, MOODS, null),
        focus: (Array.isArray(sc?.focus) ? sc.focus : keys.slice(0, 2)).map(f => f === 'all' ? 'both' : f).filter(f => keys.includes(f) || ['both', 'mid'].includes(f) || (f?.startsWith?.('hero') && keys.includes(f.slice(4)))).slice(0, 3),
        sides, events: (Array.isArray(sc?.events) ? sc.events : []).map(e => str(e, 20)),
        bubbles: (Array.isArray(sc?.bubbles) ? sc.bubbles : []).slice(0, 4).map(b => ({ team: keys.includes(b?.team) ? b.team : keys[0], text: str(b?.text, 40) })).filter(b => b.text),
        pop, stats: st, vo: lines(sc?.vo), shot: shotOf(sc?.shot) };
    }),
  };
  while (out.stats.length < 2) out.stats.push({ name: 'Chỉ số', icon: out.stats.length ? '⚡' : '🍖' });
  if (!out.scenes.length) throw new Error('Kịch bản không có cảnh nào');
  if (out.sim) { // simulation results drive the numbers
    out.stats = [{ name: 'Lương thực', icon: '🍖' }, { name: 'Công nghệ', icon: '⚡' }];
    out.scenes.forEach((sc, i) => { const st = out.sim.timeline[i]; if (!st) return;
      keys.forEach(k => { if (!st[k]) return; sc.stats[k] = [num(st[k].food, 0, 1, .5), num(st[k].tech, 0, 1, .5)]; sc.pop[k] = num(st[k].pop, 0, 150, null); if (st[k].era != null) sc.sides[k].era = Math.round(num(st[k].era, 0, 4, 1)); });
      for (const e of simEvents({ events: Array.isArray(st.events) ? st.events : [] }, out.biome)) if (!sc.events.includes(e) && (!/[A-D]$/.test(e) || keys.includes(e.slice(-1)))) sc.events.push(e);
    });
  }
  // ⏱ Thời lượng: cảnh nào lời đọc dài thì cảnh đó dài ra (đọc ở tốc độ ~1,05 + khoảng lắng cuối cảnh); mở đầu & kết cũng vậy.
  const fit = (vo, delay, tail) => vo.length ? vo.reduce((a, l) => a + speakTime(l[0]) + .12, 0) / VO_RATE + delay + tail : 0;
  out.scenes.forEach(sc => { sc.dur = r1(Math.max(sc.dur, Math.min(20, fit(sc.vo, .4, .9)))); });
  out.hookDur = r1(Math.min(8, Math.max(HOOK, fit(out.hook.vo, .2, .6))));
  out.endDur = r1(Math.min(16, Math.max(END, fit(out.ending.vo, .4, 2.6))));
  // cả video > 1 phút và < 3 phút: thiếu thì giãn đều các cảnh giữa, thừa thì nén đều (lời đọc nhanh lên một chút)
  const frame = TEASER + out.hookDur + out.endDur, mid = out.scenes.reduce((a, s) => a + s.dur, 0);
  const want = Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, frame + mid)) - frame;
  if (Math.abs(want - mid) > .05) {
    const k = want / mid; out.scenes.forEach(s => s.dur = r1(s.dur * k));
    const drift = want - out.scenes.reduce((a, s) => a + s.dur, 0); out.scenes.at(-1).dur = r1(out.scenes.at(-1).dur + drift);
  }
  out.seconds = r1(frame + out.scenes.reduce((a, s) => a + s.dur, 0));
  return out;
}

function zonesFor(n) {
  const row = (cx, zs, xs) => { const o = []; for (const z of zs) for (const dx of xs) o.push([cx + dx, z]); return o; };
  if (n === 2) return { A: { cx: -12, cz: 8.8, slots: row(-12, [-1.8, -6.3, -10.8], [6, 2, -2, -6]) }, B: { cx: 12, cz: 8.8, slots: row(12, [-1.8, -6.3, -10.8], [-6, -2, 2, 6]) } };
  const bottom = { A: { cx: -12, cz: 13, slots: row(-12, [4.8, .8], [6, 2, -2, -6]) }, B: { cx: 12, cz: 13, slots: row(12, [4.8, .8], [-6, -2, 2, 6]) } };
  if (n === 3) return { ...bottom, C: { cx: 0, cz: -12.5, slots: row(0, [-19.5, -24], [-8, -4, 0, 4, 8]) } };
  return { ...bottom, C: { cx: -12, cz: -12.5, slots: row(-12, [-19.5, -24, -28], [6, 2, -2, -6]) }, D: { cx: 12, cz: -12.5, slots: row(12, [-19.5, -24, -28], [-6, -2, 2, 6]) } };
}
// Vị trí cầu: luôn nằm đúng trên đường sông của bản đồ (rx: sông dọc x(z), rzf: sông ngang z(x)).
function crossings(n, rx, rzf) {
  if (n === 2) return [[rx(-4), -4, 0]];
  if (n === 3) return [[rx(8), 8, 0], [-8, rzf(-8), Math.PI / 2], [8, rzf(8), Math.PI / 2]];
  return [[rx(8), 8, 0], [rx(-14), -14, 0], [-12, rzf(-12), Math.PI / 2], [12, rzf(12), Math.PI / 2]];
}
function frontIdx(n, used) { let best = 1, bv = -1e9; for (let k = 1; k < Math.min(n, 45); k++) { if (used.has(k)) continue; const v = Math.sin(k * 2.39996) * 3 - Math.abs(Math.cos(k * 2.39996)) * 1.5 - k * .05; if (v > bv) { bv = v; best = k; } } used.add(best); return best; }
export const speakTime = t => .35 + t.length * .058;
function voTiming(vo, dur, delay = .4) {
  if (!vo.length) return null;
  const need = vo.reduce((a, l) => a + speakTime(l[0]) + .12, 0); const rate = Math.min(1.45, Math.max(1, need / (dur - delay - .3)));
  let t = delay; const chunks = vo.map(l => { const d = speakTime(l[0]) / rate; const c = { text: l[1], say: l[0], t0: t, t1: t + d + .12 }; t += d + .12; return c; });
  chunks.at(-1).t1 = Math.min(dur - .05, chunks.at(-1).t1 + .5);
  return { chunks, rate };
}
const DISASTER = /^(storm|collapse[A-D]|bridgeCollapse|meteor[A-D]|volcano|flood|earthquake|slime[A-D]|blackout)$/;
function autoMood(sc) {
  if (sc.mood) return sc.mood;
  if (sc.events.some(e => DISASTER.test(e))) return 'tense';
  const acts = Object.values(sc.sides).map(s => s.action);
  if (acts.every(a => ['cry', 'tired', 'sleep'].includes(a))) return 'sad';
  if (sc.events.some(e => ['fireworks', 'merge', 'bridgeBuild'].includes(e))) return 'epic';
  return 'happy';
}

const TXT = { vi: { guess: 'Đoán trước đi 👇', rewind: '⏪ QUAY LẠI TỪ ĐẦU', result: 'KẾT QUẢ', open: 'BẠN QUYẾT ĐỊNH', commentWhy: 'Chọn & nói VÌ SAO 👇', comment: 'Bình luận ngay 👇', sim: n => `🎲 MÔ PHỎNG ${n.toLocaleString('vi-VN')} LẦN`, simTitle: n => `🎲 KẾT QUẢ ${n.toLocaleString('vi-VN')} LẦN MÔ PHỎNG`, idea: 'Ý tưởng của', later: 'BAO LÂU SAU...', who: 'AI SẼ THẮNG?', what: 'CHUYỆN GÌ XẢY RA?!', pick: 'BẠN CHỌN PHE NÀO?',
    cd: 'BIẾN CỐ', cdDays: (t, u) => `⏳ ${t}: CÒN {n} ${u}`, cdSec: t => `⏳ ${t}: {t}`, cdOver: '💥 HẾT GIỜ!' },
  en: { guess: 'Guess now 👇', rewind: '⏪ REWIND', result: 'RESULT', open: 'YOU DECIDE', commentWhy: 'Pick one & say WHY 👇', comment: 'Comment below 👇', sim: n => `🎲 SIMULATED ${n.toLocaleString('en-US')} TIMES`, simTitle: n => `🎲 RESULT OF ${n.toLocaleString('en-US')} SIMULATIONS`, idea: 'Idea by', later: 'YEARS LATER...', who: 'WHO WINS?', what: 'WHAT HAPPENED?!', pick: 'WHICH SIDE ARE YOU?',
    cd: 'DISASTER', cdDays: (t, u) => `⏳ ${t} IN {n} ${u}S`, cdSec: t => `⏳ ${t}: {t}`, cdOver: "⏰ TIME'S UP!" } };
export function compileStory(raw) {
  const S = validateStory(raw); const L = TXT[S.lang]; const HK = S.hookDur, EN = S.endDur;
  // Bản đồ riêng của kịch bản (src/mapgen.js): seed lưu trong kịch bản, chưa có thì tính từ nội dung.
  const MAP = mapParams(storySeed(S)); const { riverX: rx, riverZ: rzf } = riverFns(MAP);
  const keys = S.keys, nT = keys.length;
  const river = S.divider === 'river';
  // cổng/đèo (khớp world.js gateC) và khoảng đứng sát ranh giới của từng kiểu ranh giới
  const gateC = S.divider === 'fence' ? (nT >= 3 ? [0, rzf(0)] : [0, 0]) : (nT >= 3 ? [0, rzf(0)] : [S.divider === 'mountains' ? rx(-4) : 0, -4]);
  const STAND = { river: 3.9, mountains: 5.7, wall: 3.0, fence: 2.1 }[S.divider] || 3;
  const PAIRS = nT === 2 ? [['A', 'B']] : nT === 3 ? [['A', 'B'], ['A', 'C'], ['B', 'C']] : [['A', 'B'], ['C', 'D'], ['A', 'C'], ['B', 'D']];
  // điểm giữa ranh giới của 2 phe láng giềng X, Y: m (trên ranh giới), n (hướng X → Y), t (dọc ranh giới)
  function border(X, Y) {
    const a = Z[X], b = Z[Y]; let n = [b.cx - a.cx, b.cz - a.cz]; const ln = Math.hypot(...n); n = [n[0] / ln, n[1] / ln];
    let mx, mz;
    if (Math.abs(n[0]) > Math.abs(n[1])) { mz = nT === 2 ? 3.5 : (a.cz + b.cz) / 2 - 3; mx = S.divider === 'wall' || S.divider === 'fence' ? 0 : rx(mz); }
    else { mx = (a.cx + b.cx) / 2 * .75; mz = rzf(mx); }
    return { m: [mx, mz], n, t: [-n[1], n[0]] };
  }
  const Z = zonesFor(nT);
  const useEra = Object.values(S.teams).some(t => t.era != null) || S.scenes.some(sc => keys.some(k => sc.sides[k].era != null || sc.sides[k].build.some(b => b.type === 'home')));
  const maxPop = {}; keys.forEach(k => maxPop[k] = S.teams[k].count);
  S.scenes.forEach(sc => keys.forEach(k => { if (sc.pop[k] != null) maxPop[k] = Math.max(maxPop[k], Math.round(sc.pop[k])); }));
  const teams = {};
  keys.forEach(k => { const t = S.teams[k]; teams[k] = { count: Math.min(nT > 2 ? 100 : 160, maxPop[k]), base: t.count, label: t.label, icon: t.icon, color: t.color, shirt: t.color, accessory: t.acc, face: t.look, style: t.style, hero: t.hero ? { name: t.hero } : null }; });
  const stats = S.stats.map((s, i) => ({ ...s, color: i ? '#ffd23f' : '#5fd35f' }));
  const crowdLayout = (k, n) => ({ type: 'cluster', c: [Z[k].cx, Z[k].cz], sp: n > 60 ? 1.0 : n > 20 ? 1.2 : 1.6, sx: .95, sz: .75, heroN: Math.min(n, teams[k].base) });
  const heroAt = (k, n, L = crowdLayout(k, n)) => { const R = (L.sp || 1.15) * .62 * Math.sqrt(Math.min(n, teams[k].base)) * (L.sz || 1); return [L.c[0], L.c[1] + R + 1.0]; };
  const crowd = (k, n, extra = {}) => {
    const g = []; const base = teams[k].base; const adults = Math.min(n, base);
    if (adults > 0) g.push({ team: k, from: 0, to: adults, layout: crowdLayout(k, n), ...extra });
    if (n > base) g.push({ team: k, from: base, to: n, layout: { ...crowdLayout(k, n), k0: adults }, scale: .65, ...extra, noHero: true });
    return g;
  };
  const centerOf = () => (nT === 2 ? [0, 0] : [0, rzf(0)]);
  // Chuyển động máy quay theo lựa chọn của đạo diễn (k: 0 → 1 trong đoạn).
  function move(sh, mv, k) {
    if (!mv) return sh;
    const [lx, ly, lz] = sh.look; let dx = sh.pos[0] - lx, dy = sh.pos[1] - ly, dz = sh.pos[2] - lz;
    let f = 1, ang = 0, side = 0;
    if (mv === 'dollyIn') f = 1.22 - .4 * k;
    else if (mv === 'dollyOut') f = .82 + .4 * k;
    else if (mv === 'orbit') ang = -.38 + .76 * k;
    else if (mv === 'pan') side = -3.2 + 6.4 * k;
    else if (mv === 'crane') { dy *= .55 + .9 * k; f = 1.05; }
    else if (mv === 'lowAngle') { const far = Math.hypot(dx, dz) > 14; dy = far ? dy * .55 : Math.max(.6, dy * .25); f = (far ? .95 : .85) - .08 * k; }
    else if (mv === 'topDown') { const h = Math.max(16, Math.hypot(dx, dy, dz)); dx *= .15; dz = Math.sign(dz || 1) * Math.max(1.5, Math.abs(dz) * .2); dy = h * (1 - .1 * k); }
    const c = Math.cos(ang), sn = Math.sin(ang); const rx_ = dx * c - dz * sn, rz_ = dx * sn + dz * c;
    return { ...sh, pos: [lx + rx_ * f + side, ly + dy * f, lz + rz_ * f], look: [lx + side, ly, lz] };
  }
  let tunCam = null;   // cảnh đào hầm: 'mid' quay chéo trước cửa hầm thay vì giữa đảo
  let intCam = null;   // cảnh tương tác giữa các phe (do kịch bản yêu cầu): 'mid' quay vào chỗ đang tương tác
  function shot(f, k, hAt) {
    // góc qua vai: đứng sau lưng phe X nhìn sang phe Y (khung dọc hẹp nên không quay ngang được cả hai bên)
    if (f === 'mid' && !tunCam && intCam) { const [sx, sz, nx, nz, back, side, h] = intCam, L = (a, b) => a + (b - a) * k, bk = back * L(1.08, .92);
      const la = back < 0 ? -2.5 : back < 1 ? 0 : 3;   // back < 0: máy đứng bên kia ranh giới nhìn ngược lại (người do thám ló mặt khỏi bụi)
      return { pos: [sx - nx * bk - nz * side, h * L(1.08, .95), sz - nz * bk + nx * side], look: [sx + nx * la, 1, sz + nz * la] }; }
    if (f === 'mid' && tunCam) { const [ex, ez, fx, fz] = tunCam, L = (a, b) => a + (b - a) * k; return { pos: [ex + fx * 5.2, L(8, 7.2), ez + L(11.5, 10)], look: [ex + fx * 1.4, .9, ez - .3] }; }
    const L = (a, b) => a + (b - a) * k;
    if (f.startsWith('hero')) { const t = f.slice(4); const [hx, hz, hy = 0] = hAt[t]; const s = hx <= 0 ? 1 : -1; return { pos: [hx + s * .8, hy + L(2.1, 1.95), hz + L(5.6, 4.8)], look: [hx, hy + 1.5, hz], ground: hAt[t].length > 2 ? undefined : [hx, hz] }; }
    if (Z[f]) { const { cx, cz } = Z[f]; return { pos: [cx + (cx < 0 ? 1 : cx > 0 ? -1 : 0), L(15, 13.5), cz + L(17.2, 14.7)], look: [cx, 0, cz - 7.3] }; }
    if (f === 'mid') { if (nT > 2) return { pos: [0, L(14, 12.5), L(17, 15)], look: [0, 0, -3] }; return !river ? { pos: [0, L(19, 17), L(31, 28)], look: [0, 0, 3] } : { pos: [0, L(8, 7.5), L(13, 11.5)], look: [0, 1, -4] }; }
    return nT > 2 ? { pos: [0, L(58, 54), L(60, 56)], look: [0, 0, -4] } : { pos: [0, L(44, 40), L(56, 51)], look: [0, 0, 0] };
  }
  // ---- hook (6s)
  const vsLines = [];
  keys.forEach((k, i) => { const t = teams[k]; if (i) vsLines.push({ text: 'VS', size: nT > 2 ? 60 : 120, color: '#ffd23f', delay: .3 * i - .1 }); vsLines.push({ text: (nT === 2 ? (i === 0 ? S.hook.top : S.hook.bottom) : '') || `${t.base} ${t.label}`, size: nT === 2 ? 92 : nT === 3 ? 74 : 64, box: t.color, delay: .3 * i }); });
  const hook = {
    dur: HK, label: '', panelsAt: 4.8, mood: 'happy',
    cam: nT > 2 ? [{ t: 0, pos: [0, 80, 64], look: [0, 0, -4] }, { t: HK, pos: [0, 58, 58], look: [0, 0, -3] }] : [{ t: 0, pos: [0, 64, 56], look: [0, 0, -2] }, { t: 2.8, pos: [0, 44, 50], look: [0, 1, 0] }, { t: HK, pos: [0, 38, 47], look: [0, 1, 1] }],
    groups: keys.flatMap((k, i) => crowd(k, teams[k].base, { action: i % 2 ? 'cheer' : 'wave', drop: [.1 + i * .35, .9 + i * .35] })),
    big: [{ at: [.1, 3.4], y: nT === 4 ? 560 : 620, lines: vsLines },
      { at: [3.4, HK], y: 700, lines: [{ text: S.hook.q1 || L.later, size: 106, color: '#ffd23f' }, { text: S.hook.q2 || L.who, size: 96, delay: .25 }, { text: L.guess, size: 60, delay: .6 }] }],
    badges: [...(S.sim ? [{ text: L.sim(S.sim.runs), at: [.3, HK], y: 1260, color: '#ffd23f' }] : []), ...(S.credit ? [{ text: `💡 ${L.idea} ${S.credit}`, at: [.3, HK], y: S.sim ? 1340 : 1260, color: '#ffffff' }] : [])],
    punch: [[.95, .2, .12], [3.45, .25, .1]],
    stats: Object.fromEntries(keys.map(k => [k, { pop: teams[k].base, v: S.scenes[0].stats[k].map(v => v * .6), era: useEra ? (S.teams[k].era ?? 1) : undefined }])),
    voTiming: voTiming(S.hook.vo, HK, .2),
  };
  // ---- middle scenes
  const kept = {}, slotUsed = {}, pop = {}, era = {}, lights = {};
  keys.forEach(k => { kept[k] = []; slotUsed[k] = 0; pop[k] = teams[k].base; era[k] = S.teams[k].era ?? 1; lights[k] = false; });
  let bridge = false, gate = false; const persist = [], tunnelsDone = []; const village = {}; keys.forEach(k => village[k] = null);   // village[k]: bếp, gốc củi, bò của làng (giữ qua các cảnh)   // công trình chung giữ lại các cảnh sau (cửa hầm)
  const prev = () => keys.flatMap(k => kept[k]).map(p => ({ ...p, at: 0, build: undefined, collapseAt: undefined, upgrade: undefined }));
  const climaxInfo = [], mids = [];
  const compactSlots = k => { const sl = Z[k].slots; let i = 0; kept[k].forEach(p => { if (p.type !== 'waterwheel' && p.type !== 'campfire') p.pos = sl[i++]; }); slotUsed[k] = i; };
  S.scenes.forEach((sc, si) => {
    const d = sc.dur; const ev = new Set(sc.events);
    let focus = sc.focus.length ? [...sc.focus] : ['both'];
    if ((ev.has('bridgeCollapse') || [...ev].some(e => /^plane|^tunnel|^(trade|spy|taunt|greet)/.test(e)) || ev.has('bridgeBuild')) && !focus.includes('mid') && !focus.includes('both')) focus = ['mid', ...focus].slice(0, 3);
    tunCam = null; intCam = null; const hadBridge = bridge, hadGate = gate, hadTun = tunnelsDone.slice();   // lối qua đã có từ các cảnh trước
    const nShow = {}; keys.forEach(k => nShow[k] = Math.min(teams[k].count, Math.max(0, sc.pop[k] != null ? Math.round(sc.pop[k]) : pop[k])));
    const hAt = {}; keys.forEach(k => hAt[k] = heroAt(k, nShow[k]));
    const seg = []; const per = d / focus.length;
    focus.forEach((f, i) => seg.push({ f, t0: i * per, t1: (i + 1) * per }));
    const segOf = k => seg.find(s => s.f === k) || seg.find(s => s.f === 'hero' + k) || seg.find(s => s.f === 'both') || null;
    const props = []; const groups = []; const fx = []; const bubbles = []; const punch = [[.12, .18, .07]]; const slowmo = [];
    let climaxT = null; const panicAt = {}; const jobs = {}; keys.forEach(k => jobs[k] = []);   // jobs: nhóm thợ lấy từ đám đông của phe
    // era upgrades: re-pop existing homes with the new era during the team's segment
    keys.forEach(k => {
      const ne = sc.sides[k].era; const s = segOf(k); const w0 = s ? s.t0 + (s.t0 ? .7 : .35) : .3, w1 = s ? s.t1 - .5 : 1.0;
      if (ne != null && ne !== era[k]) {
        era[k] = ne; const homes = kept[k].filter(p => p.type === 'home');
        homes.forEach((p, i) => { p.opts = { ...p.opts, era: ne }; p.__up = w0 + (homes.length > 1 ? (w1 - w0) * i / (homes.length - 1) : 0); });
      }
    });
    keys.forEach(k => kept[k].forEach(p => { const c = { ...p, at: p.__up ?? 0, upgrade: p.__up != null ? true : undefined, build: undefined }; delete c.__up; delete p.__up; props.push(c); }));
    if (bridge) crossings(nT, rx, rzf).forEach(([x, z, r]) => props.push({ type: 'bridgeArch', pos: [x, z], rot: r, y: -.45, opts: { len: 9.5 } }));
    persist.forEach(p => props.push({ ...p, at: 0 }));
    keys.forEach(k => village[k] && village[k].props.forEach(p => props.push({ ...p, at: 0 })));
    for (const k of keys) {
      const s = segOf(k); const w0 = s ? s.t0 + (s.t0 ? .7 : .35) : .3, w1 = s ? s.t1 - .5 : 1.0;
      const items = []; for (const b of sc.sides[k].build) for (let i = 0; i < b.n; i++) items.push(b);
      const sites = [];
      items.forEach((b, i) => {
        const at = w0 + (items.length > 1 ? (w1 - w0) * i / (items.length - 1) : 0);
        let p;
        if (b.type === 'waterwheel') { if (!river || nT > 2) return; p = { type: 'waterwheel', pos: [rx(-13) + (k === 'A' ? -2.2 : 2.2), -13], y: -.25, rot: k === 'A' ? Math.PI : 0, opts: { side: 1 } }; }
        else if (b.type === 'campfire') p = { type: 'campfire', pos: [Z[k].cx + (Z[k].cx <= 0 ? 3 : -3), Z[k].cz - 7], scale: 1.4 };
        else if (b.type === 'lamppost') { lights[k] = true; return; }
        else {
          const sl = Z[k].slots; if (slotUsed[k] >= sl.length) return; const [x, z] = sl[slotUsed[k]++];
          const messy = teams[k].style === 'messy';
          p = { type: b.type, pos: messy ? [x + ((slotUsed[k] * 37) % 10) / 10 - .5, z + ((slotUsed[k] * 53) % 10) / 10 - .5] : [x, z], rot: messy ? slotUsed[k] * 1.7 : 0, scale: b.type === 'farm' ? 1 : (messy ? .9 + (slotUsed[k] % 3) * .12 : 1),
            opts: { seed: slotUsed[k] + KEYS.indexOf(k) * 50, roof: teams[k].color, color: teams[k].color, lines: [b.text || teams[k].label], text: b.text || teams[k].label, w: 3.4, d: 2.6, rows: 3, neat: !messy, crop: '#3fbf4f', fruit: '#ff5a5a', n: 6, era: era[k], style: teams[k].style } };
        }
        const struct = STRUCT.has(p.type);
        props.push({ ...p, at: Math.max(.2, at), construct: struct ? 1.9 : undefined }); kept[k].push(p);
        if (struct) sites.push({ pos: p.pos, at: Math.max(.2, at) });
      });
      // 🏗 Thợ xây: mỗi công trình (tối đa 3 cái mới nhất) 2 thợ đóng búa + 1 thợ khuân ván/gạch từ đống vật liệu
      if (sites.length && !ev.has('merge')) {
        const { cx, cz } = Z[k], pile = [cx + (cx <= 0 ? -7.8 : 7.8) * (nT > 2 ? .85 : 1), cz - 3.2], brick = era[k] >= 2;
        props.push({ type: 'lumber', pos: pile, rot: cx <= 0 ? .3 : -.3, opts: { kind: brick ? 'brick' : 'wood' }, at: Math.max(.2, sites[0].at - .6), silent: true });
        for (const st of sites.slice(-3)) {
          const [x, z] = st.pos;
          jobs[k].push({ n: 2, action: 'work', layout: { type: 'points', pts: [[x - 2.1, z + .6], [x + 2.1, z + .6]] }, face: [x, z] });
          jobs[k].push({ n: 1, action: 'carry', layout: { type: 'points', pts: [pile] }, carry: { to: [x, z + 1.9] }, load: brick ? 'sack' : 'plank', loadColor: brick ? '#b04a33' : undefined });
        }
      }
      if (lights[k]) { const { cx, cz } = Z[k]; props.push(...[[-7.5, 0], [-3, .2], [3, .2], [7.5, 0], [-5, -9], [5, -9]].map(([dx, dz], i) => ({ type: 'lamppost', pos: [cx + dx, cz - 8 + dz], opts: { onAt: (sc.sides[k].build.some(b => b.type === 'lamppost') ? w0 : -1) + i * .15 }, at: 0 }))); }
    }
    const collapseTeam = (k, at) => {
      props.forEach(p => { if (STRUCT.has(p.type) && kept[k].some(q => q.pos === p.pos)) { p.collapseAt = at + (Math.abs(Math.round(p.pos[0] * 7 + p.pos[1] * 3)) % 5) * .08; p.collapseDir = Math.round(p.pos[0]) % 2 ? 1 : -1; p.until = Math.min(d, at + 2.6); } });
      kept[k] = kept[k].filter(p => !STRUCT.has(p.type)); compactSlots(k);
    };
    for (const k of keys) if (ev.has('collapse' + k)) { const s = segOf(k); const at = s ? s.t0 + Math.min(1.4, (s.t1 - s.t0) * .35) : d * .3; climaxT = climaxT ?? at; collapseTeam(k, at); slowmo.push([at - .05, at + .9, .4]); punch.push([at, .5, .25]); }
    for (const k of keys) if (ev.has('meteor' + k)) {
      const s = segOf(k); const hit = s ? s.t0 + Math.min(1.7, (s.t1 - s.t0) * .45) : d * .35; climaxT = climaxT ?? hit;
      props.push({ type: 'meteor', opts: { target: [Z[k].cx, null, Z[k].cz - 6.5], hitAt: hit }, at: 0 });
      collapseTeam(k, hit + .05); slowmo.push([hit - .5, hit + .6, .35]); punch.push([hit, .55, .3]); panicAt[k] = hit;
    }
    for (const k of keys) if (ev.has('slime' + k)) { const s = segOf(k); const t0 = s ? s.t0 + .3 : .3; props.push({ type: 'slimes', pos: [Z[k].cx, Z[k].cz - 1], opts: { n: 12, at0: t0 }, at: 0 }); panicAt[k] = t0 + 1.2; climaxT = climaxT ?? t0 + 1.2; }
    if (ev.has('storm')) { const L = [d * .1, d * .3, d * .5, d * .66]; fx.push({ type: 'rain', at: [0, d * .72] }, { type: 'lightning', times: L }); L.forEach(x => punch.push([x, .12, .08])); climaxT = climaxT ?? d * .3; }
    let tod = ev.has('storm') ? { from: 'storm', to: sc.tod === 'storm' ? 'day' : sc.tod, at: [d * .7, d * .82] } : sc.tod;
    let flood, quake, blackoutAt;
    if (ev.has('volcano')) {
      props.push({ type: 'eruption', opts: { top: [0, 12, -36], at0: d * .12, at1: d * .9 }, at: 0 });
      fx.push({ type: 'ash', at: [d * .2, d] }); tod = { from: typeof tod === 'string' ? tod : 'day', to: 'storm', at: [d * .1, d * .35] };
      punch.push([d * .12, .5, .2]); quake = [d * .12, 1.6]; climaxT = climaxT ?? d * .2; keys.forEach(k => panicAt[k] = panicAt[k] ?? d * .3);
    }
    if (ev.has('flood')) { flood = [d * .15, d * .45, d * .75, 1.5]; climaxT = climaxT ?? d * .35; keys.forEach(k => panicAt[k] = panicAt[k] ?? d * .3); punch.push([d * .3, .4, .12]); }
    if (ev.has('earthquake')) {
      const q0 = d * .2; quake = [q0, 2.4]; climaxT = climaxT ?? q0 + .3; punch.push([q0, .6, .18]);
      keys.forEach(k => { props.push({ type: 'cracks', pos: [Z[k].cx, Z[k].cz - 3], at: q0 + .2, silent: true, puff: false }); if (teams[k].style === 'messy' || era[k] <= 1) collapseTeam(k, q0 + .4); panicAt[k] = panicAt[k] ?? q0 + .2; });
      slowmo.push([q0 + .3, q0 + 1.1, .45]);
    }
    if (ev.has('blackout')) { blackoutAt = d * .35; if (tod === 'day') tod = 'night'; punch.push([blackoutAt, .3, .12]); }
    const mid = segOf('mid'); const m0 = mid ? mid.t0 : 0, m1 = mid ? mid.t1 : d;
    if (ev.has('bridgeCollapse') && river && nT === 2) {
      const by = ev.has('byA') ? 'A' : 'B'; const c = m0 + (m1 - m0) * .5; climaxT = c;
      props.push({ type: 'bridgeWood', pos: [rx(-4), -4], y: -.25, opts: { len: 8.5, collapseAt: c } }, { type: 'splash', pos: [rx(-4), -4], y: -.1, opts: { splashAt: c + .5, w: 6 } });
      groups.push({ team: by, from: 0, to: Math.min(6, teams[by].base), layout: { type: 'line', a: [-2.4 + rx(-4), -4], b: [2.6 + rx(-4), -4] }, yAbs: .85, action: 'cheer', action2: 'panic', switchAt: c, fallAt: c + .05, _bridge: true, heroExpr: sc.sides[by].heroFace || undefined, exprAt: c });
      hAt[by] = [-2.4 + rx(-4), -4, -.3];
      slowmo.push([c - .05, c + 1.0, .35]); punch.push([c, .6, .28]);
    }
    if (ev.has('bridgeBuild')) {
      if (river) {
        crossings(nT, rx, rzf).forEach(([x, z, r], i) => {
          props.push({ type: 'bridgeArch', pos: [x, z], rot: r, y: -.45, opts: { len: 9.5, buildFrom: m0 + .6 + i * .3, buildTo: Math.max(m0 + 1.6, m1 - .4) + i * .3 }, silent: i > 0 });
          if (i > 1) return;
          // 🌉 Thợ cầu: mỗi đầu cầu 2 thợ đóng búa + 2 thợ khuân ván từ đống gỗ trên bờ (phe gần đầu cầu đó)
          const ax = [Math.cos(r), -Math.sin(r)], pr = [-ax[1], ax[0]];
          for (const sgn of [-1, 1]) {
            const e = [x + ax[0] * sgn * 5.4, z + ax[1] * sgn * 5.4], pile = [x + ax[0] * sgn * 8.6, z + ax[1] * sgn * 8.6];
            const k = keys.reduce((b, q) => Math.hypot(Z[q].cx - e[0], Z[q].cz - e[1]) < Math.hypot(Z[b].cx - e[0], Z[b].cz - e[1]) ? q : b, keys[0]);
            props.push({ type: 'lumber', pos: pile, rot: -r + Math.PI / 2, at: Math.max(.2, m0 + .1), silent: true });
            jobs[k].push({ n: 2, action: 'work', layout: { type: 'points', pts: [[e[0] + pr[0] * .9, e[1] + pr[1] * .9], [e[0] - pr[0] * .9, e[1] - pr[1] * .9]] }, face: [x, z] });
            jobs[k].push({ n: 2, action: 'carry', layout: { type: 'points', pts: [[pile[0] + pr[0] * .5, pile[1] + pr[1] * .5], [pile[0] - pr[0] * .5, pile[1] - pr[1] * .5]] }, carry: { to: e }, load: 'plank' });
          }
        });
        bridge = true;
      }
      else gate = true;
    }
    // ⛏ Đào hầm xuyên ranh giới: "tunnel" (2 phe A↔B) hoặc "tunnelXY". Mỗi bên: 2 thợ bổ cuốc ở cửa hầm, 2 thợ khuân đất
    // ra đống đất, 1 thợ xúc đất; đất lớn dần, xe goòng chạy, đào thông (cuối cảnh) loé sáng. Cửa hầm giữ lại các cảnh sau.
    const tunnelPairs = [...ev].map(e => e === 'tunnel' && nT === 2 ? ['A', 'B'] : /^tunnel([A-D])([A-D])$/.exec(e)?.slice(1)).filter(pr => pr && Z[pr[0]] && Z[pr[1]] && pr[0] !== pr[1]);
    tunnelPairs.slice(0, 2).forEach(([X, Y], ti) => {
      const off = { mountains: 5.3, river: 4.9, wall: 3.3, fence: 2.7 }[S.divider] || 4, kind = S.divider === 'mountains' ? 'mountain' : 'ground';
      const a = Z[X], b = Z[Y]; let n = [b.cx - a.cx, b.cz - a.cz]; const ln = Math.hypot(...n); n = [n[0] / ln, n[1] / ln];
      let mx = (a.cx + b.cx) / 2, mz = (a.cz + b.cz) / 2;
      if (Math.abs(n[0]) > Math.abs(n[1])) { mz = nT === 2 ? 16 : mz; mx = S.divider === 'wall' || S.divider === 'fence' ? 0 : rx(mz); } else mz = rzf(mx);
      const d0 = m0 + .3, d1 = Math.max(d0 + 1.5, m1 - .5);
      for (const [k, sgn] of [[X, -1], [Y, 1]]) {
        const ex = mx + n[0] * off * sgn, ez = mz + n[1] * off * sgn, f = [n[0] * sgn, n[1] * sgn], rot = Math.atan2(f[0], f[1]);
        const side = [Math.cos(rot), -Math.sin(rot)], PX = -3.2, pile = [ex + side[0] * PX + f[0] * 1.2, ez + side[1] * PX + f[1] * 1.2];   // đống đất phía sau (không che cửa hầm)
        const spec = { type: 'tunnel', pos: [ex, ez], rot, opts: { kind, pileX: PX }, silent: true };
        if (!tunCam) tunCam = [ex, ez, f[0], f[1]];
        tunnelsDone.push({ X, Y, k, ex, ez, f });
        props.push({ ...spec, opts: { ...spec.opts, digFrom: d0 + ti * .2, digTo: d1 }, at: 0 }); persist.push({ ...spec, opts: { ...spec.opts, digFrom: -1, digTo: -.5 } });
        jobs[k].push({ n: 2, action: 'mine', layout: { type: 'points', pts: [[ex + f[0] * 1.3 + side[0] * .75, ez + f[1] * 1.3 + side[1] * .75], [ex + f[0] * 1.3 - side[0] * .75, ez + f[1] * 1.3 - side[1] * .75]] }, face: [ex, ez] });
        jobs[k].push({ n: 2, action: 'carry', layout: { type: 'points', pts: [[ex + f[0] * 1.6, ez + f[1] * 1.6]] }, carry: { to: [pile[0] + f[0] * .6, pile[1] + f[1] * .6] }, load: 'sack', loadColor: '#7a5233' });
        jobs[k].push({ n: 1, action: 'dig', layout: { type: 'points', pts: [[pile[0] + f[0] * 1.5, pile[1] + f[1] * 1.5]] }, face: pile });
      }
      punch.push([d1, .45, .16]); slowmo.push([d1 - .1, d1 + .5, .5]); climaxT = climaxT ?? d1;
    });
    for (const e of ev) { const mm = /^plane([A-D])([A-D])$/.exec(e); if (!mm || !Z[mm[1]] || !Z[mm[2]]) continue;
      const a = Z[mm[1]], b = Z[mm[2]]; const from = nT === 2 ? [a.cx > 0 ? 7 : -7, 2.4, -5] : [a.cx * .7, 2.6, a.cz * .6], to = nT === 2 ? [b.cx > 0 ? 6.5 : -6.5, 2.2, -5] : [b.cx * .7, 2.4, b.cz * .6];
      props.push({ type: 'paperplane', opts: { from, to, flyAt: m0 + .2, dur: Math.max(1.2, Math.min(2.2, (m1 - m0) - .4)), arc: 2.2 }, at: 0 }); }
    if (ev.has('fireworks')) props.push({ type: 'fireworks', opts: { bursts: [0, 1, 2, 3, 4].map(i => ({ t: .3 + i * (d - 1.2) / 5, pos: [(i % 2 ? 6 : -6) * (i % 3 ? 1 : .2), 15 + (i % 3) * 2, -11], color: ['#ff4d6d', '#4dd2ff', '#ffd23f', '#7dff7a', '#ff8cff'][i] })) } });
    if (ev.has('rocket')) { props.push({ type: 'rocket', pos: nT === 2 ? [-6, -19] : [0, -30], opts: { launchAt: d * .45 } }); climaxT = climaxT ?? d * .45; }
    // 🤝 Tương tác giữa các phe qua ranh giới. Kịch bản gọi bằng sự kiện "trade", "spyXY", "tauntXY", "greet";
    // không gọi thì tự chọn theo tình huống: phe ăn mừng trêu phe đang buồn, có cầu/cổng/hầm thì buôn bán qua lại,
    // phe kia đang xây thì cử người nấp bụi nhìn trộm, còn lại thỉnh thoảng vẫy chào nhau.
    const crossOf = (X, Y) => {
      if (river && hadBridge) for (const [x, z, r] of crossings(nT, rx, rzf)) {
        const ax = [Math.cos(r), -Math.sin(r)], ends = [-1, 1].map(sg => [x + ax[0] * sg * 6.8, z + ax[1] * sg * 6.8]);
        const near = e => keys.reduce((b, q) => Math.hypot(Z[q].cx - e[0], Z[q].cz - e[1]) < Math.hypot(Z[b].cx - e[0], Z[b].cz - e[1]) ? q : b, keys[0]);
        const [k0, k1] = ends.map(near), deck = { c: [x, z], ax, L: 9.5, y0: -.45 };
        if (k0 === X && k1 === Y) return { kind: 'bridge', a: ends[0], b: ends[1], ax, deck, m: [x, z] };
        if (k0 === Y && k1 === X) return { kind: 'bridge', a: ends[1], b: ends[0], ax: [-ax[0], -ax[1]], deck, m: [x, z] };
      }
      if (!river && hadGate) { const n = border(X, Y).n; return { kind: 'gate', a: [gateC[0] - n[0] * 7, gateC[1] - n[1] * 7], b: [gateC[0] + n[0] * 7, gateC[1] + n[1] * 7], ax: n, m: gateC }; }
      const tn = hadTun.filter(q => (q.X === X && q.Y === Y) || (q.X === Y && q.Y === X));
      return tn.length ? { kind: 'tunnel', mouths: tn, m: [(tn[0].ex + tn.at(-1).ex) / 2, (tn[0].ez + tn.at(-1).ez) / 2] } : null;
    };
    let inter = null;
    for (const e of ev) { const m = /^(trade|spy|taunt|greet)([A-D])?([A-D])?$/.exec(e); if (!m) continue;
      const X = m[2] || 'A', Y = m[3] || (X === 'B' ? 'A' : 'B'); if (Z[X] && Z[Y] && X !== Y) { inter = { type: m[1], X, Y, explicit: true }; break; } }
    if (!inter && !ev.has('merge') && !ev.has('bridgeBuild') && !ev.has('bridgeCollapse') && !tunnelPairs.length && !sc.events.some(e => DISASTER.test(e) || /^plane/.test(e))) {
      const [X, Y] = PAIRS[si % PAIRS.length], aX = sc.sides[X].action, aY = sc.sides[Y].action, calm = CALM.has(aX) && CALM.has(aY);
      const GLOAT = new Set(['cheer', 'dance', 'clap']), LOW = new Set(['cry', 'tired', 'sleep', 'angry']);
      if (GLOAT.has(aX) && LOW.has(aY)) inter = { type: 'taunt', X, Y };
      else if (GLOAT.has(aY) && LOW.has(aX)) inter = { type: 'taunt', X: Y, Y: X };
      else if (calm && crossOf(X, Y)) inter = { type: 'trade', X, Y };
      else if (calm && si % 2 === 0 && (sc.sides[Y].build.length || sc.sides[X].build.length)) inter = sc.sides[Y].build.length ? { type: 'spy', X, Y } : { type: 'spy', X: Y, Y: X };
      else if (calm && si % 2 === 1) inter = { type: 'greet', X, Y };
    }
    if (inter) {
      const { type, X, Y } = inter, B = border(X, Y), cr = type === 'trade' ? crossOf(X, Y) : null;
      const spots = (k, cnt, extra = 0) => { const sg = k === X ? -1 : 1; return Array.from({ length: cnt }, (_, i) => [B.m[0] + B.n[0] * sg * (STAND + extra) + B.t[0] * (i - (cnt - 1) / 2) * 1.15, B.m[1] + B.n[1] * sg * (STAND + extra) + B.t[1] * (i - (cnt - 1) / 2) * 1.15]); };
      const across = k => (k === X ? [B.m[0] + B.n[0] * 6, B.m[1] + B.n[1] * 6] : [B.m[0] - B.n[0] * 6, B.m[1] - B.n[1] * 6]);
      let spot = B.m, dir = B.n, back = STAND + 6, side = 1.6, h = 4.4;
      if (type === 'trade' && cr && cr.kind !== 'tunnel') {   // buôn bán qua cầu / cổng: hai chiều người gánh hàng
        for (const [k, a, b, load] of [[X, cr.a, cr.b, 'sack'], [Y, cr.b, cr.a, 'plank']]) {
          const p = [-cr.ax[1] * .45, cr.ax[0] * .45];
          jobs[k].push({ n: 3, action: 'carry', layout: { type: 'points', pts: [[a[0] + p[0], a[1] + p[1]], [a[0] - p[0], a[1] - p[1]]] }, carry: { to: b }, load, loadColor: load === 'sack' ? teams[k].color : undefined, deck: cr.deck, sym: ['🤝', '💰', '🎁'], rate: 1 });
        }
        spot = cr.m; dir = cr.ax; back = .5; side = 12.5; h = 6.5;
      } else if (type === 'trade' && cr) {   // qua hầm: hàng của phe bên kia được khuân ra từ cửa hầm
        for (const q of cr.mouths) { const o = q.k === X ? Y : X;
          jobs[q.k].push({ n: 2, action: 'carry', layout: { type: 'points', pts: [[q.ex + q.f[0] * .9, q.ez + q.f[1] * .9]] }, carry: { to: [q.ex + q.f[0] * 6.5, q.ez + q.f[1] * 6.5] }, load: 'sack', loadColor: teams[o].color, sym: ['🤝', '💰'], rate: 1 }); }
        spot = cr.m; const q = cr.mouths.find(q => q.k === X) || cr.mouths[0]; tunCam = [q.ex, q.ez, q.f[0], q.f[1]];   // máy trước cửa hầm
      } else if (type === 'trade') {   // chưa có lối qua: họp chợ hai bên bờ, chìa hàng sang nhau
        for (const k of [X, Y]) { const sp = spots(k, 2); jobs[k].push({ n: 2, action: 'wave', layout: { type: 'points', pts: sp }, face: across(k), sym: ['🤝', '🍎', '🐟'], rate: 1 });
          props.push({ type: 'crate', pos: [sp[1][0] + B.t[0] * 1.2, sp[1][1] + B.t[1] * 1.2], rot: .4, at: 0, silent: true }); }
      } else if (type === 'spy') {   // nấp bụi cây sát ranh giới, nhổm lên nhìn trộm
        const [p] = spots(X, 1, 1.6);
        props.push({ type: 'bush', pos: [p[0] + B.n[0] * .95, p[1] + B.n[1] * .95], at: 0, silent: true });
        jobs[X].push({ n: 1, action: 'peek', layout: { type: 'points', pts: [p] }, face: across(X), sym: ['👀', '🤫'], rate: 1.2 });
        spot = p;
        if (S.divider === 'wall' || S.divider === 'mountains') { back = 6; side = .8; h = 7; }   // tường/núi che mất nếu quay ngược lại → quay cao sau lưng
        else { back = -7.5; side = 2.2; h = 2.6; }   // sông/rào: máy bên kia nhìn ngược lại, thấy mặt người ló khỏi bụi
      } else if (type === 'taunt') {   // phe đang thắng ra bờ chỉ trỏ trêu, phe kia tức tối
        jobs[X].push({ n: 3, action: 'point', layout: { type: 'points', pts: spots(X, 3) }, face: across(X), expr: 'smug', sym: ['😝', '😂', '👎'], rate: 1.4 });
        jobs[Y].push({ n: 2, action: 'angry', layout: { type: 'points', pts: spots(Y, 2) }, face: across(Y), sym: ['💢'], rate: 1.2 });
      } else {   // vẫy chào nhau qua ranh giới
        for (const k of [X, Y]) jobs[k].push({ n: 2, action: 'wave', layout: { type: 'points', pts: spots(k, 2) }, face: across(k), sym: ['👋'], rate: .8 });
      }
      intCam = [spot[0], spot[1], dir[0], dir[1], back, side, h];   // focus "mid" của cảnh quay vào chỗ tương tác
    }
    for (const k of keys) {
      const onBridge = groups.find(g => g._bridge && g.team === k);
      const s = segOf(k); const side = sc.sides[k];
      const extra = { action: side.action, expr: side.face || undefined, heroExpr: side.heroFace || side.face || undefined };
      if (side.then) { extra.action2 = side.then; extra.switchAt = s ? s.t0 + (s.t1 - s.t0) * .5 : d * .5; }
      else if (panicAt[k] != null && !['panic', 'cry'].includes(side.action)) { extra.action2 = 'panic'; extra.switchAt = panicAt[k]; }
      if (ev.has('merge')) { const [mx, mz] = nT === 2 ? [Z[k].cx > 0 ? 5.5 : -5.5, 6] : [Z[k].cx * .5, Z[k].cz * .5 + (Z[k].cz > 0 ? 1 : -1)]; extra.layout2 = { type: 'cluster', c: [mx, mz], sp: 1.0, heroN: Math.min(nShow[k], teams[k].base) }; extra.move = [d * .12, d * .45]; }
      const gs = crowd(k, nShow[k], extra).map(g => (onBridge && g.from === 0 ? [{ ...g, from: onBridge.to, noHero: true }] : [g])).flat().filter(g => g.to > g.from);
      if (!ev.has('merge') && side.action === 'work') gs.forEach(g => g.face = [Z[k].cx, Z[k].cz - 12]);
      if (['carry'].includes(side.action) || side.then === 'carry') gs.forEach(g => { g.carry = { to: [Z[k].cx, Z[k].cz - 6] }; g.load = era[k] >= 2 ? 'sack' : 'plank'; g.loadColor = era[k] >= 2 ? '#b04a33' : undefined; });
      // 🏘 Làng sống động: cảnh bình thường thì ~1/3 dân làng tách ra làm việc thường ngày ở đúng chỗ
      if (CALM.has(side.action) && !ev.has('merge') && !sc.events.some(e => DISASTER.test(e)) && nShow[k] >= 14) {
        const { cx, cz } = Z[k], sx = cx <= 0 ? -1 : 1, night = sc.tod === 'night';
        if (!village[k]) {
          const fire = [cx + sx * 6.8, cz + 4.6], block = [cx + sx * 9.2, cz - 1.5];
          const vp = [{ type: 'cookfire', pos: fire, silent: true }, { type: 'woodblock', pos: block, rot: sx > 0 ? Math.PI : 0, silent: true }];
          if (['island', 'jungle'].includes(S.biome)) vp.push({ type: 'cows', pos: [cx + sx * 10.5, cz + 8], opts: { n: 2 }, silent: true });
          village[k] = { fire, block, props: vp }; vp.forEach(p => props.push({ ...p, at: 0 }));
        }
        const { fire, block } = village[k], life = [];
        life.push({ n: 1, action: 'cook', layout: { type: 'points', pts: [[fire[0], fire[1] - 1.15]] }, face: fire });
        life.push({ n: night ? 4 : 2, action: 'eat', layout: { type: 'circle', c: fire, r: 1.45, rot: .6 }, face: fire });
        if (!night) {
          life.push({ n: 3, action: 'chase', layout: { type: 'cluster', c: [cx - sx * 2.5, cz + 6.8] }, r: 1.5, speed: 2.2, scale: .72 });
          life.push({ n: 1, action: 'chop', layout: { type: 'points', pts: [[block[0], block[1] + 1.05]] }, face: block });
          const vert = nT !== 3 || k !== 'C';
          if (S.divider === 'river') life.push({ n: 2, action: 'fish', layout: { type: 'points', pts: vert ? [cz + 2.5, cz + 5.5].map(z => [rx(z) + (cx <= 0 ? -3.9 : 3.9), z]) : [cx - 2.5, cx + 2.5].map(x => [x, rzf(x) - 3.9]) }, face: vert ? [rx(cz + 4), cz + 4] : [cx, rzf(cx)] });
          const farm = kept[k].find(p => p.type === 'farm');
          if (farm) { life.push({ n: 2, action: 'plant', layout: { type: 'points', pts: [[farm.pos[0] - .8, farm.pos[1] + .3], [farm.pos[0] + .8, farm.pos[1] - .3]] }, face: farm.pos }); props.push({ type: 'chickens', pos: [farm.pos[0] + 2.2, farm.pos[1] + 1.6], opts: { n: 4, r: 1.4 }, at: 0, silent: true }); }
          life.push({ n: 2, action: 'wander', layout: { type: 'points', pts: [[cx + sx * 3, cz + 8.2], [cx - sx * 4.5, cz - .5]] }, r: 1.6 });
        }
        let budget = Math.min(13, Math.floor(Math.min(nShow[k], teams[k].base) * .35) - jobs[k].reduce((a, j) => a + j.n, 0));
        for (const j of life) { if (j.n > budget) continue; jobs[k].push({ ...j, life: true }); budget -= j.n; }
      }
      // thợ (xây nhà / cầu / đào hầm) và việc thường ngày lấy từ cuối đám đông người lớn của phe — dân số không đổi
      const W = jobs[k].reduce((a, j) => a + j.n, 0), ag = gs.find(g => !g.scale && !g.noHero) || gs.find(g => !g.scale);
      if (W && ag && ag.to - ag.from >= W + 3) {
        let at = ag.to - W; ag.to = at;
        for (const j of jobs[k]) {
          groups.push({ team: k, from: at, to: at + j.n, noHero: true, layout: j.layout, action: j.action, face: j.face, carry: j.carry, load: j.load, loadColor: j.loadColor, r: j.r, speed: j.speed, scale: j.scale, life: j.life, deck: j.deck, expr: j.expr, action2: extra.action2 === 'panic' ? 'panic' : undefined, switchAt: extra.switchAt });
          if (j.sym) fx.push({ type: 'symbols', team: k, from: at, to: at + j.n, chars: j.sym, at: [.5, d - .2], rate: j.rate || 1.2 });
          at += j.n;
        }
      }
      groups.push(...gs);
      pop[k] = nShow[k];
      if (side.symbols.length && s) fx.push({ type: 'symbols', team: k, chars: side.symbols, at: [s.t0 + .4, s.t1], rate: 5 });
    }
    groups.forEach(g => delete g._bridge);
    const used = {}; keys.forEach(k => used[k] = new Set());
    for (const k of keys) { const s = segOf(k); if (!s) continue; const list = sc.bubbles.filter(b => b.team === k); const span = (s.t1 - s.t0 - .8) / Math.max(1, list.length);
      list.forEach((b, i) => { const t0 = s.t0 + .6 + i * span; bubbles.push({ team: k, i: i === 0 && teams[k].hero ? 0 : frontIdx(Math.min(teams[k].base, pop[k] || 1), used[k]), text: b.text, at: [t0, t0 + Math.max(1.3, span - .15)] }); }); }
    const mv = sc.shot?.cam, kk = k => mv === 'static' ? .5 : k;
    const cam = []; seg.forEach((s, i) => { cam.push({ t: i ? s.t0 + .45 : 0, ...move(shot(s.f, kk(0), hAt), mv === 'static' ? null : mv, 0) }); cam.push({ t: s.t1, ...move(shot(s.f, kk(1), hAt), mv === 'static' ? null : mv, 1) }); });
    const shakeT = climaxT;
    mids.push({ dur: d, label: sc.label, tod, cam, props, groups, fx, bubbles, punch, slowmo, mood: autoMood(sc), flood, quake, blackoutAt,
      gateOpen: gate ? (ev.has('bridgeBuild') ? m0 + .4 : 0) : undefined,
      shake: shakeT != null ? (tau => (tau > shakeT && tau < shakeT + .8 ? .25 * (1 - (tau - shakeT) / .8) : 0)) : undefined,
      stats: Object.fromEntries(keys.map(k => [k, { pop: pop[k], v: sc.stats[k], era: useEra ? era[k] : undefined }])), voTiming: voTiming(sc.vo, d) });
    climaxInfo.push(climaxT);
  });
  // ---- teaser (cold open)
  let ci = S.climax != null && S.climax < mids.length ? S.climax : climaxInfo.findIndex(c => c != null);
  if (ci < 0) ci = Math.min(mids.length - 1, Math.floor(mids.length * .7));
  const cT = climaxInfo[ci] ?? mids[ci].dur * .5;
  // ⏳ Đồng hồ đếm ngược tới biến cố: kịch bản đặt "countdown" {scene, text}, không thì tự đặt vào cảnh cao trào có biến cố.
  // Nhãn cảnh có số (NGÀY 40 → NGÀY 60) thì đếm theo ngày ở các cảnh trước; cảnh biến cố đếm giây tới khoảnh khắc ập đến.
  {
    const cdi = S.countdown && S.countdown.scene < mids.length ? S.countdown.scene : (climaxInfo[ci] != null && ci >= 1 ? ci : -1);
    if (cdi >= 0) {
      const toReal = (m, tv) => { const f = x => { for (const [a, b, r] of m.slowmo || []) { if (x > b) x -= (b - a) * (1 - r); else if (x > a) x = a + (x - a) * r; } return x; };
        let lo = 0, hi = m.dur * 3; for (let i = 0; i < 40; i++) { const md = (lo + hi) / 2; if (f(md) < tv) lo = md; else hi = md; } return lo; };
      const hit = Math.min(mids[cdi].dur - .4, Math.max(1, toReal(mids[cdi], climaxInfo[cdi] ?? mids[cdi].dur * .5)));
      const dayN = i => { const m = /(\d+)/.exec(S.scenes[i].label || ''); return m ? +m[1] : null; };
      const unit = (S.scenes[cdi].label || '').replace(/\d+/g, '').replace(/[^\p{L} ]/gu, '').trim(), D = dayN(cdi), s0 = Math.max(0, cdi - 2);
      let days = D != null && unit.length > 0 && unit.length <= 8;
      for (let i = s0; i < cdi && days; i++) if (dayN(i) == null || dayN(i) >= D) days = false;
      const text = S.countdown?.text || L.cd, rem = [];
      rem[cdi] = hit; for (let i = cdi - 1; i >= s0; i--) rem[i] = rem[i + 1] + mids[i].dur;   // số giây còn lại lúc đầu mỗi cảnh
      for (let i = s0; i <= cdi; i++) {
        const m = mids[i], r0 = rem[i];
        m.countdown = { r0, hit: i === cdi ? hit : null, sec: L.cdSec(text), over: L.cdOver, days: days && i < cdi ? { tpl: L.cdDays(text, unit), v0: D - dayN(i), v1: Math.max(1, D - dayN(i + 1)) } : null };
        const ticks = [];
        for (let n = Math.min(10, Math.floor(r0)); n >= 1; n--) { const x = r0 - n; if (x < .3 || x > m.dur - .05) continue; ticks.push([x, .35 + .65 * (1 - Math.min(1, n / 10)), n <= 3 ? 1 : 0]); if (n <= 3 && x + .5 < Math.min(m.dur, r0)) ticks.push([x + .5, .8, 1]); }
        m.ticks = ticks;
      }
    }
  }
  const teaser = {
    dur: TEASER, panels: false, noFlash: true, mood: 'tense', label: '',
    mirror: { scene: ci + 2, from: Math.max(0, cT - .7), rate: 1 }, rewind: 1.15, rewindText: L.rewind,
    big: [{ at: [0, 1.15], y: 560, lines: [{ text: S.teaser.text || `${S.scenes[ci].label}: ${L.what}`, size: 84, color: '#ffffff', box: '#e63946' }] }],
    stats: mids[ci].stats, voTiming: voTiming(S.teaser.vo, TEASER, .05),
  };
  // ---- ending (6s)
  const endProps = prev(); persist.forEach(p => endProps.push({ ...p, at: 0 })); keys.forEach(k => village[k] && village[k].props.forEach(p => endProps.push({ ...p, at: 0 }))); if (bridge) crossings(nT, rx, rzf).forEach(([x, z, r]) => endProps.push({ type: 'bridgeArch', pos: [x, z], rot: r, y: -.45, opts: { len: 9.5 } }));
  const open = S.ending.mood === 'open';
  if (!open) endProps.push({ type: 'fireworks', opts: { bursts: [.4, 1.1, 1.9, 2.7, 3.5, 4.3].map((t, i) => ({ t, pos: [[-6, 6, 0, -8, 8, 0][i], 15 + (i % 3) * 2, -11], color: ['#ff4d6d', '#4dd2ff', '#ffd23f', '#7dff7a', '#ff8cff', '#ffffff'][i] })) } });
  const wide = S.divider === 'mountains' || S.divider === 'wall';   // núi/tường vẫn đứng ở cảnh kết → đám đông đứng xa đường giữa hơn
  const endPos = k => (nT === 2 ? [Z[k].cx > 0 ? (wide ? 9 : 6.5) : (wide ? -9 : -6.5), 7] : [Z[k].cx * (wide ? .78 : .55), Z[k].cz * .5 + (Z[k].cz > 0 ? 1.5 : -1)]);
  keys.forEach(k => { const [x, z] = endPos(k); endProps.push({ type: 'flag', pos: [x + (x < 0 ? 2 : -2), z - 3.5], opts: { color: teams[k].color } }); });
  const last = S.scenes.at(-1);
  const opts = keys.map((k, i) => ({ text: S.ending.options[i] || `${teams[k].icon} ${teams[k].label}`, size: nT === 2 ? 80 : nT === 3 ? 68 : 60, box: teams[k].color, delay: .3 + i * .22, rot: i % 2 ? 4 : -4 }));
  const ending = {
    dur: EN, label: open ? L.open : L.result, tod: 'night', slam: false, mood: open ? 'tense' : 'epic', fence: !gate, gateOpen: gate ? 0 : undefined,
    // kết mở: máy đẩy chậm vào (dồn nén) thay vì kéo ra (khép lại)
    cam: (nT > 2 ? [{ t: 0, pos: [0, 14, 22], look: [0, 3, -3] }, { t: EN, pos: [0, 20, 32], look: [0, 4, -4] }] : [{ t: 0, pos: [0, 8, 21], look: [0, 3.5, 2] }, { t: EN, pos: [0, 12, 29], look: [0, 5.5, 0] }]).map((c, i, a) => open ? { ...a[a.length - 1 - i], t: c.t } : c),
    props: endProps, punch: [[S.sim || S.ending.big ? 2.7 : .2, .3, .1]],
    simBars: S.sim ? { at: [.1, 2.7], runs: S.sim.runs, title: L.simTitle(S.sim.runs), items: keys.map(k => ({ label: `${teams[k].icon} ${teams[k].label}`, color: teams[k].color, pct: S.sim.winRate[k] })) } : undefined,
    groups: keys.flatMap((k, i) => crowd(k, Math.min(teams[k].count, pop[k]), open ? { action: i % 2 ? 'think' : 'point', expr: 'shock', heroExpr: 'shock' } : { action: i % 2 ? 'dance' : 'cheer' }).map(g => ({ ...g, layout: { ...g.layout, c: endPos(k) } }))),
    big: [{ at: [S.sim || S.ending.big ? 2.7 : .2, EN + .1], y: nT === 4 ? 560 : 600, lines: [{ text: S.ending.question, size: 90, color: '#ffd23f' }, ...opts, { text: open ? L.commentWhy : L.comment, size: 62, delay: .9 + nT * .1 }] },
      ...(S.ending.big && !S.sim ? [{ at: [.1, 2.5], y: 680, lines: [{ text: S.ending.big, size: 96, color: '#ffd23f' }] }] : [])],
    stats: Object.fromEntries(keys.map(k => [k, { pop: pop[k], v: last.stats[k], era: useEra ? era[k] : undefined }])),
    voTiming: voTiming(S.ending.vo, EN),
  };
  const divider = S.divider + (nT > 2 ? String(nT) : '');
  const clear = keys.flatMap(k => [[Z[k].cx, Z[k].cz - 4, 12], [Z[k].cx, Z[k].cz + 8, 8]]).concat([[0, -4, 7], [0, 12, 6]]);
  return { id: 'story', lang: S.lang, title: S.title, world: { biome: S.biome, divider, rx: MAP.rx, rz: MAP.rz, riverWidth: 5, seed: MAP.seed, trees: 115, clear, map: MAP, style: mapStyle(MAP.seed, S.biome, S.map) }, teams, stats, scenes: [teaser, hook, ...mids, ending], story: S };
}
