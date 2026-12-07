// Màn hình "📝 Prompt mẫu": thêm / sửa / bật tắt / xoá / nhập từ file .txt / ghép thử các prompt mẫu viết câu chuyện từ 1 ý tưởng.
// Lưu: chạy bằng CHAY_GAME → .runtime/prompt-mau.json trên máy (GET/POST /api/templates — 🤖 agent đọc cùng file);
//      mở trang ngoài máy (trong Claude) → localStorage của trình duyệt.
// main.js gọi pickForIdea(idea) khi viết kịch bản, markTplUsed(id) khi đã dùng.
import { local } from './ai.js';
import { setBadge } from './tabs.js';
import { slotOf, fillTemplate, pickTemplate, activeTemplates, newTemplate } from './templates.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const KEY = 'gss.templates';
const DEF = { on: true, short: true, last: null, items: [] };
let srv = false, cfg = { ...DEF }, loaded = null, open = new Set(), lastPick = '';
const note = (m, kind = '') => { const n = $('tpl-note'); if (n) { n.textContent = m; n.dataset.kind = kind; } };
const readLocal = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { return { ...DEF }; } };
const writeLocal = c => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { note('❌ Trình duyệt không cho lưu (bộ nhớ đầy?) — thử prompt ngắn hơn.', 'err'); } };

async function load() {
  if (srv) {
    try {
      cfg = { ...DEF, ...(await local.call('templates')) };
      const old = readLocal();   // đã thêm prompt khi mở trang ngoài máy → chuyển lên máy một lần
      if (!cfg.items.length && old.items.length) { cfg = { ...DEF, ...(await post({ on: old.on, short: old.short, items: old.items })) }; }
    } catch (e) { note('❌ Không đọc được prompt mẫu trên máy: ' + (e?.message || e), 'err'); }
  } else cfg = readLocal();
  render(); return cfg;
}
const post = body => local.call('templates', { method: 'POST', body: JSON.stringify(body) });
async function save(patch, okMsg) {
  try {
    if (srv) cfg = { ...DEF, ...(await post(patch)) };
    else { cfg = { ...cfg, ...patch }; writeLocal(cfg); }
    if (okMsg) note(okMsg, 'ok');
  } catch (e) { note('❌ Không lưu được: ' + (e?.message || e), 'err'); }
  render();
}
const saveItems = (items, msg) => save({ items }, msg);

/** Chọn ngẫu nhiên 1 prompt mẫu đang bật và điền ý tưởng. → {t, prompt} | null (tắt / chưa có prompt). */
export async function pickForIdea(idea) {
  if (loaded) await loaded;
  if (srv) await load(); else cfg = readLocal();   // agent / tab khác có thể vừa đổi
  const t = pickTemplate(cfg); if (!t) return null;
  return { t, prompt: fillTemplate(t.text, idea, { short: cfg.short !== false }) };
}
export async function markTplUsed(id) {
  try {
    if (srv) cfg = { ...DEF, ...(await local.call('templates-use', { method: 'POST', body: JSON.stringify({ id }) })) };
    else { cfg.items.forEach(x => { if (x.id === id) { x.uses = (x.uses || 0) + 1; x.last_used = Date.now() / 1000; } }); cfg.last = id; writeLocal(cfg); }
  } catch (e) { }
  render();
}
export const tplActiveCount = () => activeTemplates(cfg).length;

function render() {
  if (!$('tpl-list')) return;
  const act = activeTemplates(cfg);
  setBadge('tpl', cfg.on && act.length ? String(act.length) : '', 'on');
  $('tpl-on').checked = cfg.on !== false; $('tpl-short').checked = cfg.short !== false;
  $('tpl-sum').textContent = !cfg.items.length ? 'Chưa có prompt mẫu nào — kịch bản đang viết bằng prompt có sẵn của xưởng phim. Thêm prompt mẫu ở dưới.'
    : cfg.on === false ? `Đang TẮT — ${cfg.items.length} prompt mẫu được giữ lại nhưng không dùng; kịch bản viết bằng prompt có sẵn của xưởng phim.`
    : !act.length ? 'Không prompt mẫu nào đang bật — tích "Dùng" ở ít nhất một prompt.'
    : `Đang dùng: mỗi kịch bản lấy ngẫu nhiên 1 trong ${act.length} prompt đang bật (không lặp lại prompt vừa dùng nếu còn prompt khác). Mỗi kịch bản thêm 1 lượt AI viết câu chuyện${srv ? ' — agent tự động cũng dùng' : ''}.`;
  const box = $('tpl-list'); box.textContent = '';
  if (!cfg.items.length) box.append(el('p', 'muted', 'Danh sách trống.'));
  cfg.items.forEach((it, i) => {
    const row = el('div', 'tpli'); row.dataset.on = it.on === false ? '0' : '1';
    const h = el('div', 'tpli-h');
    const on = el('input'); on.type = 'checkbox'; on.checked = it.on !== false; on.title = 'Dùng prompt này'; on.setAttribute('aria-label', 'Dùng prompt ' + it.name);
    on.onchange = () => saveItems(cfg.items.map(x => x.id === it.id ? { ...x, on: on.checked } : x), on.checked ? `✅ Bật «${it.name}».` : `Tắt «${it.name}».`);
    const lab = el('label', 'tog'); lab.append(on, el('span', null, 'Dùng'));
    const name = el('input'); name.type = 'text'; name.value = it.name; name.maxLength = 60; name.setAttribute('aria-label', 'Tên prompt mẫu');
    name.onchange = () => name.value.trim() && saveItems(cfg.items.map(x => x.id === it.id ? { ...x, name: name.value.trim() } : x), '💾 Đã đổi tên.');
    const btn = (t, f, title) => { const b = el('button', 'btn sm', t); b.type = 'button'; b.onclick = f; if (title) b.title = title; return b; };
    const isOpen = open.has(it.id);
    h.append(lab, name,
      btn(isOpen ? '▲ Thu gọn' : '✏️ Xem / sửa', () => { isOpen ? open.delete(it.id) : open.add(it.id); render(); }),
      btn('📋 Chép', () => copy(it.text, `prompt «${it.name}»`)),
      btn('🗑 Xoá', () => { if (confirm(`Xoá prompt mẫu «${it.name}»?`)) { open.delete(it.id); saveItems(cfg.items.filter(x => x.id !== it.id), `🗑 Đã xoá «${it.name}».`); } }));
    if (i > 0) h.append(btn('↑', () => { const a = [...cfg.items]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; saveItems(a); }, 'Đưa lên trên'));
    row.append(h);
    const slot = slotOf(it.text), words = String(it.text).split(/\s+/).filter(Boolean).length;
    row.append(el('p', 'agi-meta', [`${words.toLocaleString('vi-VN')} chữ`, slot ? `✅ điền ý tưởng vào «${slot.text.slice(0, 60)}»` : 'ℹ️ không thấy chỗ [Ý TƯỞNG] — ý tưởng sẽ thêm vào cuối prompt',
      `đã dùng ${it.uses || 0} lần`, cfg.last === it.id ? 'vừa dùng gần nhất' : ''].filter(Boolean).join(' · ')));
    if (isOpen) {
      const ta = el('textarea', 'tpltext'); ta.value = it.text; ta.setAttribute('aria-label', 'Nội dung prompt ' + it.name);
      const r = el('div', 'row');
      r.append(btn('💾 Lưu nội dung', () => { if (ta.value.trim().length < 40) { note('Prompt quá ngắn (cần ít nhất 40 ký tự).', 'err'); return; } open.delete(it.id); saveItems(cfg.items.map(x => x.id === it.id ? { ...x, text: ta.value } : x), `💾 Đã lưu «${it.name}».`); }));
      row.append(ta, r);
    }
    box.append(row);
  });
}

async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); note(`📋 Đã chép ${what} (${text.length.toLocaleString('vi-VN')} ký tự).`, 'ok'); }
  catch (e) { const o = $('tpl-out'); o.value = text; o.hidden = false; o.focus(); o.select(); note('Trình duyệt không cho chép tự động — nội dung đang được bôi đen ở ô dưới, bấm Ctrl+C.', ''); }
}
function add(name, text) {
  text = String(text || '').trim();
  if (text.length < 40) { note('Dán nội dung prompt mẫu (ít nhất 40 ký tự) vào ô trên trước đã.', 'err'); return false; }
  const t = newTemplate(name || `Prompt mẫu ${cfg.items.length + 1}`, text);
  return saveItems([...cfg.items, t], `➕ Đã thêm «${t.name}»${slotOf(text) ? ' — ý tưởng sẽ điền vào chỗ trống ở cuối prompt.' : ' — không thấy chỗ [Ý TƯỞNG], ý tưởng sẽ thêm vào cuối prompt.'}`).then(() => true);
}

export function setupTemplates({ localSrv = false } = {}) {
  srv = !!localSrv;
  $('tpl-on').onchange = () => save({ on: $('tpl-on').checked }, $('tpl-on').checked ? '✅ Bật dùng prompt mẫu.' : 'Đã tắt — kịch bản viết bằng prompt có sẵn của xưởng phim.');
  $('tpl-short').onchange = () => save({ short: $('tpl-short').checked }, '💾 Đã lưu.');
  $('tpl-add').onclick = async () => { if (await add($('tpl-name').value.trim(), $('tpl-text').value)) { $('tpl-name').value = ''; $('tpl-text').value = ''; } };
  $('tpl-file-l').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('tpl-file').click(); } };
  $('tpl-file').onchange = async () => {
    const files = [...$('tpl-file').files]; let items = [...cfg.items], n = 0;
    for (const f of files) {
      const text = (await f.text()).trim(); if (text.length < 40) continue;
      items.push(newTemplate(f.name.replace(/\.(txt|md)$/i, '').replace(/[-_]+/g, ' ').slice(0, 60) || 'Prompt mẫu', text)); n++;
    }
    $('tpl-file').value = '';
    if (n) await saveItems(items, `📥 Đã thêm ${n} prompt mẫu từ file.`); else note('File trống hoặc quá ngắn.', 'err');
  };
  $('tpl-try').onclick = () => {
    const idea = $('tpl-idea').value.trim() || 'Ý TƯỞNG THỬ: 1 người vs 100 người, 30 ngày sau ai hơn?';
    const t = pickTemplate({ ...cfg, last: lastPick || cfg.last }), o = $('tpl-out');
    if (!t) { $('tpl-pick').textContent = cfg.on === false ? 'Đang tắt dùng prompt mẫu.' : 'Chưa có prompt mẫu nào đang bật.'; o.hidden = true; $('tpl-copy').hidden = true; return; }
    lastPick = t.id; o.value = fillTemplate(t.text, idea, { short: cfg.short !== false }); o.hidden = false; $('tpl-copy').hidden = false;
    $('tpl-pick').textContent = `🎲 Lấy được: «${t.name}» (${activeTemplates(cfg).length} prompt đang bật). Cuối ô dưới là ý tưởng đã điền vào.`;
    o.scrollTop = o.scrollHeight;
  };
  $('tpl-copy').onclick = () => copy($('tpl-out').value, 'prompt đã ghép');
  loaded = load();
  return loaded;
}
