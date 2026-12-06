import * as THREE from 'three';
import { toon, mesh, hash, clamp } from './util.js';

// Sự sống nền chạy theo thời gian video t (liền mạch qua các cảnh): đàn chim, mây trôi, cá nhảy khỏi mặt nước,
// bướm quanh làng (ngày), đom đóm (đêm). Không phụ thuộc kịch bản — mọi video đều có.
// world: buildWorld(...); centers: các điểm làng [[x, z], ...] (tâm vùng các phe).

export const FISH_PERIOD = 5.2, FISH_N = 4;   // engine.sfxEvents dùng cùng lịch để có tiếng "tõm" đúng lúc cá rơi xuống
export function fishJumpTimes(total) {
  const out = []; for (let i = 0; i < FISH_N; i++) for (let t = i * 1.37 + .9; t < total; t += FISH_PERIOD) out.push(t + .78); return out;
}

export function buildAmbient(world, centers) {
  const group = new THREE.Group();
  const biome = world.biome, water = !world.pal.noWater && !world.pal.lava;
  const flowers = !['desert', 'mars', 'volcano', 'snow'].includes(biome);

  // ---- đàn chim chữ V
  const birdMat = toon(biome === 'snow' ? '#3a3f4a' : '#2f2a33', { side: THREE.DoubleSide });
  const wingGeo = new THREE.BufferGeometry(); wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .18, 0, 0, -.18, .62, .05, 0], 3)); wingGeo.computeVertexNormals();
  const flocks = [0, 1].map(f => {
    const fg = new THREE.Group(); const birds = [];
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Group(); b.add(mesh(new THREE.SphereGeometry(.13, 6, 5), birdMat));
      const wl = new THREE.Mesh(wingGeo, birdMat), wr = new THREE.Mesh(wingGeo, birdMat); wr.scale.x = -1; b.add(wl, wr);
      const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1; b.position.set(-row * .9, 0, i ? side * row * .8 : 0);
      fg.add(b); birds.push({ b, wl, wr, ph: i * .7 });
    }
    group.add(fg); return { fg, birds, f };
  });

  // ---- mây
  const cloudMat = toon('#ffffff'); const clouds = [];
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 4; j++) c.add(mesh(new THREE.SphereGeometry(1, 10, 7), cloudMat, (j - 1.5) * 1.6, hash(i, j) * .5, (hash(j, i) - .5) * 1.2));
    c.scale.set(1.6 + hash(i, 7), .8, 1.2 + hash(i, 8) * .6);
    group.add(c); clouds.push({ c, x0: (hash(i, 1) - .5) * 140, y: 27 + hash(i, 2) * 8, z: -55 + hash(i, 3) * 60, sp: .5 + hash(i, 4) * .5 });
  }

  // ---- cá nhảy (sông, hoặc biển quanh đảo)
  const spots = [];
  if (water) {
    if (world.kind === 'river') for (let i = 0; i < 6; i++) { const z = -22 + i * 9 + hash(i, 9) * 3; if (world.heightAt(world.riverX(z), z) < -.4) spots.push([world.riverX(z), z]); }
    for (let i = 0; spots.length < 8 && i < 40; i++) { const a = hash(i, 31) * 6.283, r = 30 + hash(i, 32) * 12, x = Math.cos(a) * r, z = Math.sin(a) * r * 1.2; if (world.heightAt(x, z) < -1.5) spots.push([x, z]); }
  }
  const fishMat = [toon('#ff9a3c'), toon('#5fb7ff'), toon('#ffd23f')], ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
  const fishes = spots.length ? Array.from({ length: FISH_N }, (_, i) => {
    const f = new THREE.Group(); f.add(mesh(new THREE.SphereGeometry(.22, 8, 6), fishMat[i % 3], 0, 0, 0)); f.children[0].scale.set(.7, .75, 1.5);
    const tail = mesh(new THREE.ConeGeometry(.18, .3, 4), fishMat[i % 3], 0, 0, -.42); tail.rotation.x = -Math.PI / 2; f.add(tail);
    const ring = mesh(new THREE.TorusGeometry(.5, .05, 4, 18), ringMat.clone()); ring.rotation.x = Math.PI / 2;
    group.add(f, ring); return { f, ring, i };
  }) : [];

  // ---- bướm (ngày) & đom đóm (đêm)
  const wingG = new THREE.PlaneGeometry(.22, .18); wingG.translate(.11, 0, 0);
  const bcols = ['#ff7eb6', '#ffd23f', '#8fd3ff', '#ffffff', '#b28dff'];
  const butterflies = flowers ? Array.from({ length: 10 }, (_, i) => {
    const m = new THREE.MeshBasicMaterial({ color: bcols[i % 5], side: THREE.DoubleSide }), b = new THREE.Group();
    const l = new THREE.Mesh(wingG, m), r = new THREE.Mesh(wingG, m); r.scale.x = -1; b.add(l, r); group.add(b);
    return { b, l, r, c: centers[i % Math.max(1, centers.length)] || [0, 0], i };
  }) : [];
  const ffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,200,1)'); gr.addColorStop(1, 'rgba(255,255,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const fireflies = Array.from({ length: 28 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ffTex, color: '#fff3a0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    s.scale.setScalar(.45); group.add(s); return { s, c: centers[i % Math.max(1, centers.length)] || [0, 0], i };
  });

  return {
    group,
    update(t, { night = 0, rain = false } = {}) {
      const day = !rain && night < .6;
      // chim: mỗi đàn bay ngang qua đảo mỗi 13 giây, cao 16–21
      flocks.forEach(({ fg, birds, f }) => {
        const per = 13, u = ((t + f * 6.5) % per) / per, dir = f ? -1 : 1;
        fg.visible = day; if (!day) return;
        fg.position.set(dir * (-55 + u * 110), 17 + f * 4 + Math.sin(t * .7 + f) * .6, -18 + f * 22); fg.rotation.y = dir > 0 ? 0 : Math.PI;
        birds.forEach(({ wl, wr, ph }) => { const a = Math.sin(t * 9 + ph) * .7; wl.rotation.x = a; wr.rotation.x = a; });
      });
      // mây trôi chậm, tối lại khi đêm / mưa
      cloudMat.color.setRGB(1 - night * .55 - (rain ? .3 : 0), 1 - night * .5 - (rain ? .28 : 0), 1 - night * .35 - (rain ? .22 : 0));
      clouds.forEach(({ c, x0, y, z, sp }) => { const x = ((x0 + t * sp + 70) % 140 + 140) % 140 - 70; c.position.set(x, y, z); });
      // cá: nhảy vòng cung .8 giây, vòng sóng khi rơi xuống
      fishes.forEach(({ f, ring, i }) => {
        const k = Math.floor((t - i * 1.37 - .9) / FISH_PERIOD), t0 = i * 1.37 + .9 + k * FISH_PERIOD, a = (t - t0) / .8;
        const [x, z] = spots[(k * 3 + i * 5 + 1000) % spots.length];
        const on = k >= 0 && a >= 0 && a < 1; f.visible = on;
        if (on) { const dx = Math.cos(i * 2.1) * 1.6; f.position.set(x - dx / 2 + dx * a, -.1 + Math.sin(a * Math.PI) * 1.3, z); f.rotation.set(-(a - .5) * 2.2, i * 2.1 + Math.PI / 2, 0); }
        const ra = (t - t0 - .78) / .9; ring.visible = k >= 0 && ra >= 0 && ra < 1;
        if (ring.visible) { ring.position.set(x + Math.cos(i * 2.1) * .8, .05, z); ring.scale.setScalar(.6 + ra * 2.2); ring.material.opacity = (1 - ra) * .7; }
      });
      // bướm bay lượn quanh làng
      butterflies.forEach(({ b, l, r, c, i }) => {
        b.visible = day; if (!day) return;
        const a = t * (.35 + hash(i, 3) * .3) + i * 1.9, R = 3.5 + hash(i, 4) * 4;
        b.position.set(c[0] + Math.cos(a) * R + Math.sin(t * 1.3 + i) * .6, 1.1 + Math.sin(t * 2.1 + i) * .45 + hash(i, 5) * .8, c[1] + Math.sin(a * 1.3) * R * .7);
        b.rotation.y = -a; const fl = Math.sin(t * 22 + i) * 1.1; l.rotation.y = fl; r.rotation.y = -fl;
      });
      // đom đóm lập loè ban đêm
      fireflies.forEach(({ s, c, i }) => {
        const vis = night > .5 && !rain; s.visible = vis; if (!vis) return;
        const a = t * .25 + i * 2.4, R = 2 + hash(i, 6) * 6;
        s.position.set(c[0] + Math.cos(a) * R, .5 + hash(i, 7) * 2 + Math.sin(t * 1.4 + i) * .3, c[1] + Math.sin(a * 1.2) * R * .8);
        s.material.opacity = clamp(night) * (.35 + .65 * Math.max(0, Math.sin(t * 3 + i * 1.7)));
      });
    },
  };
}
