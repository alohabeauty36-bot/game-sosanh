// Màn hình "🧪 Chạy thử trọn quy trình": 1 nút chạy từ ý tưởng tới TikTok + các bước + nhật ký trực tiếp.
// Máy chủ: GET /api/pipeline, POST /api/pipeline {idea?, voice, post} | pipeline-stop; nhật ký: GET /api/log?since=…
import { local } from './ai.js';
import { setBadge, onTab, currentTab } from './tabs.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const errText = e => e?.message || e?.code || 'lỗi';
const post = (path, body = {}) => local.call(path, { method: 'POST', body: JSON.stringify(body) });
const ICON = { wait: '○', run: '⏳', ok: '✅', warn: '⚠️', error: '❌', skip: '⏭', cancel: '–' };
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let view = null, timer = null, logSeq = null, logBoot = null, logTimer = null, lines = [];
const note = (m, kind = '') => { const n = $('pl-note'); n.textContent = m; n.dataset.kind = kind; };

async function refresh() {
  clearTimeout(timer);
  try { view = await local.call('pipeline'); render(); } catch (e) { }
  timer = setTimeout(refresh, view?.state === 'running' ? 1500 : 6000);
}

function render() {
  const v = view, running = v.state === 'running';
  $('pl-go').disabled = running; $('pl-stop').hidden = !running;
  for (const id of ['pl-idea', 'pl-voice', 'pl-post']) $(id).disabled = running;
  if (document.activeElement !== $('pl-debug')) $('pl-debug').checked = !!v.debug;
  document.querySelectorAll('[name=pl-src]').forEach(r => r.disabled = running);
  setBadge('pipeline', running ? '⏳' : v.state === 'error' ? '!' : v.state === 'done' ? '✓' : '', running ? 'busy' : v.state === 'done' ? 'on' : '');
  // tổng kết
  const sum = $('pl-sum'); sum.textContent = '';
  if (v.state && v.state !== 'idle' && v.started) {
    const secs = (v.ended || v.now) - v.started;
    sum.append(el('b', null, running ? `⏳ Đang chạy… ${mmss(secs)}` : v.state === 'done' ? `✅ Xong trọn quy trình sau ${mmss(secs)}` : `❌ Dừng sau ${mmss(secs)}`));
    if (v.title) sum.append(document.createTextNode(' · ' + v.title));
    if (v.error) { const e = el('p', 'note', '❌ ' + v.error); e.dataset.kind = 'err'; sum.append(e); }
    const links = el('div', 'row');
    if (v.video) { const a = el('a', 'btn sm linkbtn', '▶ Xem video'); a.href = '/out/' + encodeURIComponent(v.video); a.target = '_blank'; a.rel = 'noopener'; links.append(a); }
    if (v.shot) { const a = el('a', 'btn sm linkbtn', '🖼 Ảnh chụp TikTok'); a.href = v.shot; a.target = '_blank'; a.rel = 'noopener'; links.append(a); }
    if (links.childElementCount) sum.append(links);
  } else sum.append(el('p', 'muted', 'Chưa chạy lần nào. Chọn tuỳ chọn rồi bấm ▶ Chạy từ đầu đến cuối.'));
  // các bước
  const ol = $('pl-steps'); ol.textContent = '';
  for (const s of v.stages || []) {
    const li = el('li', 'plstep'); li.dataset.state = s.state;
    const t = s.state === 'run' && s.t0 ? mmss(v.now - s.t0) : s.secs != null ? mmss(s.secs) : '';
    const h = el('div', 'plh'); h.append(el('span', 'pli', ICON[s.state] || '○'), el('b', null, s.label), el('span', 'plt', t));
    li.append(h); if (s.msg) li.append(el('p', 'plm', s.msg));
    if (s.state === 'run' && running) li.append(...stuckTools(s, v));
    ol.append(li);
  }
  renderLive(v);
  if (!(v.stages || []).length) for (const [i, l] of ['💡 Tìm ý tưởng', '📝 Lập prompt kịch bản', '✍️ Viết kịch bản', '🎬 Đạo diễn duyệt', '🎞 Dựng game & xuất video', '📤 Đăng TikTok'].entries()) {
    const li = el('li', 'plstep'); li.dataset.state = 'wait'; const h = el('div', 'plh'); h.append(el('span', 'pli', String(i + 1)), el('b', null, l)); li.append(h); ol.append(li);
  }
  if (running && $('pl-scope').value === 'run' && logSeq == null) startLog();
}

// ---------------------------------------------------------------- gỡ rối bước đang chạy
const GPT_STEPS = ['brief', 'write', 'review'];
function stuckTools(s, v) {
  const q = v.quiet || 0, out = [];
  const k = q < 60 ? 'g' : q < 300 ? 'y' : 'r';
  const hl = el('p', 'plhealth', k === 'g' ? `🟢 Đang chạy — có tiến độ ${q}s trước` : k === 'y' ? `🟠 Im lặng ${mmss(q)} — có thể đang chờ lâu (ChatGPT viết dài, quay video…)` : `🔴 Im lặng ${mmss(q)} — có vẻ bị treo. Xem 🖥 Màn hình ChatGPT / nhật ký rồi bấm nút dưới.`);
  hl.dataset.k = k; out.push(hl);
  const acts = el('div', 'placts');
  const btn = (t, f, title) => { const b = el('button', 'btn sm', t); b.type = 'button'; if (title) b.title = title; b.onclick = f; acts.append(b); };
  const call = async (action, ask) => { if (ask && !confirm(ask)) return; try { const r = await post('pipeline-step', { action }); note(r.msg || 'Đã gửi lệnh.', 'ok'); setTimeout(refresh, 800); } catch (e) { note('❌ ' + errText(e), 'err'); } };
  if (GPT_STEPS.includes(s.key) && v.cg_busy) btn('⏭ Lấy câu trả lời hiện có', () => call('take'), 'ChatGPT đã viết xong mà máy vẫn chờ? Bấm để lấy luôn phần đã viết');
  if (GPT_STEPS.includes(s.key) && v.cg_busy) btn('📄 Lưu HTML trang ChatGPT', () => call('dump'), 'Lưu ảnh + HTML trang ChatGPT đang mở vào .runtime/chatgpt-loi/ — gửi file .html cho Claude để chỉnh phần nhận biết');
  if ((GPT_STEPS.includes(s.key) && v.cg_busy) || (s.key === 'export' && v.export_busy) || (s.key === 'post' && v.tt_busy))
    btn('⛔ Huỷ bước này', () => call('abort', `Huỷ bước "${s.label}"? ${s.key === 'brief' || s.key === 'review' ? 'Quy trình vẫn chạy tiếp (bước này không bắt buộc).' : 'Lượt chạy thử sẽ dừng ở bước này.'}`));
  if (acts.childElementCount) out.push(acts);
  return out;
}
let liveT = 0;
function renderLive(v) {
  const show = !!v.cg_live && (v.cg_busy || v.debug || v.cg_shot || (v.stages || []).some(s => GPT_STEPS.includes(s.key) && s.state === 'error'));
  $('pl-live-card').hidden = !show; if (!show) return;
  const src = v.cg_busy || !v.cg_shot ? `/.runtime/chatgpt-live.png?t=${v.cg_live}` : v.cg_shot;
  if (src !== liveT) { liveT = src; $('pl-live').src = src; $('pl-live-a').href = src; }
  $('pl-live-t').textContent = v.cg_busy ? `trực tiếp · chụp ${Math.max(0, Math.round(v.now - v.cg_live))}s trước` : v.cg_shot ? '📸 ảnh lúc lỗi' : `ảnh cuối · ${new Date(v.cg_live * 1000).toLocaleTimeString('vi-VN')}`;
}

// ---------------------------------------------------------------- nhật ký trực tiếp
function classify(t) { return /❌|lỗi|error|Traceback|Exception/i.test(t) ? 'e' : /⚠️|cảnh báo|warn/i.test(t) ? 'w' : /✅|xong/i.test(t) ? 'o' : /^\d\d:\d\d:\d\d 🧪|═══/.test(t) ? 'p' : ''; }
function paint(append) {
  const pre = $('pl-log'), only = $('pl-errs').checked, q = $('pl-find').value.trim().toLowerCase();
  const show = lines.filter(t => (!only || /e|w/.test(classify(t))) && (!q || t.toLowerCase().includes(q)));
  const atEnd = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
  if (!append) pre.textContent = '';
  const frag = document.createDocumentFragment();
  for (const t of append ? append.filter(t => (!only || /e|w/.test(classify(t))) && (!q || t.toLowerCase().includes(q))) : show) { const d = el('div', null, t); const c = classify(t); if (c) d.dataset.k = c; frag.append(d); }
  pre.append(frag);
  while (pre.childElementCount > 4000) pre.firstChild.remove();
  if ($('pl-follow').checked && (atEnd || !append)) pre.scrollTop = pre.scrollHeight;
  $('pl-count').textContent = `${lines.length.toLocaleString('vi-VN')} dòng`;
}
async function pollLog() {
  clearTimeout(logTimer);
  try {
    const fromRun = $('pl-scope').value === 'run' && view?.log_from != null;
    const url = logSeq != null ? `log?n=3000&since=${logSeq}` : fromRun ? `log?n=3000&since=${view.log_from}` : 'log?n=800';
    const r = await local.call(url);
    if (logBoot && r.boot !== logBoot) { lines = []; logSeq = null; $('pl-log').textContent = ''; }   // phần mềm vừa khởi động lại
    logBoot = r.boot; logSeq = r.seq;
    if (r.lines.length) { lines.push(...r.lines); if (lines.length > 6000) lines.splice(0, lines.length - 6000); paint(r.lines); }
    else if (!lines.length) $('pl-count').textContent = '0 dòng';
  } catch (e) { }
  logTimer = setTimeout(pollLog, currentTab() === 'pipeline' ? (view?.state === 'running' ? 1000 : 2500) : 8000);
}
function startLog() { lines = []; logSeq = null; $('pl-log').textContent = ''; pollLog(); }

export function setupPipeline() {
  const src = () => document.querySelector('[name=pl-src]:checked')?.value;
  document.querySelectorAll('[name=pl-src]').forEach(r => r.onchange = () => { $('pl-idea-box').hidden = src() !== 'mine'; });
  $('pl-go').onclick = async () => {
    const idea = src() === 'mine' ? $('pl-idea').value.trim() : '';
    if (src() === 'mine' && idea.length < 8) { note('Nhập ý tưởng (ít nhất vài chữ) hoặc chọn "Agent tự tìm".', 'err'); return; }
    const mode = $('pl-post').value;
    const what = { real: 'ĐĂNG THẬT lên TikTok ngay khi xuất xong (không chờ giờ vàng)', dry: 'mở TikTok Studio, tải video + điền chú thích nhưng KHÔNG bấm Đăng', none: 'dừng sau khi xuất video (không đăng)' }[mode];
    if (!confirm(`Chạy thử trọn quy trình cho 1 video:\n• ${idea ? 'Dùng ý tưởng bạn nhập' : 'Agent tự tìm ý tưởng'}\n• ChatGPT lập prompt, viết & duyệt kịch bản (máy tự mở Chrome)\n• Dựng game & xuất MP4 (${$('pl-voice').value === 'tam' ? 'giọng tạm — nhanh' : 'giọng VieNeu'})\n• Cuối cùng: ${what}.\n\nBắt đầu?`)) return;
    try {
      await post('pipeline', { idea, voice: $('pl-voice').value, post: mode });
      note('🧪 Bắt đầu — theo dõi từng bước và nhật ký bên cạnh.', 'ok');
      $('pl-scope').value = 'run'; logSeq = null; lines = []; $('pl-log').textContent = '';
      setTimeout(() => { refresh().then(() => startLog()); }, 400);
    } catch (e) { note('❌ ' + errText(e), 'err'); }
  };
  $('pl-stop').onclick = async () => { if (!confirm('Dừng lượt chạy thử? Bước đang chạy (vd ChatGPT đang viết, đang quay video) sẽ làm nốt rồi mới dừng.')) return; try { await post('pipeline-stop'); note('⏹ Sẽ dừng sau bước đang chạy.', ''); } catch (e) { note('❌ ' + errText(e), 'err'); } };
  $('pl-scope').onchange = startLog;
  $('pl-debug').onchange = async () => { try { await post('agent-settings', { debug: $('pl-debug').checked }); note($('pl-debug').checked ? '🐞 Bật gỡ rối: lần gọi ChatGPT tới sẽ hiện cửa sổ, ghi nhật ký chi tiết và chụp màn hình liên tục.' : 'Đã tắt chế độ gỡ rối.', 'ok'); refresh(); } catch (e) { note('❌ ' + errText(e), 'err'); } };
  $('pl-errs').onchange = () => paint(); $('pl-find').oninput = () => paint();
  $('pl-copy').onclick = async () => { try { await navigator.clipboard.writeText(lines.join('\n')); note('📋 Đã chép nhật ký — dán vào chat để Claude xem lỗi.', 'ok'); } catch (e) { note('Không chép được.', 'err'); } };
  $('pl-dl').onclick = () => { const a = el('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' })); a.download = `nhat-ky-chay-thu-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('pl-clear').onclick = () => { lines = []; $('pl-log').textContent = ''; $('pl-count').textContent = '0 dòng'; };
  onTab(t => { if (t === 'pipeline') { refresh(); pollLog(); } });
  refresh().then(() => startLog());
}
