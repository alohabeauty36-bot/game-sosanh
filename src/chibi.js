import * as THREE from 'three';
import { toon, lerp, hash } from './util.js';

// Instanced chibi crowd. Every body part is one InstancedMesh shared by all characters.
const M = () => new THREE.Matrix4();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function comp(out, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _q.setFromEuler(_e.set(rx, ry, rz)); _p.set(x, y, z); _s.set(sx, sy, sz); return out.compose(_p, _q, _s);
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class Crowd {
  constructor(teams) {
    this.group = new THREE.Group();
    this.chars = [];
    for (const [tk, t] of Object.entries(teams)) {
      for (let i = 0; i < t.count; i++) {
        const g = this.chars.length;
        const hairs = t.hair || ['#3b2a20', '#5a3a22', '#1f1a17', '#8a5a2b', '#d9a441'];
        const skins = t.skin || ['#ffdcc2', '#f6cfae', '#eebc94', '#ffe4d0'];
        this.chars.push({ team: tk, i, g, face: t.face || 'smart', acc: t.accessory || [], shirt: t.shirt, hair: hairs[Math.floor(hash(g, 1) * hairs.length)], skin: skins[Math.floor(hash(g, 2) * skins.length)], derp: hash(g, 3) });
      }
    }
    const N = this.chars.length; this.N = N;
    const P = this.parts = {};
    const add = (name, geo, mat, per = 1, colorFn) => {
      const im = new THREE.InstancedMesh(geo, mat, N * per);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false;
      if (colorFn) { const c = new THREE.Color(); for (let k = 0; k < N * per; k++) { c.set(colorFn(this.chars[Math.floor(k / per)], k % per)); im.setColorAt(k, c); } }
      P[name] = im; this.group.add(im); return im;
    };
    const sph = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
    const white = toon('#ffffff');
    const shadowGeo = new THREE.CircleGeometry(.42, 16); shadowGeo.rotateX(-Math.PI / 2);
    add('shadow', shadowGeo, new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .22, depthWrite: false }));
    add('foot', sph(.13, 8, 6), toon('#5b3b2a'), 2);
    add('body', sph(.3), white, 1, c => c.shirt);
    add('hand', sph(.1, 8, 6), white, 2, c => c.skin);
    add('head', sph(.46, 20, 16), white, 1, c => c.skin);
    const hairGeo = new THREE.SphereGeometry(.495, 20, 12, 0, Math.PI * 2, 0, Math.PI * .52);
    add('hair', hairGeo, white, 1, c => c.hair);
    const bangGeo = new THREE.SphereGeometry(.2, 10, 8);
    add('bang', bangGeo, white, 3, c => c.hair);
    add('eye', sph(.078, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 2, () => '#1b1b2a');
    add('brow', new THREE.BoxGeometry(.15, .038, .03), toon('#3a2a22'), 2);
    add('tear', sph(.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#7fd4ff' }), 2);
    add('shine', sph(.026, 6, 5), new THREE.MeshBasicMaterial({ color: '#fff' }), 2);
    add('blush', sph(.07, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff9db0' }), 2);
    add('mouth', sph(.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#c2384f' }));
    // accessories
    add('glass', new THREE.TorusGeometry(.115, .022, 6, 16), toon('#222222'), 2);
    const capGeo = new THREE.BoxGeometry(.78, .06, .78);
    add('capBoard', capGeo, toon('#2b2d42'));
    add('capBase', new THREE.CylinderGeometry(.3, .32, .16, 12), toon('#2b2d42'));
    add('tassel', sph(.05, 6, 5), toon('#ffd23f'));
    add('band', new THREE.TorusGeometry(.47, .045, 6, 24), toon('#333333'));
    add('lens', new THREE.CylinderGeometry(.1, .1, .08, 12), toon('#ff8c1a'), 2);
    add('hat', new THREE.SphereGeometry(.52, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon('#ffc93c'));
    add('brim', new THREE.CylinderGeometry(.62, .62, .04, 18), toon('#ffc93c'));
    add('stem', new THREE.CylinderGeometry(.025, .03, .25, 5), toon('#3a9e3a'));
    add('leaf', sph(.09, 8, 6), toon('#5fd35f'), 2);
    add('crown', new THREE.CylinderGeometry(.3, .26, .22, 8, 1, true), toon('#ffcc33', { side: THREE.DoubleSide }));
    add('bow', sph(.13, 8, 6), toon('#ff5c8a'), 2);
    add('topBrim', new THREE.CylinderGeometry(.5, .5, .04, 16), toon('#222233'));
    add('topHat', new THREE.CylinderGeometry(.3, .3, .5, 14), toon('#222233'));
    add('helmet', new THREE.SphereGeometry(.52, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon('#9aa3ad'));
    add('headband', new THREE.TorusGeometry(.47, .05, 6, 24), toon('#e63946'));
    const toolGeo = mergeTool();
    add('tool', toolGeo, toon('#8b5a2b'));
    // dụng cụ lao động (gốc toạ độ = chỗ tay cầm; cán chạy theo +y) và vật khuân vác
    const vc = toon('#ffffff', { vertexColors: true });
    add('shovel', colored([[cyl(.032, .95), '#9a6a3a', 0, -.2, 0], [new THREE.BoxGeometry(.28, .32, .045), '#a9b3bd', 0, -.78, 0], [new THREE.BoxGeometry(.2, .05, .05), '#9a6a3a', 0, .29, 0]]), vc);
    add('pick', colored([[cyl(.035, .85), '#9a6a3a', 0, .35, 0], [new THREE.BoxGeometry(.07, .08, .78), '#8d969f', 0, .76, 0], [new THREE.ConeGeometry(.045, .16, 6).rotateX(Math.PI / 2), '#8d969f', 0, .76, .47], [new THREE.ConeGeometry(.045, .16, 6).rotateX(-Math.PI / 2), '#8d969f', 0, .76, -.47]]), vc);
    add('axe', colored([[cyl(.033, .72), '#9a6a3a', 0, .3, 0], [new THREE.BoxGeometry(.06, .24, .26), '#a9b3bd', 0, .6, .14]]), vc);
    add('saw', colored([[new THREE.BoxGeometry(.1, .18, .14), '#c0392b', 0, 0, 0], [new THREE.BoxGeometry(.03, .16, .72), '#c9d1d9', 0, -.02, .43]]), vc);
    const ln = [0, -Math.cos(1.0), Math.sin(1.0)], tip = 1.55;   // dây câu: hướng thẳng xuống khi cần nghiêng 1.0 rad
    const line = new THREE.CylinderGeometry(.008, .008, 1.25, 4); line.translate(0, -.625, 0); line.applyMatrix4(new THREE.Matrix4().makeRotationX(-1.0));
    add('rod', colored([[cyl(.025, tip + .2), '#7a4f2a', 0, (tip + .2) / 2 - .2, 0], [line, '#f4f4f4', 0, tip, 0], [new THREE.SphereGeometry(.06, 6, 5), '#ff3b3b', ln[0] * 1.25, tip + ln[1] * 1.25, ln[2] * 1.25]]), vc);
    add('ladle', colored([[cyl(.025, .7), '#9a6a3a', 0, -.25, 0], [new THREE.SphereGeometry(.09, 8, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#9aa3ad', 0, -.6, 0]]), vc);
    add('plank', new THREE.BoxGeometry(1.5, .1, .3), toon('#c08a4b'));
    add('sack', new THREE.BoxGeometry(.56, .38, .44), white, 1, () => '#8a5a32');
    add('sweat', sph(.07, 8, 6), new THREE.MeshBasicMaterial({ color: '#8fd8ff' }));
    this.tmp = { root: M(), head: M(), loc: M(), out: M() };
    this.has = this.chars.map(c => new Set(c.acc));
  }

  // states: array (len N) of null (hidden) or {x,y,z,yaw,scale,pose}
  update(states) {
    const P = this.parts, T = this.tmp;
    const set = (name, k, local, base = T.root) => { T.out.multiplyMatrices(base, local); P[name].setMatrixAt(k, T.out); };
    const hide = (name, k) => P[name].setMatrixAt(k, ZERO);
    for (let g = 0; g < this.N; g++) {
      const s = states[g], c = this.chars[g], acc = this.has[g];
      if (!s) {
        for (const n of ['shadow', 'body', 'head', 'hair', 'mouth', 'capBoard', 'capBase', 'tassel', 'band', 'hat', 'brim', 'stem', 'tool', 'sweat', 'crown', 'topBrim', 'topHat', 'helmet', 'headband', ...WORK]) hide(n, g);
        for (const n of ['foot', 'hand', 'eye', 'shine', 'blush', 'glass', 'lens', 'leaf', 'bow', 'brow', 'tear']) { hide(n, g * 2); hide(n, g * 2 + 1); }
        for (let b = 0; b < 3; b++) hide('bang', g * 3 + b);
        continue;
      }
      const p = s.pose || {}; const sc = s.scale || 1;
      const walk = p.walk || 0, ph = p.phase || 0, sit = p.sit || 0;
      const bob = (p.bob || 0) + Math.abs(Math.sin(ph)) * .05 * walk - sit * .18;
      // shadow on ground
      comp(T.loc, s.x, (s.ground ?? s.y) + .03, s.z, 0, 0, 0, sc * (1 - Math.min(.6, (s.y - (s.ground ?? s.y)) * .1)), 1, sc);
      P.shadow.setMatrixAt(g, T.loc);
      comp(T.root, s.x, s.y, s.z, p.lean || 0, s.yaw || 0, 0, sc, sc * (p.squash || 1), sc);
      // feet
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1, sw = Math.sin(ph + k * Math.PI) * walk;
        set('foot', g * 2 + k, comp(T.loc, side * .15, .07 + Math.max(0, sw) * .08 + sit * .02, .03 + sw * .14 + sit * .22, 0, 0, 0, 1, .65, 1.4));
      }
      set('body', g, comp(T.loc, 0, .42 + bob, 0, 0, 0, 0, 1, 1.08 - sit * .1, .92));
      // hands
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1; const r = k ? (p.armR || 0) : (p.armL || 0);
        let hx = side * (.34 + .2 * Math.sin(r * Math.PI) + r * .12), hy = .34 + r * .86 + bob, hz = .06 - Math.sin(ph + k * Math.PI) * .12 * walk;
        if (k === 1 && p.hammer != null) { hx = .3; hy = .62 + bob + Math.sin(p.hammer) * .22; hz = .34; }
        if (k === 1 && p.chin) { hx = .16; hy = .78 + bob; hz = .42; }
        if (k === 0 && p.wave != null) { hx = -.6; hy = 1.15 + bob + Math.sin(p.wave) * .08; hz = .05 + Math.sin(p.wave) * .1; }
        const hp = k ? p.hR : p.hL; if (hp) { hx = hp[0]; hy = hp[1] + bob; hz = hp[2]; }   // tay đặt cụ thể (cầm dụng cụ, khuân vác)
        set('hand', g * 2 + k, comp(T.loc, hx, hy, hz));
        if (k === 1) {
          if (p.hammer != null) set('tool', g, comp(T.loc, hx, hy + .05, hz + .08, -.6 + Math.sin(p.hammer) * .9, 0, 0, 1, 1, 1));
          else hide('tool', g);
        }
      }
      // dụng cụ lao động: p.tool = 'shovel' | 'pick' | 'axe' | 'saw', đặt ở p.toolPos với góc p.toolRot
      for (const n of TOOLS) if (p.tool === n) { const [x, y, z] = p.toolPos, [a, b, c2] = p.toolRot || [0, 0, 0]; set(n, g, comp(T.loc, x, y + bob, z, a, b, c2)); } else hide(n, g);
      // vật khuân vác: p.load = 'plank' (ván gỗ) | 'sack' (bao đất / gạch / đá — màu p.loadColor); p.loadPos mặc định trên đầu
      if (p.load === 'plank') { const lp = p.loadPos || [0, 1.62, .05]; set('plank', g, comp(T.loc, lp[0], lp[1] + bob, lp[2], 0, p.loadYaw ?? 0, 0)); } else hide('plank', g);
      if (p.load === 'sack') {
        const lp = p.loadPos || [0, 1.66, .05]; set('sack', g, comp(T.loc, lp[0], lp[1] + bob, lp[2]));
        const col = p.loadColor || '#8a5a32'; if (c.loadC !== col) { c.loadC = col; P.sack.setColorAt(g, new THREE.Color(col)); P.sack.instanceColor.needsUpdate = true; }
      } else hide('sack', g);
      // head group
      comp(T.loc, 0, .78 + bob, 0, p.nod || 0, p.look || 0, p.tilt || 0); T.head.multiplyMatrices(T.root, T.loc);
      comp(T.loc, 0, -.78, 0); T.head.multiply(T.loc);
      const H = T.head;
      set('head', g, comp(T.loc, 0, 1.02, 0, 0, 0, 0, 1.06, .97, 1), H);
      set('hair', g, comp(T.loc, 0, 1.05, -.035, -.12, 0, 0), H);
      for (let b = 0; b < 3; b++) set('bang', g * 3 + b, comp(T.loc, (b - 1) * .2, 1.3 - Math.abs(b - 1) * .05, .33, .5, 0, (b - 1) * -.4, 1.1, .7, .6), H);
      const derp = c.face === 'derp';
      const ex_ = p.expr || (p.happy ? 'happy' : null);
      const blink = p.blink ? .15 : 1;
      const love = ex_ === 'love';
      if (c.love !== love) { c.love = love; const col = new THREE.Color(love ? '#ff3b6b' : '#1b1b2a'); P.eye.setColorAt(g * 2, col); P.eye.setColorAt(g * 2 + 1, col); P.eye.instanceColor.needsUpdate = true; }
      let ys = 1, es0 = 1;
      if (ex_ === 'happy') ys = .45; else if (ex_ === 'cry') ys = .3; else if (ex_ === 'shock') es0 = 1.35; else if (ex_ === 'sleep') ys = .1; else if (ex_ === 'smug') ys = .5; else if (ex_ === 'love') es0 = 1.25; else if (ex_ === 'angry') ys = .75;
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        let es = es0, ex = side * .165, ey = 1.0;
        if (derp && ex_ !== 'love' && ex_ !== 'shock') { es *= k ? .7 + c.derp * .2 : 1.25; ey += k ? .03 : -.02; ex += k ? .02 : -.01; }
        set('eye', g * 2 + k, comp(T.loc, ex, ey, .415, 0, side * .25, 0, es, es * 1.3 * blink * ys, .55), H);
        set('shine', g * 2 + k, comp(T.loc, ex - .025, ey + .045 * es, .47, 0, 0, 0, es * (ys < .6 ? 0 : 1), es * blink, es), H);
        set('blush', g * 2 + k, comp(T.loc, side * .29, .9, .37, 0, side * .5, 0, ex_ === 'angry' || ex_ === 'love' ? 1.8 : 1.4, .65, .4), H);
        // eyebrows
        let by = 1.16, br = -side * .08;
        if (ex_ === 'angry') { by = 1.12; br = side * .5; } else if (ex_ === 'cry') { by = 1.17; br = -side * .4; } else if (ex_ === 'shock') { by = 1.25; br = -side * .15; }
        else if (ex_ === 'smug') { by = k ? 1.13 : 1.24; br = k ? side * .25 : -side * .2; } else if (derp) br = side * (c.derp - .5) * .6;
        set('brow', g * 2 + k, comp(T.loc, side * .17, by, .425, -.15, side * .2, br), H);
        if (ex_ === 'cry') { const u = ((p.tearT || 0) + k * .5) % 1; set('tear', g * 2 + k, comp(T.loc, ex + side * .04, ey - .06 - u * .32, .43 - u * .04, 0, 0, 0, 1 - u * .5, 1.3 - u * .5, .8), H); } else hide('tear', g * 2 + k);
        if (acc.has('glasses')) set('glass', g * 2 + k, comp(T.loc, side * .165, 1.0, .45, 0, side * .2, 0), H); else hide('glass', g * 2 + k);
        if (acc.has('goggles')) set('lens', g * 2 + k, comp(T.loc, side * .16, 1.33, .38, -1.0, 0, 0), H); else hide('lens', g * 2 + k);
        if (acc.has('bow')) set('bow', g * 2 + k, comp(T.loc, side * .16 + .28, 1.42, .05, 0, 0, side * .6, 1.2, .8, .7), H); else hide('bow', g * 2 + k);
        if (acc.has('sprout')) set('leaf', g * 2 + k, comp(T.loc, side * .1, 1.66, 0, 0, 0, side * -.6, 1.4, .5, .8), H); else hide('leaf', g * 2 + k);
      }
      let mo = p.mouth ?? (derp ? 1.6 : 1), mw = 1.4, mx = derp ? .05 : 0;
      if (ex_ === 'shock') { mw = 1.1; mo = 2.6; } else if (ex_ === 'angry') { mw = 1.6; mo = .55; } else if (ex_ === 'cry') { mw = 1.5; mo = 1.4 + Math.sin((p.tearT || 0) * 30) * .3; } else if (ex_ === 'sleep') { mw = .8; mo = .6; } else if (ex_ === 'smug') { mw = 1.3; mo = .6; mx = .08; } else if (ex_ === 'love' || ex_ === 'happy') { mw = 1.7; mo = Math.max(mo, 1.4); }
      set('mouth', g, comp(T.loc, mx, .86, .43, 0, 0, 0, mw, .6 * mo, .5), H);
      if (acc.has('cap')) {
        set('capBoard', g, comp(T.loc, 0, 1.52, 0, -.08, .7, 0), H); set('capBase', g, comp(T.loc, 0, 1.43, 0), H); set('tassel', g, comp(T.loc, .3, 1.42, .25), H);
      } else { hide('capBoard', g); hide('capBase', g); hide('tassel', g); }
      if (acc.has('goggles')) set('band', g, comp(T.loc, 0, 1.2, 0, Math.PI / 2 - .15, 0, 0, 1.04, 1.04, 1), H); else hide('band', g);
      if (acc.has('hardhat')) { set('hat', g, comp(T.loc, 0, 1.18, -.02), H); set('brim', g, comp(T.loc, 0, 1.19, .08), H); } else { hide('hat', g); hide('brim', g); }
      if (acc.has('sprout')) set('stem', g, comp(T.loc, 0, 1.55, 0), H); else hide('stem', g);
      if (acc.has('crown')) set('crown', g, comp(T.loc, 0, 1.52, 0), H); else hide('crown', g);
      if (acc.has('tophat')) { set('topBrim', g, comp(T.loc, 0, 1.43, 0, -.1, 0, 0), H); set('topHat', g, comp(T.loc, 0, 1.68, -.03, -.1, 0, 0), H); } else { hide('topBrim', g); hide('topHat', g); }
      if (acc.has('helmet')) set('helmet', g, comp(T.loc, 0, 1.15, -.02, -.1, 0, 0), H); else hide('helmet', g);
      if (acc.has('headband')) set('headband', g, comp(T.loc, 0, 1.22, 0, Math.PI / 2 - .2, 0, 0, 1.03, 1.03, 1), H); else hide('headband', g);
      if (p.sweat) set('sweat', g, comp(T.loc, .42, 1.25 - (p.sweatT || 0) * .3, .2, 0, 0, 0, .8, 1.2, .8), H); else hide('sweat', g);
    }
    for (const im of Object.values(P)) im.instanceMatrix.needsUpdate = true;
  }
}

const TOOLS = ['shovel', 'pick', 'axe', 'saw', 'rod', 'ladle'], WORK = [...TOOLS, 'plank', 'sack'];
const cyl = (r, h) => new THREE.CylinderGeometry(r, r, h, 6);
// Gộp nhiều khối có màu riêng thành một geometry (vertex colors) — mỗi dụng cụ là một InstancedMesh.
function colored(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, color, x, y, z] of parts) {
    const gg = geo.toNonIndexed(); gg.translate(x, y, z); c.set(color);
    pos.push(...gg.attributes.position.array); nor.push(...gg.attributes.normal.array);
    for (let i = 0; i < gg.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
function mergeTool() {
  const handle = new THREE.CylinderGeometry(.03, .03, .4, 6); handle.translate(0, .1, 0);
  const head = new THREE.BoxGeometry(.22, .1, .1); head.translate(0, .3, 0);
  const g = new THREE.BufferGeometry();
  const a = handle.toNonIndexed(), b = head.toNonIndexed();
  const pos = new Float32Array([...a.attributes.position.array, ...b.attributes.position.array]);
  const nor = new Float32Array([...a.attributes.normal.array, ...b.attributes.normal.array]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}
