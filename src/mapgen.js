// Bản đồ riêng cho từng kịch bản. Mỗi kịch bản mang một "map.seed" (tạo ngẫu nhiên khi lưu, giữ cùng kịch bản →
// xem trước, quay MP4, các bản hook A/B đều ra đúng một bản đồ). Từ seed sinh ra: đường bờ biển (méo, bán đảo,
// vịnh, đảo nhỏ), địa hình (độ gồ ghề, đồi núi, hồ), dòng sông uốn, rừng theo cụm, sắc màu, núi lửa.
// Không dùng three.js — src/story.js (đặt cầu đúng trên sông) và src/world.js (dựng địa hình) cùng đọc.

function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function fnv(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>>= 0; }

// Seed mới cho kịch bản mới (khác nhau giữa mọi lần tạo).
export function newMapSeed() {
  let s = 0;
  try { s = crypto.getRandomValues(new Uint32Array(1))[0]; } catch (e) { s = Math.floor(Math.random() * 4294967295); }
  return (s >>> 0) || 1;
}
// Kịch bản cũ chưa có map.seed: seed cố định từ nội dung (tên, các phe, bối cảnh) — xem trước và quay vẫn khớp.
export function fallbackSeed(story) {
  const t = story?.teams || {};
  return fnv([story?.title, story?.biome, story?.divider, ...Object.keys(t).map(k => `${k}:${t[k]?.label}:${t[k]?.color}`)].join('|')) || 1;
}
export function storySeed(story) { const s = Number(story?.map?.seed); return Number.isFinite(s) && s > 0 ? s >>> 0 : fallbackSeed(story); }

// Thông số bản đồ từ seed. Vùng chơi (chỗ các phe đứng, xây nhà, cầu) do world.js luôn giữ là đất bằng.
export function mapParams(seed) {
  const R = rng(seed), between = (a, b) => a + R() * (b - a), TAU = Math.PI * 2;
  const n = (lo, hi) => lo + Math.floor(R() * (hi - lo + 1));
  return {
    seed,
    rx: between(25.5, 29.5), rz: between(34, 38.5),
    // bờ biển: méo theo các sóng hài + bán đảo (a > 0) / vịnh (a < 0)
    harm: [2, 3, 4, 5].map(k => ({ k, a: between(.03, .1) / (k > 3 ? 1.7 : 1), p: R() * TAU })),
    lobes: Array.from({ length: n(1, 3) }, () => ({ ang: R() * TAU, w: between(.22, .5), a: between(-.16, .26) })),
    islets: Array.from({ length: n(0, 3) }, () => ({ ang: R() * TAU, dist: between(1.18, 1.38), r: between(2.4, 4.8) })),
    // địa hình
    noiseOff: [R() * 400, R() * 400], relief: between(.25, .85), roughF: between(.11, .2),
    hills: Array.from({ length: n(1, 3) }, () => ({ ang: R() * TAU, frac: between(.6, .88), r: between(3, 6), h: between(1.1, 2.6) })),
    ponds: Array.from({ length: n(0, 3) }, () => ({ ang: R() * TAU, frac: between(.25, .8), r: between(1.6, 3) })),
    // sông (2 phe: dọc; 3–4 phe: thêm nhánh ngang)
    river: { ax: between(.5, 1.5), fx: between(.07, .16), px: R() * TAU, az: between(.4, 1.3), fz: between(.08, .17), pz: R() * TAU },
    // cây cối: mọc theo cụm rừng, mật độ và tỉ lệ cây kim khác nhau
    forest: { thr: between(.3, .52), scale: between(.05, .11), off: R() * 400, density: between(.8, 1.25), pineShare: between(.2, .65) },
    rocksMul: between(.6, 1.6),
    tint: { h: between(-.035, .035), s: between(-.08, .08), l: between(-.05, .05), wh: between(-.02, .02) },
    volcano: { x: between(-14, 14), s: between(.8, 1.25) },
  };
}

// Đường sông. Không có thông số (kịch bản viết tay đời đầu) → đúng công thức cũ để cầu đặt tay vẫn khớp.
export function riverFns(p) {
  if (!p) return { riverX: z => Math.sin(z * .11), riverZ: x => -3 + .8 * Math.sin(x * .13) };
  const r = p.river;
  return { riverX: z => r.ax * Math.sin(z * r.fx + r.px), riverZ: x => -3 + r.az * Math.sin(x * r.fz + r.pz) };
}
