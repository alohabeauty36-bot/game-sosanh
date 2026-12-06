import * as THREE from 'three';
import { buildWorld } from './world.js';
import { buildAmbient, fishJumpTimes } from './ambient.js';
import { Crowd } from './chibi.js';
import { makeProp } from './props.js';
import { drawHUD, W, H } from './hud.js';
import { clamp, lerp, smooth, easeInOut, easeOutBounce, hash, samplePath } from './util.js';

const TOD = {
  day: { top: '#4cb8ff', bot: '#d4f3ff', sun: 1.25, sunC: '#fff6e0', hemi: 1.1, fog: '#bfe6ff', water: '#3ec5f0', night: 0, star: 0 },
  sunset: { top: '#5b5bd6', bot: '#ffb27a', sun: .95, sunC: '#ffb27a', hemi: .8, fog: '#f0b48c', water: '#5fa3e0', night: .3, star: .2 },
  night: { top: '#071033', bot: '#24356e', sun: .4, sunC: '#9fb4ff', hemi: .48, fog: '#1d2a5a', water: '#1f4f9a', night: 1, star: 1 },
  storm: { top: '#2c3440', bot: '#66707e', sun: .35, sunC: '#c8d0dc', hemi: .6, fog: '#59636f', water: '#3f6f8f', night: .55, star: 0 },
};

export class Engine {
  constructor(canvas3d, canvas2d, scn) {
    this.scn = scn;
    this.renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(scn.renderW || W, scn.renderH || H, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.g2 = canvas2d.getContext('2d'); this.c3 = canvas3d;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, W / H, .1, 900);
    this.world = buildWorld(scn.world);
    // sự sống nền (chim, mây, cá, bướm, đom đóm) quanh các làng — tâm vùng các phe lấy từ vòng 'clear' lớn của kịch bản
    this.ambient = buildAmbient(this.world, (scn.world.clear || []).filter(c => c[2] >= 12).map(c => [c[0], c[1] + 4]));
    this.scene.add(this.world.group); this.scene.add(this.ambient.group);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#6b8f5a', 1);
    this.sun = new THREE.DirectionalLight('#ffffff', 1.2); this.sun.position.set(-30, 50, 25);
    this.scene.add(this.hemi, this.sun);
    this.scene.fog = new THREE.Fog('#bfe6ff', 90, 260);
    this.crowd = new Crowd(scn.teams); this.scene.add(this.crowd.group);
    this.teamBase = {}; let acc = 0; for (const [k, t] of Object.entries(scn.teams)) { this.teamBase[k] = acc; acc += t.count; }
    // timeline
    let st = 0; scn.scenes.forEach((s, i) => { s.start = st; st += s.dur; s.index = i; });
    scn.scenes.forEach(s => (s.cam || []).forEach(k => { if (k.ground && !k._g) { const h = Math.max(-.45, this.world.heightAt(k.ground[0], k.ground[1])); k.pos = [k.pos[0], k.pos[1] + h, k.pos[2]]; k.look = [k.look[0], k.look[1] + h, k.look[2]]; k._g = true; } }));
    this.duration = st;
    // props per scene
    this.sceneProps = scn.scenes.map(s => (s.props || []).map(p => { const pr = makeProp(p, this.world); pr.root.visible = false; this.scene.add(pr.root); return pr; }));
    // rain
    const rg = new THREE.BufferGeometry(); this.rainN = 1400; const rp = new Float32Array(this.rainN * 6);
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#cfe8ff', transparent: true, opacity: .55 })); this.rain.frustumCulled = false; this.scene.add(this.rain);
    { const sg = new THREE.BufferGeometry(); this.snowN = 900; sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.snowN * 3), 3));
      this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: .22, transparent: true, opacity: .9 })); this.snow.frustumCulled = false; this.snow.visible = false; this.scene.add(this.snow); }
    this.states = new Array(this.crowd.N).fill(null);
    this._v = new THREE.Vector3();
  }

  dispose() { this.renderer.dispose(); this.renderer.forceContextLoss?.(); }

  sceneAt(t) { const S = this.scn.scenes; for (let i = S.length - 1; i >= 0; i--) if (t >= S[i].start) return S[i]; return S[0]; }

  layoutPos(L, k, n, gi) {
    const [cx, cz] = L.c || [0, 0];
    switch (L.type) {
      case 'grid': { const cols = L.cols || Math.ceil(Math.sqrt(n)), sp = L.sp || 1.3, rows = Math.ceil(n / cols); const r = Math.floor(k / cols), c = k % cols; return [cx + (c - (cols - 1) / 2) * sp, cz + (r - (rows - 1) / 2) * sp * (L.spz || 1)]; }
      case 'line': { const u = n > 1 ? k / (n - 1) : .5; return [lerp(L.a[0], L.b[0], u), lerp(L.a[1], L.b[1], u)]; }
      case 'circle': { const a = k / n * Math.PI * 2 + (L.rot || 0); return [cx + Math.cos(a) * L.r, cz + Math.sin(a) * L.r * (L.rz || 1)]; }
      case 'points': return L.pts[k % L.pts.length];
      case 'sky': return [cx, cz];
      default: { // cluster (sunflower with jitter)
        const kk = k + (L.k0 || 0);
        const sp = L.sp || 1.15; const r = sp * Math.sqrt(kk + .5) * .62, a = kk * 2.39996 + (L.rot || 0);
        const j = L.jitter ?? .25;
        return [cx + Math.cos(a) * r * (L.sx || 1) + (hash(gi, 11) - .5) * j, cz + Math.sin(a) * r * (L.sz || 1) + (hash(gi, 12) - .5) * j];
      }
    }
  }

  heroPos(L, n) {
    if (!L || (L.type && L.type !== 'cluster')) return this.layoutPos(L, 0, n, 0);
    const R = (L.sp || 1.15) * .62 * Math.sqrt((L.heroN ?? n) + (L.k0 || 0)) * (L.sz || 1);
    return [L.c[0], L.c[1] + R + 1.0];
  }

  computeCrowd(scene, tau, t) {
    const S = this.states; S.fill(null);
    const camPos = this.camera.position;
    for (const G of scene.groups || []) {
      const base = this.teamBase[G.team]; const from = G.from || 0, to = G.to ?? this.scn.teams[G.team].count; const n = to - from;
      for (let k = 0; k < n; k++) {
        const gi = base + from + k; const seed = hash(gi, 5);
        const isHero = k === 0 && (G.from || 0) === 0 && this.scn.teams[G.team].hero && !G.noHero;
        let [x, z] = isHero ? this.heroPos(G.layout, n) : this.layoutPos(G.layout, k, n, gi);
        let moving = 0, dir = null;
        if (G.layout2 && G.move) {
          const [x2, z2] = isHero ? this.heroPos(G.layout2, n) : this.layoutPos(G.layout2, k, n, gi);
          const st = G.move[0] + (G.stagger ?? .5) * seed, en = G.move[1] + (G.stagger ?? .5) * seed;
          const u = clamp((tau - st) / (en - st));
          moving = (u > 0 && u < 1) ? 1 : 0;
          dir = [x2 - x, z2 - z];
          x = lerp(x, x2, easeInOut(u)); z = lerp(z, z2, easeInOut(u));
        }
        const action = (G.action2 && tau >= (G.switchAt ?? 1e9)) ? G.action2 : (G.action || 'idle');
        const pose = { phase: 0, walk: 0 };
        let yOff = G.yOff || 0, yaw = null;
        const tt = tau + seed * 10;
        if (G.hideAt != null && tau >= G.hideAt) continue;
        if (G.showAt != null && tau < G.showAt + seed * (G.showStagger || 0)) continue;
        switch (action) {
          case 'wave': pose.wave = tt * 9; pose.bob = Math.sin(tt * 4) * .03; pose.happy = Math.sin(tt) > .3; break;
          case 'cheer': { const j = Math.abs(Math.sin(tt * 6)); yOff += j * .7; pose.armL = pose.armR = .85 + Math.sin(tt * 12) * .15; pose.happy = true; pose.mouth = 2.2; pose.squash = 1 + (j < .2 ? -.1 : .05); break; }
          case 'work': pose.hammer = tt * 11; pose.bob = Math.sin(tt * 11) * .03; pose.nod = .25; break;
          // ---- lao động như thật (dụng cụ trong src/chibi.js)
          case 'dig': { // xúc đất: cắm xẻng xuống trước mặt rồi hất lên
            const a = Math.sin(tt * 4.6), up = Math.max(0, a);
            pose.lean = .26 - up * .12; pose.nod = .3; pose.bob = -Math.abs(a) * .04;
            pose.tool = 'shovel'; pose.toolPos = [.17, .56 + up * .18, .3]; pose.toolRot = [-.85 + up * .55, 0, -.12];
            pose.hR = [.17, .56 + up * .18, .3]; pose.hL = [.06, .34 + up * .12, .55 - up * .1]; break; }
          case 'mine': case 'chop': { // cuốc chim / rìu: giơ qua đầu rồi bổ mạnh xuống
            const c = (tt * (action === 'chop' ? 1.7 : 1.25)) % 1, raise = c < .62 ? easeInOut(c / .62) : 1 - ((c - .62) / .38) ** 2;
            const th = lerp(1.75, -.55, raise);
            pose.tool = action === 'chop' ? 'axe' : 'pick'; pose.toolPos = [.05, .6 + raise * .32, .2 - raise * .05]; pose.toolRot = [th, 0, 0];
            pose.hR = [.09, .6 + raise * .32, .2 - raise * .05]; pose.hL = [-.03, .56 + raise * .3, .16];
            pose.lean = .2 - raise * .22; pose.nod = .2 - raise * .25; pose.mouth = raise > .9 ? .6 : 1.4; break; }
          case 'saw': { // cưa tấm ván kê trước mặt
            const a = Math.sin(tt * 9);
            pose.tool = 'saw'; pose.toolPos = [.22, .52, .22 + a * .16]; pose.toolRot = [0, 0, 0];
            pose.hR = [.22, .52, .22 + a * .16]; pose.hL = [-.22, .5, .5];
            pose.load = 'plank'; pose.loadPos = [0, .42, .58]; pose.lean = .18; pose.nod = .3; pose.bob = Math.abs(a) * .015; break; }
          case 'plant': { // ngồi xổm cấy / trồng cây, tay chạm đất
            const a = Math.sin(tt * 3.2);
            pose.sit = .55; pose.lean = .32; pose.nod = .35; pose.hR = [.2, .16 + Math.max(0, a) * .16, .48]; pose.hL = [-.2, .24 + Math.max(0, -a) * .14, .44]; break; }
          case 'fish': { // ngồi câu cá bên bờ, cần nhấp nhẹ, thỉnh thoảng giật cần
            const jerk = Math.max(0, Math.sin(tt * .9) - .93) * 9;
            pose.sit = 1; pose.bob = Math.sin(tt * 1.5) * .015; pose.blink = (tt % 3.4) < .12;
            pose.tool = 'rod'; pose.toolPos = [.16, .42, .26]; pose.toolRot = [1.0 - jerk * .25 + Math.sin(tt * 1.7) * .04, 0, 0];
            pose.hR = [.16, .42, .26]; pose.hL = [-.04, .36, .2]; if (jerk > .1) { pose.mouth = 2; pose.expr = 'happy'; } break; }
          case 'cook': { // khuấy nồi
            const a = tt * 3.6;
            pose.tool = 'ladle'; pose.toolPos = [.12 + Math.cos(a) * .1, .78, .5 + Math.sin(a) * .1]; pose.toolRot = [.25, 0, 0];
            pose.hR = [.12 + Math.cos(a) * .1, .78, .5 + Math.sin(a) * .1]; pose.lean = .12; pose.nod = .25; pose.happy = true; break; }
          case 'carry': { // khuân vác: đi tới chỗ làm (vác đồ trên đầu) rồi quay về lấy tiếp (tay không)
            const to = G.carry?.to; const tx = to ? to[0] + (hash(gi, 21) - .5) * 1.2 : x, tz = to ? to[1] + (hash(gi, 22) - .5) * 1.2 : z - 3;
            const dist = Math.max(1, Math.hypot(tx - x, tz - z)), per = dist / 1.6 + 1.2, c = ((tt + seed * 7) / per) % 2;
            const go = c < 1, u = go ? Math.min(1, c * 1.15) : Math.max(0, 1 - (c - 1) * 1.15);
            const x0 = x, z0 = z; x = lerp(x0, tx, easeInOut(u)); z = lerp(z0, tz, easeInOut(u));
            moving = (u > .02 && u < .98) ? 1 : 0; dir = go ? [tx - x0, tz - z0] : [x0 - tx, z0 - tz];
            if (go) { pose.load = G.load || 'sack'; pose.loadColor = G.loadColor; pose.loadYaw = Math.PI / 2; pose.hL = [-.26, 1.44, .05]; pose.hR = [.26, 1.44, .05]; pose.sweat = 1; pose.sweatT = (tt * 1.5) % 1; }
            break; }
          case 'peek': { // nấp sau bụi cây, thỉnh thoảng nhổm lên nhìn trộm sang phe bên kia
            const up = smooth(clamp((Math.sin(tt * 1.1) - .1) * 2.5));
            pose.sit = .75 - up * .6; pose.lean = .22 - up * .1; pose.look = Math.sin(tt * 2.2) * .35 * up; pose.hL = [-.2, .62 + up * .38, .38]; pose.hR = [.2, .62 + up * .38, .38]; pose.blink = (tt % 2.6) < .12; if (up > .8) pose.mouth = .5; break; }
          case 'think': pose.chin = true; pose.tilt = Math.sin(tt * 1.5) * .22; pose.bob = Math.sin(tt * 2) * .02; pose.blink = (tt % 3) < .12; break;
          case 'sit': pose.sit = 1; pose.bob = Math.sin(tt * 2) * .015; pose.blink = (tt % 3.3) < .12; break;
          case 'eat': pose.sit = 1; pose.armR = .45 + Math.max(0, Math.sin(tt * 5)) * .2; pose.happy = true; pose.mouth = 1.5 + Math.sin(tt * 10); break;
          case 'tired': pose.nod = .35; pose.bob = Math.sin(tt * 1.2) * .04 - .04; pose.sweat = 1; pose.sweatT = (tt * .8) % 1; pose.hammer = tt * 3; pose.mouth = .6; break;
          case 'panic': { const r = isHero ? .25 : .9 + seed * .6, w = 5 + seed * 2; x += Math.cos(tt * w * .6) * r; z += Math.sin(tt * w * .6) * r; dir = [-Math.sin(tt * w * .6), Math.cos(tt * w * .6)]; moving = 1.4; pose.armL = .9 + Math.sin(tt * 20) * .1; pose.armR = .9 + Math.cos(tt * 20) * .1; pose.sweat = 1; pose.sweatT = (tt * 2) % 1; pose.mouth = 2.4; break; }
          case 'chase': { const R = G.r || 3, w = (G.speed || 1.8) / R; const a = tau * w + k / n * 6.28 + seed * .8; x = G.layout.c[0] + Math.cos(a) * R * (.7 + seed * .6); z = G.layout.c[1] + Math.sin(a) * R * (.7 + seed * .6); dir = [-Math.sin(a), Math.cos(a)]; moving = 1.5; pose.armL = pose.armR = .6; pose.mouth = 2; pose.happy = true; break; }
          case 'wander': { const r = isHero ? .3 : G.r || 1.2, a = tt * .5; x += Math.cos(a) * r * Math.sin(tt * .3); z += Math.sin(a) * r * Math.sin(tt * .3); dir = [-Math.sin(a), Math.cos(a)]; moving = .7; break; }
          case 'dance': pose.tilt = Math.sin(tt * 6) * .3; pose.armL = .5 + Math.sin(tt * 6) * .4; pose.armR = .5 - Math.sin(tt * 6) * .4; pose.happy = true; yOff += Math.abs(Math.sin(tt * 6)) * .2; break;
          case 'point': pose.armR = .75; pose.bob = Math.sin(tt * 3) * .02; pose.mouth = 1.6; break;
          case 'clap': pose.armL = pose.armR = .35 + Math.abs(Math.sin(tt * 10)) * .1; pose.happy = true; break;
          case 'study': pose.sit = 1; pose.nod = .2; pose.chin = true; break;
          case 'sleep': pose.sit = 1; pose.nod = .35; pose.tilt = .25 + Math.sin(tt * 1.3) * .05; pose.expr = 'sleep'; break;
          case 'cry': pose.sit = .6; pose.bob = Math.sin(tt * 9) * .02; pose.expr = 'cry'; pose.armL = pose.armR = .25; break;
          case 'angry': pose.bob = Math.abs(Math.sin(tt * 8)) * .05; pose.expr = 'angry'; pose.armL = pose.armR = .5 + Math.sin(tt * 14) * .15; break;
          default: pose.bob = Math.sin(tt * 2.5) * .025; pose.blink = (tt % 3.1) < .12; pose.look = Math.sin(tt * .7) * .3;
        }
        if (isHero && action === 'panic') { dir = null; moving = 0; pose.bob = Math.abs(Math.sin(tt * 10)) * .08; }
        if (!pose.expr) pose.expr = { panic: 'shock', cheer: 'happy', dance: 'happy', clap: 'happy', eat: 'happy' }[action] || null;
        const ex = isHero && G.heroExpr ? G.heroExpr : G.expr; if (ex && (!G.exprAt || tau >= G.exprAt)) pose.expr = ex;
        if (pose.expr === 'cry' && action === 'tired') pose.expr = 'cry';
        pose.tearT = tt * 1.4;
        if (moving) { pose.walk = 1; pose.phase = tau * 13 * Math.max(1, moving) + seed * 6; pose.bob = (pose.bob || 0); }
        // facing
        if (moving && dir && (dir[0] || dir[1])) yaw = Math.atan2(dir[0], dir[1]);
        else if (G.face && !isHero) yaw = Math.atan2(G.face[0] - x, G.face[1] - z);
        else yaw = Math.atan2(camPos.x - x, camPos.z - z) + (hash(gi, 8) - .5) * .5;
        let ground = G.yAbs != null ? G.yAbs : Math.max(this.world.heightAt(x, z), -0.45);
        if (G.deck) { // đi qua cầu vòm: bám mặt cầu (props.js bridgeArch: mặt cầu cao .975 + 1,2·sin(πu) so với gốc cầu)
          const D = G.deck, rx = x - D.c[0], rz = z - D.c[1], s = rx * D.ax[0] + rz * D.ax[1], side = Math.abs(rx * D.ax[1] - rz * D.ax[0]);
          if (Math.abs(s) < D.L / 2 && side < 1.3) ground = Math.max(ground, D.y0 + .975 + 1.2 * Math.sin(Math.PI * (s / D.L + .5)));
        }
        let y = ground + yOff;
        if (G.drop) { const u = clamp((tau - G.drop[0] - seed * (G.drop[1] - G.drop[0])) / 1.0); y += (1 - easeOutBounce(u)) * 28; if (u < 1) { pose.armL = pose.armR = 1; pose.mouth = 2.4; } }
        if (G.fallAt != null && tau >= G.fallAt + seed * .25) {
          const a = tau - G.fallAt - seed * .25; const yf = Math.max(-0.55, (G.yAbs ?? 0) + (G.yOff || 0) - 9 * a * a);
          y = yf + (yf <= -0.55 ? Math.sin(tt * 4) * .06 : 0); ground = -0.02; pose.armL = pose.armR = .95; pose.mouth = 2.5; pose.sweat = 1; pose.sweatT = (tt * 2) % 1; pose.walk = 0;
        }
        S[gi] = { x, y, z, ground, yaw, scale: (G.scale || 1) * (this.scn.teams[G.team].scale || 1) * (isHero ? 1.4 : 1 + (hash(gi, 9) - .5) * .08), pose, hero: isHero };
      }
    }
    this.crowd.update(S);
  }

  headScreen(team, i, tau) {
    const gi = this.teamBase[team] + i; const s = this.states[gi]; if (!s) return null;
    this._v.set(s.x, s.y + 1.75 * (s.scale || 1), s.z).project(this.camera);
    if (this._v.z > 1) return null;
    return { x: (this._v.x * .5 + .5) * W, y: (-this._v.y * .5 + .5) * H };
  }

  applyTod(scene, tau) {
    let a = scene.tod || 'day', b = a, u = 0;
    if (typeof a === 'object') { const o = a; a = o.from; b = o.to; u = smooth((tau - o.at[0]) / (o.at[1] - o.at[0])); }
    const bs = this.world.pal.sky; const td = n => (n === 'day' && bs ? { ...TOD.day, ...bs } : TOD[n]);
    const A = td(a), B = td(b); const c = (k) => new THREE.Color(A[k]).lerp(new THREE.Color(B[k]), u); const n = k => lerp(A[k], B[k], u);
    this.world.sky.material.uniforms.top.value.copy(c('top')); this.world.sky.material.uniforms.bot.value.copy(c('bot'));
    this.sun.intensity = n('sun'); this.sun.color.copy(c('sunC')); this.hemi.intensity = n('hemi');
    this.scene.fog.color.copy(c('fog')); if (!this.world.pal.lava && !this.world.pal.noWater) this.world.water.material.color.copy(c('water'));
    this.world.stars.material.opacity = n('star');
    return n('night');
  }

  renderFrame(t) {
    const shown = this.sceneAt(t), tauR = t - shown.start, si = shown.index;
    let scene = shown, tau = tauR;
    if (shown.mirror) { scene = this.scn.scenes[shown.mirror.scene]; tau = shown.mirror.from + tauR * (shown.mirror.rate || 1); }
    for (const [a, b, r] of scene.slowmo || []) { if (tau > b) tau -= (b - a) * (1 - r); else if (tau > a) tau = a + (tau - a) * r; }
    // camera
    const k = samplePath(scene.cam, tau);
    let [px, py, pz] = k.pos;
    { let sh = scene.shake ? scene.shake(tau) || 0 : 0; if (scene.quake) { const [q0, qd] = scene.quake; if (tau > q0 && tau < q0 + qd) sh = Math.max(sh, .45 * (1 - (tau - q0) / qd) + .1); } px += Math.sin(t * 43) * sh; py += Math.cos(t * 37) * sh; }
    let fov = k.fov || 50;
    for (const [pt, pd, amt] of scene.punch || []) { const a = tau - pt; if (a < 0 || a > pd + .25) continue; const e = a < .07 ? a / .07 : a < pd ? 1 : 1 - (a - pd) / .25; fov *= 1 - amt * e; }
    this.camera.position.set(px, py, pz); this.camera.fov = fov; this.camera.updateProjectionMatrix();
    this.camera.lookAt(...k.look);
    // world state
    const night = this.applyTod(scene, tau);
    if (this.world.fence) { this.world.setFence(scene.fence !== false); this.world.setGate(scene.gateOpen != null && tau >= scene.gateOpen); }
    const env = { t, tau, night, blackout: scene.blackoutAt != null && tau >= scene.blackoutAt };
    { let wy = this.world.pal.noWater ? -.6 : 0; const f = scene.flood; if (f) { const [a, b, c, h] = f; wy += h * (tau < a ? 0 : tau < b ? smooth((tau - a) / (b - a)) : tau < c ? 1 : 1 - smooth((tau - c) / 1.5)); } this.world.water.position.y = wy; }
    this.sceneProps.forEach((list, i) => list.forEach(p => { if (i !== scene.index) { p.root.visible = false; return; } p.update(tau, env); }));
    this.computeCrowd(scene, tau, t);
    // rain
    let flash = 0;
    const rainFx = (scene.fx || []).find(f => f.type === 'rain');
    const rainOn = rainFx && tau >= rainFx.at[0] && tau < rainFx.at[1];
    this.rain.visible = !!rainOn;
    this.ambient.update(t, { night, rain: !!rainOn });
    if (rainOn) {
      const p = this.rain.geometry.attributes.position.array; const c = this.camera.position; const lk = k.look;
      for (let i = 0; i < this.rainN; i++) {
        const x = lk[0] + (hash(i, 1) - .5) * 60, z = lk[2] + (hash(i, 2) - .5) * 60; const y = 30 - ((hash(i, 3) * 30 + t * 38) % 30);
        p.set([x, y, z, x - .25, y + 1.3, z], i * 6);
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    this.snow.visible = !!this.world.pal.snowfall || !!(scene.fx || []).find(f => f.type === 'ash');
    if (this.snow.visible) {
      const ash = !this.world.pal.snowfall; this.snow.material.color.set(ash ? '#6b6066' : '#ffffff');
      const p = this.snow.geometry.attributes.position.array; const lk = k.look;
      for (let i = 0; i < this.snowN; i++) { const y = 22 - ((hash(i, 3) * 22 + t * (ash ? 2.2 : 1.6)) % 22); p[i * 3] = lk[0] + (hash(i, 1) - .5) * 50 + Math.sin(t * .8 + i) * .6; p[i * 3 + 1] = y; p[i * 3 + 2] = lk[2] + (hash(i, 2) - .5) * 50; }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
    for (const f of scene.fx || []) if (f.type === 'lightning') for (const lt of f.times) { const a = tau - lt; if (a >= 0 && a < .45) flash = Math.max(flash, (a < .08 ? .85 : a < .16 ? .2 : a < .22 ? .6 : 0) * (1 - a / .45)); }
    // transition flash at scene starts
    if (si > 0 && tauR < .25 && !shown.noFlash) flash = Math.max(flash, .9 * (1 - tauR / .25));
    this.renderer.render(this.scene, this.camera);
    // HUD composite
    const g = this.g2; g.clearRect(0, 0, W, H);
    g.drawImage(this.c3, 0, 0, W, H);
    // vignette
    const vg = g.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    // stats tween
    const stats = {}; const prev = this.scn.scenes[Math.max(0, si - 1)].mirror ? shown : this.scn.scenes[Math.max(0, si - 1)];
    const su = smooth((tauR - .4) / 1.6);
    for (const tk of Object.keys(this.scn.teams)) {
      const a = prev.stats?.[tk] || shown.stats?.[tk], b = shown.stats?.[tk] || a;
      stats[tk] = { pop: lerp(a.pop, b.pop, si === 0 ? 1 : su), v: b.v.map((v, j) => lerp(a.v[j], v, si === 0 ? 1 : su)), era: b.era };
    }
    // bubbles
    const bubbles = [];
    for (const b of scene.bubbles || []) { if (tau < b.at[0] || tau > b.at[1]) continue; const p = this.headScreen(b.team, b.i, tau); if (!p) continue; bubbles.push({ ...b, x: p.x, y: p.y, t0: b.at[0], t1: b.at[1] }); }
    // symbols
    const symbols = [];
    for (const f of scene.fx || []) if (f.type === 'symbols') {
      const rate = f.rate || 3, n = Math.floor((f.at[1] - f.at[0]) * rate);
      for (let j = 0; j < n; j++) {
        const t0 = f.at[0] + j / rate + hash(j, 3) / rate * .5; const age = tau - t0; if (age < 0 || age > 1.6) continue;
        const cnt = (f.to ?? this.scn.teams[f.team].count) - (f.from || 0); const i = (f.from || 0) + Math.floor(hash(j, 7) * cnt);
        const p = this.headScreen(f.team, i, tau); if (!p) continue;
        symbols.push({ ch: f.chars[Math.floor(hash(j, 9) * f.chars.length)], x: p.x, y: p.y, age, life: 1.6, seed: hash(j, 1), color: f.color || this.scn.teams[f.team].color });
      }
    }
    // hero name tags + expression floaters
    const tags = [];
    for (const [tk, tm] of Object.entries(this.scn.teams)) {
      if (!tm.hero) continue; const st = this.states[this.teamBase[tk]]; if (!st || !st.hero) continue;
      const p = this.headScreen(tk, 0, tau); if (!p || p.x < 0 || p.x > W || p.y < (shown.countdown ? 560 : 420) || p.y > H) continue;
      if (!bubbles.some(b => b.team === tk && b.i === 0)) tags.push({ x: p.x, y: p.y, name: tm.hero.name || tm.hero, color: tm.color });
      const fl = { love: '❤️', sleep: '💤', angry: '💢', cry: '💧' }[st.pose.expr];
      if (fl) for (let j = 0; j < 3; j++) { const age = ((tau * 1.1 + j / 3) % 1) * 1.6; symbols.push({ ch: fl, x: p.x + (j - 1) * 40, y: p.y - 10, age, life: 1.6, seed: j * .3, color: '#fff' }); }
    }
    // caption
    let caption = null;
    if (this.liveCaption !== undefined) caption = this.liveCaption;
    else if (shown.voTiming) for (const c of shown.voTiming.chunks) if (tauR >= c.t0 && tauR < c.t1) caption = c;
    drawHUD(g, { scn: this.scn, scene: shown, si, tau: tauR, tauV: tau, t, stats, bubbles, symbols, caption, flash, tags });
  }

  sfxEvents() {
    const ev = [];
    for (const s of this.scn.scenes) {
      ev.push({ t: s.start, type: 'mood', mood: s.mood || 'happy' });
      if (s.rewind != null) ev.push({ t: s.start + s.rewind, type: 'rewind' });
      for (const [pt, pd, amt] of s.punch || []) if (amt >= .2) ev.push({ t: s.start + pt, type: 'impact' });
      if (s.mirror) {
        const src = this.scn.scenes[s.mirror.scene], f0 = s.mirror.from, f1 = f0 + s.dur * (s.mirror.rate || 1);
        const sh = x => ({ t: s.start + (x - f0) / (s.mirror.rate || 1) });
        for (const p of src.props || []) { for (const x of [p.collapseAt, p.opts?.collapseAt]) if (x != null && x >= f0 && x < f1) ev.push({ ...sh(x), type: 'crash' }); if (p.opts?.splashAt != null && p.opts.splashAt >= f0 && p.opts.splashAt < f1) ev.push({ ...sh(p.opts.splashAt), type: 'splash' }); }
        for (const f of src.fx || []) if (f.type === 'lightning') f.times.forEach(x => { if (x >= f0 && x < f1) ev.push({ ...sh(x), type: 'thunder' }); });
        continue;
      }
      if (s.index > 0 && !s.noFlash) ev.push({ t: s.start, type: 'whoosh' }, { t: s.start + .08, type: 'slam' });
      for (const p of s.props || []) {
        if ((p.at || 0) > 0 && !p.silent) ev.push({ t: s.start + p.at, type: p.build || p.construct ? 'build' : 'pop' });
        if (p.type === 'tunnel' && p.opts.digFrom >= 0) for (let x = p.opts.digFrom + .4; x < p.opts.digTo; x += 1.6) ev.push({ t: s.start + x, type: 'cart' });
        if (p.type === 'cows' && s.index % 2 === 1) ev.push({ t: s.start + 1.2 + hash(s.index, 4) * (s.dur - 2.5), type: 'moo' });
        if (p.collapseAt != null) ev.push({ t: s.start + p.collapseAt, type: 'crash' });
        if (p.opts?.collapseAt != null) ev.push({ t: s.start + p.opts.collapseAt, type: 'crash' });
        if (p.opts?.flyAt != null) ev.push({ t: s.start + p.opts.flyAt, type: 'whoosh' });
        if (p.opts?.launchAt != null) ev.push({ t: s.start + p.opts.launchAt - .6, type: 'rocket' });
        if (p.opts?.splashAt != null) ev.push({ t: s.start + p.opts.splashAt, type: 'splash' });
        if (p.type === 'fireworks') p.opts.bursts.forEach(b => ev.push({ t: s.start + b.t + .6, type: 'firework' }));
        if (p.type === 'meteor') ev.push({ t: s.start + p.opts.hitAt - 1.3, type: 'whistle' }, { t: s.start + p.opts.hitAt, type: 'explosion' });
        if (p.type === 'eruption') ev.push({ t: s.start + p.opts.at0, type: 'eruption', dur: p.opts.at1 - p.opts.at0 });
        if (p.type === 'slimes') ev.push({ t: s.start + (p.opts.at0 || 0), type: 'squish' }, { t: s.start + (p.opts.at0 || 0) + .7, type: 'squish' });
        if (p.upgrade) ev.push({ t: s.start + p.at, type: 'upgrade' });
        if (p.type === 'bridgeArch' && p.opts.buildFrom != null) { const n = 14; for (let i = 0; i < n; i += 2) ev.push({ t: s.start + lerp(p.opts.buildFrom, p.opts.buildTo, i / n), type: 'pop' }); }
      }
      for (const b of s.bubbles || []) { const ti = Object.keys(this.scn.teams).indexOf(b.team); const tm = this.scn.teams[b.team]; ev.push({ t: s.start + b.at[0] + .05, type: 'babble', n: Math.min(9, Math.max(3, Math.ceil(b.text.length / 3.5))), pitch: [1, .78, 1.22, .9][ti] * (b.i === 0 && tm.hero ? .88 : 1) * (tm.face === 'derp' ? 1.15 : 1), seed: Math.round(s.start * 10 + ti) }); }
      if (s.simBars) ev.push({ t: s.start + s.simBars.at[0] + .1, type: 'whoosh' }, { t: s.start + s.simBars.at[0] + 1.3, type: 'upgrade' });
      if (s.flood) ev.push({ t: s.start + s.flood[0], type: 'flood', dur: s.flood[2] - s.flood[0] + 1.5 });
      if (s.quake) ev.push({ t: s.start + s.quake[0], type: 'quake', dur: s.quake[1] });
      if (s.blackoutAt != null) ev.push({ t: s.start + s.blackoutAt, type: 'powerdown' });
      for (const f of s.fx || []) { if (f.type === 'lightning') f.times.forEach(lt => ev.push({ t: s.start + lt, type: 'thunder' })); if (f.type === 'rain') ev.push({ t: s.start + f.at[0], type: 'rain', dur: f.at[1] - f.at[0] }); }
      for (const bt of s.big || []) bt.lines.forEach(l => ev.push({ t: s.start + bt.at[0] + (l.delay || 0), type: 'pop' }));
      for (const G of s.groups || []) if (G.drop) ev.push({ t: s.start + G.drop[0] + .9, type: 'boing' });
      // 🔨 tiếng lao động theo nhịp động tác: mỗi loại việc một nhịp; nhiều nhóm cùng việc thì thêm nhịp lệch cho dày
      const WORK = { work: ['hammer', .42], mine: ['mine', .8], chop: ['chop', .59], dig: ['shovel', .68], saw: ['saw', .35] };
      const tracks = {};
      for (const G of s.groups || []) { const w = WORK[G.action]; if (!w) continue; const end = G.action2 ? Math.min(s.dur, G.switchAt ?? s.dur) : s.dur; (tracks[G.action] ||= []).push([end, !!G.life]); }
      for (const [a, ends] of Object.entries(tracks)) {
        const main = ends.filter(e => !e[1]), quiet = !main.length;   // chỉ có việc thường ngày (vd 1 người chẻ củi) → nhỏ và thưa
        const [type, per0] = WORK[a], per = quiet ? per0 * 2.2 : per0, end = Math.max(...ends.map(e => e[0])) - .15, layers = main.length >= 3 ? 2 : 1;
        for (let l = 0; l < layers; l++) for (let x = .3 + l * per * .5 + hash(s.index, 7 + l) * .2; x < end; x += per * (.92 + hash(Math.round(x * 100), 3) * .16)) ev.push({ t: s.start + x, type, g: quiet ? .4 : l ? .55 : 1 });
      }
      // ⏳ đồng hồ đếm ngược: tích tắc (dồn dập dần ở 3 giây cuối)
      for (const [x, g, hi] of s.ticks || []) ev.push({ t: s.start + x, type: 'tick', g, hi });
      // 🐦 chim hót ban ngày
      const tod = typeof s.tod === 'string' ? s.tod : s.tod?.from;
      if (s.index > 1 && (tod === 'day' || tod === 'sunset') && !(s.fx || []).some(f => f.type === 'rain')) for (let i = 0; i < 2; i++) ev.push({ t: s.start + .8 + hash(s.index, 11 + i) * (s.dur - 1.6), type: 'chirp', seed: s.index * 3 + i });
    }
    if (!this.world.pal.noWater && !this.world.pal.lava) fishJumpTimes(this.duration || 63).forEach((ft, i) => { if (i % 2 === 0) ev.push({ t: ft, type: 'plop' }); });   // cá rơi xuống nước (src/ambient.js)
    // dedupe pops closer than 70ms
    ev.sort((a, b) => a.t - b.t); const out = [];
    for (const e of ev) { const last = out.filter(o => o.type === e.type).at(-1); if (last && e.t - last.t < .07) continue; out.push(e); }
    return out;
  }
}
