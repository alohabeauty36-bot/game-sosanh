// Bảng phân cảnh chuẩn sản xuất cho một kịch bản đã biên dịch:
// [Cảnh số / Thời lượng] | [Góc máy & Chuyển động Camera] | [Mô tả hình ảnh & Hành động 3D] | [Âm thanh / SFX / Lời thoại] | [Prompt tạo ảnh/video AI bằng tiếng Anh]
// Ưu tiên nội dung đạo diễn (Claude) viết trong trường "shot"; thiếu thì tự dựng từ dữ liệu kịch bản.

export const COLUMNS = ['Cảnh số / Thời lượng', 'Góc máy & Chuyển động Camera', 'Mô tả hình ảnh & Hành động 3D', 'Âm thanh / SFX / Lời thoại', 'Prompt tạo ảnh/video AI (tiếng Anh)'];

const CAM_VI = { static: 'Máy đứng yên', dollyIn: 'Dolly-in (đẩy máy vào)', dollyOut: 'Dolly-out (kéo máy ra)', pan: 'Pan ngang', orbit: 'Orbit (xoay quanh)', crane: 'Crane (cẩu máy lên)', lowAngle: 'Góc thấp (hất lên, nhân vật oai)', topDown: 'Góc thẳng từ trên xuống' };
const CAM_EN = { static: 'locked-off static shot', dollyIn: 'slow dolly-in', dollyOut: 'slow dolly-out reveal', pan: 'smooth lateral pan', orbit: 'orbiting camera', crane: 'crane-up reveal', lowAngle: 'heroic low-angle shot', topDown: "top-down bird's-eye shot" };
const FOCUS_VI = f => f === 'both' ? 'Toàn cảnh đảo' : f === 'mid' ? 'Trung cảnh giữa đảo (ranh giới)' : f.startsWith('hero') ? `Cận cảnh nhân vật chính phe ${f.slice(4)}` : `Trung cảnh phe ${f}`;
const ACT_EN = { idle: 'standing around', wave: 'waving', cheer: 'cheering and jumping', work: 'hammering and building', think: 'thinking hard, hand on chin', sit: 'sitting', eat: 'eating happily', tired: 'exhausted, slumped', panic: 'running around in panic', wander: 'wandering aimlessly', dance: 'dancing', point: 'pointing confidently', clap: 'clapping', study: 'studying books', sleep: 'sleeping', cry: 'crying with big tears', angry: 'stomping angrily' };
const FACE_EN = { happy: 'happy', cry: 'crying', shock: 'shocked wide-eyed', love: 'heart-eyed', angry: 'angry', sleep: 'sleepy', smug: 'smug' };
const EV_EN = { storm: 'a violent thunderstorm with rain', earthquake: 'an earthquake shaking the ground', flood: 'flood water rising', volcano: 'the volcano erupting with lava', blackout: 'a sudden blackout at night', bridgeCollapse: 'a wooden bridge collapsing into the river', bridgeBuild: 'a sturdy arch bridge being built', fireworks: 'fireworks in the sky', rocket: 'a rocket launching', merge: 'both sides walking to meet in the middle' };
const BIOME_EN = { island: 'a lush green tropical island split by a river', desert: 'a sunny desert island with dunes', snow: 'a snowy ice island', jungle: 'a dense jungle island', volcano: 'a volcanic island with lava rivers', mars: 'a red Mars landscape' };
const TOD_EN = { day: 'bright daylight', sunset: 'warm golden-hour sunset light', night: 'moonlit night with warm window lights', storm: 'dark stormy lighting with lightning' };
const STYLE_EN = 'cute chibi 3D animation, Pixar-like toon shading, soft rounded shapes, vibrant colors, vertical 9:16 composition';

function colorName(hex) {
  const n = parseInt(String(hex).slice(1), 16); if (!Number.isFinite(n)) return 'colorful';
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < .12) return l > .8 ? 'white' : l < .2 ? 'black' : 'gray';
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360;
  return h < 15 ? 'red' : h < 40 ? 'orange' : h < 65 ? 'yellow' : h < 160 ? 'green' : h < 190 ? 'teal' : h < 250 ? 'blue' : h < 290 ? 'purple' : h < 335 ? 'pink' : 'red';
}
const fmt = t => `${t.toFixed(1).replace('.', ',')}s`;
const voText = vo => (vo || []).map(l => `🎙 "${l[1] || l[0]}"`).join(' ');

function teamEn(S, k) {
  const t = S.teams[k]; const c = S.bible?.characters?.[k];
  return c ? `${t.label} team (${c})` : `${t.count} chibi characters of the ${t.label} team in ${colorName(t.color)} outfits${t.acc.length ? ' with ' + t.acc.join(' and ') : ''}`;
}
function autoPrompt(S, sc) {
  const sides = S.keys.map(k => { const x = sc.sides[k]; return `${teamEn(S, k)} ${ACT_EN[x.action] || x.action}${x.heroFace ? `, hero ${S.teams[k].hero || ''} looking ${FACE_EN[x.heroFace]}` : ''}`; }).join('; ');
  const ev = sc.events.map(e => EV_EN[e] || EV_EN[e.replace(/[A-D]+$/, '')] || '').filter(Boolean).join(', ');
  return [S.bible?.style || STYLE_EN, S.bible?.setting || BIOME_EN[S.biome], TOD_EN[sc.tod], sides, ev, CAM_EN[sc.shot?.cam] || 'cinematic camera', 'no text'].filter(Boolean).join(', ');
}
function autoVisual(S, sc) {
  const parts = S.keys.map(k => { const x = sc.sides[k]; const b = x.build.map(b => `${b.type}${b.n > 1 ? '×' + b.n : ''}`).join(', ');
    return `${S.teams[k].icon} ${S.teams[k].label}: ${x.action}${x.then ? ' → ' + x.then : ''}${x.heroFace ? ` (${S.teams[k].hero || 'nhân vật chính'} ${x.heroFace})` : ''}${b ? ` · xây ${b}` : ''}`; });
  if (sc.events.length) parts.push('⚡ Sự kiện: ' + sc.events.join(', '));
  return parts.join(' · ');
}

export function storyboard(scn) {
  const S = scn.story; const rows = []; let t = 0;
  const durs = scn.scenes.map(s => s.dur);
  const at = i => { const a = durs.slice(0, i).reduce((x, y) => x + y, 0); return `${fmt(a)}–${fmt(a + durs[i])}`; };
  // teaser
  const cl = S.scenes[S.climax ?? 0] || S.scenes[0];
  rows.push([`TEASER · ${at(0)}`, S.shots.teaser?.angle || 'Cận cảnh cao trào, zoom giật + tua ngược (⏪)',
    S.shots.teaser?.visual || `Chớp khoảnh khắc cao trào "${S.teaser.text}" rồi tua băng ngược về đầu — tạo câu hỏi ngay giây 0.`,
    [S.shots.teaser?.sfx || 'SFX tua băng, impact', voText(S.teaser.vo)].filter(Boolean).join(' · '),
    S.shots.teaser?.prompt || autoPrompt(S, cl) + ', dramatic freeze-frame, motion blur']);
  rows.push([`HOOK · ${at(1)}`, S.shots.hook?.angle || 'Toàn cảnh từ trên cao → crane xuống, nhân vật rơi từ trời',
    S.shots.hook?.visual || `Các phe rơi từ trời xuống đảo, chữ lớn "${S.keys.length === 2 && S.hook.top ? `${S.hook.top} VS ${S.hook.bottom}` : S.keys.map(k => S.teams[k].label).join(' VS ')}", câu hỏi "${[S.hook.q1, S.hook.q2].filter(Boolean).join(' ')}".`,
    [S.shots.hook?.sfx || 'Whoosh + slam khi chữ đập vào', voText(S.hook.vo)].filter(Boolean).join(' · '),
    S.shots.hook?.prompt || `${S.bible?.style || STYLE_EN}, ${S.bible?.setting || BIOME_EN[S.biome]}, ${S.keys.map(k => teamEn(S, k)).join(' versus ')} dropping from the sky onto the island, wide aerial shot, ${TOD_EN.day}, no text`]);
  S.scenes.forEach((sc, i) => {
    const sh = sc.shot || {};
    rows.push([`${i + 1}. ${sc.label || 'CẢNH ' + (i + 1)} · ${at(i + 2)}`,
      [sh.angle || sc.focus.map(FOCUS_VI).join(' → '), CAM_VI[sh.cam]].filter(Boolean).join(' · '),
      sh.visual || autoVisual(S, sc),
      [sh.sfx, voText(sc.vo), sc.bubbles.map(b => `💬 ${S.teams[b.team]?.label}: "${b.text}"`).join(' ')].filter(Boolean).join(' · '),
      sh.prompt || autoPrompt(S, sc)]);
  });
  const e = S.ending;
  rows.push([`KẾT · ${at(durs.length - 1)}`, S.shots.ending?.angle || 'Cận → kéo ra toàn cảnh, pháo hoa',
    S.shots.ending?.visual || `Kết quả + câu hỏi "${e.question}" · lựa chọn: ${e.options.filter(Boolean).join(' / ')} · câu chốt "${e.big}".`,
    [S.shots.ending?.sfx || 'Nhạc hoành tráng, pháo hoa', voText(e.vo)].filter(Boolean).join(' · '),
    S.shots.ending?.prompt || `${S.bible?.style || STYLE_EN}, ${S.keys.map(k => teamEn(S, k)).join(' and ')} celebrating together at sunset, fireworks, slow dolly-out, no text`]);
  return rows;
}

const cell = v => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
export function storyboardMarkdown(scn) {
  const S = scn.story; const rows = storyboard(scn);
  let md = `# Bảng phân cảnh — ${S.title}\n\n`;
  if (S.bible) md += `**Phong cách:** ${S.bible.style || '—'}\n\n**Bối cảnh:** ${S.bible.setting || '—'}\n\n**Nhân vật:**\n${S.keys.map(k => `- ${S.teams[k].icon} ${S.teams[k].label}${S.teams[k].hero ? ` (nhân vật chính: ${S.teams[k].hero})` : ''}: ${S.bible.characters?.[k] || ''}`).join('\n')}\n\n`;
  md += `| ${COLUMNS.join(' | ')} |\n|${COLUMNS.map(() => '---').join('|')}|\n` + rows.map(r => `| ${r.map(cell).join(' | ')} |`).join('\n') + '\n';
  if (S.notes?.length) md += `\n## Ghi chú đạo diễn — làm cảnh đắt giá hơn\n${S.notes.map(n => `- ${n}`).join('\n')}\n`;
  if (S.caption) md += `\n## Caption\n${S.caption} ${(S.hashtags || []).join(' ')}\n`;
  return md;
}
export function storyboardCSV(scn) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '﻿' + [COLUMNS, ...storyboard(scn)].map(r => r.map(q).join(',')).join('\r\n');
}
