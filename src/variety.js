// Độ đa dạng nội dung: so kịch bản với các kịch bản gần nhất để tránh video "na ná" — YouTube/TikTok hạn chế
// kiếm tiền với nội dung lặp lại, trông như làm từ khuôn mẫu. Không tính nhân vật chính lặp lại (làm series là tốt).

const DISASTERS = ['storm', 'meteor', 'volcano', 'earthquake', 'flood', 'slime', 'blackout', 'collapse', 'bridgeCollapse'];
export const BIOME_VI = { island: 'đảo xanh', desert: 'sa mạc', snow: 'băng tuyết', jungle: 'rừng rậm', volcano: 'đảo núi lửa', mars: 'sao Hỏa' };
const DIS_VI = { storm: 'bão', meteor: 'thiên thạch', volcano: 'núi lửa phun', earthquake: 'động đất', flood: 'lũ', slime: 'dịch slime',
  blackout: 'mất điện', collapse: 'sập nhà', bridgeCollapse: 'sập cầu' };
const SIM_EV = { quake: 'earthquake', storm: 'storm', meteor: 'meteor', flood: 'flood', slime: 'slime', volcano: 'volcano', collapse: 'collapse' };
const DIV_VI = { river: 'sông', fence: 'hàng rào', mountains: 'dãy núi', wall: 'tường thành' };
const KEYS = ['A', 'B', 'C', 'D'];

const norm = s => String(s || '').toUpperCase().replace(/[\p{Extended_Pictographic}️]/gu, '').replace(/^\s*PHE\s+/, '').replace(/\s+/g, ' ').trim();

// Đặc điểm "khuôn" của một kịch bản (story JSON thô, đã mặc định như src/story.js).
export function features(s) {
  const keys = KEYS.filter(k => s?.teams?.[k]);
  const dis = new Set();
  for (const sc of s?.scenes || []) for (const e of sc?.events || []) { const b = String(e).replace(/[A-D]+$/, ''); if (DISASTERS.includes(b)) dis.add(b); }
  for (const st of s?.sim?.timeline || []) for (const e of st?.events || []) if (SIM_EV[e?.type]) dis.add(SIM_EV[e.type] === 'volcano' && s.biome !== 'volcano' ? 'earthquake' : SIM_EV[e.type]);
  return { biome: BIOME_VI[s?.biome] ? s.biome : 'island', divider: DIV_VI[s?.divider] ? s.divider : 'river', n: keys.length,
    labels: new Set(keys.map(k => norm(s.teams[k].label)).filter(Boolean)), dis };
}

const overlap = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.min(a.size, b.size); };
const jaccard = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n); };

// Điểm giống nhau 0–9 giữa hai kịch bản + lý do.
export function similarity(a, b) {
  const isF = x => x?.labels instanceof Set, fa = isF(a) ? a : features(a), fb = isF(b) ? b : features(b); const why = []; let score = 0;
  if (overlap(fa.labels, fb.labels) >= .5) { score += 3; why.push('cùng cặp đối đầu'); }
  if (fa.biome === fb.biome) { score += 2; why.push(`cùng bối cảnh ${BIOME_VI[fa.biome]}`); }
  if (jaccard(fa.dis, fb.dis) >= .5) { score += 2; why.push('cùng kiểu thảm họa (' + [...fa.dis].filter(d => fb.dis.has(d)).map(d => DIS_VI[d]).join(', ') + ')'); }
  if (fa.divider === fb.divider) { score += 1; why.push(`cùng ranh giới ${DIV_VI[fa.divider]}`); }
  if (fa.n === fb.n) { score += 1; why.push(`cùng ${fa.n} phe`); }
  return { score, why };
}

// So `story` với các kịch bản gần nhất (mới nhất trước, không gồm chính nó). Trả về {warnings, tips} — rỗng là ổn.
export function varietyReport(story, recent, n = 5) {
  const pool = recent.filter(r => r?.story && r.story.lang !== 'en').slice(0, n);
  if (!story || pool.length < 2) return { warnings: [], tips: [] };
  const f = features(story), fs = pool.map(r => features(r.story)), warnings = [];
  const sameShape = [];   // khác cặp đối đầu nhưng cùng khuôn → gom một dòng
  for (let i = 0; i < pool.length; i++) {
    const s = similarity(f, fs[i]);
    if (s.score < 6) continue;
    if (s.why[0] === 'cùng cặp đối đầu') warnings.push(`Rất giống «${pool[i].title}»: ${s.why.join(', ')}. (Nếu đây chỉ là bản sửa của kịch bản đó thì bỏ qua.)`);
    else sameShape.push([pool[i].title, s.why]);
  }
  if (sameShape.length) warnings.push(`Cùng khuôn với ${sameShape.map(x => `«${x[0]}»`).join(', ')}: ${sameShape[0][1].join(', ')} — chỉ khác tên các phe.`);
  const sameBiome = fs.filter(x => x.biome === f.biome).length;
  if (sameBiome >= 2) warnings.push(`Bối cảnh ${BIOME_VI[f.biome]} đã dùng ở ${sameBiome}/${pool.length} kịch bản gần nhất.`);
  for (const d of f.dis) { const c = fs.filter(x => x.dis.has(d)).length; if (c >= 3) warnings.push(`Thảm họa "${DIS_VI[d]}" đã có trong ${c}/${pool.length} kịch bản gần nhất.`); }
  if (pool.length >= 3 && fs.every(x => x.n === f.n && x.divider === f.divider)) warnings.push(`${pool.length + 1} kịch bản liền nhau đều ${f.n} phe chia bằng ${DIV_VI[f.divider]}.`);
  const tips = [];
  if (warnings.length) {
    const usedB = new Set([f.biome, ...fs.map(x => x.biome)]), freeB = Object.keys(BIOME_VI).filter(b => !usedB.has(b));
    const usedD = new Set([...f.dis, ...fs.flatMap(x => [...x.dis])]), freeD = DISASTERS.filter(d => !usedD.has(d));
    if (freeB.length) tips.push('bối cảnh chưa dùng gần đây: ' + freeB.map(b => BIOME_VI[b]).join(', '));
    if (freeD.length) tips.push('thảm họa chưa dùng: ' + freeD.map(d => DIS_VI[d]).join(', '));
    tips.push(f.n === 2 ? 'thử 3–4 phe' : 'thử 2 phe đối đầu trực tiếp');
    tips.push('ranh giới ' + Object.keys(DIV_VI).filter(d => d !== f.divider).map(d => DIV_VI[d]).join(' / '));
  }
  return { warnings, tips };
}

// Một đoạn đưa vào prompt để AI tự chọn khác các video gần đây (rỗng khi chưa có gì).
export function recentHint(recent, n = 5) {
  const pool = recent.filter(r => r?.story && r.story.lang !== 'en').slice(0, n);
  if (!pool.length) return '';
  const fs = pool.map(r => features(r.story)), count = arr => { const m = new Map(); arr.forEach(x => m.set(x, (m.get(x) || 0) + 1)); return [...m].map(([k, v]) => v > 1 ? `${k} ×${v}` : k).join(', '); };
  const pairs = pool.map(r => Object.values(r.story.teams || {}).map(t => norm(t.label)).filter(Boolean).join(' vs ')).filter(Boolean);
  const dis = fs.flatMap(x => [...x.dis]);
  return `${pool.length} kịch bản gần nhất của kênh đã dùng — bối cảnh: ${count(fs.map(x => x.biome))}; ranh giới: ${count(fs.map(x => x.divider))}; số phe: ${count(fs.map(x => String(x.n)))}` +
    (dis.length ? `; thảm họa: ${count(dis)}` : '') + (pairs.length ? `; cặp đối đầu: ${pairs.join(' | ')}` : '') + '.';
}
