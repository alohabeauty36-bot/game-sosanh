// Monte Carlo survival simulation behind "Mô phỏng 1.000 lần" videos.
// traits per team (1–10): smart (trí tuệ), strong (sức lao động), teamwork (đoàn kết), luck (may mắn); count = number of people.
const HAZ = ['storm', 'meteor', 'quake', 'flood', 'slime', 'volcano', 'collapse'];

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function runOnce(teams, steps, hazards, R, hazardRate) {
  const keys = Object.keys(teams);
  const st = {}; keys.forEach(k => { const t = teams[k]; st[k] = { F: .35 + R() * .1, T: clamp(((t.era ?? 1) * .2) + .03), P: t.count, P0: t.count, era: t.era ?? 1 }; });
  const timeline = [];
  for (let s = 0; s < steps; s++) {
    const events = [];
    for (const k of keys) {
      const t = teams[k], x = st[k]; const tr = t.traits;
      const eff = x.P / (x.P + 8);                                   // division of labour: tiny groups are less efficient
      const prod = (tr.strong / 10) * (.55 + .45 * tr.teamwork / 10) * (1 + x.T * 1.1) * eff;
      x.F = clamp(x.F + .17 * prod - .07 + (R() - .5) * .07);
      x.T = clamp(x.T + .11 * (tr.smart / 10) * (Math.sqrt(x.P) / (Math.sqrt(x.P) + 3)) * (1 + tr.teamwork / 20) + (R() - .5) * .03);
      if (x.F > .6) x.P *= 1 + .05 * x.F; else if (x.F < .2) x.P *= .9;
    }
    if (hazards.length && R() < hazardRate) {
      const type = hazards[Math.floor(R() * hazards.length)];
      const global = ['storm', 'quake', 'flood', 'volcano'].includes(type);
      const targets = global ? keys : [keys[Math.floor(R() * keys.length)]];
      for (const k of targets) {
        const x = st[k], tr = teams[k].traits;
        const d = (global ? .2 : .32) * (1 - .55 * x.T) * (1 - .05 * (tr.luck - 5)) * (type === 'quake' || type === 'collapse' ? 1 - .25 * tr.strong / 10 : 1) * (type === 'slime' ? 1 - .3 * tr.smart / 10 : 1);
        x.F = clamp(x.F - d * .6); x.P *= 1 - d * .35; x.T = clamp(x.T - d * .12);
      }
      events.push({ type, team: global ? null : targets[0] });
    }
    const snap = {}; keys.forEach(k => { const x = st[k]; x.era = Math.max(x.era, Math.min(4, Math.floor(x.T * 4.99))); snap[k] = { food: +x.F.toFixed(2), tech: +x.T.toFixed(2), pop: Math.round(x.P), era: x.era }; });
    timeline.push({ ...snap, events });
  }
  const score = {}; keys.forEach(k => { const x = st[k]; score[k] = .4 * clamp(x.P / x.P0 / 2) + .3 * x.F + .3 * x.T; });
  const order = [...keys].sort((a, b) => score[b] - score[a]);
  return { winner: order[0], margin: score[order[0]] - score[order[1]], score, timeline };
}

// cfg: {teams: {A: {count, era?, traits:{smart,strong,teamwork,luck}}, ...}, steps, hazards[], runs, seed}
// Phần trăm nguyên có tổng đúng 100 (chia phần dư lớn nhất) — tránh hiện "4% · 97%" trên trang, prompt và video.
export function pct100(rates) {
  const e = Object.entries(rates), raw = e.map(([, v]) => v * 100), out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, x) => a + x, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left-- > 0) out[i]++; });
  return Object.fromEntries(e.map(([k], i) => [k, out[i]]));
}

export function simulate(cfg) {
  const runs = Math.max(50, Math.min(5000, cfg.runs || 1000)), steps = Math.max(3, Math.min(8, cfg.steps || 6));
  const hazards = (cfg.hazards || []).filter(h => HAZ.includes(h));
  const teams = {}; for (const [k, t] of Object.entries(cfg.teams)) teams[k] = { count: Math.max(1, Math.min(150, t.count || 50)), era: t.era, traits: Object.fromEntries(['smart', 'strong', 'teamwork', 'luck'].map(n => [n, Math.max(1, Math.min(10, +(t.traits?.[n] ?? 5)))])) };
  const R = rng(cfg.seed || 1234); const wins = {}; Object.keys(teams).forEach(k => wins[k] = 0);
  const all = [];
  for (let i = 0; i < runs; i++) { const r = runOnce(teams, steps, hazards, R, cfg.hazardRate ?? .45); wins[r.winner]++; all.push(r); }
  const top = Object.keys(wins).sort((a, b) => wins[b] - wins[a])[0];
  const pool = all.filter(r => r.winner === top).sort((a, b) => a.margin - b.margin);
  const rep = pool[Math.floor(pool.length / 2)];
  // make sure the representative run shows at least one dramatic event
  const dramatic = pool.filter(r => r.timeline.some(s => s.events.length)).sort((a, b) => Math.abs(a.margin - rep.margin) - Math.abs(b.margin - rep.margin))[0] || rep;
  const pct = pct100(Object.fromEntries(Object.entries(wins).map(([k, v]) => [k, v / runs])));
  const winRate = Object.fromEntries(Object.entries(pct).map(([k, v]) => [k, v / 100]));
  return { runs, winRate, winner: top, timeline: dramatic.timeline, traits: Object.fromEntries(Object.entries(teams).map(([k, t]) => [k, t.traits])) };
}

// map a simulated disaster to engine story events
export function simEvents(step, biome) {
  return step.events.map(e => {
    if (e.type === 'volcano') return biome === 'volcano' ? 'volcano' : 'earthquake';
    if (e.type === 'quake') return 'earthquake';
    if (['meteor', 'slime', 'collapse'].includes(e.type)) return e.type + e.team;
    return e.type;
  });
}
