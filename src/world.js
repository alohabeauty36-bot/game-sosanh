import * as THREE from 'three';
import { toon, noise2, rng, smooth, lerp, mesh } from './util.js';
import { riverFns, SKIES } from './mapgen.js';

// Biome presets: ground/water colours, vegetation style, sky tint.
export const BIOMES = {
  island: { grass: '#7ed957', grass2: '#5cc13f', sand: '#f6dc9a', water: '#3ec5f0', deep: '#1e8fd8', bed: '#2bb3c9', rock: '#9aa3ad', trees: 'mixed' },
  desert: { grass: '#f0c97c', grass2: '#e6b866', sand: '#f7e0a8', water: '#3fd0e0', deep: '#1fa3c4', bed: '#38c0c8', rock: '#c9935a', trees: 'cactus', sky: { top: '#6fc3ff', bot: '#ffe7b8', fog: '#ffe3b0' } },
  snow: { grass: '#f4f8ff', grass2: '#dde8f5', sand: '#e8f0fa', water: '#7fc8ef', deep: '#3a8fc8', bed: '#8fd0ef', rock: '#8d9aab', trees: 'snowpine', snowfall: true, sky: { top: '#8cc4ff', bot: '#f0f7ff', fog: '#e8f2ff' } },
  jungle: { grass: '#3fae3a', grass2: '#2c9433', sand: '#d9c58a', water: '#2fb5a8', deep: '#1a7d78', bed: '#2aa59a', rock: '#6f7d6a', trees: 'jungle', sky: { top: '#4fb8f0', bot: '#d8f7d0', fog: '#cdeccc' } },
  volcano: { grass: '#5d5862', grass2: '#4b4650', sand: '#7a6f6a', water: '#ff6a1a', deep: '#c2410c', bed: '#ff7b29', rock: '#3b3540', trees: 'dead', lava: true, volcano: true, sky: { top: '#4a3a52', bot: '#e09a6e', fog: '#b77d6a' } },
  mars: { grass: '#d4693a', grass2: '#c25a2e', sand: '#e0874f', water: '#9a4224', deep: '#7a2f18', bed: '#9a4224', rock: '#8a3c22', trees: 'crystal', noWater: true, sky: { top: '#d98a5c', bot: '#f6cfa0', fog: '#e9b384' } },
};

// cfg: {biome, divider: river|fence|mountains|wall (+3/4 khi 3–4 phe), rx, rz, riverWidth, seed, trees, clear, map, style}
// map = mapParams(seed) của src/mapgen.js → bản đồ riêng cho kịch bản; không có map → bản đồ cũ (kịch bản viết tay).
// style = mapStyle(seed) → kiểu địa hình (land), kiểu cây (flora), cảnh xa (back), màu trời (sky) — xem src/mapgen.js.
export function buildWorld(cfg) {
  const P = cfg.map || null;
  const ST = P && cfg.style ? cfg.style : null, LAND = ST ? ST.land : 'dao', green = ['island', 'jungle'].includes(cfg.biome || 'island');
  const RX = rng(((P ? P.seed : 1) ^ 0x2545f491) >>> 0), rb = (a, b) => a + RX() * (b - a);   // rng riêng cho kiểu bản đồ
  const rx = P ? P.rx : cfg.rx || 24, rz = P ? P.rz : cfg.rz || 36, rw = cfg.riverWidth || 5;
  const B = BIOMES[cfg.biome] || BIOMES.island;
  const pal = Object.assign({}, B, cfg.palette || {});
  if (ST) {   // màu đất theo mùa / địa hình, màu trời ban ngày
    if (green) Object.assign(pal, { thu: { grass: '#b2d24c', grass2: '#cfc24a' }, anhdao: { grass: '#8fe06a', grass2: '#7ad45c' }, nam: { grass: '#74d46c', grass2: '#5cc272' } }[ST.flora] || {});
    if (green && LAND === 'damlay') Object.assign(pal, { grass: '#5fae4a', grass2: '#4b9c46', water: '#3bb8ae', bed: '#3a9e8a' });
    if (green && LAND === 'dongco') Object.assign(pal, { grass: '#93df5e', grass2: '#7fd456' });
    const SK = SKIES[ST.sky];
    if (SK && !pal.sky) pal.sky = Object.fromEntries(['top', 'bot', 'fog', 'water'].filter(k => SK[k]).map(k => [k, SK[k]]));
    if (SK?.water) pal.water = SK.water;
  }
  if (P) {   // sắc màu riêng của bản đồ (lệch nhẹ trong cùng bối cảnh)
    const T = P.tint, sh = (c, k = 1) => '#' + new THREE.Color(c).offsetHSL(T.h * k, T.s * k, T.l * k).getHexString();
    for (const k of ['grass', 'grass2', 'sand', 'rock']) pal[k] = sh(pal[k]);
    if (!pal.lava) for (const k of ['water', 'deep', 'bed']) pal[k] = '#' + new THREE.Color(pal[k]).offsetHSL(T.wh, 0, 0).getHexString();
  }
  const div = cfg.divider || 'river';
  const kind = div.startsWith('fence') ? 'fence' : div.startsWith('mountains') ? 'mountains' : div.startsWith('wall') ? 'wall' : 'river';
  const parts = div.endsWith('4') ? 4 : div.endsWith('3') ? 3 : 2;
  const { riverX, riverZ } = riverFns(P);
  const clear = cfg.clear || [];
  // Lối qua ranh giới (cổng hàng rào / cổng thành / đèo): 2 phe → chỗ cầu & máy bay giấy (z = -4); 3–4 phe → ngã ba giữa đảo.
  const gateC = kind === 'fence' ? (parts >= 3 ? [0, riverZ(0)] : [0, 0]) : (parts >= 3 ? [0, riverZ(0)] : [kind === 'mountains' ? riverX(-4) : 0, -4]);
  // distance to the divider network
  function divDist(x, z) {
    let d = 1e9;
    if (parts === 2 || parts === 4 || z > riverZ(x)) d = Math.abs(x - riverX(z));
    if (parts >= 3) d = Math.min(d, Math.abs(z - riverZ(x)));
    return d;
  }

  // ---- bản đồ riêng: bờ biển, đảo nhỏ, đồi, hồ (chỉ khi có P)
  const [ox, oz] = P ? P.noiseOff : [0, 0], TAU = Math.PI * 2;
  const angDist = (a, b) => Math.abs(((a - b + Math.PI) % TAU + TAU) % TAU - Math.PI);
  const clearW = (x, z) => { let w = 0; for (const [cx, cz, cr] of clear) w = Math.max(w, smooth(1 - Math.hypot(x - cx, z - cz) / cr)); return w; };
  const islets = P ? P.islets.map(i => ({ x: Math.cos(i.ang) * rx * i.dist, z: Math.sin(i.ang) * rz * i.dist, r: i.r })) : [];
  // Vùng chơi (các phe, ô xây dựng, cầu) luôn là đất: |x| ≤ ~23, z từ ~-31 tới ~24.
  const protect = (x, z) => 1 - ((Math.abs(x) / 23) ** 4 + (z > 0 ? z / 24 : -z / 31) ** 4);
  const outerW = (x, z) => 1 - smooth(protect(x, z) * 2.5);   // 0 trong vùng chơi → 1 bên ngoài: địa hình kiểu bản đồ chỉ đắp ở đây
  // thêm cho từng kiểu địa hình
  const bays = LAND === 'vinh' ? Array.from({ length: 3 + Math.floor(RX() * 2) }, (_, i) => ({ ang: RX() * TAU, w: rb(.16, .34), a: (i % 2 ? -1 : 1) * rb(.2, .36) })) : [];
  if (LAND === 'quandao') for (let i = 0, n = 6 + Math.floor(RX() * 5); i < n; i++) { const a = RX() * TAU, d = rb(1.12, 1.7); islets.push({ x: Math.cos(a) * rx * d, z: Math.sin(a) * rz * d, r: rb(3, 7.5) }); }
  function landMask(x, z) {
    const nx = x / rx, nz = z / rz;
    let rr = 1;
    if (P) {
      const ang = Math.atan2(nz, nx);
      for (const hm of P.harm) rr += hm.a * Math.cos(hm.k * ang + hm.p);
      for (const l of P.lobes) rr += l.a * Math.exp(-((angDist(ang, l.ang) / l.w) ** 2));
      for (const l of bays) rr += l.a * Math.exp(-((angDist(ang, l.ang) / l.w) ** 2));
      if (LAND === 'quandao') rr *= .88;
      rr = LAND === 'vinh' ? Math.min(1.5, Math.max(.55, rr)) : Math.min(1.3, Math.max(.72, rr));
    }
    let m = 1 - (nx * nx + nz * nz) / (rr * rr);
    m += (noise2(x * .08 + ox, z * .08 + oz) - .5) * .25;
    if (LAND === 'thunglung') {   // phía sau và hai bên là đất liền (núi), chỉ phía trước là biển
      const n = (noise2(x * .05 + oz, z * .05 + ox) - .5) * .3;
      m = Math.max(m, smooth((-z - rz * .45) / 12 + n) * .95, smooth((Math.abs(x) - rx * .72) / 8 + n) * smooth((-z + rz * .15) / 14) * .9);
    }
    if (P) {
      m = Math.max(m, protect(x, z) * .45);
      for (const i of islets) m = Math.max(m, (1 - ((x - i.x) ** 2 + (z - i.z) ** 2) / (i.r * i.r)) * .55 + (noise2(x * .3 + ox, z * .3) - .5) * .12);
    }
    return m;
  }
  // đồi và hồ: chọn chỗ không đè lên vùng các phe / ranh giới
  const hills = [], ponds = [], terr = [];
  if (P) {
    const hillDefs = LAND === 'dongco' ? [...P.hills, ...Array.from({ length: 3 }, () => ({ ang: RX() * TAU, frac: rb(.55, .95), r: rb(6, 9), h: rb(.9, 1.6) }))] : P.hills;
    for (const h of hillDefs) {
      const x = Math.cos(h.ang) * rx * h.frac, z = Math.sin(h.ang) * rz * h.frac;
      if (clearW(x, z) < .05 && divDist(x, z) > h.r + rw) hills.push({ x, z, r: h.r, h: h.h });
    }
    if (LAND === 'ruongbac') for (let i = 0; i < 8 && terr.length < 5; i++) {   // đồi ruộng bậc thang
      const a = RX() * TAU, f = rb(.6, 1.02), x = Math.cos(a) * rx * f, z = Math.sin(a) * rz * f, r = rb(5, 8.5);
      if (clearW(x, z) < .05 && divDist(x, z) > r * .7 + rw) terr.push({ x, z, r, h: rb(2.4, 4.2) });
    }
    const pondDefs = LAND === 'damlay' ? [...P.ponds, ...Array.from({ length: 6 + Math.floor(RX() * 4) }, () => ({ ang: RX() * TAU, frac: rb(.3, .95), r: rb(1.3, 2.4) }))] : P.ponds;
    if (!pal.lava) for (const p of pondDefs) {
      for (let k = 0; k < 6; k++) {   // dò quanh góc đã chọn tới khi có chỗ trống
        const a = p.ang + k * .9, x = Math.cos(a) * rx * p.frac, z = Math.sin(a) * rz * p.frac;
        if (landMask(x, z) > .3 && clear.every(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) > cr + p.r + 1) && divDist(x, z) > p.r + rw * .5 + 2.5 && ponds.every(o => Math.hypot(x - o.x, z - o.z) > o.r + p.r + 2)) { ponds.push({ x, z, r: p.r }); break; }
      }
    }
  }

  const terrH = (x, z) => { let s = 0; for (const t of terr) s += t.h * Math.exp(-((x - t.x) ** 2 + (z - t.z) ** 2) / (t.r * t.r)); return s; };
  const STEP = .55, stepped = hh => { const f = hh / STEP, fl = Math.floor(f); return (fl + smooth((f - fl - .78) / .22)) * STEP; };
  function heightAt(x, z) {
    const m = landMask(x, z);
    let h = m < 0 ? -2.5 : smooth(m / .22) * 1.9 - .7;
    if (!P) { if (m > 0) h += (noise2(x * .15 + 9, z * .15) - .5) * .5 * smooth(m / .4); }
    else if (m > 0) {
      const calm = 1 - .7 * clearW(x, z);   // chỗ các phe đứng thì phẳng hơn
      h += (noise2(x * P.roughF + 9 + ox, z * P.roughF + oz) - .5) * P.relief * smooth(m / .4) * calm;
      for (const hl of hills) h += hl.h * Math.exp(-((x - hl.x) ** 2 + (z - hl.z) ** 2) / (hl.r * hl.r)) * calm;
      if (ST) {
        const o = outerW(x, z);
        if (LAND === 'thunglung') h += o * (smooth((-z - rz * .55) / 14) * (5 + 8 * noise2(x * .05 + ox, z * .05 + oz)) + smooth((Math.abs(x) - rx * .8) / 10) * (3 + 5 * noise2(x * .07 + oz, z * .07 + ox)) * smooth((-z + rz * .3) / 20));
        else if (LAND === 'vachda') h += o * smooth(m / .1) * (2.1 + 1.3 * noise2(x * .12 + ox, z * .12 + oz));
        else if (LAND === 'ruongbac' && terr.length) h += stepped(terrH(x, z)) * calm;
        else if (LAND === 'dongco') h += o * (noise2(x * .07 + ox, z * .07 + oz) - .3) * 1.4;
      }
      for (const pd of ponds) { const d = Math.hypot(x - pd.x, z - pd.z); if (d < pd.r + 1.4) h = lerp(h, pal.noWater ? -.35 : -.9, smooth((pd.r + 1.2 - d) / 1.4)); }
    }
    if (kind === 'river') h = lerp(-0.9, h, smooth((divDist(x, z) - rw * .5) / 1.6));
    if (kind === 'mountains' && m > -.05) h = Math.max(h, h * .3 + ridgeAt(x, z));
    return h;
  }
  // ⛰ Dãy núi chạy dọc ranh giới: đỉnh cao thấp theo nhiễu; nhánh ngang (3–4 phe) là dải đồi đá thấp để máy quay
  // nhìn qua được; có đèo thấp ở lối qua (gateC) — tảng đá chắn đèo, sự kiện "bridgeBuild" dọn đá mở đường.
  // chuỗi đỉnh núi hình nón dọc ranh giới (cao 2,8–6), đặt trên sống núi liền mạch; nhánh ngang thấp hơn nhiều
  const RP = rng(((P ? P.seed : cfg.seed) || 1) + 991), peaks = [];
  if (kind === 'mountains') {
    for (let z = -rz * .95; z <= rz * .95; z += 3.6 + RP() * 1.6) peaks.push({ v: true, c: z, off: (RP() - .5) * 1.6, h: 2.8 + RP() * 3.2, r: 3.2 + RP() * 1.4 });
    if (parts >= 3) for (let x = -rx * .95; x <= rx * .95; x += 4 + RP() * 2) peaks.push({ v: false, c: x, off: (RP() - .5) * .8, h: 1.1 + RP() * .6, r: 2.3 + RP() * .6 });
  }
  function ridgeAt(x, z) {
    const vOn = parts === 2 || parts === 4 || z > riverZ(x);
    let r = 0;
    if (vOn) r = 1.5 * smooth(1 - Math.abs(x - riverX(z)) / 4.2);
    if (parts >= 3) r = Math.max(r, .7 * smooth(1 - Math.abs(z - riverZ(x)) / 2.6));
    for (const pk of peaks) {
      if (pk.v && !vOn) continue;
      const dx = pk.v ? x - riverX(z) - pk.off : (x - pk.c) / 1.25, dz = pk.v ? (z - pk.c) / 1.25 : z - riverZ(x) - pk.off;
      const d = Math.hypot(dx, dz) / pk.r; if (d < 1) r = Math.max(r, pk.h * (1 - d) ** 1.35);
    }
    const g = Math.hypot(x - gateC[0], z - gateC[1]);
    return r * (1 - .92 * smooth(1 - g / 6.5));   // đèo thấp ở lối qua
  }


  const group = new THREE.Group();
  const ext = LAND === 'thunglung' ? 44 : 0;   // thung lũng: mặt đất kéo dài ra sau để núi không bị cụt
  const W = rx * 2 + (P ? 44 : 30) + ext, D = rz * 2 + (P ? 44 : 30) + ext * 1.4;
  const geo = new THREE.PlaneGeometry(W, D, ext ? 180 : 150, ext ? 260 : 210);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = [];
  const cG = new THREE.Color(pal.grass), cG2 = new THREE.Color(pal.grass2), cS = new THREE.Color(pal.sand), cBed = new THREE.Color(pal.bed), tmp = new THREE.Color();
  const cRock = new THREE.Color(pal.rock).lerp(new THREE.Color(pal.grass), .15), cSnow = new THREE.Color('#f4f8ff'), snowCap = !['desert', 'volcano', 'mars'].includes(cfg.biome);
  const rockAt = LAND === 'ruongbac' ? 5 : 1.9, cTerr = new THREE.Color(pal.grass).offsetHSL(.02, .05, .07);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    if (h < -0.35) tmp.copy(cBed).lerp(cS, .25);
    else if (h < 0.25) tmp.copy(cS);
    else { tmp.copy(cG).lerp(cG2, noise2(x * .2, z * .2) > .55 ? 1 : 0); if (h < .45) tmp.lerp(cS, .5); }
    if (terr.length && h > .25) { const f = terrH(x, z) / STEP; if (f > .6) tmp.lerp(cTerr, Math.floor(f) % 2 ? .55 : 0); }   // ruộng bậc thang: các bậc sáng tối xen kẽ
    if (h > rockAt) { tmp.lerp(cRock, smooth((h - rockAt) / 1.3)); if (snowCap && h > 3.7) tmp.lerp(cSnow, smooth((h - 3.7) / .6)); }   // sườn đá, đỉnh tuyết
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, toon('#ffffff', { vertexColors: true })));

  // water / lava / dust plain
  const wmat = pal.lava ? new THREE.MeshToonMaterial({ color: '#2d2633', gradientMap: toon('#fff').gradientMap }) : new THREE.MeshToonMaterial({ color: pal.water, transparent: !pal.noWater, opacity: pal.noWater ? 1 : .82, gradientMap: toon('#fff').gradientMap });
  const water = mesh(new THREE.PlaneGeometry(600, 600), wmat, 0, pal.noWater ? -.6 : 0, 0); water.rotation.x = -Math.PI / 2;
  group.add(water);
  const deepM = mesh(new THREE.PlaneGeometry(600, 600), toon(pal.deep), 0, -2.4, 0); deepM.rotation.x = -Math.PI / 2; group.add(deepM);
  if (!pal.noWater) {
    const foamPts = [];
    for (let a = 0; a < 200; a++) {
      const ang = a / 200 * Math.PI * 2; let r = 0.5;
      while (r < 1.7 && heightAt(Math.cos(ang) * rx * r, Math.sin(ang) * rz * r) > 0) r += .005;
      foamPts.push(new THREE.Vector3(Math.cos(ang) * rx * r, 0.03, Math.sin(ang) * rz * r));
    }
    const foam = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(foamPts, true), 200, .18, 4, true), new THREE.MeshBasicMaterial({ color: pal.lava ? '#ffd27a' : '#ffffff', transparent: true, opacity: .7 }));
    foam.scale.y = .1; group.add(foam);
  }

  if (pal.lava && kind === 'river') {
    const lavaMat = new THREE.MeshBasicMaterial({ color: '#ff6a1a', side: THREE.DoubleSide });   // nhánh ngang đổi trục x↔z nên mặt bị lật — vẽ cả 2 mặt
    const ribbon = (vertical) => {
      const L = vertical ? rz * 2.2 : rx * 2.2, g = new THREE.PlaneGeometry(rw * .9, L, 1, 120); g.rotateX(-Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getZ(i); if (vertical) p.setXYZ(i, a + riverX(b), .04, b); else p.setXYZ(i, b, .04, a + riverZ(b)); }
      if (vertical && parts === 3) for (let i = 0; i < p.count; i++) if (p.getZ(i) < riverZ(p.getX(i))) p.setY(i, -3);
      g.computeVertexNormals(); return new THREE.Mesh(g, lavaMat);
    };
    group.add(ribbon(true)); if (parts >= 3) group.add(ribbon(false));
  }
  // vegetation — kiểu cây theo bối cảnh, hoặc theo kiểu bản đồ (style.flora)
  const R = rng(cfg.seed || 7);
  const isClear = (x, z, pad = 0) => clear.some(([cx, cz, cr]) => (x - cx) ** 2 + (z - cz) ** 2 < (cr + pad) ** 2) || divDist(x, z) < (kind === 'river' ? rw * .5 + 1.5 : kind === 'wall' ? 2.2 : 1.6) || (kind !== 'river' && Math.hypot(x - gateC[0], z - gateC[1]) < (kind === 'mountains' ? 5 : 3.5));
  const FLORA_T = { thong: cfg.biome === 'snow' ? 'snowpine' : 'pine', anhdao: 'sakura', thu: 'autumn', nhietdoi: 'palm', tre: 'bamboo', bachduong: 'birch', nam: 'mushroom', xuongrong: 'cactus', bang: 'ice', kho: 'dead', phale: 'crystal' };
  const T = (ST && FLORA_T[ST.flora]) || pal.trees;
  const landMul = { dongco: .4, damlay: .75, thunglung: 1.25, quandao: 1.15 }[LAND] || 1;
  const nTrees = Math.round((cfg.trees ?? 110) * ({ jungle: 1.35, dead: .45, cactus: .55, crystal: .5, ice: .55, bamboo: .75, mushroom: .8, palm: .8 }[T] || 1) * (P ? P.forest.density : 1) * landMul);
  const F = P && P.forest, forestOk = (x, z) => !F || noise2(x * F.scale + F.off, z * F.scale + F.off) > F.thr;   // cây mọc theo cụm rừng
  const spread = P ? (LAND === 'quandao' ? 1.75 : 1.3) : 1, spreadZ = LAND === 'thunglung' ? 1.75 : spread;
  const spots = []; let tries = 0;
  while (spots.length < nTrees && tries++ < 9000) {
    const x = (R() * 2 - 1) * rx * spread, z = (R() * 2 - 1) * rz * spreadZ, h = heightAt(x, z);
    if (h < .35 || h > (LAND === 'thunglung' ? 5 : 3.1) || isClear(x, z) || !forestOk(x, z)) continue;
    if (spots.some(s => (s[0] - x) ** 2 + (s[1] - z) ** 2 < 4)) continue;
    spots.push([x, z, h, R()]);
  }
  const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), e = new THREE.Euler();
  const inst = (geo, mat, list, fn) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); im.count = list.length; list.forEach((s, i) => fn(s, i, im)); group.add(im); return im; };
  const place = (im, i, x, y, z, sx, sy, sz, ry = 0, rxx = 0, rzz = 0) => { q.setFromEuler(e.set(rxx, ry, rzz)); s3.set(sx, sy, sz); p3.set(x, y, z); m4.compose(p3, q, s3); im.setMatrixAt(i, m4); };
  const hsh = i => { const v = Math.sin(i * 91.7 + 3.1) * 43758.5453; return v - Math.floor(v); };
  const colsOf = list => list.map(c => new THREE.Color(c));
  const greens = colsOf(['#3fae4a', '#52c35a', '#2e9e57', '#6acb4c']);
  const CROWN = { mixed: greens, jungle: colsOf(['#2f8f3a', '#3aa344', '#24803a', '#47b04a']), sakura: colsOf(['#ffb7d5', '#ff9cc7', '#ffd1e3', '#f78fb8']),
    autumn: colsOf(['#ff8c2b', '#e8452c', '#ffc23d', '#d9662a']), birch: colsOf(cfg.biome === 'snow' ? ['#ffd34a', '#f2b733', '#ffe27a', '#e9a92a'] : ['#a6d84e', '#d7e35a', '#8cc63f', '#f0d24a']) };
  const trunkGeo = new THREE.CylinderGeometry(.18, .28, 1.4, 6); trunkGeo.translate(0, .7, 0);
  const roundTrees = (list, style) => {   // cây tán tròn (thân + tán), tán màu theo kiểu
    const birch = style === 'birch', pal_ = CROWN[style] || greens;
    inst(trunkGeo, toon(birch ? '#f2efe6' : style === 'sakura' ? '#6e4a3a' : '#9b6a3c'), list, (s, i, im) => { const sc = .8 + hsh(i) * .6; place(im, i, s[0], s[2] - .1, s[1], sc * (birch ? .7 : 1), sc * (birch ? 1.7 : 1), sc * (birch ? .7 : 1), hsh(i + 3) * 6); });
    const crownGeo = new THREE.IcosahedronGeometry(1.1, 1); crownGeo.translate(0, 2.1, 0);
    inst(crownGeo, toon('#ffffff'), list, (s, i, im) => { const sc = (.8 + hsh(i * 7) * .6) * (style === 'jungle' ? 1.35 : 1);
      if (birch) place(im, i, s[0], s[2] + .5 * sc, s[1], sc * .72, sc * 1.25, sc * .72); else place(im, i, s[0], s[2] - .1, s[1], sc, sc * .95, sc);
      im.setColorAt(i, pal_[i % 4]); });
  };
  const pineTrees = (list, snowy) => {
    inst(trunkGeo, toon('#9b6a3c'), list, (s, i, im) => { const sc = .8 + hsh(i) * .6; place(im, i, s[0], s[2] - .1, s[1], sc, sc, sc, hsh(i + 3) * 6); });
    const pineGeo = new THREE.ConeGeometry(1.0, 2.4, 7); pineGeo.translate(0, 2.3, 0);
    inst(pineGeo, toon('#ffffff'), list, (s, i, im) => { const sc = .8 + hsh(i * 5) * .6; place(im, i, s[0], s[2] - .1, s[1], sc, sc, sc); im.setColorAt(i, snowy ? new THREE.Color(['#2f7f5a', '#3a8f66'][i % 2]) : greens[(i + 2) % 4]); });
    if (snowy) { const capGeo = new THREE.ConeGeometry(.62, 1.1, 7); capGeo.translate(0, 3.0, 0); inst(capGeo, toon('#ffffff'), list, (s, i, im) => { const sc = .8 + hsh(i * 5) * .6; place(im, i, s[0], s[2] - .1, s[1], sc, sc, sc); }); }
  };
  if (['mixed', 'jungle', 'snowpine', 'pine', 'sakura', 'autumn', 'birch'].includes(T)) {
    const share = P ? P.forest.pineShare : .4;
    const cut = { snowpine: 0, pine: 0, sakura: 1, birch: 1, autumn: 1 - share * .4, jungle: P ? 1 - share * .5 : .75 }[T] ?? (P ? 1 - share : .6);
    roundTrees(spots.filter(s => s[3] < cut), T);
    pineTrees(spots.filter(s => s[3] >= cut), T === 'snowpine');
  } else if (T === 'palm') {   // 🌴 dừa: thân cong nghiêng, 7 tàu lá rủ
    const trunk = new THREE.CylinderGeometry(.13, .22, 3.4, 6); trunk.translate(0, 1.7, 0);
    const leaf = new THREE.BoxGeometry(.42, .05, 1.9); leaf.translate(0, 0, .95);
    const nut = new THREE.SphereGeometry(.17, 6, 5);
    const pose = (s, i) => { const sc = .85 + hsh(i) * .45; q.setFromEuler(e.set((hsh(i + 1) - .5) * .5, hsh(i + 2) * 6, (hsh(i + 4) - .5) * .5)); return m5.compose(p3.set(s[0], s[2] - .1, s[1]), q.clone(), s3.set(sc, sc, sc)).clone(); };
    const poses = spots.map(pose);
    inst(trunk, toon('#b07a45'), spots, (s, i, im) => im.setMatrixAt(i, poses[i]));
    const L = spots.flatMap((s, i) => Array.from({ length: 7 }, (_, k) => [i, k]));
    inst(leaf, toon('#ffffff'), L, ([i, k], j, im) => { q.setFromEuler(e.set(.55 + hsh(i * 7 + k) * .35, k / 7 * 6.283 + hsh(i) * .6, 0, 'YXZ')); m4.compose(p3.set(0, 3.35, 0), q, s3.set(1, 1, 1)); im.setMatrixAt(j, m4.premultiply(poses[i])); im.setColorAt(j, greens[(i + k) % 4]); });
    inst(nut, toon('#7a4f22'), spots.flatMap((s, i) => [[i, 0], [i, 1], [i, 2]]), ([i, k], j, im) => { m4.compose(p3.set(Math.cos(k * 2.1) * .22, 3.2, Math.sin(k * 2.1) * .22), q.identity(), s3.set(1, 1, 1)); im.setMatrixAt(j, m4.premultiply(poses[i])); });
  } else if (T === 'bamboo') {   // 🎋 bụi tre: 4–6 cây/khóm, đốt tre + chùm lá
    const stalk = new THREE.CylinderGeometry(.07, .09, 1, 5); stalk.translate(0, .5, 0);
    const tuft = new THREE.IcosahedronGeometry(.55, 0);
    const S_ = spots.flatMap((s, i) => Array.from({ length: 4 + Math.floor(hsh(i) * 3) }, (_, k) => { const a = k * 2.4 + hsh(i) * 6, r = .25 + hsh(i * 3 + k) * .55; return [s[0] + Math.cos(a) * r, s[2] - .1, s[1] + Math.sin(a) * r, 3.4 + hsh(i * 5 + k) * 2.2, (hsh(i + k) - .5) * .25, (hsh(i * 2 + k) - .5) * .25]; }));
    const bcols = colsOf(['#7cbf3a', '#5ea82e', '#8fcf45']);
    inst(stalk, toon('#ffffff'), S_, (b, i, im) => { place(im, i, b[0], b[1], b[2], 1, b[3], 1, 0, b[4], b[5]); im.setColorAt(i, bcols[i % 3]); });
    inst(tuft, toon('#ffffff'), S_, (b, i, im) => { place(im, i, b[0] + Math.sin(b[5]) * -b[3] * .95, b[1] + b[3] * .95, b[2] + Math.sin(b[4]) * b[3] * .95, 1.1, .5, 1.1, i); im.setColorAt(i, greens[i % 4]); });
  } else if (T === 'mushroom') {   // 🍄 nấm khổng lồ (lẫn cây xanh)
    const shroom = spots.filter(s => s[3] < .65), tree = spots.filter(s => s[3] >= .65);
    if (cfg.biome !== 'volcano') roundTrees(tree, cfg.biome === 'jungle' ? 'jungle' : 'mixed');
    const stem = new THREE.CylinderGeometry(.28, .38, 1.7, 8); stem.translate(0, .85, 0);
    const cap = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); cap.translate(0, 1.6, 0);
    const dot = new THREE.SphereGeometry(.14, 6, 4);
    const ccol = colsOf(cfg.biome === 'volcano' ? ['#ff7a2f', '#ffb13d', '#e64a2a'] : ['#e8413c', '#ff8a3d', '#a05ad8', '#2fb6c9']);
    const size = i => .8 + hsh(i * 11) * .8;
    inst(stem, toon('#f4ead8'), shroom, (s, i, im) => { const k = size(i); place(im, i, s[0], s[2] - .1, s[1], k, k, k); });
    inst(cap, toon('#ffffff'), shroom, (s, i, im) => { const k = size(i); place(im, i, s[0], s[2] - .1, s[1], k * 1.25, k * .8, k * 1.25); im.setColorAt(i, ccol[i % ccol.length]); });
    inst(dot, toon('#ffffff'), shroom.flatMap((s, i) => [0, 1, 2, 3].map(k => [s, i, k])), ([s, i, k], j, im) => { const kk = size(i), a = k * 1.7 + hsh(i) * 6, r = .7 * kk; place(im, j, s[0] + Math.cos(a) * r, s[2] - .1 + 1.6 * kk + .55 * kk, s[1] + Math.sin(a) * r, kk, kk * .6, kk); });
  } else if (T === 'cactus') {
    const body = new THREE.CapsuleGeometry(.32, 1.6, 4, 8); body.translate(0, 1.1, 0);
    const arm = new THREE.CapsuleGeometry(.18, .6, 4, 8);
    inst(body, toon('#4caf50'), spots, (s, i, im) => { const sc = .8 + hsh(i) * .5; place(im, i, s[0], s[2] - .1, s[1], sc, sc, sc); });
    inst(arm, toon('#4caf50'), spots, (s, i, im) => { const sc = .8 + hsh(i) * .5; place(im, i, s[0] + .42 * sc, s[2] + 1.3 * sc, s[1], sc, sc, sc); });
    inst(arm, toon('#43a047'), spots, (s, i, im) => { const sc = .8 + hsh(i) * .5; place(im, i, s[0] - .42 * sc, s[2] + 1.0 * sc, s[1], sc, sc * .8, sc); });
  } else if (T === 'dead') {
    const tg = new THREE.CylinderGeometry(.08, .2, 2.2, 5); tg.translate(0, 1.1, 0);
    inst(tg, toon('#2b2228'), spots, (s, i, im) => { const sc = .8 + hsh(i) * .5; place(im, i, s[0], s[2] - .1, s[1], sc, sc, sc, 0, (hsh(i + 1) - .5) * .3, (hsh(i + 2) - .5) * .3); });
    const br = new THREE.CylinderGeometry(.04, .08, .9, 4); br.translate(0, .45, 0);
    inst(br, toon('#2b2228'), spots, (s, i, im) => { const sc = .8 + hsh(i) * .5; place(im, i, s[0], s[2] + 1.2 * sc, s[1], sc, sc, sc, hsh(i) * 6, 0, .9); });
  } else if (T === 'crystal' || T === 'ice') {
    const cg = new THREE.ConeGeometry(.35, 1.6, 5); cg.translate(0, .8, 0);
    const sets = [['#7ee8ff', '#c08bff', '#ff8fd2'], ['#ffd36e', '#ff9f43', '#fff1a8'], ['#6effc8', '#3fd0ff', '#b6ffef']];
    const ccols = colsOf(T === 'ice' ? ['#bfeaff', '#8fd3ff', '#e8f7ff'] : ST ? sets[Math.floor(RX() * 3)] : sets[0]), big = T === 'ice' ? 1.6 : 1;
    inst(cg, new THREE.MeshBasicMaterial({ color: '#ffffff' }), spots, (s, i, im) => { const sc = (.6 + hsh(i) * .9) * big; place(im, i, s[0], s[2] - .1, s[1], sc, sc * 1.3, sc, hsh(i) * 6, (hsh(i + 1) - .5) * .5, (hsh(i + 2) - .5) * .5); im.setColorAt(i, ccols[i % 3]); });
  }
  // rocks & flowers
  const rockN = Math.round((T === 'crystal' || T === 'dead' ? 90 : 40) * (P ? P.rocksMul : 1) * (LAND === 'vachda' ? 1.8 : 1));
  const rockGeo = new THREE.DodecahedronGeometry(.5, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, toon(pal.rock), rockN);
  const flowerOk = green || (ST && LAND === 'dongco' && cfg.biome === 'snow') ? !['dead', 'crystal', 'cactus', 'ice'].includes(T) : false;
  const nFlow = LAND === 'dongco' ? 750 : T === 'sakura' ? 420 : 220;
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(.13, 6, 5), toon('#ffffff'), nFlow);
  const fcols = colsOf(T === 'sakura' ? ['#ff9cc7', '#ffd1e3', '#ffffff', '#f78fb8', '#ffb7d5'] : T === 'autumn' ? ['#ff8c2b', '#ffc23d', '#e8452c', '#ffffff', '#ffd93d'] : ['#ff6b9a', '#ffd93d', '#ffffff', '#b28dff', '#ff8c42']);
  let ri = 0, fi = 0; tries = 0;
  while ((ri < rockN || (flowerOk && fi < nFlow)) && tries++ < 14000) {
    const x = (R() * 2 - 1) * rx * (LAND === 'dongco' ? 1.2 : 1), z = (R() * 2 - 1) * rz, h = heightAt(x, z);
    if (h < .05) continue;
    if (ri < rockN && R() < .25 && !isClear(x, z, -1)) { const sc = .5 + R() * 1.1; q.setFromEuler(e.set(R(), R() * 6, R())); s3.set(sc, sc * .7, sc); p3.set(x, h, z); m4.compose(p3, q, s3); rocks.setMatrixAt(ri++, m4); }
    else if (flowerOk && fi < nFlow && h > .4 && !isClear(x, z, -2)) { p3.set(x, h + .08, z); m4.compose(p3, q.identity(), s3.set(1, 1, 1)); flowers.setMatrixAt(fi, m4); flowers.setColorAt(fi, fcols[fi % 5]); fi++; }
  }
  rocks.count = ri; flowers.count = fi; group.add(rocks, flowers);
  // 🪷 đầm lầy: lau sậy quanh các hồ
  if (LAND === 'damlay' && ponds.length) {
    const reeds = ponds.flatMap((pd, j) => Array.from({ length: 16 }, (_, k) => { const a = k / 16 * 6.283 + hsh(j * 16 + k) * .4, r = pd.r + .2 + hsh(j * 31 + k) * 1.1, x = pd.x + Math.cos(a) * r, z = pd.z + Math.sin(a) * r; return [x, heightAt(x, z), z, .8 + hsh(j + k * 7) * .7]; }))
      .filter(r => r[1] > -.3 && !isClear(r[0], r[2], -2));
    const reed = new THREE.CylinderGeometry(.025, .04, 1.2, 4); reed.translate(0, .6, 0);
    const head = new THREE.CapsuleGeometry(.07, .22, 2, 5); head.translate(0, 1.25, 0);
    inst(reed, toon('#5f9e3a'), reeds, (r, i, im) => place(im, i, r[0], r[1], r[2], 1, r[3], 1, 0, (hsh(i) - .5) * .3, (hsh(i + 1) - .5) * .3));
    inst(head, toon('#7a4a24'), reeds.filter((r, i) => i % 2 === 0), (r, i, im) => place(im, i, r[0], r[1] + .2 * (r[3] - 1), r[2], 1, r[3], 1, 0, (hsh(i * 2) - .5) * .3, (hsh(i * 2 + 1) - .5) * .3));
  }

  // 🌄 cảnh xa phía chân trời (style.back): máy quay nhìn về phía -z nên gần như cảnh nào cũng thấy
  if (ST && ST.back !== 'bien') group.add(backdrop(ST.back));
  function backdrop(kindB) {
    const g = new THREE.Group(), RB = rng(((P.seed ^ 0x68e31da4) >>> 0)), r_ = (a, b) => a + RB() * (b - a);
    const far = (x, z) => heightAt(x, z) < -1.2 && Math.hypot(x, z) > (LAND === 'thunglung' ? 95 : 0);
    const arc = (n, rMin, rMax, wide = .55, test = () => true) => {   // vị trí rải trên cung phía sau đảo
      const out = []; for (let i = 0, k = 0; out.length < n && k < n * 12; k++) { const t = Math.PI * (1.5 + (RB() * 2 - 1) * wide), r = r_(rMin, rMax), x = Math.cos(t) * r, z = Math.sin(t) * r; if (test(x, z)) out.push([x, z]); } return out; };
    const tint = (c, k = .25) => '#' + new THREE.Color(c).lerp(new THREE.Color('#9fb6cc'), k).getHexString();   // hơi ngả xanh xám như ở xa (chuỗi hex: toon() lưu đệm theo chuỗi)
    const dry = ['desert', 'volcano', 'mars'].includes(cfg.biome);
    if (kindB === 'nui') {   // 🏔 dãy núi tuyết
      const mR = toon(tint(cfg.biome === 'mars' ? '#a5523a' : cfg.biome === 'desert' ? '#b98b5a' : '#7d8797')), mS = toon(dry ? tint(cfg.biome === 'mars' ? '#d98a5c' : '#e6cf9e', .1) : '#f4f8ff');
      for (const [x, z] of arc(18, 125, 175, .62)) {
        const h = r_(30, 72), r = h * r_(.55, .85), cone = mesh(new THREE.ConeGeometry(r, h, 7), mR, x, h / 2 - 4, z); cone.rotation.y = RB() * 6; g.add(cone);
        const ch = h * .32, cap = mesh(new THREE.ConeGeometry(r * .33, ch, 7), mS, x, h - 4 - ch / 2 + .2, z); cap.rotation.y = cone.rotation.y; g.add(cap);
      }
    } else if (kindB === 'doi') {   // ⛰ đồi xanh nhấp nhô
      const cs = [tint(pal.grass2, .35), tint(pal.grass, .4), tint('#3f9a4f', .35)].map(c => toon(c));
      for (const [x, z] of arc(14, 115, 165, .65)) { const r = r_(26, 50), hill = mesh(new THREE.SphereGeometry(1, 18, 10), cs[Math.floor(RB() * 3)], x, -4, z); hill.scale.set(r, r * r_(.3, .5), r * .9); g.add(hill); }
    } else if (kindB === 'mesa') {   // 🟫 núi mặt bàn
      const base = cfg.biome === 'mars' ? '#b8573a' : '#d39a5e', mB = toon(tint(base, .2)), mT = toon(tint(new THREE.Color(base).offsetHSL(0, 0, .1), .2)), mBand = toon(tint(new THREE.Color(base).offsetHSL(0, 0, -.1), .2));
      for (const [x, z] of arc(13, 110, 170, .62)) {
        const r = r_(10, 24), h = r_(14, 34), b_ = mesh(new THREE.CylinderGeometry(r * .82, r, h, 8), mB, x, h / 2 - 3, z); b_.rotation.y = RB() * 6; g.add(b_);
        g.add(mesh(new THREE.CylinderGeometry(r * .84, r * .84, h * .12, 8), mBand, x, h * .62 - 3, z));
        g.add(mesh(new THREE.CylinderGeometry(r * .8, r * .82, .8, 8), mT, x, h - 2.6, z));
      }
    } else if (kindB === 'karst') {   // 🗿 núi đá vôi mọc giữa biển (kiểu vịnh Hạ Long)
      const mR = toon(tint('#8f9a8e', .15)), mR2 = toon(tint('#a5ad9c', .15)), mG = toon(tint('#3f8f4a', .15));
      for (const [x, z] of arc(30, 62, 160, .78, far)) {
        const rb_ = r_(3.5, 8), h = r_(14, 42), p_ = mesh(new THREE.CylinderGeometry(rb_ * r_(.5, .75), rb_, h, 7), RB() < .5 ? mR : mR2, x, h / 2 - 2.5, z);
        p_.rotation.set((RB() - .5) * .12, RB() * 6, (RB() - .5) * .12); g.add(p_);
        const top = mesh(new THREE.SphereGeometry(rb_ * .8, 8, 6), mG, x, h - 2.6, z); top.scale.y = .6; g.add(top);
      }
    } else if (kindB === 'daoxa') {   // 🏝 đảo xa
      const mSand = toon(tint(pal.sand, .2)), mG = toon(tint(cfg.biome === 'snow' ? '#f4f8ff' : pal.grass2, .25));
      for (const [x, z] of arc(8, 85, 160, .7, far)) {
        const r = r_(9, 22), s_ = mesh(new THREE.SphereGeometry(1, 16, 8), mSand, x, -1.2, z); s_.scale.set(r, r * .16, r * .85); g.add(s_);
        const h_ = mesh(new THREE.SphereGeometry(1, 16, 10), mG, x, -.8, z); h_.scale.set(r * .78, r * r_(.25, .5), r * .66); g.add(h_);
      }
    } else if (kindB === 'nuilua') {   // 🌋 núi lửa xa
      const mV = toon(tint('#4a4048', .15)), mL = new THREE.MeshBasicMaterial({ color: '#ff7a1a' });
      for (const [x, z] of arc(3, 120, 165, .45)) {
        const h = r_(30, 46), r = h * r_(.8, 1.05); g.add(mesh(new THREE.CylinderGeometry(r * .14, r, h, 14), mV, x, h / 2 - 4, z));
        const cr = mesh(new THREE.CircleGeometry(r * .13, 14), mL, x, h - 3.9, z); cr.rotation.x = -Math.PI / 2; g.add(cr);
      }
    }
    return g;
  }

  // volcano backdrop
  let volcano = null;
  if (pal.volcano) {
    const vg = new THREE.Group();
    const cone = mesh(new THREE.CylinderGeometry(3.5, 15, 14, 18, 4, true), toon('#3f3844')); cone.position.y = 6; vg.add(cone);
    const crater = mesh(new THREE.CircleGeometry(3.4, 18), new THREE.MeshBasicMaterial({ color: '#ff7a1a' })); crater.rotation.x = -Math.PI / 2; crater.position.y = 12.9; vg.add(crater);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + .3; const s = mesh(new THREE.BoxGeometry(.5, 9, .2), new THREE.MeshBasicMaterial({ color: '#ff5a14' })); s.position.set(Math.cos(a) * 7.6, 7.6, Math.sin(a) * 7.6); s.lookAt(0, 7.6, 0); s.rotateX(.55); vg.add(s); }
    const vx = P ? P.volcano.x : 0, vs = P ? P.volcano.s : 1;
    vg.position.set(vx, -1, -36); vg.scale.setScalar(vs); group.add(vg);
    volcano = { group: vg, top: new THREE.Vector3(vx, -1 + 13 * vs, -36) };
  }

  // fence network
  let fence = null;
  if (kind === 'fence') {
    fence = new THREE.Group(); const segs = [];
    const post = (x, z, rotY) => {
      const h = heightAt(x, z); if (h < .1) return;
      const seg = new THREE.Group();
      seg.add(mesh(new THREE.BoxGeometry(.25, 1.4, .25), toon('#a0703f'), 0, .7, 0));
      seg.add(mesh(new THREE.BoxGeometry(.12, .16, 2), toon('#c58f55'), 0, 1.05, 1));
      seg.add(mesh(new THREE.BoxGeometry(.12, .16, 2), toon('#c58f55'), 0, .55, 1));
      seg.position.set(x, h, z); seg.rotation.y = rotY; seg.userData.p = [x, z]; fence.add(seg); segs.push(seg);
    };
    for (let z = -rz * .8; z <= rz * .8; z += 2) if (parts !== 3 || z > riverZ(0)) post(0, z, 0);
    if (parts >= 3) for (let x = -rx * .85; x <= rx * .85; x += 2) post(x, riverZ(x), Math.PI / 2);
    fence.userData.segs = segs; group.add(fence);
  }
  // 🏯 Tường thành: đá xây theo bối cảnh, lỗ châu mai, tháp canh; cổng gỗ ở lối qua (bridgeBuild → mở cổng).
  // Nhánh ngang (3–4 phe) là tường thấp để máy quay nhìn qua.
  let doors = null;
  if (kind === 'wall') {
    fence = new THREE.Group(); doors = [];
    const stone = { island: '#cbbfa9', desert: '#d9b98a', snow: '#dfe7f0', jungle: '#a8a38c', volcano: '#5b4f58', mars: '#b46a4c' }[cfg.biome] || '#cbbfa9';
    const mS = toon(stone), mD = toon(new THREE.Color(stone).multiplyScalar(.8).getStyle()), mWood = toon('#8a5a2e'), mRoof = toon('#c8442f');
    const gateGap = parts >= 3 ? 2.6 : 2.4;
    const seg = (x, z, rotY, hw) => {
      if (Math.hypot(x - gateC[0], z - gateC[1]) < gateGap) return;
      const h = heightAt(x, z); if (h < .05) return;
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(.9, hw + .6, 2.05), mS, 0, (hw + .6) / 2 - .6, 0));
      g.add(mesh(new THREE.BoxGeometry(1.0, .18, 2.05), mD, 0, hw - .02, 0));
      for (const dz of [-.55, .5]) g.add(mesh(new THREE.BoxGeometry(.9, hw > 1.5 ? .45 : .3, .5), mS, 0, hw + (hw > 1.5 ? .2 : .13), dz));
      g.position.set(x, h, z); g.rotation.y = rotY; fence.add(g);
    };
    const tower = (x, z) => {
      const h = heightAt(x, z); if (h < .1) return;
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(1.9, 3.6, 1.9), mS, 0, 1.4, 0));
      for (const [dx, dz] of [[-.65, -.65], [.65, -.65], [-.65, .65], [.65, .65]]) g.add(mesh(new THREE.BoxGeometry(.5, .45, .5), mS, dx, 3.42, dz));
      const roof = mesh(new THREE.ConeGeometry(1.5, 1.4, 4), mRoof, 0, 4.25, 0); roof.rotation.y = Math.PI / 4; g.add(roof);
      g.position.set(x, h, z); fence.add(g);
    };
    for (let z = -rz * .8; z <= rz * .8; z += 2) if (parts !== 3 || z > riverZ(0)) seg(0, z, 0, parts >= 3 ? 1.6 : 2.1);
    if (parts >= 3) for (let x = -rx * .85; x <= rx * .85; x += 2) seg(x, riverZ(x), Math.PI / 2, 1.0);
    if (parts === 2) {   // tháp canh dọc tường + 2 tháp hai bên cổng
      for (let z = -rz * .72; z <= rz * .72; z += 11) if (Math.abs(z - gateC[1]) > 6) tower(0, z);
      tower(0, gateC[1] - 3.2); tower(0, gateC[1] + 3.2);
    }
    // cổng: 2 cánh gỗ (2 phe) hoặc rào gỗ ở ngã ba (3–4 phe)
    const gy = heightAt(gateC[0], gateC[1]);
    if (parts === 2) for (const s of [-1, 1]) { const d = mesh(new THREE.BoxGeometry(.35, 2.2, gateGap - .05), mWood, 0, 1.1, 0); d.position.set(0, gy, gateC[1] + s * gateGap / 2); fence.add(d); doors.push(d); }
    else for (const [dx, dz, ry] of [[0, 1.6, 0], [0, -1.6, 0], [1.6, 0, Math.PI / 2], [-1.6, 0, Math.PI / 2]]) { if (parts === 3 && dz < 0) continue; const d = mesh(new THREE.BoxGeometry(.3, 1.3, 2.6), mWood, 0, .65, 0); d.position.set(gateC[0] + dx, heightAt(gateC[0] + dx, gateC[1] + dz), gateC[1] + dz); d.rotation.y = ry; fence.add(d); doors.push(d); }
    group.add(fence);
  }
  if (kind === 'mountains') {   // tảng đá chắn đèo
    fence = new THREE.Group(); doors = [];
    const mR = toon(pal.rock), RR = rng((cfg.seed || 1) + 77);
    for (let i = 0; i < 7; i++) {
      const t = (i / 6 - .5) * 3.2, x = gateC[0] + (parts >= 3 ? t * .5 : (RR() - .5) * 1.2), z = gateC[1] + (parts >= 3 ? (RR() - .5) * 1.2 : t);
      const r = .55 + RR() * .45, b = mesh(new THREE.DodecahedronGeometry(r, 0), mR, 0, 0, 0);
      b.position.set(x, heightAt(x, z) + r * .55, z); b.rotation.set(RR() * 3, RR() * 3, 0); fence.add(b); doors.push(b);
    }
    group.add(fence);
  }

  // sky dome + stars
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color('#5ec8ff') }, bot: { value: new THREE.Color('#d6f4ff') } },
    vertexShader: 'varying vec3 vp; void main(){ vp=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vp; void main(){ float t=clamp(vp.y*1.6+0.15,0.,1.); gl_FragColor=vec4(mix(bot,top,t),1.); }'
  }));
  group.add(sky);
  const starGeo = new THREE.BufferGeometry(); const sp = [];
  for (let i = 0; i < 600; i++) { const a = R() * 6.28, b = .15 + R() * 1.3; sp.push(Math.cos(a) * Math.cos(b) * 380, Math.sin(b) * 380, Math.sin(a) * Math.cos(b) * 380); }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0 }));
  group.add(stars);

  return {
    group, heightAt, riverX, riverZ, divDist, parts, kind, sky, stars, water, fence, pal, volcano, biome: cfg.biome || 'island', map: P, ponds, hills, islets, style: ST,
    setGate(open) {
      if (!fence) return;
      if (doors) { doors.forEach(d => d.visible = !open); return; }   // tường thành / núi: chỉ mở cổng, dọn đá
      fence.userData.segs.forEach(s => { const [x, z] = s.userData.p; s.visible = !(open && (x - gateC[0]) ** 2 + (z - gateC[1]) ** 2 < 22); });
    },
    // Cảnh "đoàn kết" ẩn ranh giới: hàng rào dỡ hẳn; tường thành và núi thì vẫn đứng, chỉ mở lối qua.
    setFence(f) { if (!fence) return; if (doors) { if (f === false) doors.forEach(d => d.visible = false); return; } fence.visible = f !== false; }
  };
}
