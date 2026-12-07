// Màn hình "🎓 Học trò" (chỉ khi chạy bằng CHAY_GAME): agent học viết kịch bản từ thầy ChatGPT; đủ giỏi thì tự viết bằng AI trên máy (Ollama).
// Máy chủ: GET hoctro · POST hoctro-settings · hoctro-pull {model} · hoctro-exam · GET hoctro-export.  Logic: tools/hoctro.py.
import { local } from './ai.js';
import { setBadge, onTab, currentTab } from './tabs.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const post = (path, body = {}) => local.call(path, { method: 'POST', body: JSON.stringify(body) });
const when = s => s ? new Date(s * 1000).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const KIND = { thi: '📝 Bài thi', kiemtra: '✅ Thầy chấm bài làm video' };
let v = null, timer = null, filled = false;
const note = (m, kind = '') => { const n = $('ht-note'); n.textContent = m; n.dataset.kind = kind; };

async function refresh() {
  clearTimeout(timer);
  try { v = await local.call('hoctro'); render(); } catch (e) { }
  const busy = v?.state?.state === 'running' || v?.pull?.done === false;
  timer = setTimeout(refresh, currentTab() === 'hoctro' ? (busy ? 2500 : 15000) : 60000);
}
async function set(patch, msg) { try { v = await post('hoctro-settings', patch); render(); if (msg) note(msg, 'ok'); } catch (e) { note('❌ ' + (e?.message || e), 'err'); } }

function render() {
  if (!v) return;
  const tot = v.level === 'tot', o = v.ollama || {};
  setBadge('hoctro', !v.on ? '' : tot ? '🎓' : String(v.lessons), tot ? 'on' : '');
  // trạng thái học
  $('ht-level').textContent = tot ? `🎓 ĐÃ TỐT NGHIỆP — học trò viết kịch bản bằng AI trên máy, thầy ChatGPT chấm: ≥ ${String(v.pass_score).replace('.', ',')} điểm mới làm video` : '📚 ĐANG HỌC VIỆC — thầy ChatGPT viết, học trò đọc bài và làm bài thi';
  $('ht-level').dataset.on = tot ? '1' : '0';
  const avg = v.avg == null ? '—' : v.avg.toFixed(1).replace('.', ',');
  const need = [];
  if (!tot) {
    if (v.lessons < v.min_lessons) need.push(`cần thêm ${v.min_lessons - v.lessons} bài của thầy`);
    if (v.n_exams < 5) need.push(`cần thêm ${5 - v.n_exams} bài thi`);
    if (v.avg != null && v.avg < v.pass_score) need.push(`điểm thi trung bình phải ≥ ${String(v.pass_score).replace('.', ',')}`);
  }
  $('ht-sum').textContent = `📒 Sổ bài thầy: ${v.lessons} kịch bản hoàn chỉnh · ${v.archive} lượt hỏi–đáp đã lưu. 📝 Điểm thi trung bình (${v.n_exams} bài gần nhất): ${avg}/10 — điểm duyệt ${String(v.pass_score).replace('.', ',')}. `
    + `✍️ Bài học trò được duyệt làm video: ${v.stats.student || 0} · thầy viết lại (bài học trò hỏng / chưa đủ điểm): ${v.stats.fallback || 0} · thầy viết: ${v.stats.teacher || 0}.`
    + (need.length ? ` Để tốt nghiệp: ${need.join(', ')}.` : '') + (v.forced ? ` (Đang ép: ${v.forced === 'tot' ? 'tốt nghiệp' : 'học việc'}.)` : '');
  const run = v.state?.state === 'running';
  $('ht-run').textContent = run ? `⏳ ${v.state.msg || 'Học trò đang viết…'}` : ''; $('ht-run').hidden = !run;
  // Ollama
  const s = $('ht-ollama'); s.textContent = '';
  if (!o.ok) {
    s.append(el('b', null, '⚠️ Chưa thấy Ollama trên máy. '), 'Tải và cài Ollama cho Windows ở ');
    const a = el('a', null, 'ollama.com/download'); a.href = 'https://ollama.com/download'; a.target = '_blank'; a.rel = 'noopener'; s.append(a, ', cài xong bấm "🔄 Kiểm tra lại". Ollama tự dùng card NVIDIA.');
  } else if (!o.has_model) s.append(el('b', null, `⚠️ Ollama đã chạy nhưng chưa có model ${v.model}. `), 'Bấm "⬇️ Tải model" (vài GB, tải một lần).');
  else s.append(el('b', null, `✅ Ollama đang chạy, model ${v.model} sẵn sàng.`), o.models.length > 1 ? ` (Có trên máy: ${o.models.join(', ')})` : '');
  const p = v.pull; $('ht-pull-st').textContent = p ? `${p.done ? '' : '⏳ '}${p.model}: ${p.msg} ${p.done ? '' : (p.pct || 0) + '%'}` : '';
  $('ht-pull').disabled = !o.ok || p?.done === false; $('ht-exam').disabled = run || !o.has_model;
  // cài đặt (điền một lần, không ghi đè khi đang sửa)
  if (!filled) {
    filled = true;
    $('ht-on').checked = !!v.on;
    const sel = $('ht-model'); sel.textContent = '';
    const all = { ...v.models }; if (!all[v.model]) all[v.model] = v.model;
    for (const [k, t] of Object.entries(all)) sel.append(new Option(t, k));
    sel.value = v.model;
    $('ht-pass').value = v.pass_score; $('ht-min').value = v.min_lessons; $('ht-examn').value = v.exam_every;
  }
  $('ht-force').value = v.forced || '';
  // lời dặn
  const adv = $('ht-advice'); adv.textContent = '';
  if (!v.advice.length) adv.append(el('li', 'muted', 'Chưa có — thầy ghi lời dặn sau mỗi bài thi.'));
  for (const a of [...v.advice].reverse().slice(0, 6)) adv.append(el('li', null, a));
  // bài thi
  const box = $('ht-exams'); box.textContent = '';
  if (!v.exams.length) box.append(el('p', 'muted', 'Chưa có bài thi nào. Học trò bắt đầu thi khi sổ có ≥ 3 bài của thầy (hoặc bấm "📝 Thi thử ngay").'));
  for (const x of v.exams) {
    const row = el('div', 'agi'); row.dataset.state = x.score >= v.pass_score ? 'done' : 'error';
    const h = el('div', 'agi-h'); h.append(el('span', 'agi-st', `${KIND[x.kind] || x.kind} · ${String(x.score).replace('.', ',')}/10`), el('span', 'ilidea', x.idea)); row.append(h);
    row.append(el('p', 'agi-meta', [x.manh && '👍 ' + x.manh, x.yeu && '👎 ' + x.yeu, x.dan && '💬 ' + x.dan, x.used === 'thay' && '→ không duyệt, thầy viết lại', x.used === 'hoc_tro' && '→ duyệt, làm video', when(x.at)].filter(Boolean).join(' · ')));
    box.append(row);
  }
}

export function setupHocTro() {
  $('ht-on').onchange = () => set({ on: $('ht-on').checked }, $('ht-on').checked ? '✅ Bật học trò.' : 'Đã tắt học trò — agent viết như trước (vẫn lưu bài thầy).');
  $('ht-model').onchange = () => set({ model: $('ht-model').value }, `💾 Học trò dùng ${$('ht-model').value}. Chưa có trên máy thì bấm ⬇️ Tải model.`);
  for (const [id, k] of [['ht-pass', 'pass_score'], ['ht-min', 'min_lessons'], ['ht-examn', 'exam_every']])
    $(id).onchange = () => set({ [k]: +$(id).value }, '💾 Đã lưu.');
  $('ht-force').onchange = () => set({ forced: $('ht-force').value || null }, $('ht-force').value === 'tot' ? '🎓 Ép tốt nghiệp: học trò viết ngay từ video sau.' : $('ht-force').value === 'hoc' ? '📚 Ép học việc: thầy viết.' : '🤖 Tự xét lên lớp theo điểm thi.');
  $('ht-recheck').onclick = () => { refresh(); note('🔄 Đã kiểm tra lại.', ''); };
  $('ht-pull').onclick = async () => { try { v = await post('hoctro-pull', { model: $('ht-model').value }); render(); note(`⬇️ Đang tải ${$('ht-model').value} — để máy chạy, có thể mất vài chục phút.`, 'ok'); refresh(); } catch (e) { note('❌ ' + (e?.message || e), 'err'); } };
  $('ht-exam').onclick = async () => { try { const r = await post('hoctro-exam'); v = r; render(); note(`📝 Học trò đang thi với ý tưởng «${r.idea}» — viết xong thầy ChatGPT sẽ chấm.`, 'ok'); refresh(); } catch (e) { note('❌ ' + (e?.message || e), 'err'); } };
  $('ht-export').onclick = async () => {
    try {
      const r = await local.call('hoctro-export'); if (!r.jsonl.trim()) { note('Chưa có bài nào để xuất.', 'err'); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.jsonl], { type: 'application/jsonl' })); a.download = 'bai-thay-chatgpt.jsonl'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      note('📦 Đã tải file dữ liệu học (mỗi dòng: ý tưởng → kịch bản của thầy).', 'ok');
    } catch (e) { note('❌ ' + (e?.message || e), 'err'); }
  };
  onTab(t => { if (t === 'hoctro') refresh(); });
  refresh();
}
