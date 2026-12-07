// Màn hình "📋 Danh sách ý tưởng" (chỉ khi chạy bằng CHAY_GAME): chủ kênh dán ý tưởng, mỗi dòng 1 ý tưởng.
// 🤖 Agent làm các ý tưởng này TRƯỚC, theo thứ tự từ trên xuống; danh sách trống thì Claude tự tìm ý tưởng mới.
// Chống trùng: lúc thêm (so với mọi video đã làm + ý tưởng đang chờ), lúc agent chọn, và ngay trước khi viết kịch bản.
// Máy chủ: GET /api/agent (list, list_pending) · POST idea-list {text} · idea-move {id, step} · agent-idea {id, action} · agent-make {id}.
import { local } from './ai.js';
import { setBadge, onTab, currentTab } from './tabs.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const post = (path, body = {}) => local.call(path, { method: 'POST', body: JSON.stringify(body) });
const when = s => s ? new Date(s * 1000).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const ST = { queued_pending: '⏳ Sắp làm', writing: '✍️ Đang viết kịch bản', queued: '🎬 Đang làm video', done: '✅ Đã làm video', error: '❌ Lỗi', dropped: '✖ Đã bỏ', dup: '♻️ Trùng — không làm' };
let view = null, timer = null;
const note = (m, kind = '') => { const n = $('il-note'); n.textContent = m; n.dataset.kind = kind; };

async function refresh() {
  clearTimeout(timer);
  try { view = await local.call('agent'); render(); } catch (e) { }
  const busy = view?.state?.state === 'running' || (view?.list || []).some(x => ['queued_pending', 'writing', 'queued'].includes(x.state));
  timer = setTimeout(refresh, currentTab() === 'ilist' ? (busy ? 4000 : 15000) : 30000);
}
async function act(path, body, okMsg) {
  try { const r = await post(path, body); if (r && 'list' in r) { view = r; render(); } if (okMsg) note(okMsg, 'ok'); return r; }
  catch (e) { note('❌ ' + (e?.message || e), 'err'); }
}

function render() {
  const v = view; if (!v) return;
  const pend = v.list.filter(x => x.state === 'proposed'), rest = v.list.filter(x => x.state !== 'proposed');
  setBadge('ilist', pend.length ? String(pend.length) : '', 'on');
  const mode = v.mode === 'loop' ? '♾️ liên tục' : `📅 mỗi ngày ${v.per_day} video lúc ${v.run_at}`;
  $('il-sum').textContent = pend.length
    ? `Còn ${pend.length} ý tưởng chờ làm. Agent (${mode}${v.enabled ? '' : ' — đang TẮT'}) làm lần lượt từ trên xuống; hết danh sách thì ${v.idea_brain === 'chatgpt' ? 'ChatGPT' : 'Claude'} tự tìm ý tưởng mới.`
    : `Danh sách trống — agent (${mode}${v.enabled ? '' : ' — đang TẮT'}) sẽ nhờ ${v.idea_brain === 'chatgpt' ? 'ChatGPT' : 'Claude'} tìm ý tưởng mới. Dán ý tưởng của bạn vào ô trên để agent làm trước.`;
  const running = v.state?.state === 'running';
  // đang chờ
  const box = $('il-list'); box.textContent = '';
  if (!pend.length) box.append(el('p', 'muted', 'Chưa có ý tưởng nào đang chờ.'));
  pend.forEach((it, i) => {
    const row = el('div', 'agi ilrow');
    const h = el('div', 'agi-h'); h.append(el('span', 'ilnum', String(i + 1)), el('span', 'ilidea', it.idea)); row.append(h);
    const acts = el('div', 'row'); acts.style.marginTop = '4px';
    const btn = (t, f, dis, title) => { const b = el('button', 'btn sm', t); b.type = 'button'; b.onclick = f; b.disabled = !!dis; if (title) b.title = title; acts.append(b); };
    if (i > 0) { btn('⤒', () => act('idea-move', { id: it.id, step: 'top' }), false, 'Đưa lên đầu (làm tiếp theo)'); btn('↑', () => act('idea-move', { id: it.id, step: -1 })); }
    if (i < pend.length - 1) btn('↓', () => act('idea-move', { id: it.id, step: 1 }));
    btn('🎬 Làm ngay', () => act('agent-make', { id: it.id }, `🤖 Agent đang viết kịch bản «${it.idea.slice(0, 50)}» rồi đưa vào hàng đợi xuất video.`).then(refresh), running || !v.ready, running ? 'Agent đang chạy — đợi xong lượt hiện tại' : '');
    btn('🗑 Xoá', () => confirm('Xoá ý tưởng này khỏi danh sách?') && act('agent-idea', { id: it.id, action: 'delete' }, '🗑 Đã xoá.'));
    row.append(acts); box.append(row);
  });
  // đã làm / đang làm / bị loại
  const done = $('il-done'); done.textContent = '';
  if (!rest.length) done.append(el('p', 'muted', 'Chưa có.'));
  for (const it of rest.slice(0, 80)) {
    const row = el('div', 'agi'); row.dataset.state = it.state;
    const h = el('div', 'agi-h'); h.append(el('span', 'agi-st', ST[it.state] || it.state), el('span', 'ilidea', it.idea)); row.append(h);
    const meta = [it.dup_of && `trùng video đã làm «${it.dup_of}»`, it.title && `🎬 ${it.title}`, it.video && `🎞 ${it.video}`, it.template && `📝 ${it.template}`, it.error, when(it.made_at || it.at)].filter(Boolean).join(' · ');
    if (meta) row.append(el('p', 'agi-meta', meta));
    if (it.state === 'error' || it.state === 'dropped') { const r = el('div', 'row'); const b = el('button', 'btn sm', '↩ Đưa lại vào danh sách'); b.type = 'button'; b.onclick = () => act('agent-idea', { id: it.id, action: 'restore' }, '↩ Đã đưa lại vào danh sách.'); r.append(b); row.append(r); }
    if (it.state === 'dup') { const r = el('div', 'row'); const b = el('button', 'btn sm', '🗑 Xoá dòng này'); b.type = 'button'; b.onclick = () => act('agent-idea', { id: it.id, action: 'delete' }); r.append(b); row.append(r); }
    done.append(row);
  }
}

export function setupIdeaList() {
  $('il-add').onclick = async () => {
    const text = $('il-text').value;
    if (!text.trim()) { note('Dán ý tưởng vào ô trên — mỗi dòng một ý tưởng.', 'err'); return; }
    $('il-add').disabled = true;
    const r = await act('idea-list', { text });
    $('il-add').disabled = false;
    if (!r?.result) return;
    const { added, done_dups: dd, wait_dups: wd, short } = r.result;
    const parts = [`➕ Đã thêm ${added.length} ý tưởng.`];
    if (dd.length) parts.push(`♻️ Loại ${dd.length} ý tưởng trùng video đã làm: ${dd.slice(0, 5).map(x => `«${x.idea.slice(0, 40)}» (giống «${x.dup_of.slice(0, 40)}»)`).join('; ')}${dd.length > 5 ? '…' : ''}.`);
    if (wd.length) parts.push(`Bỏ ${wd.length} ý tưởng đã có sẵn trong danh sách.`);
    if (short) parts.push(`Bỏ ${short} dòng quá ngắn.`);
    note(parts.join(' '), added.length ? 'ok' : 'err');
    if (added.length || dd.length || wd.length) $('il-text').value = '';
  };
  onTab(t => { if (t === 'ilist') refresh(); });
  refresh();
}
