import * as THREE from 'three';
import { toon, mesh, clamp, lerp, hash, easeOutBack, easeInOut, textCanvasTexture } from './util.js';

let glowTex;
function glow(color, size) {
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); glowTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  s.scale.set(size, size, 1); return s;
}
const box = (w, h, d, c, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), toon(c), x, y, z);
const cyl = (r1, r2, h, c, x = 0, y = 0, z = 0, seg = 10) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg), toon(c), x, y, z);
const sph = (r, c, x = 0, y = 0, z = 0) => mesh(new THREE.SphereGeometry(r, 12, 9), toon(c), x, y, z);
const cone = (r, h, c, x = 0, y = 0, z = 0, seg = 10) => mesh(new THREE.ConeGeometry(r, h, seg), toon(c), x, y, z);

export const PROPS = {
  // 🌿 bụi cây thấp — chỗ nấp của người đi do thám
  bush(o) {
    const g = new THREE.Group(); const c = o.color || '#3e9f45';
    for (const [x, y, z, r] of [[0, .45, 0, .62], [-.5, .35, .12, .46], [.5, .36, -.08, .48], [.12, .78, -.1, .42]]) g.add(sph(r, c, x, y, z));
    g.add(sph(.07, '#ff5a5a', .3, .78, .4), sph(.07, '#ff5a5a', -.35, .55, .42));
    return { obj: g };
  },
  // 🍲 bếp lửa nấu nồi: vòng đá, lửa bập bùng, nồi bốc hơi (người nấu khuấy, người ngồi ăn quanh)
  cookfire(o) {
    const g = new THREE.Group();
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; g.add(sph(.16, i % 2 ? '#8d8a86' : '#a7a39d', Math.cos(a) * .62, .1, Math.sin(a) * .62)); }
    for (const a of [0, 2.1, 4.2]) { const l = cyl(.07, .07, .9, '#6b4423', Math.cos(a) * .15, .12, Math.sin(a) * .15, 6); l.rotation.z = Math.PI / 2; l.rotation.y = a; g.add(l); }
    const fl = [cone(.28, .6, '#ff8a1c', 0, .4, 0, 7), cone(.17, .45, '#ffd23f', .05, .38, .04, 7)]; g.add(...fl);
    for (const [x, z] of [[-.55, 0], [.55, 0]]) g.add(cyl(.035, .035, 1.25, '#5c3b20', x, .62, z, 5));
    g.add(cyl(.03, .03, 1.2, '#5c3b20', 0, 1.22, 0, 5)); g.children.at(-1).rotation.z = Math.PI / 2;
    g.add(cyl(.32, .25, .38, '#3b3f46', 0, .92, 0, 12), cyl(.3, .3, .03, '#c8a46a', 0, 1.11, 0, 12));
    const glw = glow('#ffb04a', 3.2); glw.position.set(0, .6, 0); g.add(glw);
    const steam = Array.from({ length: 4 }, () => { const m = mesh(new THREE.SphereGeometry(.16, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false })); g.add(m); return m; });
    return { obj: g, update(tau, age, env) {
      fl.forEach((f, i) => { const k = 1 + Math.sin(tau * (13 + i * 5)) * .12; f.scale.set(k, 1 + Math.sin(tau * (9 + i * 4)) * .18, k); });
      glw.material.opacity = .45 + (env?.night || 0) * .45 + Math.sin(tau * 11) * .05;
      steam.forEach((m, i) => { const u = (tau * .55 + i / 4) % 1; m.position.set(Math.sin(u * 5 + i) * .12, 1.2 + u * 1.3, 0); m.scale.setScalar(.6 + u * 1.4); m.material.opacity = (1 - u) * .55; });
    } };
  },
  // 🪓 gốc cây chẻ củi + đống củi đã chẻ
  woodblock(o) {
    const g = new THREE.Group(); g.add(cyl(.42, .48, .5, '#8a5a32', 0, .25, 0, 10), cyl(.4, .4, .02, '#d9b27c', 0, .51, 0, 10));
    for (let l = 0; l < 3; l++) for (let j = 0; j < 4 - l; j++) { const c = cyl(.13, .13, .8, j % 2 ? '#9a6a3a' : '#b07a42', 1.1, .14 + l * .24, (j - (3 - l) / 2) * .27, 7); c.rotation.z = Math.PI / 2; g.add(c); }
    return { obj: g };
  },
  // 🐄 bò gặm cỏ, thỉnh thoảng ngẩng đầu, đi chậm
  cows(o) {
    const g = new THREE.Group(); const cs = [];
    for (let i = 0; i < (o.n || 2); i++) {
      const c = new THREE.Group(), head = new THREE.Group();
      c.add(box(1.15, .62, .62, '#ffffff', 0, .78, 0), sph(.17, '#2b2b2b', .2, 1.02, .2), sph(.2, '#2b2b2b', -.3, .85, -.27), sph(.13, '#2b2b2b', -.05, .7, .3));
      for (const [x, z] of [[-.42, -.2], [.42, -.2], [-.42, .2], [.42, .2]]) c.add(box(.16, .5, .16, '#f2efe9', x, .25, z));
      head.add(box(.42, .4, .4, '#ffffff', 0, 0, 0), box(.3, .2, .34, '#ffb3b3', .2, -.1, 0), box(.08, .14, .08, '#e9dcc0', -.1, .26, .15), box(.08, .14, .08, '#e9dcc0', -.1, .26, -.15));
      head.position.set(.7, .92, 0); c.add(head); c.rotation.y = i * 2.4 + .5; c.position.set(i * 1.9 - .8, 0, (i % 2) * 1.4 - .6);
      g.add(c); cs.push({ c, head, i });
    }
    return { obj: g, update(tau) { cs.forEach(({ c, head, i }) => { const graze = Math.sin(tau * .8 + i * 2) > -.3; head.rotation.z = graze ? -.75 + Math.sin(tau * 6 + i) * .06 : 0; c.rotation.y = i * 2.4 + .5 + Math.sin(tau * .15 + i) * .4; }); } };
  },
  // đống ván gỗ / gạch chờ xây (thợ khuân từ đây tới công trình)
  lumber(o) {
    const g = new THREE.Group(), brick = o.kind === 'brick';
    for (let l = 0; l < 3; l++) for (let j = 0; j < (brick ? 3 : 4) - l; j++) {
      if (brick) g.add(box(.5, .28, .32, j % 2 ? '#c0583c' : '#b04a33', (j - (2 - l) / 2) * .52, .14 + l * .29, 0));
      else g.add(box(1.6, .12, .3, j % 2 ? '#c08a4b' : '#a87538', 0, .06 + l * .13, (j - (3 - l) / 2) * .32));
    }
    return { obj: g };
  },
  // ⛏ Cửa hầm: khung gỗ chống, lòng hầm tối khoét dần (digFrom → digTo), đống đất đào ra lớn dần, xe goòng chở đất
  // chạy tới lui; đào thông (digTo) thì loé sáng. kind 'mountain' (hầm xuyên núi) | 'ground' (hầm dốc xuống, chui dưới sông/tường).
  tunnel(o) {
    const g = new THREE.Group(), d0 = o.digFrom ?? -1, d1 = o.digTo ?? 0, ground = o.kind === 'ground';
    const hole = new THREE.Group(); g.add(hole);
    const dark = mesh(new THREE.CircleGeometry(1, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#16110d', side: THREE.DoubleSide }));
    if (ground) { dark.rotation.x = -Math.PI / 2 + .35; dark.scale.set(1.25, 1.6, 1); dark.position.set(0, .04, -.2); }
    else { dark.scale.set(1.1, 1.35, 1); dark.position.set(0, 0, .02); }
    hole.add(dark);
    const wood = '#7a4f2a', beam = (w, h, d, x, y, z) => hole.add(box(w, h, d, wood, x, y, z));
    if (ground) { beam(.22, .9, .22, -1.15, .45, .1); beam(.22, .9, .22, 1.15, .45, .1); beam(2.6, .2, .26, 0, .95, .1); for (let i = 0; i < 4; i++) hole.add(box(2.1, .06, .18, '#5c3b20', 0, .05 + i * .02, -.5 - i * .45)); }
    else { beam(.24, 1.55, .26, -1.05, .78, .15); beam(.24, 1.55, .26, 1.05, .78, .15); beam(2.5, .24, .3, 0, 1.6, .15); hole.add(box(2.9, .5, .4, '#8d867c', 0, 1.9, -.05)); }
    const lamp = glow('#ffcf6b', 1.6); lamp.position.set(.85, ground ? 1.25 : 1.45, .45); hole.add(lamp);
    const dirt = new THREE.Group(); dirt.position.set(o.pileX ?? 3.1, 0, 1.2); g.add(dirt);
    dirt.add(mesh(new THREE.SphereGeometry(1.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon('#7a5233')));
    dirt.add(sph(.35, '#8a6040', .5, .55, .3), sph(.28, '#6e4a2c', -.45, .5, -.2));
    const cart = new THREE.Group(); cart.add(box(.8, .42, .55, '#6d6f73', 0, .38, 0), box(.7, .16, .45, '#7a5233', 0, .62, 0));
    for (const [x, z] of [[-.28, -.3], [.28, -.3], [-.28, .3], [.28, .3]]) { const w = cyl(.13, .13, .08, '#333', x, .13, z, 10); w.rotation.x = Math.PI / 2; cart.add(w); }
    g.add(cart);
    const burst = glow('#fff1b8', 6); burst.position.set(0, 1, .6); g.add(burst);
    return {
      obj: g, update(tau) {
        const u = clamp((tau - d0) / Math.max(.1, d1 - d0));
        const s = .25 + .75 * easeInOut(u); hole.scale.set(s, s, s);
        dirt.scale.set(.25 + .85 * u, .2 + .9 * u, .25 + .85 * u);
        const c = ((tau - d0) / 1.6) % 2, k = c < 1 ? c : 2 - c;
        cart.visible = u > 0 && u < 1; cart.position.set(lerp(.4, (o.pileX ?? 3.1) - 1.1, easeInOut(k)), 0, 1.5);
        const b = clamp((tau - d1) / .9); burst.material.opacity = tau >= d1 && b < 1 ? (1 - b) * .95 : 0; burst.scale.setScalar(4 + b * 6);
        lamp.material.opacity = u > .15 ? .55 + Math.sin(tau * 9) * .08 : 0;
      }
    };
  },
  campfire(o) {
    const g = new THREE.Group();
    const l1 = cyl(.09, .09, 1.1, '#7a4a25', 0, .1, 0, 6); l1.rotation.z = Math.PI / 2; l1.rotation.y = .5;
    const l2 = l1.clone(); l2.rotation.y = -.7; g.add(l1, l2);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; g.add(sph(.13, '#8d8d8d', Math.cos(a) * .55, .06, Math.sin(a) * .55)); }
    const flames = [['#ff5a1f', .35, .9], ['#ff9f1c', .25, .7], ['#ffe066', .14, .45]].map(([c, r, h]) => { const f = mesh(new THREE.ConeGeometry(r, h, 8), new THREE.MeshBasicMaterial({ color: c }), 0, h / 2 + .1, 0); g.add(f); return f; });
    const gl = glow('#ffae42', 4.5); gl.position.y = .6; g.add(gl);
    return { obj: g, update(tau, age, env) { flames.forEach((f, i) => { const k = 1 + Math.sin(env.t * 17 + i * 2) * .15 + Math.sin(env.t * 29 + i) * .08; f.scale.set(1, k, 1); f.rotation.y = env.t * 2 + i; }); gl.material.opacity = .35 + env.night * .65; gl.scale.setScalar(4 + env.night * 3 + Math.sin(env.t * 11) * .3); } };
  },
  hutMessy(o) {
    const g = new THREE.Group(); const s = o.seed || 1;
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + .4; const p = cyl(.05, .06, 1.6, '#8a5a2b', Math.cos(a) * .9, .7, Math.sin(a) * .9, 5); p.rotation.z = (hash(s, i) - .5) * .5; g.add(p); }
    const roof = cone(1.6, 1.4, '#d9b45a', 0, 1.85, 0, 7); roof.rotation.z = (hash(s, 9) - .5) * .35; roof.rotation.x = (hash(s, 8) - .5) * .3; g.add(roof);
    const walls = cyl(1.0, 1.15, 1.2, '#c8a165', 0, .6, 0, 7); walls.rotation.z = (hash(s, 7) - .5) * .12; g.add(walls);
    g.add(box(.5, .7, .1, '#5a3a1f', .1, .35, 1.08));
    const patch = box(.4, .3, .05, '#a3d977', -.3, .8, 1.02); patch.rotation.z = .4; g.add(patch);
    return { obj: g };
  },
  hutNeat(o) {
    const g = new THREE.Group();
    g.add(box(1.8, 1.3, 1.8, o.wall || '#fff4dc', 0, .65, 0));
    const roof = cone(1.55, 1.1, o.roof || '#3d7dd8', 0, 1.85, 0, 4); roof.rotation.y = Math.PI / 4; g.add(roof);
    g.add(box(.5, .8, .06, '#6b4423', 0, .4, .92));
    const win = mesh(new THREE.BoxGeometry(.4, .4, .06), new THREE.MeshBasicMaterial({ color: '#9ad7ff' }), .55, .85, .92); g.add(win);
    return { obj: g, update(tau, age, env) { win.material.color.set(env.night > .5 && o.lit && !env.blackout ? '#ffd966' : '#9ad7ff'); } };
  },
  house(o) {
    const g = new THREE.Group();
    g.add(box(3.2, .4, 2.8, '#9aa3ad', 0, .2, 0));
    g.add(box(3, 2, 2.6, o.wall || '#f7e7c6', 0, 1.4, 0));
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, 2.3, 1.5, 4, 1), toon(o.roof || '#d94f3d')); roof.position.y = 3.15; roof.rotation.y = Math.PI / 4; roof.scale.set(1.05, 1, .9); g.add(roof);
    g.add(box(.35, .9, .35, '#8a4b3b', .8, 3.4, -.3));
    g.add(box(.7, 1.1, .08, '#6b4423', 0, .95, 1.31));
    const wins = [-.95, .95].map(x => { const w = mesh(new THREE.BoxGeometry(.6, .6, .08), new THREE.MeshBasicMaterial({ color: '#9ad7ff' }), x, 1.6, 1.31); g.add(w); return w; });
    return { obj: g, update(tau, age, env) { wins.forEach(w => w.material.color.set(env.night > .5 && o.lit !== false && !env.blackout ? '#ffd966' : '#9ad7ff')); } };
  },
  farm(o) {
    const g = new THREE.Group(); const w = o.w || 4, d = o.d || 3, rows = o.rows || 4, neat = o.neat !== false;
    g.add(box(w, .12, d, '#8b5a2b', 0, .06, 0));
    const per = Math.max(2, Math.round(w / .6));
    for (let r = 0; r < rows; r++) for (let k = 0; k < per; k++) {
      let x = -w / 2 + (k + .5) * w / per, z = -d / 2 + (r + .5) * d / rows;
      if (!neat) { x += (hash(k, r) - .5) * .5; z += (hash(r, k) - .5) * .6; }
      const s = (o.size || .22) * (neat ? 1 : .6 + hash(k * 3, r) * .8);
      g.add(sph(s, o.crop || '#3fbf4f', x, .16 + s * .6, z));
      if (o.fruit && (k + r) % 2 === 0) g.add(sph(s * .35, o.fruit, x + .1, .2 + s * 1.1, z + .1));
    }
    return { obj: g };
  },
  waterwheel(o) {
    const g = new THREE.Group(); const wheel = new THREE.Group();
    const rim = mesh(new THREE.TorusGeometry(1.5, .1, 6, 20), toon('#8a5a2b')); rim.rotation.y = Math.PI / 2; wheel.add(rim);
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; const pad = box(.6, .5, .08, '#a8703c', 0, Math.sin(a) * 1.5, Math.cos(a) * 1.5); pad.rotation.x = -a; pad.rotation.y = Math.PI / 2; wheel.add(pad); const sp = box(.06, 3, .06, '#7a4a25'); sp.rotation.x = a; wheel.add(sp); }
    wheel.position.y = 1.1; g.add(wheel);
    g.add(box(.2, 1.6, .2, '#7a4a25', -.6, .8, 0), box(.2, 1.6, .2, '#7a4a25', .6, .8, 0));
    const hut = box(1.6, 1.4, 1.6, '#e6d3a8', o.side * 1.9, 1.2, 0); g.add(hut);
    g.add(cone(1.3, .8, '#ff8c1a', o.side * 1.9, 2.3, 0, 4));
    const bolt = mesh(new THREE.SphereGeometry(.25, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe14d' }), o.side * 1.9, 2.9, 0); g.add(bolt);
    const gl = glow('#ffe14d', 3); gl.position.copy(bolt.position); g.add(gl);
    return { obj: g, update(tau, age, env) { wheel.rotation.x = -env.t * 1.6; gl.material.opacity = .4 + .5 * Math.abs(Math.sin(env.t * 6)); } };
  },
  lamppost(o) {
    const g = new THREE.Group();
    g.add(cyl(.07, .09, 2.4, '#4a4a55', 0, 1.2, 0, 6));
    const bulb = mesh(new THREE.SphereGeometry(.22, 10, 8), new THREE.MeshBasicMaterial({ color: '#cccccc' }), 0, 2.5, 0); g.add(bulb);
    g.add(cone(.3, .2, '#4a4a55', 0, 2.75, 0, 6));
    const gl = glow('#ffd34d', 5); gl.position.y = 2.5; g.add(gl);
    const on = o.onAt ?? 0;
    return { obj: g, update(tau, age, env) { const lit = tau >= on ? 1 : 0; const L = lit && !env.blackout ? 1 : 0; bulb.material.color.set(L ? '#fff2a8' : '#bbbbbb'); gl.material.opacity = L * (.25 + env.night * .75); } };
  },
  pile(o) {
    const g = new THREE.Group(); const n = o.n || 6;
    let k = 0; for (let layer = 0; k < n; layer++) { const m = Math.max(1, 4 - layer); for (let j = 0; j < m && k < n; j++, k++) { const a = j / m * 6.28 + layer; g.add(sph(.22, o.color || '#7b4b2a', Math.cos(a) * (.3 - layer * .08) * (m > 1), .2 + layer * .3, Math.sin(a) * (.3 - layer * .08) * (m > 1))); } }
    return { obj: g };
  },
  board(o) {
    const g = new THREE.Group();
    const tex = textCanvasTexture(o.lines || ['?'], { bg: o.blue ? '#1f5fbf' : '#2f5d46', grid: !!o.blue, size: o.size || 60 });
    g.add(box(3.2, 2.1, .12, '#8a5a2b', 0, 2.05, 0));
    g.add(mesh(new THREE.PlaneGeometry(3, 1.9), new THREE.MeshBasicMaterial({ map: tex }), 0, 2.05, .07));
    g.add(box(.12, 1.2, .12, '#8a5a2b', -1.2, .6, 0), box(.12, 1.2, .12, '#8a5a2b', 1.2, .6, 0));
    return { obj: g };
  },
  sign(o) {
    const g = new THREE.Group(); const tex = textCanvasTexture([o.text], { bg: '#f3d9a4', color: '#5a3a1f', size: 70, w: 512, h: 160 });
    g.add(box(.15, 2, .15, '#8a5a2b', 0, 1, 0)); g.add(box(2.4, .8, .1, '#c58f55', 0, 1.8, 0));
    g.add(mesh(new THREE.PlaneGeometry(2.3, .72), new THREE.MeshBasicMaterial({ map: tex }), 0, 1.8, .06));
    return { obj: g };
  },
  bridgeWood(o) {
    // spans along x from -L/2..L/2 at local origin; planks collapse at collapseAt
    const g = new THREE.Group(); const L = o.len || 8, n = Math.round(L / .5); const planks = [];
    for (let i = 0; i < n; i++) { const p = box(.42, .1, 1.6, i % 2 ? '#b07a42' : '#c58f55', -L / 2 + (i + .5) * L / n, 1.0, 0); p.rotation.z = (hash(i, 4) - .5) * .12; g.add(p); planks.push(p); }
    const posts = [];
    for (const x of [-L / 2, L / 2]) for (const z of [-.8, .8]) { const p = cyl(.08, .08, 1.8, '#7a4a25', x, .5, z, 5); g.add(p); posts.push(p); }
    return {
      obj: g, update(tau, age, env) {
        const c = o.collapseAt; if (c == null) return;
        planks.forEach((p, i) => {
          const mid = Math.abs(i - n / 2) / (n / 2); const t0 = c + mid * .35; const u = clamp((tau - t0) / .9);
          p.position.y = 1.0 - u * u * 2.0 * (1 - mid * .5); p.rotation.x = u * (hash(i, 2) - .5) * 2.5; p.rotation.z = (hash(i, 4) - .5) * .12 + u * (i < n / 2 ? -.8 : .8);
        });
      }
    };
  },
  bridgeArch(o) {
    const g = new THREE.Group(); const L = o.len || 9, n = 14; const segs = [];
    for (let i = 0; i < n; i++) {
      const u = (i + .5) / n, x = -L / 2 + u * L, y = .8 + Math.sin(u * Math.PI) * 1.2;
      const seg = new THREE.Group();
      seg.add(box(L / n + .05, .35, 2.2, i % 2 ? '#c9c2b6' : '#ddd6ca', 0, 0, 0));
      seg.add(box(L / n + .05, .45, .18, '#b5ab9c', 0, .35, 1.05), box(L / n + .05, .45, .18, '#b5ab9c', 0, .35, -1.05));
      seg.position.set(x, y, 0); seg.rotation.z = Math.cos(u * Math.PI) * .45; g.add(seg); segs.push(seg);
    }
    for (const x of [-L / 2 + .3, L / 2 - .3]) g.add(box(.7, 1.8, 2.4, '#b5ab9c', x, .4, 0));
    const b0 = o.buildFrom ?? -1, b1 = o.buildTo ?? 0;
    return {
      obj: g, update(tau) {
        segs.forEach((s, i) => { const order = Math.min(i, n - 1 - i) * 2 + (i >= n / 2 ? 1 : 0); const ti = lerp(b0, b1, order / n); const u = clamp((tau - ti) / .35); s.scale.setScalar(easeOutBack(u) || 0.0001); s.visible = u > 0; });
      }
    };
  },
  paperplane(o) {
    const g = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .7, -.5, 0, -.4, 0, .05, -.4, 0, 0, .7, .5, 0, -.4, 0, .05, -.4, 0, 0, .7, 0, -.25, -.4, 0, .05, -.4], 3));
    geo.computeVertexNormals();
    const pl = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide })); pl.scale.setScalar(1.3); g.add(pl);
    const trail = []; for (let i = 0; i < 10; i++) { const s = mesh(new THREE.SphereGeometry(.08, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .6 })); trail.push(s); }
    const holder = new THREE.Group(); holder.add(...trail);
    const a = new THREE.Vector3(...o.from), b = new THREE.Vector3(...o.to), dur = o.dur || 2.5, t0 = o.flyAt || 0;
    const P = u => new THREE.Vector3().lerpVectors(a, b, u).add(new THREE.Vector3(0, Math.sin(u * Math.PI) * (o.arc || 4) + Math.sin(u * 12) * .2, 0));
    return {
      obj: g, extra: holder, update(tau) {
        const u = clamp((tau - t0) / dur);
        const p = P(u), p2 = P(Math.min(1, u + .01));
        g.position.copy(p); g.lookAt(p2.x === p.x && p2.z === p.z ? p.clone().add(new THREE.Vector3(1, 0, 0)) : p2); g.rotateZ(Math.sin(tau * 5) * .3);
        trail.forEach((s, i) => { const uu = Math.max(0, u - (i + 1) * .02); s.position.copy(P(uu)); s.material.opacity = (u > 0 && u < 1) ? .5 * (1 - i / 10) : 0; });
      }, absolute: true
    };
  },
  rocket(o) {
    const g = new THREE.Group(); const r = new THREE.Group();
    r.add(cyl(.6, .6, 3, '#ffffff', 0, 2.2, 0, 16)); r.add(cone(.6, 1.2, '#ff4d6d', 0, 4.3, 0, 16));
    r.add(mesh(new THREE.CylinderGeometry(.25, .25, .1, 14), new THREE.MeshBasicMaterial({ color: '#7fd1ff' }), 0, 3, .58)).children.at(-1).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) { const f = box(.08, .9, .8, '#ff4d6d', Math.cos(i * 2.09) * .6, 1, Math.sin(i * 2.09) * .6); f.rotation.y = -i * 2.09; r.add(f); }
    const flame = mesh(new THREE.ConeGeometry(.45, 1.6, 10), new THREE.MeshBasicMaterial({ color: '#ffb02e' }), 0, .1, 0); flame.rotation.x = Math.PI; r.add(flame);
    const gl = glow('#ffb02e', 5); gl.position.y = 0; r.add(gl);
    g.add(r); g.add(cyl(1.4, 1.6, .4, '#8d99ae', 0, .2, 0, 12));
    const L = o.launchAt ?? 999;
    return { obj: g, update(tau, age, env) { const u = Math.max(0, tau - L); r.position.y = u * u * 4; r.rotation.z = Math.sin(env.t * 30) * .01 * (u > 0); flame.visible = u > 0 || tau > L - .8; flame.scale.y = 1 + Math.sin(env.t * 40) * .2 + u; gl.material.opacity = flame.visible ? .9 : 0; } };
  },
  fireworks(o) {
    const bursts = o.bursts; const per = 70; const n = bursts.length * per;
    const geo = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: .5, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
    const c = new THREE.Color();
    return {
      obj: pts, absolute: true, update(tau) {
        bursts.forEach((b, bi) => {
          c.set(b.color); const age = tau - b.t;
          for (let k = 0; k < per; k++) {
            const idx = (bi * per + k) * 3;
            if (age < 0 || age > 2.2) { pos[idx + 1] = -999; continue; }
            const th = hash(k, bi) * 6.28, ph = Math.acos(2 * hash(k, bi + 50) - 1), sp = 5 + hash(k, bi + 9) * 2;
            const rise = Math.min(age, .6) / .6; const a = Math.max(0, age - .6);
            if (age < .6) { pos[idx] = b.pos[0]; pos[idx + 1] = b.pos[1] - 8 + rise * 8; pos[idx + 2] = b.pos[2]; col[idx] = 1; col[idx + 1] = .9; col[idx + 2] = .6; continue; }
            const d = sp * (1 - Math.exp(-a * 2.2)) / 2.2 * 2;
            pos[idx] = b.pos[0] + Math.sin(ph) * Math.cos(th) * d; pos[idx + 1] = b.pos[1] + Math.cos(ph) * d - a * a * 1.5; pos[idx + 2] = b.pos[2] + Math.sin(ph) * Math.sin(th) * d;
            const f = Math.max(0, 1 - a / 1.6); col[idx] = c.r * f; col[idx + 1] = c.g * f; col[idx + 2] = c.b * f;
          }
        });
        geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      }
    };
  },
  chickens(o) {
    const g = new THREE.Group(); const n = o.n || 5; const cs = [];
    for (let i = 0; i < n; i++) {
      const c = new THREE.Group();
      c.add(sph(.28, '#ffffff', 0, .3, 0)); c.add(sph(.17, '#ffffff', 0, .58, .18));
      const beak = cone(.06, .15, '#ff9f1c', 0, .56, .36, 6); beak.rotation.x = Math.PI / 2; c.add(beak);
      c.add(sph(.07, '#ff3b3b', 0, .76, .17)); c.add(sph(.03, '#111', .08, .62, .3), sph(.03, '#111', -.08, .62, .3));
      g.add(c); cs.push(c);
    }
    return {
      obj: g, update(tau, age, env) {
        cs.forEach((c, i) => { const sp = (o.speed || 1.8) * (1 + hash(i, 3) * .5); const a = tau * sp / (o.r || 3) + i * 6.28 / n; const r = (o.r || 3) * (.6 + .4 * hash(i, 5)); c.position.set(Math.cos(a) * r, Math.abs(Math.sin(tau * 9 + i)) * .25, Math.sin(a) * r); c.rotation.y = -a; });
      }
    };
  },
  flag(o) {
    const g = new THREE.Group(); g.add(cyl(.06, .06, 4, '#dddddd', 0, 2, 0, 6));
    const geo = new THREE.PlaneGeometry(1.6, 1, 8, 1); geo.translate(.8, 0, 0);
    const f = mesh(geo, new THREE.MeshBasicMaterial({ color: o.color || '#ff4d6d', side: THREE.DoubleSide }), 0, 3.4, 0); g.add(f);
    const base = geo.attributes.position.array.slice();
    return { obj: g, update(tau, age, env) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = base[i * 3]; p.setZ(i, Math.sin(x * 3 - env.t * 6) * .15 * x); } p.needsUpdate = true; } };
  },
  tower(o) {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) g.add(cyl(.9 - i * .08, 1 - i * .08, 1.2, i % 2 ? '#ff5d5d' : '#ffffff', 0, .6 + i * 1.2, 0, 14));
    g.add(mesh(new THREE.CylinderGeometry(.6, .6, .8, 12), new THREE.MeshBasicMaterial({ color: '#fff2a8' }), 0, 6.4, 0));
    g.add(cone(.8, .8, '#333a4a', 0, 7.2, 0, 12));
    const gl = glow('#fff2a8', 9); gl.position.y = 6.4; g.add(gl);
    return { obj: g, update(tau, age, env) { gl.material.opacity = .2 + env.night * .8; } };
  },
  canal(o) {
    const g = new THREE.Group(); const L = o.len || 6;
    g.add(box(L, .1, .9, '#8b6b4a', 0, .05, 0));
    const w = mesh(new THREE.BoxGeometry(L, .06, .6), new THREE.MeshBasicMaterial({ color: '#4fc3f7' }), 0, .12, 0); g.add(w);
    return { obj: g };
  },
  splash(o) {
    const g = new THREE.Group(); const drops = [];
    for (let i = 0; i < 26; i++) { const d = mesh(new THREE.SphereGeometry(.12, 6, 5), new THREE.MeshBasicMaterial({ color: '#d8f3ff' })); g.add(d); drops.push(d); }
    const T0 = o.splashAt || 0;
    return { obj: g, update(tau) { const a = tau - T0; drops.forEach((d, i) => { const vis = a > 0 && a < 1.3; d.visible = vis; if (!vis) return; const th = hash(i, 1) * 6.28, v = 2 + hash(i, 2) * 3, up = 4 + hash(i, 3) * 4; d.position.set(Math.cos(th) * v * a + (hash(i, 6) - .5) * o.w, up * a - 6 * a * a, Math.sin(th) * v * a * .5); }); } };
  },
  tree(o) {
    const g = new THREE.Group(); g.add(cyl(.18, .26, 1.4, '#9b6a3c', 0, .7, 0, 6));
    g.add(mesh(new THREE.IcosahedronGeometry(1.05, 1), toon(o.color || '#4cc35a'), 0, 2.0, 0));
    if (o.fruit) for (let i = 0; i < 5; i++) { const a = i * 1.26; g.add(sph(.14, o.fruit, Math.cos(a) * .85, 1.9 + (i % 2) * .4, Math.sin(a) * .85)); }
    return { obj: g };
  },
  well(o) {
    const g = new THREE.Group(); g.add(cyl(.8, .85, .8, '#9aa3ad', 0, .4, 0, 12));
    g.add(mesh(new THREE.CylinderGeometry(.62, .62, .05, 12), new THREE.MeshBasicMaterial({ color: '#4fc3f7' }), 0, .78, 0));
    g.add(box(.12, 1.6, .12, '#8a5a2b', -.75, 1.2, 0), box(.12, 1.6, .12, '#8a5a2b', .75, 1.2, 0));
    const r = cone(1.1, .6, '#d94f3d', 0, 2.2, 0, 4); r.rotation.y = Math.PI / 4; g.add(r);
    return { obj: g };
  },
  home(o) {
    const era = o.era ?? 1, style = o.style || 'neat';
    if (era === 1) return style === 'messy' ? PROPS.hutMessy(o) : PROPS.hutNeat(o);
    if (era === 2) return PROPS.house(o);
    const g = new THREE.Group();
    if (era <= 0) {
      const dome = mesh(new THREE.SphereGeometry(1.3, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2), toon('#8f8a84')); g.add(dome);
      for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28; g.add(sph(.35, '#7a746e', Math.cos(a) * 1.25, .25, Math.sin(a) * 1.25)); }
      g.add(mesh(new THREE.CircleGeometry(.5, 10, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#2a2320' }), 0, .02, 1.28));
      const st = cyl(.04, .04, 1.4, '#7a4a25', .6, 1.3, 0, 4); st.rotation.z = .5; g.add(st);
      return { obj: g };
    }
    if (era === 3) {
      g.add(box(2.6, 4.6, 2.4, '#e9edf2', 0, 2.3, 0));
      g.add(box(2.7, .25, 2.5, o.roof || '#3d7dd8', 0, 4.7, 0));
      g.add(box(.7, .5, .6, '#9aa3ad', .6, 5.05, -.4));
      const wins = [];
      for (let f = 0; f < 3; f++) for (let c = -1; c <= 1; c++) { const w = mesh(new THREE.BoxGeometry(.5, .6, .06), new THREE.MeshBasicMaterial({ color: '#8fd3ff' }), c * .75, 1.1 + f * 1.25, 1.22); g.add(w); wins.push(w); }
      g.add(box(2.62, .2, 2.42, o.roof || '#3d7dd8', 0, .1, 0));
      return { obj: g, update(tau, age, env) { const lit = env.night > .5 && !env.blackout; wins.forEach((w, i) => w.material.color.set(lit && (i * 7) % 3 ? '#ffd966' : lit ? '#ffe9a8' : '#8fd3ff')); } };
    }
    // era 4: future dome
    g.add(cyl(1.6, 1.8, .3, '#cfd8e3', 0, .15, 0, 20));
    g.add(mesh(new THREE.SphereGeometry(1.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon('#f4f7fb'), 0, .3, 0));
    const glass = mesh(new THREE.SphereGeometry(1.52, 20, 12, 0, Math.PI * .7, Math.PI * .18, Math.PI * .22), new THREE.MeshBasicMaterial({ color: '#6fe7ff' }), 0, .3, 0); glass.rotation.y = -.35; g.add(glass);
    const ring = mesh(new THREE.TorusGeometry(2.0, .09, 8, 40), new THREE.MeshBasicMaterial({ color: o.roof || '#6fe7ff' }), 0, 2.4, 0); ring.rotation.x = Math.PI / 2; g.add(ring);
    g.add(cyl(.04, .04, 1.2, '#9aa3ad', 0, 2.3, 0, 4));
    const tip = mesh(new THREE.SphereGeometry(.12, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff4d6d' }), 0, 2.95, 0); g.add(tip);
    const gl = glow('#6fe7ff', 4); gl.position.y = 2.4; g.add(gl);
    return { obj: g, update(tau, age, env) { ring.position.y = 2.4 + Math.sin(env.t * 2) * .15; ring.rotation.z = env.t; tip.visible = Math.sin(env.t * 6) > 0; gl.material.opacity = .25 + env.night * .6; } };
  },
  meteor(o) { // absolute: falls from sky to target at hitAt
    const g = new THREE.Group(); const [tx, ty, tz] = o.target; const T = o.hitAt;
    const rock = mesh(new THREE.DodecahedronGeometry(1.1, 0), toon('#4a3a36')); g.add(rock);
    const fire = mesh(new THREE.ConeGeometry(1.2, 5, 10), new THREE.MeshBasicMaterial({ color: '#ff8a1a', transparent: true, opacity: .85 })); g.add(fire);
    const gl = glow('#ffb347', 9); g.add(gl);
    const boom = glow('#fff0a0', 1); boom.position.set(tx, ty + 1, tz); const holder = new THREE.Group(); holder.add(boom);
    const crater = mesh(new THREE.CircleGeometry(3.2, 20), new THREE.MeshBasicMaterial({ color: '#2b211d', transparent: true, opacity: .8 })); crater.rotation.x = -Math.PI / 2; crater.position.set(tx, ty + .06, tz); holder.add(crater);
    const debris = []; for (let i = 0; i < 18; i++) { const d = mesh(new THREE.DodecahedronGeometry(.25, 0), toon(i % 3 ? '#5a4a44' : '#ff7a1a')); holder.add(d); debris.push(d); }
    const from = new THREE.Vector3(tx + 30, ty + 60, tz - 40), to = new THREE.Vector3(tx, ty, tz);
    return { obj: g, extra: holder, absolute: true, update(tau) {
      const u = (tau - (T - 1.3)) / 1.3; g.visible = u > 0 && u < 1;
      if (g.visible) { g.position.lerpVectors(from, to, u); g.lookAt(to); fire.rotation.x = Math.PI / 2; fire.position.set(0, 0, -2.6); rock.rotation.set(tau * 3, tau * 2, 0); }
      const a = tau - T; boom.visible = a > 0 && a < 1; if (boom.visible) { boom.scale.setScalar(4 + a * 30); boom.material.opacity = 1 - a; }
      crater.visible = a > 0;
      debris.forEach((d, i) => { const vis = a > 0 && a < 1.6; d.visible = vis; if (!vis) return; const th = hash(i, 1) * 6.28, v = 3 + hash(i, 2) * 5, up = 6 + hash(i, 3) * 6; d.position.set(tx + Math.cos(th) * v * a, ty + Math.max(0, up * a - 9 * a * a), tz + Math.sin(th) * v * a); });
    } };
  },
  eruption(o) { // absolute: lava bombs + smoke from volcano top
    const g = new THREE.Group(); const top = new THREE.Vector3(...o.top); const T0 = o.at0, T1 = o.at1;
    const bombs = []; for (let i = 0; i < 26; i++) { const b = mesh(new THREE.SphereGeometry(.5 + hash(i, 4) * .5, 8, 6), new THREE.MeshBasicMaterial({ color: i % 3 ? '#ff6a1a' : '#ffd23f' })); g.add(b); bombs.push(b); }
    const smoke = []; for (let i = 0; i < 22; i++) { const s = mesh(new THREE.SphereGeometry(1.6, 8, 6), new THREE.MeshToonMaterial({ color: '#4a4248', transparent: true, opacity: .85, gradientMap: toon('#fff').gradientMap })); g.add(s); smoke.push(s); }
    const gl = glow('#ff6a1a', 30); gl.position.copy(top); g.add(gl);
    return { obj: g, absolute: true, update(tau) {
      const on = tau >= T0; gl.material.opacity = on ? .6 + Math.sin(tau * 9) * .2 : 0;
      bombs.forEach((b, i) => { const t0 = T0 + hash(i, 1) * (T1 - T0 - 1.5); const a = tau - t0; const vis = a > 0 && a < 2.2; b.visible = vis; if (!vis) return;
        const tx = (hash(i, 2) - .5) * 44, tz = -20 + hash(i, 3) * 34; b.position.set(top.x + (tx - top.x) * a / 2.2, top.y + 18 * a - 9.5 * a * a * (1 + top.y / 40), top.z + (tz - top.z) * a / 2.2); });
      smoke.forEach((s, i) => { const a = ((tau - T0) * .6 + i / smoke.length) % 1; s.visible = on; s.position.set(top.x + Math.sin(i * 2.1) * (2 + a * 6), top.y + a * 26, top.z + Math.cos(i * 1.7) * (2 + a * 4)); s.scale.setScalar(.6 + a * 2.2); });
    } };
  },
  slimes(o) { // blobs bounce from edge into a zone
    const g = new THREE.Group(); const n = o.n || 10; const bl = [];
    for (let i = 0; i < n; i++) { const b = new THREE.Group(); const body = mesh(new THREE.SphereGeometry(.6, 12, 9), new THREE.MeshToonMaterial({ color: '#7dff5a', transparent: true, opacity: .88, gradientMap: toon('#fff').gradientMap })); body.position.y = .5; b.add(body); b.add(sph(.09, '#111', -.2, .7, .5), sph(.09, '#111', .2, .7, .5)); g.add(b); bl.push({ b, body }); }
    const T0 = o.at0 || 0;
    return { obj: g, update(tau) { bl.forEach(({ b, body }, i) => { const a = Math.max(0, tau - T0 - hash(i, 1) * .8); const ang = hash(i, 2) * 6.28; const r = Math.max(1.5 + hash(i, 3) * 4, 12 - a * 4); b.position.set(Math.cos(ang) * r, Math.abs(Math.sin(a * 6 + i)) * .8, Math.sin(ang) * r); const sq = 1 + Math.sin(a * 12 + i) * .15; body.scale.set(1 / sq, sq, 1 / sq); b.rotation.y = -ang + Math.PI / 2; b.visible = tau >= T0; }); } };
  },
  cracks(o) {
    const g = new THREE.Group();
    for (let i = 0; i < 9; i++) { const c = mesh(new THREE.BoxGeometry(.18, .05, 2 + hash(i, 1) * 3), new THREE.MeshBasicMaterial({ color: '#2a1f1b' })); c.position.set((hash(i, 2) - .5) * 10, .05, (hash(i, 3) - .5) * 8); c.rotation.y = hash(i, 4) * 3; g.add(c); }
    return { obj: g };
  },
  crate(o) { const g = new THREE.Group(); g.add(box(.8, .8, .8, '#c58f55', 0, .4, 0)); return { obj: g }; },
  tent(o) { const g = new THREE.Group(); const t = cone(1.3, 1.6, o.color || '#ff8c42', 0, .8, 0, 4); g.add(t); return { obj: g }; },
};

const SMOKY = new Set(['home', 'house', 'hutNeat', 'hutMessy']);
// Wrap a prop instance with generic appear / build / collapse animation.
export function makeProp(spec, world) {
  const f = PROPS[spec.type]; if (!f) throw new Error('unknown prop ' + spec.type);
  if (spec.opts?.target && spec.opts.target[1] == null) spec.opts.target[1] = Math.max(0, world.heightAt(spec.opts.target[0], spec.opts.target[2]));
  const inst = f(spec.opts || {});
  const root = new THREE.Group();
  const [x, z] = spec.pos || [0, 0];
  const y = spec.y ?? (inst.absolute ? 0 : world.heightAt(x, z));
  if (inst.absolute) root.position.set(0, 0, 0); else root.position.set(x, y, z);
  root.rotation.y = spec.rot || 0;
  const S = spec.scale || 1;
  root.add(inst.obj); if (inst.extra) root.add(inst.extra);
  // giàn giáo tre/gỗ quanh công trình đang xây (spec.construct = số giây xây)
  let scaffold = null;
  if (spec.construct && (spec.at || 0) > 0) {
    const bb = new THREE.Box3().setFromObject(inst.obj), sz = bb.getSize(new THREE.Vector3()), cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    const hw = sz.x * S / 2 + .25, hd = sz.z * S / 2 + .25, h = Math.max(1.6, bb.max.y * S + .25);
    scaffold = new THREE.Group(); scaffold.position.set(cx * S, 0, cz * S);
    for (const [x, z] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]]) scaffold.add(cyl(.06, .06, h, '#c9a25a', x, h / 2, z, 6));
    for (const y of [h * .38, h * .72]) scaffold.add(box(hw * 2, .07, .07, '#b88d45', 0, y, hd), box(hw * 2, .07, .07, '#b88d45', 0, y, -hd), box(.07, .07, hd * 2, '#b88d45', hw, y, 0), box(.07, .07, hd * 2, '#b88d45', -hw, y, 0));
    scaffold.add(box(hw * 2 + .2, .06, .5, '#a87538', 0, h * .38, hd + .25));
    root.add(scaffold);
  }
  // 🏠 khói bếp: khoảng nửa số nhà có ống khói bốc khói nhẹ (sau khi xây xong)
  let smoke = null;
  if (SMOKY.has(spec.type) && !inst.absolute && hash(Math.round((spec.pos?.[0] || 0) * 13), Math.round((spec.pos?.[1] || 0) * 7)) > .45) {
    const bb = new THREE.Box3().setFromObject(inst.obj), top = bb.max.y * S, sx = (bb.min.x + (bb.max.x - bb.min.x) * .75) * S, sz = ((bb.min.z + bb.max.z) / 2) * S;
    smoke = new THREE.Group(); smoke.position.set(sx, top, sz);
    smoke.add(box(.28, .5, .28, '#7c6a5c', 0, -.2, 0));
    for (let i = 0; i < 4; i++) smoke.add(mesh(new THREE.SphereGeometry(.2, 8, 6), new THREE.MeshBasicMaterial({ color: '#e9e6e2', transparent: true, depthWrite: false })));
    root.add(smoke);
  }
  // dust puffs
  const puffs = [];
  if ((spec.at || 0) > 0 && !inst.absolute && spec.puff !== false) {
    for (let i = 0; i < (spec.upgrade ? 12 : 7); i++) { const p = mesh(new THREE.SphereGeometry(spec.upgrade ? .22 : .35, 8, 6), new THREE.MeshBasicMaterial({ color: spec.upgrade ? (i % 2 ? '#ffd23f' : '#fff6b0') : '#ffffff', transparent: true })); root.add(p); puffs.push(p); }
  }
  return {
    spec, root,
    update(tau, env) {
      const at = spec.at || 0;
      const vis = tau >= at && (spec.until == null || tau < spec.until);
      root.visible = vis; if (!vis) return;
      const age = tau - at;
      let s = S;
      if (at > 0) {
        if (spec.construct) {   // 3 nấc: móng → tường → mái, mỗi nấc nhún nhẹ
          const u = clamp(age / spec.construct), st = Math.min(2, Math.floor(u * 3)), f = u >= 1 ? 1 : easeOutBack(clamp((u * 3 - st) / .55));
          const hy = u >= 1 ? 1 : [0, .34, .7][st] + ([.34, .36, .3][st]) * f;
          inst.obj.scale.set(S, S * Math.max(.04, hy), S); s = null;
        }
        else if (spec.build) { const u = clamp(age / spec.build); inst.obj.scale.set(S * Math.min(1, .3 + u), S * Math.max(.02, easeInOut(u)), S * Math.min(1, .3 + u)); s = null; }
        else s = S * easeOutBack(clamp(age / .45));
      }
      if (s != null) inst.obj.scale.setScalar(Math.max(.0001, s));
      if (spec.collapseAt != null) {
        const u = clamp((tau - spec.collapseAt) / .7);
        inst.obj.rotation.z = u * u * (spec.collapseDir || 1) * 1.35; inst.obj.position.y = -u * .4; inst.obj.position.x = u * .3 * (spec.collapseDir || 1);
      }
      if (smoke) { const built = !(at > 0) || age > (spec.construct || .5); smoke.visible = built && spec.collapseAt == null; if (smoke.visible) smoke.children.forEach((m, i) => { if (!i) return; const u = (tau * .35 + i / 4 + hash(i, 3)) % 1; m.position.set(Math.sin(u * 4 + i) * .2 + u * .5, .15 + u * 2.2, 0); m.scale.setScalar(.7 + u * 1.6); m.material.opacity = (1 - u) * .5; }); }
      if (scaffold) { const v = spec.construct - age; scaffold.visible = age >= 0 && v > -.5; scaffold.scale.setScalar(v > 0 ? 1 : Math.max(.001, 1 + v * 2)); }
      puffs.forEach((p, i) => { const a = age; const vis2 = a < .8; p.visible = vis2; if (!vis2) return; const th = i / puffs.length * 6.28; const r = .8 + a * 3; p.position.set(Math.cos(th) * r * S, .2 + a * (spec.upgrade ? 5 : .6), Math.sin(th) * r * S); p.scale.setScalar((1 - a / .8) * S * 1.3); p.material.opacity = .9 * (1 - a / .8); });
      inst.update && inst.update(tau, age, env);
    }
  };
}
