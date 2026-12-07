// Thẻ "🤖 Agent tự làm video" của trang xưởng phim (chỉ khi mở bằng CHAY_GAME — cần tools/gss.py + tools/agent.py).
// Máy chủ: GET /api/agent, POST /api/agent-settings | agent-key | agent-sync | agent-run | agent-make | agent-idea.
import { local } from './ai.js';
import { setBadge, setSubCount } from './tabs.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const errText = e => e?.message || e?.code || 'lỗi';
const post = (path, body = {}) => local.call(path, { method: 'POST', body: JSON.stringify(body) });
const when = s => new Date(s * 1000).toLocaleString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const usd = x => '$' + (+x || 0).toFixed((+x || 0) < 1 ? 3 : 2);

let view = null, timer = null, hooks = {};
const note = (m, kind = '') => { const n = $('ag-note'); n.textContent = m; n.dataset.kind = kind; };
const editing = () => document.activeElement?.closest?.('#ag-card') && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);

async function refresh() {
  clearTimeout(timer);
  try { view = await local.call('agent'); render(); } catch (e) { }
  timer = setTimeout(refresh, view?.state?.state === 'running' || (view?.cg_state?.state && view.cg_state.state !== 'idle') ? 3000 : 20000);
}
async function act(path, body, okMsg) {
  try { const r = await post(path, body); if (r && 'ideas' in r) { view = r; render(); } if (okMsg) note(okMsg, 'ok'); refresh(); return r; }
  catch (e) { note('❌ ' + errText(e), 'err'); }
}
// Gửi cho máy: tiêu đề kịch bản đã viết trên trang (chống trùng), nhân vật cố định, bài học kênh.
export async function syncAgent() { try { await post('agent-sync', hooks.sync?.() || {}); } catch (e) { } }

function render() {
  const v = view; if (!v) return;
  const running = v.state?.state === 'running';
  const loop = v.mode === 'loop';
  $('ag-card').dataset.on = v.enabled ? '1' : '0'; $('ag-card').dataset.mode = v.mode;
  $('ag-on-l').textContent = loop ? 'Bật agent — làm video liên tục' : 'Bật agent tự động mỗi ngày';
  setBadge('agent', running ? '⏳' : v.enabled ? (loop ? '♾️' : 'BẬT') : !v.ready ? '!' : '', running ? 'busy' : v.enabled ? 'on' : '');
  setSubCount('agent', 'ideas', v.ideas.filter(x => x.state === 'proposed').length);
  $('ag-key').textContent = v.has_key ? `🟢 Đã có API key ${v.key}` : v.needs_key ? '⚪ Chưa có API key Claude' : '⚪ Không cần API key (cả hai bước dùng ChatGPT)';
  $('ag-key-clear').hidden = !v.has_key;
  const usesCg = v.idea_brain === 'chatgpt' || v.script_brain === 'chatgpt';
  const B = x => x === 'chatgpt' ? 'ChatGPT' : 'Claude';
  $('ag-flow').textContent = `Mỗi video: ① ${B(v.idea_brain)} tìm ý tưởng${v.idea_brain === 'claude' && v.research ? ' (tra xu hướng trên mạng)' : ''}` +
    (v.tpl_on ? ` → ② ${B(v.script_brain)} viết câu chuyện theo 📝 prompt mẫu ngẫu nhiên (${v.tpl_n} prompt đang bật)` : v.script_brain === 'chatgpt' && v.brief ? ' → ② ChatGPT lập prompt kịch bản' : '') + ` → ③ ${B(v.script_brain)} viết kịch bản` + (v.review ? ` → ④ ${B(v.script_brain)} đạo diễn duyệt` : '') +
    ' → máy kiểm tra, xuất MP4, đưa vào hàng chờ TikTok.' + (v.idea_brain === 'claude' && v.script_brain === 'chatgpt' ? ' Claude chỉ được gọi ở bước tìm ý tưởng.' : '');
  $('ag-cg-box').classList.toggle('dim', !usesCg);
  const cg = v.cg || {}, cgs = v.cg_state || {}, cgBusy = cgs.state && cgs.state !== 'idle';
  $('ag-cg').textContent = cg.ok ? '✅ Đã đăng nhập ChatGPT' : cg.checked ? '⚠️ Chưa đăng nhập ChatGPT — ' + (cg.msg || '') : '❔ Chưa kiểm tra đăng nhập ChatGPT';
  $('ag-cg-state').hidden = !cgBusy; $('ag-cg-state').textContent = cgBusy ? '🤖 ChatGPT: ' + (cgs.msg || '…') : '';
  for (const b of ['ag-cg-login', 'ag-cg-check', 'cg-login', 'cg-check']) $(b).disabled = cgBusy;
  // ⚙️ Cài đặt → 💬 Tài khoản ChatGPT (cùng trạng thái)
  $('cg-acc').textContent = $('ag-cg').textContent;
  if (cgBusy) { $('cg-note').textContent = '⏳ ' + (cgs.msg || '…'); $('cg-note').dataset.kind = ''; }
  else if ($('cg-note').dataset.wait) { delete $('cg-note').dataset.wait; $('cg-note').textContent = cg.ok ? '✅ Xong — đã đăng nhập ChatGPT.' : '⚠️ ' + (cg.msg || 'Chưa đăng nhập.'); $('cg-note').dataset.kind = cg.ok ? 'ok' : 'err'; }
  $('ag-state').hidden = !running;
  renderDebug(v, running);
  $('ag-state').textContent = running ? `🤖 Agent đang làm việc (${Math.round((Date.now() / 1000 - v.state.started) / 60)} phút): ${v.state.msg || '…'}${v.state.chars ? ` — đã viết ${v.state.chars.toLocaleString('vi-VN')} ký tự` : ''}` : '';
  for (const b of ['ag-run', 'ag-propose']) $(b).disabled = running || !v.ready;
  $('ag-spent').textContent = `Tháng ${v.month.slice(5)}: đã tiêu ${usd(v.spent)} / giới hạn ${usd(v.budget)} · đã làm ${v.made_total} video · loại ${v.dups} ý tưởng trùng`;
  if (!editing()) {
    $('ag-on').checked = !!v.enabled; $('ag-mode').value = v.mode; $('ag-per').value = String(v.per_day); $('ag-at').value = v.run_at;
    $('ag-review').checked = !!v.review; $('ag-research').checked = !!v.research; $('ag-post').checked = !!v.auto_post;
    $('ag-budget').value = String(v.budget); $('ag-cg-show').checked = !!v.cg_show; $('ag-brief').checked = !!v.brief;
    for (const [id, k] of [['ag-ib', 'idea_brain'], ['ag-sb', 'script_brain']]) {
      const sel = $(id); if (!sel.options.length) for (const [b, label] of Object.entries(v.brains)) sel.append(new Option(label, b)); sel.value = v[k];
    }
    const m = $('ag-model'); if (!m.options.length) for (const [id, label] of Object.entries(v.models)) m.append(new Option(label, id)); m.value = v.model;
    const vs = $('ag-voice'); if (!vs.options.length) { vs.append(new Option(`Giọng mặc định (${v.default_voice})`, '')); for (const n of v.voices) vs.append(new Option(n, n)); } vs.value = v.voice || '';
    if (document.activeElement !== $('ag-dir')) $('ag-dir').value = v.direction || '';
    if (document.activeElement !== $('ag-avoid')) $('ag-avoid').value = v.avoid || '';
  }
  // lịch + cảnh báo
  const info = $('ag-plan'); info.textContent = '';
  const p = el('p', 'muted');
  const days = v.tt_per_day ? Math.ceil(v.tt_queue / v.tt_per_day) : 0;
  p.textContent = !v.ready ? 'Nhập API key Claude ở tab 🧠 Bộ não & tài khoản (hoặc chọn ChatGPT cho cả hai bước) để agent hoạt động.'
    : v.enabled && loop ? `Đang BẬT — ♾️ LIÊN TỤC: làm xong video này là làm video tiếp theo, không giới hạn số video (viết kịch bản video sau trong lúc video trước đang xuất). Giới hạn duy nhất: TikTok đăng ${v.tt_per_day} video/ngày (sửa ở 📤 Đăng TikTok). Hôm nay đã làm ${v.made_today} video · sổ còn ${v.pool} ý tưởng chờ${v.pool ? '' : ' (vòng tới sẽ tìm ý tưởng mới)'} · hàng chờ đăng ${v.tt_queue} video${days ? ` ≈ đủ đăng ${days} ngày` : ''}.`
    : !v.enabled && loop ? 'Đang TẮT — tích "Bật agent" để agent làm video liên tục, hoặc bấm "▶ Làm video ngay" để thử một lượt.'
    : v.enabled ? `Đang BẬT — mỗi ngày lúc ${v.run_at} agent tìm ${v.per_day} ý tưởng mới và làm ${v.per_day} video${v.last_auto ? ` (lần tự chạy gần nhất: ${v.last_auto.split('-').reverse().join('/')})` : ''}. Máy tắt lúc đó thì agent chạy bù khi bật phần mềm trong ngày.`
    : 'Đang TẮT — bấm "▶ Làm video ngay" để thử một lượt, hoặc bật để agent tự làm mỗi ngày.';
  info.append(p);
  if (v.list_pending) info.append(el('p', 'muted', `📋 Danh sách ý tưởng của bạn còn ${v.list_pending} ý tưởng — agent làm các ý tưởng này trước (màn hình 📋 Danh sách ý tưởng).`));
  const warn = t => { const w = el('p', 'note', t); w.dataset.kind = 'err'; info.append(w); };
  if (v.enabled && v.auto_post && !v.tt_enabled) warn('📤 Tự động đăng TikTok đang TẮT — video agent làm sẽ nằm chờ trong hàng đợi đăng. Bật ở màn hình 📤 Đăng TikTok.');
  if (v.enabled && loop && v.loop_wait > 0) warn(`⏸ Lỗi ${v.loop_fail?.n || 1} lần liền (${v.loop_fail?.msg || ''}) — agent nghỉ thêm ${Math.ceil(v.loop_wait / 60)} phút rồi tự làm tiếp. Bỏ tích rồi tích lại "Bật agent" để chạy lại ngay.`);
  if (v.enabled && loop && v.needs_key && v.spent >= v.budget) warn(`♾️ Chế độ liên tục đang dừng vì chạm giới hạn chi tiêu tháng (${usd(v.budget)}) — nâng giới hạn ở ⚙️ Tuỳ chọn để chạy tiếp.`);
  if (v.enabled && !loop && v.auto_post && v.tt_enabled && v.per_day > v.tt_per_day) warn(`Agent làm ${v.per_day} video/ngày nhưng TikTok chỉ đăng ${v.tt_per_day}/ngày — hàng chờ sẽ dồn lên (tới ${v.max_backlog} video chờ thì agent tạm nghỉ để đỡ tốn tiền).`);
  if (usesCg && v.cg?.checked && !v.cg.ok) warn('🔑 Chưa đăng nhập ChatGPT — bấm 🔑 Đăng nhập ChatGPT, nếu không agent sẽ không viết được kịch bản.');
  if (v.needs_key && v.spent >= v.budget) warn(`Đã chạm giới hạn chi tiêu tháng (${usd(v.budget)}) — agent dừng tới tháng sau, hoặc nâng giới hạn trong ⚙️ Tuỳ chọn.`);
  renderIdeas(); renderRuns();
}

const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let liveSrc = '';
function renderDebug(v, running) {
  $('ag-dbg').hidden = !running && !v.cg_shot;
  const q = v.quiet || 0, k = q < 60 ? 'g' : q < 300 ? 'y' : 'r', h = $('ag-health');
  h.hidden = !running; h.dataset.k = k;
  h.textContent = !running ? '' : (v.cg_busy ? '💬 Đang chờ ChatGPT · ' : v.agent_job ? `🎞 Đang xuất "${v.agent_job}" · ` : '')
    + (k === 'g' ? `🟢 có tiến độ ${q}s trước` : k === 'y' ? `🟠 im lặng ${mmss(q)}` : `🔴 im lặng ${mmss(q)} — có vẻ bị treo: xem màn hình ChatGPT rồi bấm ⏭ hoặc ⛔`);
  $('ag-take').hidden = !(running && v.cg_busy); $('ag-dump').hidden = !(running && v.cg_busy); $('ag-abort').hidden = !(running && (v.cg_busy || v.export_busy)); $('ag-stop').hidden = !running;
  const src = v.cg_live && (v.cg_busy || !v.cg_shot) ? `/.runtime/chatgpt-live.png?t=${v.cg_live}` : v.cg_shot || '';
  for (const id of ['ag-live-a', 'ag-live-a2']) { $(id).hidden = !src; if (src) $(id).href = src; }
  if (src && src !== liveSrc && (v.cg_busy || v.cg_shot)) { liveSrc = src; $('ag-live').src = src; }
  $('ag-live-a2').hidden = !src || !(v.cg_busy || v.debug);
}

function renderIdeas() {
  const box = $('ag-ideas'); box.textContent = '';
  if (!view.ideas.length) { box.append(el('p', 'muted', `Chưa có ý tưởng nào. Bấm "💡 Chỉ đề xuất ý tưởng" để xem agent nghĩ ra gì${view.idea_brain === 'claude' ? ' (tốn khoảng $0,05)' : ''}.`)); return; }
  const running = view.state?.state === 'running';
  for (const it of view.ideas.slice(0, 24)) {
    const row = el('div', 'agi'); row.dataset.state = it.state;
    const h = el('div', 'agi-h');
    h.append(el('span', 'agi-st', view.states[it.state] || it.state), el('b', null, it.title || it.idea.slice(0, 60)));
    if (it.score) h.append(el('span', 'agi-score', `🔥 ${it.score}/10`));
    if (it.genre) h.append(el('span', 'agi-g', it.genre));
    row.append(h, el('p', 'agi-idea', it.idea));
    const meta = [it.template && '📝 ' + it.template, it.why && '💬 ' + it.why, it.trend && '📈 ' + it.trend, it.dilemma && '❓ ' + it.dilemma, it.video && '🎞 ' + it.video, it.cost && 'chi phí ' + usd(it.cost), it.at && when(it.at)].filter(Boolean).join(' · ');
    if (meta) row.append(el('p', 'agi-meta', meta));
    if (it.error) { const e = el('p', 'note', '❌ ' + it.error); e.dataset.kind = 'err'; row.append(e); }
    const acts = el('div', 'row'); acts.style.marginTop = '4px';
    const btn = (t, f, dis) => { const b = el('button', 'btn sm', t); b.type = 'button'; b.onclick = f; b.disabled = !!dis; acts.append(b); };
    if (['proposed', 'error'].includes(it.state)) {
      btn('🎬 Làm video này', () => act('agent-make', { id: it.id }, `🤖 Agent đang viết kịch bản "${it.title || it.idea.slice(0, 40)}" rồi đưa vào hàng đợi xuất video.`), running || !view.ready);
      btn('✍️ Mở trong ô ý tưởng', () => { hooks.useIdea?.(it.idea); note('Đã chép ý tưởng vào ô "Ý tưởng" ở màn hình 🎬 Xưởng phim.', 'ok'); });
      btn('✖ Bỏ', () => act('agent-idea', { id: it.id, action: 'drop' }));
    }
    if (it.state === 'dropped') btn('↩ Lấy lại', () => act('agent-idea', { id: it.id, action: 'restore' }));
    if (acts.childElementCount) row.append(acts);
    box.append(row);
  }
}

function renderRuns() {
  const box = $('ag-runs'); box.textContent = '';
  if (!view.runs.length) { box.append(el('p', 'muted', 'Agent chưa chạy lượt nào.')); return; }
  for (const r of view.runs.slice(0, 8)) {
    const p = el('p', 'qitem');
    p.append(el('b', null, when(r.at)), document.createTextNode(` · ${r.reason}${r.propose ? ' · chỉ đề xuất' : ''} · ${r.msg} · ${usd(r.cost)}`));
    if (r.trends?.length) p.append(el('small', 'agi-meta', ' 📈 ' + r.trends.join(' · ')));
    box.append(p);
  }
}

export function setupAgent(h = {}) {
  hooks = h; $('ag-card').hidden = false;
  const set = (body, msg = '💾 Đã lưu.') => act('agent-settings', body, msg);
  $('ag-on').onchange = () => {
    const on = $('ag-on').checked;
    const loop = $('ag-mode').value === 'loop';
    set({ enabled: on }, on ? (loop ? '✅ Đã BẬT ♾️ chế độ liên tục — agent bắt đầu trong vòng 15 giây, làm xong video là làm tiếp.' : `✅ Đã BẬT. Mỗi ngày lúc ${$('ag-at').value} agent tự tìm ý tưởng và làm video.`) + ' Để phần mềm chạy (đóng tab được, không tắt máy).' : 'Đã TẮT agent tự động.');
  };
  $('ag-per').onchange = () => set({ per_day: +$('ag-per').value });
  $('ag-mode').onchange = () => {
    const loop = $('ag-mode').value === 'loop';
    if (loop && !confirm('♾️ Chế độ liên tục: agent làm xong video là làm video tiếp theo, không giới hạn số video — máy chạy liên tục (CPU/ổ đĩa), ChatGPT được dùng ~3 lượt cho mỗi video. Video dồn vào hàng chờ và TikTok chỉ đăng theo số video/ngày bạn đặt ở 📤 Đăng TikTok. Bật chế độ này?')) { $('ag-mode').value = 'daily'; return; }
    set({ mode: $('ag-mode').value }, loop ? '♾️ Đã chọn chế độ liên tục' + ($('ag-on').checked ? ' — agent làm video tiếp ngay khi rảnh.' : ' — tích "Bật agent" để bắt đầu.') : '📅 Đã chọn chế độ mỗi ngày.');
  };
  $('ag-at').onchange = () => $('ag-at').value && set({ run_at: $('ag-at').value }, `⏰ Agent sẽ chạy lúc ${$('ag-at').value} mỗi ngày.`);
  $('ag-model').onchange = () => set({ model: $('ag-model').value });
  $('ag-voice').onchange = () => set({ voice: $('ag-voice').value });
  for (const [id, k] of [['ag-review', 'review'], ['ag-research', 'research'], ['ag-post', 'auto_post'], ['ag-cg-show', 'cg_show'], ['ag-brief', 'brief']]) $(id).onchange = () => set({ [k]: $(id).checked });
  $('ag-ib').onchange = () => set({ idea_brain: $('ag-ib').value }, '💾 Đã đổi bộ não tìm ý tưởng.');
  $('ag-sb').onchange = () => set({ script_brain: $('ag-sb').value }, '💾 Đã đổi bộ não viết kịch bản.');
  const cgLogin = async () => {
    $('cg-note').textContent = '🔑 Đang mở cửa sổ Chrome trên máy — đăng nhập tài khoản ChatGPT trong đó. Xong cửa sổ tự đóng.'; $('cg-note').dataset.kind = ''; $('cg-note').dataset.wait = '1';
    await act('chatgpt-login', {}, '🔑 Một cửa sổ Chrome vừa mở trên máy — đăng nhập tài khoản ChatGPT Plus trong đó. Xong cửa sổ tự đóng.');
  };
  const cgCheck = async () => { $('cg-note').dataset.wait = '1'; await act('chatgpt-login', { check: true }, '↻ Đang kiểm tra đăng nhập ChatGPT…'); };
  $('ag-cg-login').onclick = $('cg-login').onclick = cgLogin;
  const dbgCall = async (path, body, ask) => { if (ask && !confirm(ask)) return; try { const r = await post(path, body); note(r.msg || 'Đã gửi lệnh.', 'ok'); refresh(); } catch (e) { note('❌ ' + errText(e), 'err'); } };
  $('ag-take').onclick = () => dbgCall('pipeline-step', { action: 'take' });
  $('ag-dump').onclick = () => dbgCall('pipeline-step', { action: 'dump' });
  $('ag-abort').onclick = () => dbgCall('pipeline-step', { action: 'abort' }, 'Huỷ bước đang chạy (ChatGPT / xuất video)? Kịch bản hoặc video đó sẽ báo lỗi, agent làm tiếp ý tưởng sau (nếu có).');
  $('ag-stop').onclick = () => dbgCall('agent-stop', {}, 'Dừng agent? Bước ChatGPT đang chạy sẽ bị huỷ, agent không viết thêm kịch bản nào trong lượt này.' + (view?.mode === 'loop' && view?.enabled ? ' Chế độ ♾️ liên tục cũng sẽ được TẮT.' : ''));
  $('ag-cg-check').onclick = $('cg-check').onclick = cgCheck;
  $('cg-set').hidden = false;
  $('ag-budget').onchange = () => set({ budget: +$('ag-budget').value || 0 });
  $('ag-dir').onchange = () => set({ direction: $('ag-dir').value }, '💾 Đã lưu định hướng nội dung.');
  $('ag-avoid').onchange = () => set({ avoid: $('ag-avoid').value }, '💾 Đã lưu.');
  $('ag-key-save').onclick = async () => {
    const key = $('ag-key-in').value.trim() || h.browserKey?.() || '';
    if (!key) { note('Dán API key Claude (sk-ant-…) vào ô, hoặc nhập key ở ⚙️ Cài đặt trước rồi bấm lại.', 'err'); return; }
    note('Đang kiểm tra key…'); $('ag-key-save').disabled = true;
    const r = await act('agent-key', { key }, '✅ Key dùng được — đã lưu trên máy này cho agent.');
    $('ag-key-save').disabled = false; if (r) $('ag-key-in').value = '';
  };
  $('ag-key-clear').onclick = () => { if (confirm('Xoá API key của agent khỏi máy này?')) act('agent-key', { clear: true }, 'Đã xoá key của agent.'); };
  $('ag-run').onclick = async () => {
    const n = +$('ag-per').value, v = view || {};
    const cost = (v.idea_brain === 'claude' ? 0.06 : 0) + (v.script_brain === 'claude' ? n * ($('ag-review').checked ? 0.25 : 0.13) : 0);
    if (!confirm(`Agent sẽ tìm ý tưởng mới rồi viết ${n} kịch bản${v.script_brain === 'chatgpt' ? ' bằng ChatGPT (máy tự mở Chrome)' : ''} và đưa vào hàng đợi xuất video${cost ? ` (tốn khoảng ${usd(cost)} tiền API)` : ' (không tốn tiền API)'}. Làm ngay?`)) return;
    await syncAgent(); act('agent-run', {}, '🤖 Agent bắt đầu — theo dõi tiến độ ngay trên thẻ này.');
  };
  $('ag-propose').onclick = async () => { await syncAgent(); act('agent-run', { propose: true }, '💡 Agent đang tìm ý tưởng (không làm video)…'); };
  syncAgent(); refresh();
}
