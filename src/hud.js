import { clamp, easeOutBack, lerp, smooth } from './util.js';

export const W = 1080, H = 1920;
const F = (size, w = 800) => `${w} ${size}px "Baloo 2", "Noto Color Emoji", sans-serif`;

export function txt(g, s, x, y, o = {}) {
  const size = o.size || 60; g.font = F(size, o.weight || 800);
  g.textAlign = o.align || 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (o.stroke !== false) { g.strokeStyle = o.stroke || '#1b1b2a'; g.lineWidth = o.strokeW ?? size * .2; g.strokeText(s, x, y); }
  g.fillStyle = o.color || '#fff'; g.fillText(s, x, y);
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
export function wrap(g, s, maxW, size, weight = 800) {
  g.font = F(size, weight); const words = s.split(' '); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}

// ⏳ đồng hồ đếm ngược dưới nhãn ngày: đếm ngày (các cảnh trước biến cố) hoặc đếm giây; 3 giây cuối nháy đỏ-vàng, nảy theo nhịp
function drawCountdown(g, sc, tau, y) {
  const c = sc.countdown, rem = c.r0 - tau;
  let s, urgent = false, pulse = 1;
  if (c.hit != null && tau >= c.hit) { if (tau > c.hit + 1.5) return; s = c.over; urgent = true; pulse = 1 + .25 * Math.max(0, 1 - (tau - c.hit) * 3); }
  else if (c.days) s = c.days.tpl.replace('{n}', Math.max(1, Math.round(lerp(c.days.v0, c.days.v1, clamp(tau / sc.dur)))));
  else {
    const r = Math.max(0, Math.ceil(rem)); s = c.sec.replace('{t}', `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`);
    urgent = rem <= 3.2; if (urgent) pulse = 1 + .14 * Math.max(0, 1 - (.5 - (rem % .5)) * 6);
  }
  g.font = F(44); const tw = Math.min(980, g.measureText(s).width + 60);
  const flick = urgent && Math.floor(tau * 6) % 2;
  g.save(); g.translate(W / 2, y); g.scale(pulse, pulse);
  rrect(g, -tw / 2, -37, tw, 74, 37); g.fillStyle = flick ? '#ffd23f' : urgent ? '#e63946' : 'rgba(150,18,32,.9)'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.stroke();
  txt(g, s, 0, 3, { size: 44, color: flick ? '#1b1b2a' : '#ffffff', stroke: false });
  g.restore();
}

export function drawHUD(g, S) {
  const { scn, scene, si, tau, t } = S;
  // --- team panels
  if (scene.panels !== false && (scene.panelsAt == null || tau > scene.panelsAt)) {
    const slide = scene.panelsAt != null ? easeOutBack(clamp((tau - scene.panelsAt) / .5)) : 1;
    const teams = Object.entries(scn.teams); const nT = teams.length;
    const ERA = ['🪨', '🪵', '🧱', '🏙️', '🚀'];
    teams.forEach(([k, tm], idx) => {
      let x, y, w, h, hh, fs, bs;
      if (nT <= 2) { x = idx === 0 ? 40 : 560; y = 140; w = 480; h = 190; hh = 66; fs = 42; bs = 50; }
      else if (nT === 3) { w = 326; x = 30 + idx * (w + 16); y = 140; h = 170; hh = 58; fs = 32; bs = 44; }
      else { w = 490; x = idx % 2 ? 560 : 30; y = 136 + Math.floor(idx / 2) * 112; h = 104; hh = 46; fs = 30; bs = 26; }
      y += (1 - slide) * -300;
      g.save(); g.globalAlpha = .92;
      rrect(g, x, y, w, h, 28); g.fillStyle = 'rgba(20,24,44,.78)'; g.fill();
      g.lineWidth = 6; g.strokeStyle = tm.color; g.stroke();
      rrect(g, x, y, w, hh, 28); g.fillStyle = tm.color; g.fill();
      g.restore();
      const era = S.stats[k].era;
      let label = `${tm.icon || ''} ${tm.label}`; g.font = F(fs); while (g.measureText(label).width > w * (nT > 2 ? .62 : .68) && label.length > 4) label = label.slice(0, -1);
      txt(g, label, x + 18, y + hh / 2 + 3, { size: fs, align: 'left', strokeW: 7 });
      const pop = Math.round(S.stats[k].pop);
      txt(g, `${era != null ? ERA[era] + ' ' : ''}👥${pop}`, x + w - 16, y + hh / 2 + 3, { size: fs * .9, align: 'right', strokeW: 7 });
      scn.stats.forEach((st, j) => {
        const by = y + hh + (nT === 4 ? 14 : 30) + j * (nT === 4 ? 26 : bs), v = clamp(S.stats[k].v[j]);
        const bh = nT === 4 ? 16 : 26, ix = nT === 4 ? 30 : 40, bx = x + ix * 1.8;
        txt(g, st.icon, x + ix, by, { size: nT === 4 ? 22 : 32, stroke: false });
        rrect(g, bx, by - bh / 2, w - (bx - x) - 22, bh, bh / 2); g.fillStyle = 'rgba(255,255,255,.15)'; g.fill();
        if (v > .01) { rrect(g, bx, by - bh / 2, Math.max(bh, (w - (bx - x) - 22) * v), bh, bh / 2); g.fillStyle = st.color || tm.color; g.fill(); }
      });
    });
    // day badge
    if (scene.label) {
      const by = (Object.keys(scn.teams).length === 4 ? 396 : 372) + (1 - slide) * -300;
      g.font = F(46); const tw = g.measureText(scene.label).width + 70;
      rrect(g, W / 2 - tw / 2, by - 36, tw, 72, 36); g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#1b1b2a'; g.stroke();
      txt(g, scene.label, W / 2, by + 3, { size: 46, color: '#1b1b2a', stroke: false });
    }
    if (scene.countdown) drawCountdown(g, scene, tau, (Object.keys(scn.teams).length === 4 ? 396 : 372) + 92 + (1 - slide) * -300);
  }
  // --- symbols
  for (const s of S.symbols) {
    const a = s.age / s.life; if (a < 0 || a > 1) continue;
    g.globalAlpha = 1 - smooth((a - .6) / .4);
    txt(g, s.ch, s.x + Math.sin(s.age * 3 + s.seed * 6) * 20, s.y - a * 220, { size: 72 * (0.7 + .3 * easeOutBack(clamp(s.age / .25))), color: s.color, stroke: '#ffffff', strokeW: 10 });
    g.globalAlpha = 1;
  }
  // --- speech bubbles
  for (const b of S.bubbles) {
    const life = b.t1 - b.t0, age = tau - b.t0; if (age < 0 || age > life) continue;
    const sc = easeOutBack(clamp(age / .28)) * (1 - smooth((age - life + .2) / .2));
    if (sc <= 0.01) continue;
    const size = b.size || 44; const lines = wrap(g, b.text, 440, size);
    g.font = F(size); const tw = Math.max(...lines.map(l => g.measureText(l).width));
    const bw = tw + 52, bh = lines.length * size * 1.12 + 34;
    let cx = clamp(b.x, 40 + bw / 2, W - 150 - bw / 2), cy = clamp(b.y - 40 - bh / 2, (scene.countdown ? 530 : 470) + bh / 2, 1350);
    g.save(); g.translate(b.x, b.y - 30); g.scale(sc, sc); g.translate(-b.x, -(b.y - 30));
    g.fillStyle = '#ffffff'; g.strokeStyle = '#1b1b2a'; g.lineWidth = 7;
    rrect(g, cx - bw / 2, cy - bh / 2, bw, bh, 30); g.fill(); g.stroke();
    // tail
    const tx = clamp(b.x, cx - bw / 2 + 40, cx + bw / 2 - 40);
    g.beginPath(); g.moveTo(tx - 20, cy + bh / 2 - 4); g.lineTo(b.x, Math.max(cy + bh / 2 + 34, b.y - 26)); g.lineTo(tx + 18, cy + bh / 2 - 4); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(tx - 20, cy + bh / 2); g.lineTo(b.x, Math.max(cy + bh / 2 + 34, b.y - 26)); g.lineTo(tx + 18, cy + bh / 2); g.stroke();
    g.fillStyle = b.color || '#1b1b2a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => { g.font = F(size); g.fillText(l, cx, cy - (lines.length - 1) * size * .56 + i * size * 1.12 + 3); });
    g.restore();
  }
  // --- big texts
  for (const bt of scene.big || []) {
    const [a0, a1] = bt.at; const age = tau - a0; if (age < 0 || tau > a1) continue;
    const out = smooth((tau - a1 + .25) / .25);
    let y = bt.y || 860;
    bt.lines.forEach((ln, i) => {
      const d = (ln.delay || 0); const u = clamp((age - d) / .35); if (u <= 0) { y += (ln.size || 110) * 1.05; return; }
      const sc = easeOutBack(u) * (1 - out);
      let size = ln.size || 110; g.font = F(size); const mw = g.measureText(ln.text).width + (ln.box ? 60 : size * .4); if (mw > 980) size = Math.floor(size * 980 / mw);
      g.save(); g.translate(W / 2, y); g.scale(sc, sc); g.rotate((ln.rot || 0) * Math.PI / 180);
      if (ln.box) { g.font = F(size); const tw = g.measureText(ln.text).width + 60; rrect(g, -tw / 2, -size * .62, tw, size * 1.2, size * .3); g.fillStyle = ln.box; g.fill(); g.lineWidth = 8; g.strokeStyle = '#1b1b2a'; g.stroke(); }
      txt(g, ln.text, 0, 4, { size, color: ln.color || '#fff', strokeW: ln.box ? 0 : size * .2, stroke: ln.box ? false : '#1b1b2a' });
      g.restore(); y += size * (ln.box ? 1.32 : 1.08);
    });
  }
  // --- badges
  for (const b of scene.badges || []) {
    if (tau < b.at[0] || tau > b.at[1]) continue; const sc = easeOutBack(clamp((tau - b.at[0]) / .3));
    g.font = F(48); const tw = g.measureText(b.text).width + 56;
    g.save(); g.translate(W / 2, b.y); g.scale(sc, sc); rrect(g, -tw / 2, -36, tw, 72, 36); g.fillStyle = 'rgba(20,24,44,.85)'; g.fill(); g.lineWidth = 5; g.strokeStyle = b.color; g.stroke();
    txt(g, b.text, 0, 2, { size: 48, color: b.color, stroke: false }); g.restore();
  }
  // --- simulation result bars
  if (scene.simBars && tau >= scene.simBars.at[0] && tau < scene.simBars.at[1]) {
    const sb = scene.simBars, a = tau - sb.at[0], out = smooth((tau - sb.at[1] + .3) / .3);
    const n = sb.items.length, rowH = 108, top = 640, w = 900, x0 = (W - w) / 2;
    g.save(); g.globalAlpha = 1 - out;
    rrect(g, x0 - 20, top - 120, w + 40, 150 + n * rowH, 36); g.fillStyle = 'rgba(14,18,38,.88)'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#ffd23f'; g.stroke();
    txt(g, sb.title || `🎲 KẾT QUẢ ${sb.runs.toLocaleString('vi-VN')} LẦN MÔ PHỎNG`, W / 2, top - 62, { size: 50, color: '#ffd23f', stroke: false });
    const best = Math.max(...sb.items.map(i => i.pct));
    sb.items.forEach((it, i) => {
      const y = top + 20 + i * rowH; const u = smooth(clamp((a - .25 - i * .15) / .8)) * it.pct;
      txt(g, it.label, x0 + 10, y, { size: 42, align: 'left', strokeW: 8 });
      rrect(g, x0 + 10, y + 26, w - 160, 34, 17); g.fillStyle = 'rgba(255,255,255,.14)'; g.fill();
      if (u > .005) { rrect(g, x0 + 10, y + 26, Math.max(34, (w - 160) * Math.min(1, u)), 34, 17); g.fillStyle = it.color; g.fill(); }
      txt(g, `${Math.round(u * 100)}%${it.pct === best && a > 1.2 ? ' 👑' : ''}`, x0 + w - 10, y + 40, { size: 48, align: 'right', color: it.pct === best ? '#ffd23f' : '#fff', strokeW: 9 });
    });
    g.restore(); g.globalAlpha = 1;
  }
  // --- scene slam
  if (scene.label && tau < 1.2 && scene.slam !== false && !scene.mirror && scene.panels !== false) {
    const sc = easeOutBack(clamp(tau / .3)) * (1 - smooth((tau - .9) / .3));
    g.save(); g.translate(W / 2, 900); g.scale(sc * 1.0, sc); g.rotate(-.05);
    txt(g, scene.label, 0, 0, { size: 170, color: '#ffd23f', strokeW: 34 });
    g.restore();
  }
  // --- name tags
  for (const tg of S.tags || []) {
    g.font = F(34); const tw = g.measureText(tg.name).width + 30; const x = clamp(tg.x, 40 + tw / 2, W - 40 - tw / 2), y = tg.y - 34;
    rrect(g, x - tw / 2, y - 24, tw, 48, 24); g.fillStyle = tg.color; g.fill(); g.lineWidth = 5; g.strokeStyle = '#1b1b2a'; g.stroke();
    txt(g, tg.name, x, y + 2, { size: 34, stroke: false });
  }
  // --- captions (word by word)
  if (S.caption) {
    const c = S.caption; const age = tau - c.t0;
    const speak = Math.max(.4, ((c.t1 ?? c.t0 + 2) - c.t0) * .86);
    const words = c.text.split(' ').filter(Boolean);
    const total = words.reduce((a, w) => a + w.length + 1, 0);
    let acc = 0; const prog = clamp(age / speak) * total;
    const size = 70; g.font = F(size);
    const sp = g.measureText(' ').width * 1.7; const lines = [[]]; let lw = 0;
    for (const w of words) { const ww = g.measureText(w).width; if (lw + ww > 900 && lines.at(-1).length) { lines.push([]); lw = 0; } lines.at(-1).push({ w, ww }); lw += ww + sp; }
    const pop = easeOutBack(clamp(age / .15));
    g.save(); g.translate(W / 2, 1450); g.scale(.85 + .15 * pop, .85 + .15 * pop);
    let idx = 0;
    lines.forEach((ln, li) => {
      const lineW = ln.reduce((a, o) => a + o.ww, 0) + sp * (ln.length - 1); let x = -lineW / 2; const y = (li - (lines.length - 1) / 2) * 84;
      for (const o of ln) {
        const st = acc, en = acc + o.w.length + 1; acc = en; idx++;
        const cur = prog >= st && prog < en, done = prog >= en;
        const key = /[A-ZÀ-Ỹ]{2,}/.test(o.w) && o.w === o.w.toUpperCase();
        const scl = cur ? 1.08 : 1;
        g.save(); g.translate(x + o.ww / 2, y); g.scale(scl, scl);
        g.globalAlpha = done || cur ? 1 : .72;
        txt(g, o.w, 0, 0, { size, color: cur ? '#ffd23f' : key ? '#ff8f5a' : '#ffffff', strokeW: 15 });
        g.restore(); x += o.ww + sp;
      }
    });
    g.restore(); g.globalAlpha = 1;
  }
  // --- rewind effect
  if (scene.rewind != null && tau >= scene.rewind) {
    const a = tau - scene.rewind;
    g.fillStyle = 'rgba(20,10,40,.35)'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) { const y = ((i * 157 + a * 2600) % H); g.fillStyle = `rgba(255,255,255,${.12 + (i % 3) * .06})`; g.fillRect(0, y, W, 6 + (i % 4) * 5); }
    const sc = easeOutBack(clamp(a / .2));
    g.save(); g.translate(W / 2, 900); g.scale(sc, sc); txt(g, scene.rewindText || '⏪ QUAY LẠI TỪ ĐẦU', 0, 0, { size: 84, color: '#ffffff', strokeW: 18 }); g.restore();
  }
  // --- flashes
  if (S.flash > 0) { g.fillStyle = `rgba(255,255,255,${S.flash})`; g.fillRect(0, 0, W, H); }
}
