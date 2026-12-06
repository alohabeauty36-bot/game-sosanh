// Thẻ "📤 Tự động đăng TikTok" của trang xưởng phim (chỉ khi mở bằng CHAY_GAME — cần tools/gss.py).
// Máy chủ: GET /api/tiktok, POST /api/tiktok-settings | tiktok-add | tiktok-queue | tiktok-post | tiktok-login | tiktok-check.
import { local } from './ai.js';
import { showTab, showSub, setBadge, setSubCount } from './tabs.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const errText = e => e?.message || e?.code || 'lỗi';
const post = (path, body = {}) => local.call(path, { method: 'POST', body: JSON.stringify(body) });
const STATE = { posting: '📤 Đang đăng', login: '🔑 Đang chờ đăng nhập', check: '↻ Đang kiểm tra đăng nhập' };
const HIST = { done: '✅ Đã đăng', dry: '🧪 Chạy thử', check: '⚠️ Cần kiểm tra', error: '❌ Lỗi', login: '🔑 Chưa đăng nhập', manual: '✋ Đã đăng tay', unmark: '↩ Bỏ đánh dấu' };
const ago = s => new Date(s * 1000).toLocaleString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

let view = null, timer = null; const picked = new Set();   // video đang tích chọn trong hàng chờ
const note = (m, kind = '') => { const n = $('tt-note'); n.textContent = m; n.dataset.kind = kind; };

async function refresh() {
  clearTimeout(timer);
  try { view = await local.call('tiktok'); render(); } catch (e) { }
  timer = setTimeout(refresh, view?.state?.state && view.state.state !== 'idle' ? 2500 : 15000);
}
async function act(path, body, okMsg) {
  try { const r = await post(path, body); if (r?.view || r?.queue) { view = r.view || r; render(); } if (okMsg) note(okMsg, 'ok'); refresh(); return r; }
  catch (e) { note('❌ ' + errText(e), 'err'); }
}

function render() {
  const v = view; if (!v) return;
  // tài khoản + trạng thái
  const a = v.account || {};
  $('tt-acc').textContent = a.ok ? `✅ Đã đăng nhập TikTok${a.user ? ' @' + a.user : ''}` : a.checked ? '⚠️ Chưa đăng nhập TikTok (hoặc phiên đã hết hạn)' : '❔ Chưa kiểm tra đăng nhập';
  const s = v.state || {}, busy = s.state && s.state !== 'idle';
  $('tt-state').textContent = busy ? `${STATE[s.state] || s.state}${s.video ? ': ' + s.video : ''}${s.dry ? ' (chạy thử)' : ''} — ${s.msg || '…'}` : '';
  $('tt-state').hidden = !busy;
  for (const b of ['tt-login', 'tt-check']) $(b).disabled = busy;
  $('tt-on').checked = !!v.enabled; $('tt-per').value = String(v.per_day);
  $('tt-auto').checked = !!v.auto_add; $('tt-awake').checked = !!v.keep_awake; $('tt-show').checked = !!v.show;
  $('tt-boot').checked = !!v.autostart; $('tt-boot-row').hidden = !v.win; $('tt-jit').value = String(v.jitter);
  $('tt-card').dataset.on = v.enabled ? '1' : '0';
  setBadge('tiktok', busy ? '📤' : v.queue.length ? String(v.queue.length) : v.enabled ? 'BẬT' : '', busy ? 'busy' : v.enabled ? 'on' : '');
  setSubCount('tiktok', 'queue', v.queue.length);
  // lịch sắp tới
  const nx = $('tt-next'); nx.textContent = '';
  if (!v.enabled) nx.append(el('p', 'muted', `Đang TẮT — bật lên thì máy tự đăng theo lịch dưới (bây giờ: ${v.now}).`));
  else if (!v.next.length) nx.append(el('p', 'muted', 'Không có giờ đăng nào sắp tới.'));
  else {
    const ul = el('ul', 'ttnext');
    for (const n of v.next.slice(0, 5)) { const li = el('li'); li.append(el('b', null, n.label), document.createTextNode(n.video ? ' → ' + n.video : ' → (hàng chờ hết video)')); if (!n.video) li.dataset.empty = '1'; ul.append(li); }
    nx.append(ul);
    if (!v.queue.length) nx.append(el('p', 'note', '📭 Hàng chờ trống: thêm video bằng nút 📤 ở 🎞 Video đã xuất, hoặc bật "Tự thêm video mới xuất".'));
    if (!a.ok && a.checked) { const w = el('p', 'note', '🔑 Chưa đăng nhập TikTok — tới giờ máy sẽ không đăng được. Bấm 🔑 Đăng nhập TikTok.'); w.dataset.kind = 'err'; nx.append(w); }
  }
  renderSlots(); renderQueue(); renderHistory(); paintVideoButtons();
}

/** Đánh dấu "đã đăng tay": gỡ khỏi hàng chờ, video không tự vào hàng chờ lại. posted=false để bỏ đánh dấu. */
export async function markManual(videos, posted = true) {
  videos = [...new Set(videos)].filter(Boolean);
  if (!videos.length) { note('Chọn ít nhất một video.', 'err'); return; }
  if (posted && !confirm(`Đánh dấu ${videos.length === 1 ? `"${videos[0]}"` : videos.length + ' video'} là BẠN ĐÃ ĐĂNG TAY?\nVideo sẽ được gỡ khỏi hàng chờ tự động đăng và không bị tự thêm lại.`)) return;
  videos.forEach(v => picked.delete(v));
  await act('tiktok-manual', { videos, posted }, posted ? `✋ Đã gỡ ${videos.length} video khỏi hàng chờ (đánh dấu đã đăng tay).` : '↩ Đã bỏ đánh dấu — có thể thêm lại vào hàng chờ.');
}

function renderSlots() {
  const v = view, tb = $('tt-slots'); if (document.activeElement?.closest?.('#tt-slots')) return;   // đang sửa giờ thì không vẽ lại
  tb.textContent = '';
  for (let d = 0; d < 7; d++) {
    const tr = el('tr'); const th = el('th', null, v.days[d]); th.title = v.why[d] || ''; tr.append(th);
    for (let i = 0; i < 3; i++) {
      const td = el('td'); const inp = el('input'); inp.type = 'time'; inp.value = v.slots[d][i] || ''; inp.dataset.d = d; inp.dataset.i = i;
      inp.setAttribute('aria-label', `${v.days[d]} — giờ ưu tiên ${i + 1}`);
      if (i >= v.per_day) td.dataset.off = '1';
      inp.onchange = saveSlots; td.append(inp); tr.append(td);
    }
    const why = el('td', 'why', v.why[d] || ''); tr.append(why); tb.append(tr);
  }
}
function saveSlots() {
  const slots = {};
  for (let d = 0; d < 7; d++) slots[d] = [...document.querySelectorAll(`#tt-slots input[data-d="${d}"]`)].map(i => i.value).filter(Boolean);
  act('tiktok-settings', { slots }, '💾 Đã lưu lịch giờ vàng.');
}

function renderQueue() {
  const box = $('tt-queue'); if (document.activeElement?.closest?.('#tt-queue textarea')) return;
  box.textContent = '';
  const posting = view.state?.state === 'posting' ? view.state.video : null;
  for (const v of [...picked]) if (!view.queue.some(q => q.video === v)) picked.delete(v);
  if (!view.queue.length) { box.append(el('p', 'muted', 'Chưa có video nào chờ đăng.')); return; }
  // thanh chọn nhiều: gỡ các video bạn đã tự đăng
  const bar = el('div', 'row ttbulk'); bar.style.marginTop = '0';
  const all = el('label', 'tog'); const allCb = el('input'); allCb.type = 'checkbox'; allCb.checked = picked.size === view.queue.length;
  allCb.onchange = () => { view.queue.forEach(q => allCb.checked ? picked.add(q.video) : picked.delete(q.video)); renderQueue(); };
  all.append(allCb, document.createTextNode(' Chọn tất cả'));
  const bulk = el('button', 'btn sm', `✋ Gỡ ${picked.size || ''} video đã chọn — tôi đã đăng tay`.replace('  ', ' ')); bulk.type = 'button'; bulk.disabled = !picked.size;
  bulk.onclick = () => markManual([...picked]);
  bar.append(all, bulk); box.append(bar);
  view.queue.forEach((it, i) => {
    const row = el('div', 'ttq'); const head = el('div', 'ttq-h');
    const cb = el('input'); cb.type = 'checkbox'; cb.className = 'ttpick'; cb.checked = picked.has(it.video); cb.setAttribute('aria-label', 'Chọn ' + it.video);
    cb.onchange = () => { cb.checked ? picked.add(it.video) : picked.delete(it.video); renderQueue(); };
    head.append(cb, el('b', null, `${i + 1}. ${it.video}`));
    if (it.missing) head.append(el('span', 'warn', '⚠️ không còn file trong out/'));
    if (it.posted_before) head.append(el('span', 'warn', '⚠️ video này đã từng đăng'));
    if (it.tries) head.append(el('span', 'warn', `đã lỗi ${it.tries} lần`));
    if (posting === it.video) head.append(el('span', 'warn', '📤 đang đăng…'));
    const cap = el('textarea'); cap.value = it.caption; cap.rows = 3; cap.setAttribute('aria-label', 'Chú thích TikTok cho ' + it.video);
    cap.onchange = () => act('tiktok-queue', { id: it.id, action: 'caption', caption: cap.value }, '💾 Đã lưu chú thích.');
    const acts = el('div', 'row'); acts.style.marginTop = '6px';
    const btn = (t, f, title) => { const b = el('button', 'btn sm', t); b.type = 'button'; if (title) b.title = title; b.onclick = f; acts.append(b); return b; };
    btn('↑', () => act('tiktok-queue', { id: it.id, action: 'up' }), 'Lên một bậc').disabled = i === 0;
    btn('↓', () => act('tiktok-queue', { id: it.id, action: 'down' }), 'Xuống một bậc').disabled = i === view.queue.length - 1;
    btn('🚀 Đăng ngay', () => { if (confirm(`Đăng "${it.video}" lên TikTok ngay bây giờ (không chờ giờ vàng)?`)) act('tiktok-post', { id: it.id }, '📤 Bắt đầu đăng — theo dõi tiến độ ở trên.'); }).disabled = !!view.state?.state && view.state.state !== 'idle';
    btn('🧪 Chạy thử', () => act('tiktok-post', { id: it.id, dry: true }, '🧪 Chạy thử: Chrome mở ra, tải video + điền chú thích nhưng KHÔNG bấm Đăng.'), 'Mở Chrome, tải video và điền chú thích nhưng không bấm Đăng — để kiểm tra trước').disabled = !!view.state?.state && view.state.state !== 'idle';
    btn('✋ Đã đăng tay', () => markManual([it.video]), 'Bạn đã tự đăng video này lên TikTok → gỡ khỏi hàng chờ, không tự thêm lại').disabled = posting === it.video;
    btn('✖ Bỏ', () => act('tiktok-queue', { id: it.id, action: 'remove' }), 'Bỏ khỏi hàng chờ (không xoá file, chưa tính là đã đăng)');
    row.append(head, cap, acts); box.append(row);
  });
}

function renderHistory() {
  const box = $('tt-hist'); box.textContent = '';
  if (!view.history.length) { box.append(el('p', 'muted', 'Chưa đăng video nào.')); return; }
  for (const h of view.history.slice(0, 10)) {
    const p = el('p', 'qitem'); p.append(el('b', null, HIST[h.state] || h.state), document.createTextNode(` · ${ago(h.at)} · ${h.video}${h.slot ? ' (giờ vàng ' + h.slot.slice(11) + ')' : ''}${h.msg && h.state !== 'done' ? ' — ' + h.msg : ''} `));
    if (h.shot) { const a = el('a', null, '🖼 Ảnh chụp'); a.href = h.shot; a.target = '_blank'; a.rel = 'noopener'; p.append(a); }
    if (h.state === 'manual' && view.posted?.includes(h.video)) { const u = el('button', 'linkish', '↩ Nhầm, bỏ đánh dấu'); u.type = 'button'; u.onclick = () => markManual([h.video], false); p.append(u); }
    box.append(p);
  }
}

/** Nút cạnh mỗi video đã xuất: 📤 thêm vào hàng chờ · ✋ đánh dấu đã đăng tay (đổi theo trạng thái của video). */
export function tiktokButton(name) {
  const box = el('span', 'ttbtns'); box.dataset.ttvid = name; paintOne(box); return box;
}
function paintOne(box) {
  const name = box.dataset.ttvid, posted = !!view?.posted?.includes(name), queued = !!view?.queue?.some(q => q.video === name);
  box.textContent = '';
  if (posted) {
    box.append(el('span', 'ttchip', '✅ Đã đăng'));
    const u = el('button', 'linkish', '↩'); u.type = 'button'; u.title = 'Bỏ đánh dấu "đã đăng" (nhầm)'; u.setAttribute('aria-label', 'Bỏ đánh dấu đã đăng: ' + name);
    u.onclick = () => markManual([name], false); box.append(u); return;
  }
  if (queued) box.append(el('span', 'ttchip', '⏳ Chờ đăng'));
  else {
    const b = el('button', 'ttadd', '📤 TikTok'); b.type = 'button'; b.title = 'Thêm vào hàng chờ đăng TikTok theo giờ vàng';
    b.onclick = async () => { b.disabled = true; await act('tiktok-add', { video: name }, `📤 Đã thêm "${name}" vào hàng chờ đăng TikTok.`); b.disabled = false; showTab('tiktok'); showSub('tiktok', 'queue'); };
    box.append(b);
  }
  const m = el('button', 'ttadd ghost', '✋ Đã đăng tay'); m.type = 'button'; m.title = 'Bạn đã tự đăng video này → gỡ khỏi hàng chờ (nếu có) và không tự thêm vào nữa';
  m.onclick = () => markManual([name]); box.append(m);
}
function paintVideoButtons() { document.querySelectorAll('[data-ttvid]').forEach(paintOne); }

export function setupAutopost() {
  $('tt-card').hidden = false;
  const set = body => act('tiktok-settings', body, '💾 Đã lưu.');
  $('tt-on').onchange = () => {
    const on = $('tt-on').checked;
    act('tiktok-settings', { enabled: on }, on ? '✅ Đã BẬT tự động đăng. Để phần mềm chạy (có thể đóng tab) — tới giờ vàng máy tự đăng video đầu hàng chờ.' : 'Đã TẮT tự động đăng.');
  };
  $('tt-per').onchange = () => set({ per_day: +$('tt-per').value });
  $('tt-auto').onchange = () => set({ auto_add: $('tt-auto').checked });
  $('tt-awake').onchange = () => set({ keep_awake: $('tt-awake').checked });
  $('tt-show').onchange = () => set({ show: $('tt-show').checked });
  $('tt-boot').onchange = () => set({ autostart: $('tt-boot').checked });
  $('tt-jit').onchange = () => set({ jitter: +$('tt-jit').value });
  $('tt-reset').onclick = () => { if (confirm('Đưa lịch về giờ vàng đề xuất?')) act('tiktok-settings', { reset_slots: true }, '↺ Đã đưa về giờ vàng đề xuất.'); };
  $('tt-login').onclick = () => act('tiktok-login', {}, '🔑 Một cửa sổ Chrome vừa mở trên máy — đăng nhập TikTok trong đó (quét QR bằng app TikTok là nhanh nhất). Xong cửa sổ tự đóng.');
  $('tt-check').onclick = () => act('tiktok-check', {}, '↻ Đang kiểm tra…');
  refresh();
}
