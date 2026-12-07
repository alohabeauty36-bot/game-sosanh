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

// ================================================================ KIỂU BẢN ĐỒ (12/2026)
// Seed cũ chỉ làm méo bờ biển ở rìa đảo — máy quay hầu như không thấy, nên video nào cũng "cùng một bản đồ".
// Từ nay mỗi seed còn quyết định 4 thứ máy quay THẤY ĐƯỢC (dùng rng riêng → thông số cũ của mapParams không đổi):
//   land  — địa hình quanh vùng chơi (quần đảo, thung lũng giữa núi, đảo vách đá, ruộng bậc thang, đầm lầy…)
//   flora — kiểu cây / mùa (anh đào, mùa thu, dừa, tre, bạch dương, nấm khổng lồ…)
//   back  — cảnh xa phía chân trời (dãy núi tuyết, núi đá vôi trên biển kiểu Hạ Long, núi mặt bàn, đảo xa…)
//   sky   — màu trời ban ngày (xanh, hồng phấn, biển ngọc, xanh thẫm, nắng sớm)
// Vùng chơi (các phe, ô xây dựng, cầu) vẫn luôn là đất bằng như cũ. Kịch bản có thể ghi đè: map: {seed, land?, flora?, back?}.
export const LANDS = { dao: '🏝 Đảo xanh', quandao: '🏝 Quần đảo', thunglung: '⛰ Thung lũng giữa núi', vachda: '🪨 Đảo vách đá', vinh: '🌊 Vịnh & bán đảo',
  ruongbac: '🌾 Đồi ruộng bậc thang', damlay: '🪷 Đầm lầy nhiều hồ', dongco: '🌼 Đồng cỏ hoa' };
export const FLORAS = { xanh: '🌳 Cây xanh', thong: '🌲 Rừng thông', anhdao: '🌸 Hoa anh đào', thu: '🍁 Mùa thu', nhietdoi: '🌴 Dừa nhiệt đới', tre: '🎋 Rừng tre',
  bachduong: '🌿 Bạch dương', nam: '🍄 Nấm khổng lồ', xuongrong: '🌵 Xương rồng', bang: '❄️ Pha lê băng', kho: '🥀 Cây khô', phale: '💎 Pha lê' };
export const BACKS = { bien: '🌊 Biển mở', nui: '🏔 Dãy núi tuyết', doi: '⛰ Đồi xanh xa', mesa: '🟫 Núi mặt bàn', karst: '🗿 Núi đá vôi trên biển', daoxa: '🏝 Đảo xa', nuilua: '🌋 Núi lửa xa' };
const LAND_OK = { island: Object.keys(LANDS), jungle: ['dao', 'quandao', 'thunglung', 'vachda', 'vinh', 'ruongbac', 'damlay'], snow: ['dao', 'quandao', 'thunglung', 'vachda', 'vinh', 'dongco'],
  desert: ['dao', 'quandao', 'thunglung', 'vachda', 'vinh'], volcano: ['dao', 'thunglung', 'vachda', 'quandao'], mars: ['dao', 'thunglung', 'vachda', 'ruongbac'] };
const FLORA_OK = { island: ['xanh', 'thong', 'anhdao', 'thu', 'nhietdoi', 'tre', 'bachduong', 'nam'], jungle: ['xanh', 'nhietdoi', 'tre', 'nam'], snow: ['thong', 'bachduong', 'bang'],
  desert: ['xuongrong', 'nhietdoi'], volcano: ['kho', 'nam'], mars: ['phale'] };
const BACK_OK = { island: ['bien', 'nui', 'doi', 'karst', 'daoxa'], jungle: ['karst', 'doi', 'nui', 'daoxa'], snow: ['nui', 'bien', 'daoxa'], desert: ['mesa', 'nui', 'bien'],
  volcano: ['nuilua', 'nui'], mars: ['mesa', 'nui'] };
// màu trời ban ngày (chỉ đảo xanh & rừng rậm — các bối cảnh khác đã có trời riêng); water = màu biển ban ngày
export const SKIES = [null, { top: '#7aa8ff', bot: '#ffd9ec', fog: '#f3d8ea', name: 'hồng phấn' }, { top: '#1fb0d6', bot: '#c9fff4', fog: '#bdf2ea', water: '#22d0c4', name: 'biển ngọc' },
  { top: '#2a6fe8', bot: '#cfe4ff', fog: '#b8d6ff', water: '#2a9be8', name: 'xanh thẫm' }, { top: '#59a9ff', bot: '#fff0c4', fog: '#ffeccc', name: 'nắng sớm' }];

const okFor = (tab, biome) => tab[biome] || tab.island;
export const landsFor = biome => okFor(LAND_OK, biome);
// Kiểu bản đồ của một seed trong một bối cảnh. o = story.map (có thể ghi đè land/flora/back).
export function mapStyle(seed, biome = 'island', o = null) {
  const R = rng((seed ^ 0x5bd1e995) >>> 0), pickOf = a => a[Math.floor(R() * a.length)];
  const lands = okFor(LAND_OK, biome), floras = okFor(FLORA_OK, biome), backs = okFor(BACK_OK, biome);
  let land = pickOf(lands), flora = pickOf(floras), back = pickOf(backs);
  const sky = ['island', 'jungle'].includes(biome) ? Math.floor(R() * SKIES.length) : 0;
  if (o && lands.includes(o.land)) land = o.land;
  if (o && floras.includes(o.flora)) flora = o.flora;
  if (o && backs.includes(o.back)) back = o.back;
  if (land === 'thunglung' && back === 'bien') back = backs.find(b => b !== 'bien') || back;   // thung lũng = có núi phía sau
  return { land, flora, back, sky };
}
// Seed mới, khác hẳn các kịch bản gần đây: thử nhiều seed, lấy seed ít trùng kiểu địa hình / cây / cảnh xa / trời nhất.
// recent: các story JSON gần nhất (mới nhất trước). Trả về {seed} (kèm land nếu muốn ép kiểu địa hình).
export function newMap(biome = 'island', recent = [], land = null) {
  const prev = (recent || []).filter(s => s && typeof s === 'object').slice(0, 6).map(s => mapStyle(storySeed(s), s.biome || 'island', s.map));
  let best = null;
  for (let i = 0; i < 80; i++) {
    const seed = newMapSeed(), st = mapStyle(seed, biome, land ? { land } : null);
    let cost = 0;
    prev.forEach((p, j) => { const w = j < 2 ? 3 : j < 4 ? 2 : 1; cost += w * ((p.land === st.land ? 3 : 0) + (p.flora === st.flora ? 2 : 0) + (p.back === st.back ? 1.5 : 0) + (p.sky === st.sky ? .5 : 0)); });
    if (!best || cost < best.cost) best = { seed, cost };
    if (cost === 0) break;
  }
  return land ? { seed: best.seed, land } : { seed: best.seed };
}
export function mapLabel(seed, biome, o) {
  const s = mapStyle(seed, biome, o);
  return [LANDS[s.land], FLORAS[s.flora], BACKS[s.back], SKIES[s.sky] ? '☁️ trời ' + SKIES[s.sky].name : ''].filter(Boolean).join(' · ');
}
