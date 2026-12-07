import { Engine } from './engine.js';
import toanLy from './scenarios/toan-ly.js';
import gioiKho from './scenarios/gioi-kho.js';
import { compileStory, padScenario, cut } from './story.js';
import { EXAMPLE, buildRequest, simSetupRequest, commentsRequest, lessonsRequest, translateRequest, directorReviewRequest, externalRequest, externalReviewRequest, externalSimSetupRequest, RELAY_TAIL } from './prompt.js';
import { storyboard, storyboardMarkdown, storyboardCSV, COLUMNS } from './storyboard.js';
import { renderSoundtrack } from './audio.js';
import { simulate, pct100 } from './simulate.js';
import { varietyReport, recentHint } from './variety.js';
import { newMap, mapStyle, mapLabel, storySeed, landsFor, LANDS } from './mapgen.js';
import { setupAutopost, tiktokButton, markManual } from './autopost.js';
import { setupAgent, syncAgent } from './agentui.js';
import { setupTabs, showTab, showSub, revealLocal, setBadge, setSubCount } from './tabs.js';
import { setupPipeline } from './pipelineui.js';
import { setupTemplates, pickForIdea, markTplUsed } from './tplui.js';
import { setupIdeaList } from './listui.js';
import { setupHocTro } from './hoctroui.js';
import { ideaWithStory, cleanStory } from './templates.js';
import { MODELS, DEFAULT_MODEL, prefs, apiKey, maskKey, apiSampler, testKey, browserVoices, onVoicesChanged, browserTTS, claudeTTS, CLAUDE_VOICES, claudeStore, localStore, browserDownloads, local, parsePastedJson, ApiError } from './ai.js';
import vieneuVoices from '../vieneu/giong.json';
import nuiLua from '../stories/nui-lua-4phe.json';
import gioiKhoSim from '../stories/gioi-kho-sim.json';

const qs = new URLSearchParams(location.search);
const capture = qs.has('capture');
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// ---------------- capture mode (used to film MP4 videos) ----------------
async function bootCapture() {
  const id = qs.get('s') || 'toan-ly';
  let scn;
  if (id === 'toan-ly') scn = padScenario(toanLy); else if (id === 'gioi-kho') scn = padScenario(gioiKho); else if (id === 'example') scn = compileStory(EXAMPLE);
  else scn = compileStory(await (await fetch(`stories/${id}.json`)).json());
  try { const r = await fetch(`timing/${id}.json`); if (r.ok) applyTiming(scn, await r.json()); } catch (e) { }
  await fonts();
  const eng = new Engine(document.createElement('canvas'), $('view'), scn);
  window.engine = eng;
  window.renderFrame = (t, q = .92) => { eng.renderFrame(t); return $('view').toDataURL('image/jpeg', q); };
  window.sfx = () => eng.sfxEvents();
  window.lines = () => scn.scenes.map(s => ({ dur: s.dur, delay: s.voTiming?.chunks?.[0]?.t0, lines: (s.voTiming?.chunks || []).map(c => [c.say, c.text]) }));
  window.duration = eng.duration; window.ready = true;
}
function applyTiming(scn, tm) { scn.scenes.forEach((s, i) => { if (tm.scenes[i]) s.voTiming = tm.scenes[i]; }); }
function fonts() { return Promise.race([Promise.all(['800 60px "Baloo 2"', '700 60px "Baloo 2"'].map(f => document.fonts.load(f, 'Ngày Thiên tài ộ ữ ẩ'))), new Promise(r => setTimeout(r, 4000))]); }

// ---------------- studio mode ----------------
const BUILTIN = [
  { id: 'gioi-kho-sim', title: '10 Giỏi vs 100 Khờ — mô phỏng 1.000 lần (mẫu GĐ 3)', story: gioiKhoSim, audio: 'audio/gioi-kho-sim.mp3', timing: 'timing/gioi-kho-sim.json', builtin: true },
  { id: 'nui-lua-4phe', title: '4 nghề trên đảo núi lửa (mẫu GĐ 2)', story: nuiLua, audio: 'audio/nui-lua-4phe.mp3', timing: 'timing/nui-lua-4phe.json', builtin: true },
  { id: 'toan-ly-v2', title: 'Toán vs Lý — bản 2 (mẫu GĐ 1)', story: EXAMPLE, audio: 'audio/toan-ly-v2.mp3', timing: 'timing/toan-ly-v2.json', builtin: true },
  { id: 'toan-ly', title: 'Toán vs Lý — bản 1', make: () => padScenario(toanLy), audio: 'audio/toan-ly.mp3', timing: 'timing/toan-ly.json', builtin: true },
  { id: 'gioi-kho', title: '10 Giỏi vs 100 Khờ — bản 1', make: () => padScenario(gioiKho), audio: 'audio/gioi-kho.mp3', timing: 'timing/gioi-kho.json', builtin: true },
];
let store = localStore(), saved = [], lessons = [], metrics = [];
let claudeSample = null, inClaude = false, claudeInit = null, localSrv = null, downloads = browserDownloads();

let eng = null, cur = null, actx = null, buffer = null, src = null, startAt = 0, t = 0, playing = false, tts = null, voiceOn = true, lastScene = -1, rec = null, recDest = null, variant = 0;
let pendingCredit = '';

function status(msg, kind = '') { const e = $('status'); e.textContent = msg; e.dataset.kind = kind; }
function ctx() { if (!actx) actx = new AudioContext(); return actx; }
const storyOf = e => e.story ? withVariant(e.story, e === cur ? variant : 0) : null;
function withVariant(story, v) {
  if (!v || !story.variants || !story.variants[v - 1]) return story;
  const o = story.variants[v - 1]; const s2 = { ...story };
  for (const k of ['teaser', 'hook']) if (o[k]) s2[k] = { ...story[k], ...o[k] };
  if (o.climax != null) s2.climax = o.climax; return s2;
}

async function load(entry, keepVariant = false) {
  stop(); if (!keepVariant) variant = 0;
  cur = entry; status('Đang dựng thế giới…');
  const scn = entry.story ? compileStory(storyOf(entry)) : entry.make();
  if (entry.timing && !variant) try { const r = await fetch(entry.timing); if (r.ok) applyTiming(scn, await r.json()); } catch (e) { }
  if (eng) eng.dispose();
  eng = new Engine(document.createElement('canvas'), $('view'), scn); window.engine = eng;
  t = 0; lastScene = -1; eng.liveCaption = undefined;
  $('seek').max = eng.duration; renderScript(scn, entry);
  document.querySelectorAll('#list button').forEach(b => b.setAttribute('aria-current', b.dataset.id === entry.id ? 'true' : 'false'));
  buffer = null; hasRealAudio = false;
  if (entry.audio && !variant) { try { const r = await fetch(entry.audio); if (r.ok) { buffer = await ctx().decodeAudioData(await r.arrayBuffer()); hasRealAudio = true; } } catch (e) { } }
  if (!buffer) { try { buffer = await renderSoundtrack(eng.duration, eng.sfxEvents(), entry.title.length * 31); } catch (e) { } }
  const nv = entry.story?.variants?.length || 0;
  $('variant').hidden = !nv; $('variant').textContent = `🔀 Hook ${variant + 1}/${nv + 1}`;
  $('copy').hidden = !entry.story; $('english').hidden = !entry.story || entry.story.lang === 'en';
  $('direct').hidden = !entry.story; $('remap').hidden = !entry.story; $('div-pick').hidden = !entry.story; $('map-pick').hidden = !entry.story; if (entry.story) { $('div-sel').value = entry.story.divider || 'river'; showMapPick(entry.story); } $('sb-seg').hidden = false; curScn = scn; if (!$('sb-wrap').hidden) renderStoryboard();
  updateExportButtons(); renderVariety(entry);
  status(entry.story ? 'Sẵn sàng. Bấm ▶ để xem game diễn kịch bản.' : 'Sẵn sàng.', 'ok');
}

function play() {
  if (!eng) return; if (t >= eng.duration - .05) t = 0;
  playing = true; $('play').textContent = '❚❚'; $('play').setAttribute('aria-label', 'Tạm dừng');
  const c = ctx(); c.resume();
  if (buffer) { src = c.createBufferSource(); src.buffer = buffer; src.connect(c.destination); if (recDest) src.connect(recDest); src.start(0, t); }
  startAt = c.currentTime - t; lastScene = -1;
}
function stop() {
  playing = false; $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Phát');
  if (src) { try { src.stop(); } catch (e) { } src = null; }
  if (tts) try { tts.stop(); } catch (e) { }
  if (eng) eng.liveCaption = undefined;
}
function speakScene(scene) {
  if (!tts || !voiceOn || !cur?.story || !scene.voTiming || hasRealAudio) return;
  eng.liveCaption = null;
  const lang = cur.story.lang === 'en' ? 'en' : 'vi';
  tts.speak(scene.voTiming.chunks.map((c, i) => ({ text: c.say, language: lang, id: String(i), rate: Math.min(1.5, scene.voTiming.rate * 1.05) }))).catch(() => { if (eng) eng.liveCaption = undefined; });
}
let hasRealAudio = false; // true khi web/audio/<id>.mp3 có sẵn (đã có giọng trong nhạc)
let halted = false;
function loop() {
  if (halted) return;
  if (eng) {
    if (playing) {
      t = ctx().currentTime - startAt;
      const sc = eng.sceneAt(t);
      if (sc.index !== lastScene) { lastScene = sc.index; if (t - sc.start < .6) speakScene(sc); else eng.liveCaption = undefined; }
      if (t >= eng.duration) { t = eng.duration - .01; stop(); if (rec) rec.stop(); }
    }
    eng.renderFrame(t); $('seek').value = t;
    $('time').textContent = `${Math.floor(t)}s / ${Math.round(eng.duration)}s`;
  }
  requestAnimationFrame(loop);
}

// ---- 🎞 bảng phân cảnh 5 cột (chuẩn sản xuất)
let curScn = null;
function renderStoryboard() {
  const box = $('sb'); box.textContent = ''; if (!curScn?.story) { box.append(el('p', 'muted', 'Kịch bản mẫu đời đầu không có bảng phân cảnh.')); return; }
  const tb = el('table'); const head = el('tr'); COLUMNS.forEach(c => head.append(el('th', null, c))); const th = el('thead'); th.append(head); tb.append(th);
  const body = el('tbody'); for (const r of storyboard(curScn)) { const tr = el('tr'); r.forEach(c => tr.append(el('td', null, c))); body.append(tr); } tb.append(body); box.append(tb);
}
const fileBase = () => (cur?.title || 'kich-ban').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'kich-ban';
function renderScript(scn, entry) {
  const box = $('script'); box.textContent = '';
  box.append(el('h2', null, scn.title || entry.title));
  const sim = entry.story?.sim;
  if (sim) box.append(simCard(sim, scn.teams));
  if (entry.story?.caption) box.append(el('p', 'cap', '📝 ' + entry.story.caption + ' ' + (entry.story.hashtags || []).join(' ')));
  const S = scn.story;
  if (S?.review) {
    const rv = el('div', 'review'); rv.append(el('b', null, '🎬 Đạo diễn chấm:'));
    const NAME = { hook: 'Hook', visual: 'Hình ảnh', consistency: 'Nhất quán', camera: 'Góc máy', pacing: 'Nhịp', drama: 'Kịch tính', fit: 'Đúng thể loại', ending: 'Kết mở' };
    for (const [k, v] of Object.entries(S.review)) { const sp = el('span', null, `${NAME[k] || k} ${v}/10`); if (v < 8) sp.dataset.low = ''; rv.append(sp); }
    box.append(rv);
  }
  if (S?.notes?.length) { box.append(el('b', null, '💡 Gợi ý làm cảnh đắt giá hơn')); const ul = el('ul', 'dnotes'); S.notes.forEach(n => ul.append(el('li', null, n))); box.append(ul); }
  scn.scenes.forEach((s, i) => {
    const d = el('div', 'sc'); const head = el('div', 'sch');
    head.append(el('b', null, s.label || (i === 0 ? 'TEASER' : i === 1 ? 'MỞ ĐẦU' : `CẢNH ${i + 1}`)), el('span', null, `${s.start.toFixed(0)}–${(s.start + s.dur).toFixed(0)}s`));
    d.append(head);
    const sh = i >= 2 && i < scn.scenes.length - 1 ? S?.scenes?.[i - 2]?.shot : null;
    if (sh?.visual) d.append(el('p', 'bub', '🎥 ' + [sh.angle, sh.visual].filter(Boolean).join(' — ')));
    for (const c of s.voTiming?.chunks || []) d.append(el('p', null, '🎙 ' + c.text));
    for (const b of s.bubbles || []) d.append(el('p', 'bub', `💬 ${scn.teams[b.team]?.label || b.team}: ${b.text}`));
    d.onclick = () => { t = s.start + .01; if (playing) { stop(); play(); } };
    box.append(d);
  });
}
function simCard(sim, teams) {
  const c = el('div', 'simcard'); c.append(el('b', null, `🎲 Kết quả ${sim.runs.toLocaleString('vi-VN')} lần mô phỏng`));
  for (const [k, v] of Object.entries(sim.winRate)) {
    const r = el('div', 'simrow'); r.append(el('span', null, `${teams[k]?.icon || ''} ${teams[k]?.label || k}`));
    const bar = el('i'); bar.style.width = Math.round(v * 100) + '%'; bar.style.background = teams[k]?.color || '#ffd23f';
    const tr = el('em'); tr.append(bar); r.append(tr, el('strong', null, Math.round(v * 100) + '%')); c.append(r);
  }
  return c;
}

// Kịch bản gần nhất của người dùng (mới nhất trước), không gồm mẫu có sẵn — để so độ đa dạng.
function recentEntries(exceptId) {
  const mine = [...saved].sort((a, b) => (b.created || 0) - (a.created || 0)).map(s => ({ id: s.id, title: s.title, story: s.story }));
  return [...mine, ...serverStories].filter(e => e.story && e.id !== exceptId);
}
function renderVariety(entry) {
  const box = $('variety'); box.textContent = ''; box.hidden = true;
  if (!entry?.story || entry.builtin || entry.story.lang === 'en') return false;
  const r = varietyReport(entry.story, recentEntries(entry.id)); if (!r.warnings.length) return false;
  box.append(el('b', null, '🔁 Kịch bản này khá giống các video gần đây'));
  const ul = el('ul'); r.warnings.forEach(w => ul.append(el('li', null, w))); box.append(ul);
  if (r.tips.length) box.append(el('p', null, '💡 Để kênh đa dạng (tránh bị hạn chế kiếm tiền vì nội dung lặp lại), thử: ' + r.tips.join(' · ') + '.'));
  box.hidden = false; return true;
}

function allEntries() { return [...saved.map(s => ({ id: s.id, title: s.title, story: s.story })), ...serverStories, ...BUILTIN]; }
function renderList() {
  const list = $('list'); list.textContent = '';
  for (const e of allEntries()) { const b = el('button', null, (e.story?.sim ? '🎲 ' : '') + (e.story?.lang === 'en' ? '🇬🇧 ' : '') + e.title); b.dataset.id = e.id; b.onclick = () => load(e).catch(err => status('Lỗi: ' + err.message, 'err')); list.append(b); }
  const sel = $('m-video'); const v = sel.value; sel.textContent = '';
  for (const e of allEntries()) { const o = el('option', null, e.title); o.value = e.id; sel.append(o); }
  if (v) sel.value = v;
  if (localSrv) renderBatchList();
}
// Các kịch bản gần đây (mới nhất trước) — để bản đồ mới chọn kiểu địa hình / cây / cảnh xa khác chúng.
const recentStories = (n = 6) => [...saved].sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, n).map(s => s.story).filter(Boolean);
async function saveStory(story) {
  if (!story.map) story.map = newMap(story.biome || 'island', recentStories());   // mỗi kịch bản mới = một bản đồ mới, khác kiểu các video gần đây (src/mapgen.js)
  const entry = { id: 's' + Date.now(), title: compileStory(story).title, story, created: Date.now() };
  saved.unshift(entry);
  try { await store.putStory(entry); }
  catch (e) { if (store.kind !== 'local') try { await localStore().putStory(entry); } catch (e2) { } }
  if (localSrv) syncAgent();
  renderList(); return entry;
}
async function loadSaved() {
  try {
    const fromStore = await store.listStories();
    const ids = new Set(fromStore.map(x => x.id)); saved = [...fromStore, ...saved.filter(x => !ids.has(x.id))];
    lessons = await store.getLessons(); metrics = await store.listMetrics();
  } catch (e) { }
}

// ---- kết nối AI: trong Claude dùng claude.use('sample'); ngoài Claude: API key, hoặc ChatGPT qua hộp thoại chép/dán
// prefs.aiMode: 'auto' (có key → API, chưa có → ChatGPT) | 'chatgpt' | 'api'
function aiMode() { const m = prefs.get().aiMode; return m === 'chatgpt' || m === 'api' ? m : 'auto'; }
const useRelay = () => !claudeSample && (aiMode() === 'chatgpt' || (aiMode() === 'auto' && !apiKey.get()));
function aiReady() { return !!claudeSample || !!apiKey.get() || aiMode() !== 'api'; }
async function getSample() {
  if (claudeInit) await claudeInit;
  if (claudeSample) return claudeSample;
  if (useRelay()) return relaySampler();
  const k = apiKey.get();
  if (k) return apiSampler(k, prefs.get().model);
  status('Chưa kết nối Claude. Nhập API key ở ⚙️ Cài đặt (thanh bên trái), hoặc chọn "🆓 ChatGPT", rồi bấm lại.', 'err');
  openSettings(true); return null;
}
// Sampler "ChatGPT": mỗi yêu cầu mở hộp thoại #relay — chép prompt, dán câu trả lời → JSON. Huỷ → lỗi 'cancelled'.
let relayN = 0;
function relaySampler() { return { relay: true, json: (prompt, opts = {}) => relayAsk(prompt + RELAY_TAIL, opts.label || ''), text: (prompt, opts = {}) => relayAsk(prompt, opts.label || '', true) }; }
function relayAsk(prompt, label, raw = false) {
  return new Promise((resolve, reject) => {
    const d = $('relay'), note = (m, k = '') => { $('relay-note').textContent = m; $('relay-note').dataset.kind = k; };
    relayN++;
    $('relay-title').textContent = label ? label.replace(/Claude đang |Đạo diễn đang /, 'ChatGPT: ') : '🆓 Dùng ChatGPT';
    $('relay-step').textContent = `Lượt ${relayN} · prompt ${prompt.length.toLocaleString('vi-VN')} ký tự`;
    $('relay-paste').value = ''; $('relay-text').hidden = true; note('');
    const copy = async () => {
      try { await navigator.clipboard.writeText(prompt); $('relay-text').hidden = true; note('📋 Đã chép prompt — dán vào ChatGPT rồi gửi.', 'ok'); }
      catch (e) { const t = $('relay-text'); t.value = prompt; t.hidden = false; t.focus(); t.select(); note('Trình duyệt không cho chép tự động — prompt đang được bôi đen ở ô trên, bấm Ctrl+C (Mac: ⌘C) hoặc bấm 📋 Chép prompt.'); }
    };
    const finish = (fn, v) => { d.removeEventListener('cancel', onEsc); d.close(); fn(v); };
    const cancel = () => finish(reject, new ApiError('cancelled', 'Đã huỷ'));
    const onEsc = e => { e.preventDefault(); cancel(); };
    $('relay-copy').onclick = copy; $('relay-cancel').onclick = cancel;
    $('relay-ok').onclick = () => {
      if (!$('relay-paste').value.trim()) { note('Dán câu trả lời của ChatGPT vào ô trên trước đã.', 'err'); $('relay-paste').focus(); return; }
      if (raw) { finish(resolve, $('relay-paste').value); return; }   // câu trả lời dạng chữ (câu chuyện theo prompt mẫu)
      try { finish(resolve, parsePastedJson($('relay-paste').value)); } catch (e) { note('❌ ' + errText(e), 'err'); }
    };
    d.addEventListener('cancel', onEsc);
    d.showModal(); copy();
  });
}
async function ask(sample, prompt, label) {
  let note = '';
  return sample.json(prompt, { modelTier: 'default', label, onText: ({ text }) => status(`${label}${note}… (${text.length} ký tự)`), onRetry: () => { note = ' — bản trước dài quá, đang viết lại gọn hơn'; status(label + note + '…'); } });
}
function errText(e) { return e?.message || e?.code || 'lỗi'; }

async function generateOne(idea, opts = {}) {
  const sample = await getSample(); if (!sample) return null;
  let sim = null;
  if (opts.simulate) {
    const setup = await ask(sample, simSetupRequest(idea, { recent: recentHint(recentEntries()) }), '🎲 Claude đang chấm đặc điểm các phe');
    sim = simulate({ teams: setup.teams, steps: setup.steps, hazards: setup.hazards, runs: 1000, seed: Math.floor(Math.random() * 1e6) });
    status(`🎲 Mô phỏng xong: ${Object.entries(sim.winRate).map(([k, v]) => `${setup.teams[k]?.label || k} ${Math.round(v * 100)}%`).join(' · ')} — ${useRelay() ? 'chờ ChatGPT' : 'Claude đang'} viết kịch bản…`);
    sim.biome = setup.biome;
  }
  // 📝 Prompt mẫu: lấy ngẫu nhiên 1 prompt đang bật, điền ý tưởng → AI viết câu chuyện → bước dưới dựng thành kịch bản JSON
  const tale = await storyFromTemplate(sample, idea, opts.label || '');
  const bible = prefs.get().bible || '';
  let story = await ask(sample, buildRequest(tale ? tale.idea : idea, { sim, lessons, credit: opts.credit, bible, recent: recentHint(recentEntries()) }), opts.simulate ? '🎲 Claude đang viết kịch bản theo kết quả mô phỏng' : '🎬 Đạo diễn đang viết kịch bản');
  if (sim) { story.sim = { runs: sim.runs, winRate: sim.winRate, timeline: sim.timeline }; if (!story.biome) story.biome = sim.biome; }
  if (opts.credit && !story.credit) story.credit = opts.credit;
  if (tale) story.template = tale.name;
  story.idea = cut(idea, 400);   // nhớ ý tưởng gốc để chống làm trùng
  compileStory(story); // validates
  if (opts.review) story = await reviewStory(sample, story, opts.label);
  return saveStory(story);
}
async function storyFromTemplate(sample, idea, label = '') {
  const tp = await pickForIdea(idea); if (!tp) return null;
  if (typeof sample.text !== 'function') { status('📝 Kết nối AI này không viết được câu chuyện dạng chữ — bỏ qua prompt mẫu.', ''); return null; }
  const lab = `📝 Viết câu chuyện theo prompt mẫu «${tp.t.name}»${label}`;
  const r = await sample.text(tp.prompt, { label: lab, maxTokens: 12000, onText: ({ text }) => status(`${lab}… (${text.length} ký tự)`) });
  const tale = cleanStory(typeof r === 'string' ? r : r?.text || '');
  if (tale.length < 120) { status('📝 Câu chuyện theo prompt mẫu quá ngắn — viết thẳng từ ý tưởng.', ''); return null; }
  markTplUsed(tp.t.id);
  status(`📝 Xong câu chuyện theo «${tp.t.name}» (${tale.split(/\s+/).length} chữ) — đang dựng thành kịch bản game…`);
  return { name: tp.t.name, idea: ideaWithStory(idea, tale, tp.t.name) };
}
// Bước đạo diễn duyệt: chấm 6 tiêu chí rồi viết lại bản tốt hơn; lỗi thì giữ bản gốc.
async function reviewStory(sample, story, label = '') {
  try {
    const r = await ask(sample, directorReviewRequest(story, { bible: prefs.get().bible || '' }), `🎬 Đạo diễn đang duyệt & nâng cấp${label}`);
    for (const k of ['sim', 'credit', 'lang', 'map']) if (story[k] != null) r[k] = story[k];
    if (story.sim) r.simulate = true;
    compileStory(r); return r;
  } catch (e) { if (['bad_key', 'billing', 'network', 'rate_limited', 'cancelled'].includes(e?.code)) throw e; return story; }
}
// ♻️ Chống trùng (chỉ khi chạy bằng CHAY_GAME): ý tưởng giống video đã làm → trả về tên video đó.
async function dupOf(idea) { if (!localSrv) return null; try { return (await local.call('idea-check', { method: 'POST', body: JSON.stringify({ idea }) })).dup_of || null; } catch (e) { return null; } }
async function generate() {
  const idea = $('idea').value.trim();
  if (idea.length < 8) { status('Hãy nhập ý tưởng cụ thể hơn một chút.', 'err'); return; }
  const same = await dupOf(idea);
  if (same && !confirm(`♻️ Ý tưởng này trùng video đã làm:\n«${same}»\n\nKênh không làm lại ý tưởng cũ. Vẫn viết kịch bản này?`)) { status(`♻️ Không viết — trùng video đã làm «${same}». Thử một ý tưởng khác.`, 'err'); return; }
  if (claudeInit) await claudeInit;
  if (!aiReady()) { await getSample(); return; }
  busy(true);
  try { const e = await generateOne(idea, { simulate: $('simulate').checked, review: $('review').checked, credit: pendingCredit }); if (e) { pendingCredit = ''; await load(e); status('Xong! Bấm ▶ để xem game diễn kịch bản mới.' + ($('variety').hidden ? '' : ' ⚠️ Kịch bản khá giống video gần đây — xem ghi chú 🔁 dưới kịch bản.'), 'ok'); } }
  catch (e) { status(e?.code === 'cancelled' ? 'Đã huỷ.' : e?.code === 'rate_limited' ? 'Claude đang bận, thử lại sau ít phút.' : 'Không tạo được kịch bản: ' + errText(e), e?.code === 'cancelled' ? '' : 'err'); if (e?.code === 'bad_key' || e?.code === 'billing') openSettings(true); }
  finally { busy(false); }
}
async function generateBatch() {
  let ideas = $('batch').value.split('\n').map(s => s.trim()).filter(s => s.length >= 8).slice(0, 10);
  if (!ideas.length) { status('Nhập mỗi dòng một ý tưởng.', 'err'); return; }
  const skipped = []; for (const i of [...ideas]) { const same = await dupOf(i); if (same) { skipped.push(i); ideas = ideas.filter(x => x !== i); } }
  if (skipped.length) status(`♻️ Bỏ ${skipped.length} ý tưởng trùng video đã làm: ${skipped.map(x => '«' + x.slice(0, 40) + '»').join(', ')}`, 'err');
  if (!ideas.length) return;
  if (claudeInit) await claudeInit;
  if (!aiReady()) { await getSample(); return; }
  busy(true); let ok = 0, lastErr = null;
  for (let i = 0; i < ideas.length; i++) {
    status(`📚 Đang làm ${i + 1}/${ideas.length}: ${ideas[i].slice(0, 60)}`);
    try { if (await generateOne(ideas[i], { simulate: $('simulate').checked, review: $('review').checked, label: ` (${i + 1}/${ideas.length})` })) ok++; }
    catch (e) { lastErr = e; if (['rate_limited', 'bad_key', 'billing', 'network', 'cancelled'].includes(e?.code)) { status(errText(e) + ' — dừng lô tại đây.', 'err'); break; } }
  }
  busy(false); status(`📚 Xong ${ok}/${ideas.length} kịch bản — đã thêm vào 📚 Thư viện kịch bản.${lastErr && ok < ideas.length ? ' Lỗi gần nhất: ' + errText(lastErr) : ''}`, ok ? 'ok' : 'err');
}
async function pickComments() {
  const text = $('comments').value.trim(); if (text.length < 10) { status('Dán bình luận vào trước đã.', 'err'); return; }
  const sample = await getSample(); if (!sample) return; busy(true);
  try {
    const r = await ask(sample, commentsRequest(text), '💬 Claude đang đọc bình luận');
    const box = $('picked'); box.textContent = '';
    for (const it of (r.ideas || []).slice(0, 5)) {
      const b = el('button', 'chip', `${it.user ? it.user + ': ' : ''}${it.idea}`); b.title = it.why || '';
      b.onclick = () => { showSub('create', 'one'); $('idea').value = String(it.idea || ''); pendingCredit = cut(it.user || '', 30); $('idea').focus(); status(pendingCredit ? `Đã chọn ý tưởng của ${pendingCredit} — bấm "Viết kịch bản & chơi".` : 'Đã chọn ý tưởng.', 'ok'); };
      box.append(b);
    }
    status('💬 Chọn một ý tưởng bên dưới.', 'ok');
  } catch (e) { status('Không đọc được bình luận: ' + errText(e), 'err'); } finally { busy(false); }
}
async function directCurrent() {
  if (!cur?.story) return; const sample = await getSample(); if (!sample) return; busy(true);
  try { const r = await reviewStory(sample, cur.story); if (r === cur.story) throw new Error('Đạo diễn chưa trả về bản mới — thử lại.'); const e = await saveStory(r); await load(e); status('🎬 Đã có bản nâng cấp của đạo diễn (xem điểm & gợi ý ở đầu kịch bản).', 'ok'); }
  catch (e) { status('Không nâng cấp được: ' + errText(e), 'err'); } finally { busy(false); }
}
async function translateCurrent() {
  if (!cur?.story) return; const sample = await getSample(); if (!sample) return; busy(true);
  try { const en = await ask(sample, translateRequest(cur.story), '🇬🇧 Claude đang dịch'); en.lang = 'en'; if (cur.story.map) en.map = cur.story.map; if (cur.story.sim) en.sim = cur.story.sim; compileStory(en); const e = await saveStory(en); await load(e); status('🇬🇧 Đã tạo bản tiếng Anh.', 'ok'); }
  catch (e) { status('Không dịch được: ' + errText(e), 'err'); } finally { busy(false); }
}
// ---- 🆓 viết kịch bản bằng ChatGPT/AI khác: chép prompt → dán câu trả lời về
let reviewBase = null;   // kịch bản gốc khi người dùng chép prompt "đạo diễn duyệt"
// Mô phỏng qua ChatGPT: bước 1 ChatGPT chấm đặc điểm phe → máy chạy simulate() → bước 2 prompt kịch bản kèm kết quả.
// Giữ trong sessionStorage để tải lại trang giữa 2 bước không mất.
const SIM_KEY = 'gss.freeSim';
const pendingSim = {
  get() { try { return JSON.parse(sessionStorage.getItem(SIM_KEY) || 'null'); } catch (e) { return null; } },
  set(v) { try { v ? sessionStorage.setItem(SIM_KEY, JSON.stringify(v)) : sessionStorage.removeItem(SIM_KEY); } catch (e) { } renderFreeSteps(); },
};
// 📝 Prompt mẫu qua ChatGPT chép/dán: bước 1 = prompt mẫu (ChatGPT viết câu chuyện) → dán câu chuyện về → bước 2 = prompt viết kịch bản JSON.
let pendingTpl = null;   // {idea, id, name}
function renderFreeSteps() {
  const ps = pendingSim.get(), sim = $('simulate')?.checked;
  $('p-copy').textContent = ps ? '📋 Chép lại prompt bước 2/2 (viết kịch bản)' : sim ? '📋 Chép prompt bước 1/2 (chấm điểm các phe)' : pendingTpl ? `📋 Chép lại prompt mẫu «${pendingTpl.name.slice(0, 24)}» (bước 1/2)` : '📋 Chép prompt viết kịch bản';
  $('p-sim').hidden = !ps;
  if (ps) $('p-sim-text').textContent = `🎲 Đã mô phỏng ${ps.sim.runs.toLocaleString('vi-VN')} lần cho "${ps.idea.slice(0, 60)}": ${winText(ps)}. Đang chờ kịch bản bước 2.`;
}
const winText = ps => { const p = pct100(ps.sim.winRate); return Object.keys(p).map(k => `${ps.labels?.[k] || k} ${p[k]}%`).join(' · '); };
function pnote(msg, kind = '') { const e = $('p-note'); e.textContent = msg; e.dataset.kind = kind; }
async function copyPrompt(text, what) {
  try { await navigator.clipboard.writeText(text); $('p-text').hidden = true; pnote(`📋 Đã chép ${what} (${text.length.toLocaleString('vi-VN')} ký tự). Dán vào ChatGPT rồi gửi.`, 'ok'); }
  catch (e) { const t = $('p-text'); t.value = text; t.hidden = false; t.focus(); t.select(); pnote('Trình duyệt không cho chép tự động — prompt đang được bôi đen ở ô trên, bấm Ctrl+C (Mac: ⌘C) để chép.', ''); }
}
const storyPromptFor = (idea, sim) => externalRequest(idea, { sim, lessons, credit: pendingCredit, bible: prefs.get().bible || '', recent: recentHint(recentEntries()) });
function copyStoryPrompt() {
  const ps = pendingSim.get();
  if (ps) { reviewBase = null; copyPrompt(storyPromptFor(ps.idea, ps.sim), 'prompt bước 2/2 — viết kịch bản theo kết quả mô phỏng'); return; }
  const idea = $('idea').value.trim();
  if (idea.length < 8) { pnote('Nhập ý tưởng (ở ô phía trên) cụ thể hơn một chút rồi bấm lại.', 'err'); $('idea').focus(); return; }
  dupOf(idea).then(same => { if (same && !confirm(`♻️ Ý tưởng này trùng video đã làm:\n«${same}»\n\nKênh không làm lại ý tưởng cũ. Vẫn chép prompt?`)) pnote(`♻️ Trùng video đã làm «${same}» — thử ý tưởng khác.`, 'err'); else copyStoryPromptFor(idea); });
}
function copyStoryPromptFor(idea) {
  reviewBase = null;
  if ($('simulate').checked) { pendingSim.set(null); freeSimIdea = idea; copyPrompt(externalSimSetupRequest(idea, { recent: recentHint(recentEntries()) }), 'prompt bước 1/2 — ChatGPT chấm điểm các phe'); return; }
  pickForIdea(idea).then(async tp => {
    if (!tp) { pendingTpl = null; renderFreeSteps(); copyPrompt(storyPromptFor(idea, null), 'prompt viết kịch bản'); return; }
    pendingTpl = { idea, id: tp.t.id, name: tp.t.name, prompt: tp.prompt }; renderFreeSteps();
    await copyPrompt(tp.prompt, `prompt mẫu «${tp.t.name}» — bước 1/2`);
    if ($('p-text').hidden) pnote(`📋 Bước 1/2: đã chép prompt mẫu «${tp.t.name}» (lấy ngẫu nhiên, ý tưởng đã điền ở cuối). Dán vào ChatGPT, chép CÂU CHUYỆN nó viết về ô dưới rồi bấm 📥 — máy chép sẵn prompt bước 2/2.`, 'ok');
  });
}
// Câu trả lời bước 1 của prompt mẫu (câu chuyện dạng chữ) → chép prompt bước 2/2 viết kịch bản JSON.
async function importTale(raw) {
  const tale = cleanStory(raw), t = pendingTpl;
  if (tale.length < 120) { pnote('❌ Câu chuyện quá ngắn — dán toàn bộ câu chuyện ChatGPT viết theo prompt mẫu.', 'err'); return; }
  pendingTpl = null; markTplUsed(t.id); $('p-paste').value = ''; renderFreeSteps();
  await copyPrompt(storyPromptFor(ideaWithStory(t.idea, tale, t.name), null), 'prompt bước 2/2');
  if ($('p-text').hidden) pnote(`📝 Đã nhận câu chuyện (${tale.split(/\s+/).length} chữ). Đã chép prompt bước 2/2 — dán vào ChatGPT (cùng cuộc trò chuyện cũng được), rồi dán khối JSON kịch bản về đây và bấm 📥.`, 'ok');
}
let freeSimIdea = '';
// Câu trả lời bước 1: {biome, steps, hazards, teams: {A: {label, count, era, traits}}} → chạy mô phỏng, chép luôn prompt bước 2.
async function importSimSetup(setup) {
  const idea = freeSimIdea || $('idea').value.trim();
  if (idea.length < 8) { pnote('Nhập lại ý tưởng ở ô phía trên (giống lúc chép prompt bước 1) rồi bấm 📥 lần nữa.', 'err'); return; }
  const teams = Object.fromEntries(Object.entries(setup.teams).filter(([k, t]) => /^[A-D]$/.test(k) && t && typeof t === 'object'));
  if (Object.keys(teams).length < 2) { pnote('❌ Câu trả lời bước 1 cần ít nhất 2 phe (A, B) có "traits". Nhắn ChatGPT trả lại đúng mẫu JSON.', 'err'); return; }
  const sim = simulate({ teams, steps: setup.steps, hazards: setup.hazards, runs: 1000, seed: Math.floor(Math.random() * 1e6) });
  sim.biome = setup.biome;
  const ps = { idea, sim, labels: Object.fromEntries(Object.entries(teams).map(([k, t]) => [k, cut(t.label || k, 16)])) };
  pendingSim.set(ps); $('p-paste').value = '';
  status(`🎲 Mô phỏng xong: ${winText(ps)}.`, 'ok');
  await copyPrompt(storyPromptFor(idea, sim), 'prompt bước 2/2');
  if ($('p-text').hidden) pnote(`🎲 Mô phỏng 1.000 lần xong: ${winText(ps)}. Đã chép prompt bước 2/2 — dán vào ChatGPT (cùng cuộc trò chuyện cũng được), rồi dán kịch bản về đây.`, 'ok');
}
function copyReviewPrompt() {
  if (!cur?.story) { pnote('Mở một kịch bản (dạng JSON) trong danh sách trước, rồi bấm lại.', 'err'); return; }
  reviewBase = cur.story;
  copyPrompt(externalReviewRequest(cur.story, { bible: prefs.get().bible || '' }), `prompt đạo diễn duyệt cho "${cur.title}"`);
}
async function importPasted() {
  const raw = $('p-paste').value;
  if (!raw.trim()) { pnote('Dán câu trả lời của ChatGPT vào ô trên trước đã.', 'err'); return; }
  let story;
  try { story = parsePastedJson(raw); } catch (e) { if (pendingTpl) return importTale(raw); pnote('❌ ' + errText(e), 'err'); return; }
  if (pendingTpl && !(story && (story.scenes || story.story?.scenes || story.teams))) return importTale(raw);
  if (story && !story.scenes && story.story?.scenes) story = story.story;   // có AI bọc thêm một lớp
  if (story && !story.scenes && story.teams && Object.values(story.teams).some(t => t?.traits)) return importSimSetup(story);
  if (!story || typeof story !== 'object' || !story.teams || !Array.isArray(story.scenes)) { pnote('❌ Đây không phải kịch bản Game So Sánh (thiếu "teams" hoặc "scenes"). Kiểm tra đã dán đúng câu trả lời chưa.', 'err'); return; }
  const ps = reviewBase ? null : pendingSim.get();
  if (reviewBase && story.review) { for (const k of ['sim', 'credit', 'lang', 'map']) if (reviewBase[k] != null && story[k] == null) story[k] = reviewBase[k]; if (reviewBase.sim) story.simulate = true; }
  else if (pendingCredit && !story.credit) story.credit = pendingCredit;
  if (!reviewBase && !story.idea) { const i = (pendingTpl?.idea || ps?.idea || freeSimIdea || $('idea').value || '').trim(); if (i.length >= 8) story.idea = cut(i, 400); }
  if (ps) { story.sim = { runs: ps.sim.runs, winRate: ps.sim.winRate, timeline: ps.sim.timeline }; story.simulate = true; if (!story.biome) story.biome = ps.sim.biome; }
  try { compileStory(story); } catch (e) { pnote('❌ Kịch bản chưa dùng được: ' + errText(e) + '. Nhắn ChatGPT sửa lại rồi dán lại.', 'err'); return; }
  const e = await saveStory(story); pendingCredit = ''; reviewBase = null; pendingTpl = null; renderFreeSteps(); freeSimIdea = ''; if (ps) pendingSim.set(null); $('p-paste').value = '';
  await load(e);
  const sc = story.scenes.length;
  pnote(`✅ Đã nhập "${e.title}" (${sc} cảnh) vào danh sách. Bấm ▶ để xem${localSrv ? ', rồi 🎬 Xuất MP4' : ''}. Muốn hay hơn: bấm 🎬 Chép prompt đạo diễn duyệt.`, 'ok');
  status('Đã nhập kịch bản từ ChatGPT — bấm ▶ để xem game diễn.' + ($('variety').hidden ? '' : ' ⚠️ Kịch bản khá giống video gần đây — xem ghi chú 🔁 dưới kịch bản.'), 'ok');
}

// ---- 🗺 đổi bản đồ: cùng kịch bản, seed bản đồ mới (đảo, sông, đồi, rừng khác hẳn)
// Sửa kịch bản đang mở (bản của mình → cập nhật tại chỗ; mẫu / trên máy → lưu thành bản riêng).
async function patchCurrent(patch) {
  const story = { ...cur.story, ...patch };
  const mine = saved.find(x => x.id === cur.id);
  if (mine) { mine.story = story; try { await store.putStory(mine); } catch (e) { } renderList(); await load({ id: mine.id, title: mine.title, story }, true); }
  else { const e = await saveStory(story); await load(e, true); }
}
async function rerollMap(land = null) {
  if (!cur?.story) return;
  const biome = cur.story.biome || 'island';
  await patchCurrent({ map: newMap(biome, [cur.story, ...recentStories()], land) });
  status(`🗺 Bản đồ mới: ${mapLabel(storySeed(cur.story), biome, cur.story.map)}. Bấm ▶ để xem — chưa ưng thì bấm lần nữa.`, 'ok');
}
// Ô "Kiểu bản đồ": các kiểu địa hình hợp bối cảnh của kịch bản đang mở; chọn = dựng bản đồ mới đúng kiểu đó.
function showMapPick(story) {
  const biome = story.biome || 'island', sel = $('map-sel'), st = mapStyle(storySeed(story), biome, story.map);
  sel.textContent = ''; sel.append(new Option('🎲 Ngẫu nhiên', ''));
  for (const k of landsFor(biome)) sel.append(new Option(LANDS[k], k));
  sel.value = story.map?.land || ''; if (!story.map?.land) sel.options[0].textContent = `🎲 Ngẫu nhiên (${LANDS[st.land].replace(/^\S+\s/, '')})`;
  $('remap').title = 'Đang dùng: ' + mapLabel(storySeed(story), biome, story.map) + ' — bấm để dựng bản đồ khác (địa hình, kiểu cây, cảnh xa, màu trời)';
}
// Đổi kiểu ranh giới: sông / hàng rào / dãy núi / tường thành.
const DIV_NAMES = { river: '🌊 sông', fence: '🪵 hàng rào', mountains: '⛰ dãy núi', wall: '🏯 tường thành' };
async function changeDivider(div) {
  if (!cur?.story || !DIV_NAMES[div] || (cur.story.divider || 'river') === div) return;
  await patchCurrent({ divider: div });
  const txt = JSON.stringify([cur.story.scenes, cur.story.teaser, cur.story.hook, cur.story.ending]).toLowerCase();
  const stale = div !== 'river' && /sông|cầu|river|bridge/.test(txt) ? ' Lời thoại đang nhắc tới sông/cầu — nên sửa cho khớp (sự kiện sập cầu chỉ có với sông).' : '';
  status(`Đã đổi ranh giới thành ${DIV_NAMES[div]}. Bấm ▶ để xem.${stale}`, stale ? '' : 'ok');
}

// ---- channel metrics & lessons
function renderMetrics() {
  const box = $('m-list'); box.textContent = '';
  if (!metrics.length) box.append(el('p', 'muted', 'Chưa có số liệu. Nhập số liệu từ TikTok Studio cho từng video đã đăng.'));
  for (const m of metrics) box.append(el('p', null, `📊 ${m.title}: ${m.views ?? '?'} view · xem TB ${m.avg ?? '?'}s · xem hết ${m.full ?? '?'}% · 💬 ${m.comments ?? '?'} · rời ở giây ${m.drop ?? '?'}`));
  const lb = $('lessons'); lb.textContent = '';
  for (const l of lessons) lb.append(el('li', null, l));
  $('lessons-wrap').hidden = !lessons.length;
}
async function saveMetric(ev) {
  ev.preventDefault();
  const id = $('m-video').value; const e = allEntries().find(x => x.id === id); if (!e) return;
  const n = k => { const v = $(k).value.trim(); return v === '' ? null : Number(v); };
  const row = { title: e.title, views: n('m-views'), avg: n('m-avg'), full: n('m-full'), comments: n('m-comments'), shares: n('m-shares'), drop: n('m-drop'), at: Date.now() };
  try { await store.putMetric(id, row); metrics = [{ id, ...row }, ...metrics.filter(m => m.id !== id)]; renderMetrics(); status('📈 Đã lưu số liệu.', 'ok'); $('m-form').reset(); }
  catch (err) { status('Không lưu được: ' + (err?.code || ''), 'err'); }
}
async function learn() {
  if (metrics.length < 2) { status('Cần số liệu của ít nhất 2 video để so sánh.', 'err'); return; }
  const sample = await getSample(); if (!sample) return; busy(true);
  try {
    const rows = metrics.map(m => { const e = allEntries().find(x => x.id === m.id); const s = e?.story; return { ...m, teaser: s?.teaser?.text, hook: s?.hook?.vo?.map(v => v[1]), sim: !!s?.sim, teams: s ? Object.keys(s.teams).length : 2, biome: s?.biome, events: s?.scenes?.flatMap(x => x.events || []), ending: s?.ending?.question }; });
    const r = await ask(sample, lessonsRequest(rows), '🧠 Claude đang phân tích số liệu');
    lessons = (r.lessons || []).map(x => cut(x, 200)).slice(0, 8);
    await store.setLessons(lessons); if (localSrv) syncAgent();
    renderMetrics(); status('🧠 Đã rút bài học — các kịch bản sau sẽ tự áp dụng.', 'ok');
  } catch (e) { status('Không phân tích được: ' + errText(e), 'err'); } finally { busy(false); }
}

function busy(b) { if (!b) relayN = 0; ['gen', 'batch-go', 'c-go', 'learn', 'english', 'direct'].forEach(id => { if ($(id)) $(id).disabled = b; }); }

async function record() {
  if (!eng || rec) return;
  const types = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  const mime = types.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) { status('Trình duyệt này không quay được video.', 'err'); return; }
  const c = ctx(); recDest = c.createMediaStreamDestination();
  const stream = new MediaStream([...$('view').captureStream(30).getVideoTracks(), ...recDest.stream.getAudioTracks()]);
  const chunks = []; rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    const ext = mime.includes('mp4') ? 'mp4' : 'webm'; const blob = new Blob(chunks, { type: mime.split(';')[0] });
    rec = null; recDest = null; $('rec').textContent = '⏺ Quay video'; status('Quay xong. Đang lưu…');
    try { await downloads.save({ filename: `${(cur?.title || 'game-so-sanh').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 60)}${variant ? ' - hook ' + (variant + 1) : ''}.${ext}`, data: blob }); status('Đã lưu video.', 'ok'); }
    catch (e) { status(e?.code === 'declined' ? 'Bạn đã huỷ lưu.' : 'Không lưu được: ' + (e?.code || ''), 'err'); }
  };
  stop(); t = 0; rec.start(1000); play(); $('rec').textContent = '⏹ Đang quay…';
  status(`Đang quay ${Math.round(eng.duration)} giây (nhạc + hiệu ứng, chưa gồm giọng đọc)… giữ tab này mở.`);
}

// ---------------- ⚙️ cài đặt: Claude API + giọng đọc ----------------
const VOICES = vieneuVoices;
const voiceInfo = name => VOICES.find(v => v.name === name);
const voiceLabel = v => `${v.featured ? '⭐ ' : ''}${v.name} — ${v.gender}, ${v.style}`;
const SAMPLE_LINE = 'Một trăm thiên tài Toán đấu một trăm thiên tài Lý. Đoán đi, bên nào thắng?';

function openSettings(focusKey) {
  // trang vừa mở mà chưa kết nối AI: chỉ đánh dấu ⚙️, không giật người dùng khỏi màn hình đang xem
  if (!focusKey) { setBadge('settings', '!'); return; }
  showTab('settings'); showSub('set', 'ai');
  if (!inClaude) setTimeout(() => $('api-key').focus(), 200);
}
function renderAiBadge() {
  const b = $('ai-badge'), m = $('ai-mode');
  document.querySelectorAll('[name=ai-pick]').forEach(r => r.checked = r.value === aiMode());
  setBadge('settings', aiReady() ? '' : '!');
  if (!claudeSample && useRelay()) { b.textContent = '🆓 ChatGPT (chép/dán)'; m.textContent = 'Các nút AI mở hộp thoại: trang chép sẵn prompt → bạn dán vào ChatGPT → dán câu trả lời về. Không tốn tiền API. Mỗi kịch bản 1 lượt, thêm 1 lượt nếu bật 🎲 mô phỏng và 1 lượt nếu bật 🎬 đạo diễn duyệt.' + (aiMode() === 'auto' ? ' Nhập API key bên dưới nếu muốn Claude làm tự động.' : ''); return; }
  if (claudeSample) { b.textContent = '🟢 Claude (trong Claude)'; m.textContent = 'Trang đang chạy trong Claude — các nút viết kịch bản dùng Claude của bạn, không cần API key. Nhập key bên dưới chỉ khi muốn dùng tài khoản API riêng ngoài Claude.'; return; }
  const k = apiKey.get();
  if (k) { b.textContent = '🟢 API: ' + (MODELS.find(x => x.id === prefs.get().model)?.label.split(' — ')[0] || prefs.get().model); m.textContent = `Đang dùng API key ${maskKey(k)}${apiKey.remembered() ? ' (đã nhớ trên máy này)' : ' (chỉ trong tab này — đóng tab là quên)'}. Tiền được trừ vào tài khoản API của bạn, mỗi kịch bản khoảng vài nghìn token.`; }
  else { b.textContent = '🔴 Chưa kết nối Claude'; m.textContent = 'Trang đang mở ngoài Claude. Nhập API key Claude để dùng các nút ✨ Viết kịch bản, mô phỏng, lọc bình luận, rút bài học, dịch. Xem game và quay video vẫn chạy không cần key.'; }
}
function setupApiForm() {
  document.querySelectorAll('[name=ai-pick]').forEach(r => r.onchange = () => { if (r.checked) { prefs.set({ aiMode: r.value }); renderAiBadge(); } });
  const sel = $('api-model'); sel.textContent = '';
  for (const m of MODELS) { const o = el('option', null, m.label); o.value = m.id; sel.append(o); }
  const other = el('option', null, '✏️ Model khác (tự nhập)…'); other.value = '__other'; sel.append(other);
  const p = prefs.get();
  if (MODELS.some(m => m.id === p.model)) sel.value = p.model; else { sel.value = '__other'; $('api-model-other').value = p.model; }
  $('api-model-other').hidden = sel.value !== '__other';
  sel.onchange = () => { $('api-model-other').hidden = sel.value !== '__other'; if (sel.value !== '__other') { prefs.set({ model: sel.value }); renderAiBadge(); } };
  $('api-model-other').onchange = () => { const v = $('api-model-other').value.trim(); if (v) { prefs.set({ model: v }); renderAiBadge(); } };
  const k = apiKey.get(); $('api-key').value = k; $('key-remember').checked = !k || apiKey.remembered();
  $('key-eye').onclick = () => { const i = $('api-key'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; $('key-eye').setAttribute('aria-pressed', String(show)); $('key-eye').textContent = show ? '🙈' : '👁'; };
  $('key-form').onsubmit = async ev => {
    ev.preventDefault();
    const key = $('api-key').value.trim(); const ks = $('key-status');
    const model = sel.value === '__other' ? ($('api-model-other').value.trim() || DEFAULT_MODEL) : sel.value;
    if (!key) { ks.textContent = 'Dán API key vào ô trên trước đã.'; ks.dataset.kind = 'err'; return; }
    $('key-save').disabled = true; ks.dataset.kind = ''; ks.textContent = '⏳ Đang kiểm tra key với Claude…';
    try {
      const used = await testKey(key, model);
      apiKey.set(key, $('key-remember').checked); prefs.set({ model });
      ks.textContent = `✅ Kết nối được (${used}). Đã lưu — giờ bấm ✨ Viết kịch bản & chơi.`; ks.dataset.kind = 'ok';
      busy(false); renderAiBadge();
    } catch (e) { ks.textContent = '❌ ' + errText(e); ks.dataset.kind = 'err'; }
    finally { $('key-save').disabled = false; }
  };
  $('key-clear').onclick = () => { apiKey.clear(); $('api-key').value = ''; $('key-status').textContent = 'Đã xoá key khỏi trình duyệt này.'; $('key-status').dataset.kind = 'ok'; renderAiBadge(); };
}

function fillLiveVoices() {
  const sel = $('live-voice'); const want = prefs.get().liveVoice; sel.textContent = '';
  const list = tts?.kind === 'claude' ? CLAUDE_VOICES.map(([id, label]) => ({ id, label })) : [{ id: '', label: 'Mặc định của trình duyệt' }, ...browserVoices()];
  for (const v of list) { const o = el('option', null, v.label); o.value = v.id; sel.append(o); }
  sel.value = list.some(v => v.id === want) ? want : '';
  const noVi = tts?.kind === 'browser' && !browserVoices().some(v => /^vi/i.test(v.lang));
  $('live-note').textContent = tts?.kind === 'claude' ? 'Giọng Claude đọc trực tiếp khi bấm ▶. Video xuất ra dùng giọng ở tab 🎙 Giọng xuất video.'
    : noVi ? 'Máy chưa có giọng tiếng Việt cho trình duyệt. Windows: Cài đặt → Thời gian & ngôn ngữ → Giọng nói → thêm "Tiếng Việt"; hoặc mở trang bằng Microsoft Edge (có giọng HoaiMy/NamMinh online).'
    : 'Giọng của trình duyệt — chỉ để xem trước khi bấm ▶. Video xuất ra dùng giọng ở tab 🎙 Giọng xuất video.';
}
function setupVoiceForm() {
  const p = prefs.get();
  $('live-rate').value = p.rate; $('live-rate-v').textContent = '×' + Number(p.rate).toFixed(2);
  $('live-rate').oninput = () => { prefs.set({ rate: +$('live-rate').value }); $('live-rate-v').textContent = '×' + Number($('live-rate').value).toFixed(2); };
  $('live-voice').onchange = () => prefs.set({ liveVoice: $('live-voice').value });
  $('live-test').onclick = () => { if (!tts) return; voiceOn = true; tts.speak([{ text: SAMPLE_LINE, language: 'vi', id: 'test', rate: 1.05 }]).catch(e => status('Không đọc được: ' + (e?.code || ''), 'err')); };
  onVoicesChanged(() => { if (tts?.kind === 'browser') fillLiveVoices(); });

  const sel = $('vn-voice'); sel.textContent = '';
  const groups = [['⭐ Gợi ý của VieNeu', v => v.featured], ['Giọng miền Bắc', v => !v.featured && v.region === 'Bắc'], ['Giọng miền Trung', v => !v.featured && v.region === 'Trung'], ['Giọng miền Nam', v => !v.featured && v.region === 'Nam']];
  for (const [label, f] of groups) {
    const g = document.createElement('optgroup'); g.label = label;
    for (const v of VOICES.filter(f)) { const o = el('option', null, voiceLabel(v).replace(/^⭐ /, '') + (v.featured ? ` (${v.region})` : '')); o.value = v.name; g.append(o); }
    if (g.children.length) sel.append(g);
  }
  sel.value = voiceInfo(p.exportVoice) ? p.exportVoice : 'Thiện Minh';
  const desc = () => { const v = voiceInfo(sel.value); $('vn-desc').textContent = v ? `Giọng ${v.gender} miền ${v.region}, phong cách ${v.style}.` : ''; };
  desc(); sel.onchange = () => { prefs.set({ exportVoice: sel.value }); desc(); $('vn-audio').hidden = true; updateExportButtons(); };
  $('vn-test').onclick = previewVieneu;
}
async function previewVieneu() {
  const voice = $('vn-voice').value, a = $('vn-audio'), btn = $('vn-test'), note = $('vn-note');
  if (!localSrv) { note.textContent = 'Nghe thử giọng VieNeu cần mở trang bằng cách bấm đúp CHAY_GAME — VieNeu chạy trên máy bạn.'; return; }
  btn.disabled = true; note.textContent = `⏳ Đang tạo mẫu giọng "${voice}"… lần đầu máy sẽ cài VieNeu và tải mô hình (vài phút), các lần sau vài giây.`;
  try {
    const blob = await local.call('voice-sample?voice=' + encodeURIComponent(voice));
    a.src = URL.createObjectURL(blob); a.hidden = false; await a.play().catch(() => { }); note.textContent = `🔊 Mẫu giọng ${voice}.`;
  } catch (e) { note.textContent = '❌ ' + errText(e); }
  finally { btn.disabled = false; }
}

// ---------------- 🖥 máy của bạn: xuất MP4, hàng đợi, video, cập nhật (tools/gss.py) ----------------
let serverStories = [];
const KIND = { vieneu: 'giọng VieNeu', tam: 'giọng tạm', ab: 'thử hook A/B', long: 'bản YouTube' };
const mmss = s => `${Math.floor(s / 60)} phút ${Math.round(s % 60)} giây`;
function exportVoice() { return $('vn-voice').value || prefs.get().exportVoice; }
const OLD_IDS = new Set(['toan-ly', 'gioi-kho']);   // 2 kịch bản mẫu đời đầu: không có story JSON nhưng máy vẫn xuất được
const exportable = e => !!e?.story || OLD_IDS.has(e?.id);
function updateExportButtons() {
  const can = !!localSrv && exportable(cur);
  $('export-vn').hidden = !can; $('export-tam').hidden = !can; $('export-ab').hidden = !can || !cur.story?.variants?.length;
  if (can) $('export-vn').textContent = `🎬 Xuất MP4 — giọng ${exportVoice()}`;
  if ($('bvoice')) $('bvoice').textContent = exportVoice();
}
async function sendExport(story, engine, v = 0) {
  let sb = ''; try { sb = storyboardMarkdown(compileStory(story)); } catch (e) { }
  return local.call('export', { method: 'POST', body: JSON.stringify({ story: { ...story, voice: exportVoice() }, voice: engine === 'vieneu' ? exportVoice() : null, engine, variant: v, storyboard: sb }) });
}
async function exportVideo(engine) {
  if (!exportable(cur) || !localSrv) return;
  try {
    const r = cur.story ? await sendExport(engine === 'ab' ? cur.story : storyOf(cur), engine, engine === 'ab' ? 0 : variant)
      : await local.call('export', { method: 'POST', body: JSON.stringify({ builtin: cur.id, engine, voice: engine === 'vieneu' ? exportVoice() : null }) });
    status(r.position > 1 ? `🎬 Đã thêm vào hàng đợi (thứ ${r.position}): ${r.name}` : `🎬 Máy đang bắt đầu xuất: ${r.name}`, 'ok');
    pollJob(true);
  } catch (e) { status('Không xuất được: ' + errText(e), 'err'); }
}
let jobTimer = null, lastDone;   // undefined = chưa hỏi máy lần nào; null = máy chưa làm xong video nào
async function pollJob(now) {
  clearTimeout(jobTimer);
  let j; try { j = await local.call('job'); } catch (e) { jobTimer = setTimeout(pollJob, 5000); return; }
  const r = j.running, h = j.history?.[0], box = $('pc-job'); box.textContent = '';
  if (r) box.append(el('p', 'qitem', `⏳ Đang làm: ${r.title} (${KIND[r.kind] || r.kind}${r.voice ? ' ' + r.voice : ''}) — ${r.step || '…'} · ${mmss(r.elapsed || 0)}`));
  j.queue.forEach((q, i) => box.append(el('p', 'qitem', `🕒 Chờ ${i + 1}: ${q.title} (${KIND[q.kind] || q.kind}${q.voice ? ' ' + q.voice : ''})`)));
  for (const x of (j.history || []).slice(0, 4)) box.append(el('p', 'qitem', x.state === 'done' ? `✅ ${x.title} — xong sau ${mmss(x.secs || 0)}: ${(x.outs || []).join(', ')}` : `❌ ${x.title}: ${x.error}`));
  if (!r && !j.queue.length && !(j.history || []).length) box.append(el('p', 'muted', 'Chưa có video nào đang xuất.'));
  $('q-clear').hidden = !j.queue.length;
  const waiting = j.queue.length + (r ? 1 : 0);
  setBadge('videos', r ? '⏳ ' + waiting : '', 'busy'); setSubCount('videos', 'queue', waiting);
  // dòng ngắn cạnh nút xuất
  $('job').hidden = !r && !h;
  $('job-text').textContent = r ? `⏳ ${r.title}: ${r.step || '…'} (${mmss(r.elapsed || 0)})${j.queue.length ? ` · còn ${j.queue.length} video chờ` : ''}`
    : h?.state === 'done' ? `✅ Xong: ${(h.outs || []).join(', ')}` : h ? `❌ ${h.error}` : '';
  $('job-open').hidden = !!r || h?.state !== 'done';
  const key = h ? h.ended : null;
  if (key !== lastDone) {
    if (lastDone !== undefined || now) loadVideos();
    if (lastDone !== undefined && h?.state === 'done' && !r) status(`✅ Xong video "${h.title}". Làm video tiếp: chọn kịch bản khác trong danh sách (hoặc viết ý tưởng mới) rồi bấm 🎬 Xuất MP4 — có thể bấm nhiều video, máy làm lần lượt.`, 'ok');
    lastDone = key;
  }
  jobTimer = setTimeout(pollJob, r || j.queue.length ? 2000 : 10000);   // rảnh vẫn hỏi thưa: không bỏ lỡ việc vừa thêm (kể cả từ tab khác)
}
async function loadVideos() {
  let v; try { v = (await local.call('videos')).videos; } catch (e) { return; }
  const box = $('vids'); box.textContent = '';
  if (!v.length) { box.append(el('p', 'muted', 'Chưa có video nào trong thư mục out/.')); return; }
  for (const x of v) {
    const row = el('div', 'vid'); const cb = el('input'); cb.type = 'checkbox'; cb.value = x.name; cb.setAttribute('aria-label', 'Chọn ' + x.name);
    const nm = el('div', 'nm', x.name); nm.append(el('small', null, `${(x.size / 1048576).toFixed(1)} MB · ${new Date(x.mtime * 1000).toLocaleString('vi-VN')}`));
    const acts = el('div', 'acts'); const url = '/out/' + encodeURIComponent(x.name);
    const view = el('a', null, '▶ Xem'); view.href = url; view.target = '_blank'; view.rel = 'noopener';
    const dl = el('a', null, '⬇ Tải'); dl.href = url; dl.download = x.name;
    acts.append(view, dl, tiktokButton(x.name));
    for (const f of x.files || []) { const a = el('a', null, f.includes('caption') ? '📝 Caption' : f.includes('phan canh') ? '🎞 Phân cảnh' : '📑 Chương'); a.href = '/out/' + encodeURIComponent(f); a.target = '_blank'; a.rel = 'noopener'; acts.append(a); }
    row.append(cb, nm, acts); box.append(row);
  }
}
function renderBatchList() {
  const box = $('batch-list'); if (!box) return; const was = new Set([...box.querySelectorAll('input:checked')].map(i => i.value)); box.textContent = '';
  for (const e of allEntries().filter(e => e.story)) {
    const l = el('label'); const cb = el('input'); cb.type = 'checkbox'; cb.value = e.id; cb.checked = was.has(e.id);
    l.append(cb, el('span', null, e.title)); box.append(l);
  }
}
async function batchExport() {
  const ids = [...$('batch-list').querySelectorAll('input:checked')].map(i => i.value);
  if (!ids.length) { $('pc-note').textContent = 'Chọn ít nhất một kịch bản.'; return; }
  const kind = document.querySelector('input[name=bkind]:checked').value; let n = 0;
  for (const id of ids) { const e = allEntries().find(x => x.id === id); if (!e?.story) continue; try { await sendExport(e.story, kind); n++; } catch (err) { $('pc-note').textContent = '❌ ' + errText(err); } }
  $('pc-note').textContent = `📚 Đã thêm ${n} video vào hàng đợi.`; pollJob(true);
}
async function compileLong() {
  const files = [...$('vids').querySelectorAll('input:checked')].map(i => i.value);
  if (files.length < 2) { $('pc-note').textContent = 'Tích chọn ít nhất 2 video ở danh sách trên (theo thứ tự từ trên xuống).'; return; }
  try { const r = await local.call('compile', { method: 'POST', body: JSON.stringify({ files, name: $('long-name').value.trim() || 'Tuyen tap' }) }); $('pc-note').textContent = `📺 Đã thêm vào hàng đợi: ${r.name}`; pollJob(true); }
  catch (e) { $('pc-note').textContent = '❌ ' + errText(e); }
}
async function loadServerStories() {
  if (!localSrv) return;
  try {
    const list = (await local.call('stories')).stories;
    const builtin = new Set(BUILTIN.map(b => b.id)); const strip = s => JSON.stringify({ ...s, voice: undefined });
    const seen = new Set([...saved, ...BUILTIN].filter(x => x.story).map(x => strip(x.story)));
    serverStories = list.filter(x => { const k = strip(x.story); if (builtin.has(x.id) || seen.has(k)) return false; seen.add(k); return true; })
      .map(x => ({ id: 'f:' + x.id, title: '💻 ' + x.title, story: x.story }));
    renderList();
  } catch (e) { }
}
let pingFails = 0;
function heartbeat() {
  setInterval(async () => {
    try { const r = await local.call('ping'); pingFails = 0; $('offline').hidden = true; $('pc-badge').textContent = '🖥 Máy: đã kết nối'; if (r.boot !== localSrv.boot) location.replace('/web/khoi-dong.html'); }
    catch (e) { if (++pingFails >= 2) { $('offline').hidden = false; $('pc-badge').textContent = '🔴 Máy: phần mềm đã tắt'; } }
  }, 20000);
}
function setupMachine() {
  $('pc-card').hidden = false; revealLocal(); $('pc-badge').hidden = false; $('pc-badge').textContent = '🖥 Máy: đã kết nối'; heartbeat(); pollJob(true); loadVideos(); loadServerStories(); renderBatchList();
  setupAutopost(); setupPipeline(); setupTemplates({ localSrv: true }); setupIdeaList(); setupHocTro();
  $('ag-pipe').onclick = () => showTab('pipeline');
  setupAgent({
    sync: () => ({ titles: saved.flatMap(s => [s.title, s.story?.idea]).filter(Boolean), bible: prefs.get().bible || '', lessons }),
    browserKey: () => apiKey.get(),
    useIdea: text => { showTab('studio'); showSub('create', 'one'); $('idea').value = text; $('idea').focus(); },
  });
  $('q-clear').onclick = async () => { await local.call('queue-clear', { method: 'POST', body: '{}' }).catch(() => { }); pollJob(); };
  $('b-all').onclick = () => $('batch-list').querySelectorAll('input').forEach(i => i.checked = true);
  $('b-none').onclick = () => $('batch-list').querySelectorAll('input').forEach(i => i.checked = false);
  $('batch-export').onclick = batchExport; $('long-go').onclick = compileLong;
  $('vids-manual').onclick = () => { const v = [...$('vids').querySelectorAll('input:checked')].map(i => i.value); if (!v.length) { $('pc-note').textContent = 'Tích chọn các video bạn đã tự đăng trong danh sách trên.'; return; } markManual(v).then(() => { $('vids').querySelectorAll('input:checked').forEach(i => i.checked = false); $('pc-note').textContent = '✋ Đã đánh dấu đã đăng tay — các video này không tự vào hàng chờ đăng TikTok nữa.'; }); };
  $('pc-open').onclick = () => local.call('open-out', { method: 'POST', body: '{}' }).catch(() => { });
  $('pc-setup').onclick = async () => { try { await local.call('setup', { method: 'POST', body: JSON.stringify({ reset: true }) }); location.replace('/web/khoi-dong.html'); } catch (e) { $('pc-note').textContent = '❌ ' + errText(e); } };
  $('pc-update').onclick = async () => {
    if (!confirm('Tải bản mới nhất từ GitHub rồi khởi động lại phần mềm? Kịch bản và video của bạn được giữ nguyên.')) return;
    try {
      await local.call('update', { method: 'POST', body: '{}' }); $('pc-note').textContent = '⬆️ Đang tải bản mới… trang sẽ tự tải lại khi xong.';
      const wait = setInterval(async () => {
        try {
          const i = await local.call('info'), u = i.update || {};
          if (i.boot !== localSrv.boot) location.replace('/web/khoi-dong.html');
          else if (u.state === 'error') { clearInterval(wait); $('pc-note').textContent = '❌ Cập nhật lỗi: ' + u.error; }
          else if (u.state === 'uptodate') { clearInterval(wait); $('pc-note').textContent = '✅ ' + u.msg; }
          else if (u.msg) $('pc-note').textContent = '⬆️ ' + u.msg + ' — trang sẽ tự tải lại khi xong.';
        } catch (e) { }
      }, 1500);
    } catch (e) { $('pc-note').textContent = '❌ ' + errText(e); }
  };
  $('pc-quit').onclick = async () => {
    if (!confirm('Tắt phần mềm trên máy? (Video đang xuất sẽ dừng.) Muốn dùng lại thì bấm đúp CHAY_GAME.')) return;
    await local.call('quit', { method: 'POST', body: '{}' }).catch(() => { });
    stop(); halted = true; clearTimeout(jobTimer); document.body.textContent = ''; const m = el('main'); m.style.cssText = 'max-width:560px;margin:15vh auto;padding:0 20px;text-align:center';
    m.append(el('h1', null, '⏻ Đã tắt Game So Sánh'), el('p', null, 'Muốn dùng lại: bấm đúp file CHAY_GAME. Có thể đóng tab này.')); document.body.append(m);
  };
  const lb = $('pc-logbox'); let logTimer = null;
  const loadLog = async () => { try { $('pc-log').textContent = (await local.call('log')).lines.join('\n'); $('pc-log').scrollTop = 1e9; } catch (e) { } };
  lb.ontoggle = () => { clearInterval(logTimer); if (lb.open) { loadLog(); logTimer = setInterval(loadLog, 3000); } };
}

async function bootStudio() {
  $('studio').hidden = false; setupTabs(); setupTemplates({ localSrv: false });
  await fonts();
  saved = await localStore().listStories(); renderList();
  $('play').onclick = () => playing ? stop() : play();
  $('seek').oninput = () => { t = +$('seek').value; if (playing) { stop(); play(); } };
  $('gen').onclick = generate;
  $('idea').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) generate(); };
  $('rec').onclick = () => rec ? rec.stop() : record();
  $('voice').onclick = () => { voiceOn = !voiceOn; $('voice').textContent = voiceOn ? '🔊 Giọng đọc' : '🔇 Giọng đọc'; $('voice').setAttribute('aria-pressed', String(voiceOn)); if (!voiceOn && tts) { try { tts.stop(); } catch (e) { } if (eng) eng.liveCaption = undefined; } };
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify({ ...storyOf(cur), voice: exportVoice() }, null, 1)); status(`Đã chép kịch bản JSON (kèm giọng ${exportVoice()}) — dán vào chat để Claude xuất MP4.`, 'ok'); } catch (e) { status('Không chép được.', 'err'); } };
  $('variant').onclick = () => { const nv = cur?.story?.variants?.length || 0; if (!nv) return; variant = (variant + 1) % (nv + 1); load(cur, true); };
  $('english').onclick = translateCurrent; $('direct').onclick = directCurrent; $('remap').onclick = () => rerollMap($('map-sel').value || null).catch(e => status('Không đổi được bản đồ: ' + errText(e), 'err'));
  $('map-sel').onchange = () => rerollMap($('map-sel').value || null).catch(e => status('Không đổi được bản đồ: ' + errText(e), 'err'));
  $('div-sel').onchange = () => changeDivider($('div-sel').value).catch(e => status('Không đổi được ranh giới: ' + errText(e), 'err'));
  const sbShow = show => { $('sb-wrap').hidden = !show; $('script').hidden = show; $('sb-toggle').setAttribute('aria-selected', String(show)); $('sb-off').setAttribute('aria-selected', String(!show)); if (show) renderStoryboard(); };
  $('sb-toggle').onclick = () => sbShow(true); $('sb-off').onclick = () => sbShow(false);
  $('sb-copy').onclick = async () => { try { await navigator.clipboard.writeText(storyboardMarkdown(curScn)); status('📋 Đã chép bảng phân cảnh (Markdown) — dán vào Notion, Google Docs hoặc chat.', 'ok'); } catch (e) { status('Không chép được.', 'err'); } };
  $('sb-csv').onclick = () => { try { downloads.save({ filename: `${fileBase()} - phan canh.csv`, data: new Blob([storyboardCSV(curScn)], { type: 'text/csv' }) }); } catch (e) { status('Không tải được.', 'err'); } };
  const p0 = prefs.get(); $('bible').value = p0.bible || ''; $('review').checked = p0.review !== false; $('bible-badge').hidden = !(p0.bible || '').trim();
  $('bible').oninput = () => { prefs.set({ bible: $('bible').value }); $('bible-badge').hidden = !$('bible').value.trim(); };
  $('bible').onchange = () => { if (localSrv) syncAgent(); };
  $('review').onchange = () => prefs.set({ review: $('review').checked });
  $('p-sim-cancel').onclick = () => { pendingSim.set(null); pnote('Đã huỷ mô phỏng đang chờ. Bấm 📋 để bắt đầu lại.', ''); };
  $('simulate').addEventListener('change', renderFreeSteps); renderFreeSteps();
  $('p-copy').onclick = copyStoryPrompt; $('p-review').onclick = copyReviewPrompt; $('p-import').onclick = () => importPasted().catch(e => pnote('❌ ' + errText(e), 'err'));
  $('batch-go').onclick = generateBatch; $('c-go').onclick = pickComments; $('learn').onclick = learn; $('m-form').onsubmit = saveMetric;
  $('export-vn').onclick = () => exportVideo('vieneu'); $('export-tam').onclick = () => exportVideo('tam'); $('export-ab').onclick = () => exportVideo('ab');
  $('job-open').onclick = () => local.call('open-out', { method: 'POST', body: '{}' }).catch(() => { });
  document.querySelectorAll('.idea-chips .chip').forEach(c => c.onclick = () => { $('idea').value = c.textContent; $('idea').focus(); });
  setupApiForm(); setupVoiceForm(); renderAiBadge();
  requestAnimationFrame(loop);
  const start = allEntries().find(e => e.id === location.hash.slice(1)) || allEntries()[0];
  await load(start); renderMetrics();

  const ttsOpts = () => ({ voice: prefs.get().liveVoice, rate: prefs.get().rate });
  // Máy đang bận (quay video) có thể trả lời chậm/lỗi lúc mở trang → thử lại vài lần thay vì ẩn hẳn nút xuất.
  const connectLocal = async () => {
    let info = await local.info();
    for (let i = 0; !info && i < 5 && /^(localhost|127\.0\.0\.1)$/.test(location.hostname); i++) { await new Promise(r => setTimeout(r, 3000)); info = await local.info(); }
    return info;
  };
  connectLocal().then(info => {
    localSrv = info; updateExportButtons();
    $('vn-note').textContent = info ? `Nghe thử rồi bấm "🎬 Xuất MP4" dưới kịch bản — máy tự làm video.${info.vieneu ? '' : ' (VieNeu tự cài ở lần dùng đầu, vài phút.)'}`
      : 'Nghe thử & xuất MP4 cần mở trang bằng cách bấm đúp file CHAY_GAME trên máy tính. Cách khác: bấm "📋 Chép kịch bản JSON" rồi dán vào chat để Claude xuất.';
    $('vn-test').disabled = !info;
    if (info) { if (info.setup === 'running') { location.replace('/web/khoi-dong.html'); return; } setupMachine(); }
  });
  if (window.claude?.use) {
    inClaude = true;
    claudeInit = Promise.all(['db', 'tts', 'sample', 'downloads'].map(n => Promise.resolve(claude.use(n)).catch(() => null)));
    const [db, t1, smp, dl] = await claudeInit; claudeInit = null;
    if (db) store = claudeStore(db);
    await loadSaved(); renderList(); renderMetrics();
    if (dl) downloads = dl;
    claudeSample = smp;
    tts = t1 ? claudeTTS(t1, ttsOpts) : browserTTS(ttsOpts);
  } else {
    await loadSaved(); renderList(); renderMetrics();
    tts = browserTTS(ttsOpts);
  }
  if (tts) {
    tts.onLine(({ id }) => { if (!eng || !playing) return; const sc = eng.sceneAt(t); const c = sc.voTiming?.chunks?.[+id]; if (c) eng.liveCaption = { text: c.text, t0: t - sc.start, t1: t - sc.start + (c.t1 - c.t0) }; });
    tts.onState(({ state }) => { if (state === 'idle' && eng) eng.liveCaption = null; });
  } else { $('voice').hidden = true; $('live-box').hidden = true; }
  fillLiveVoices(); renderAiBadge();
  if (!aiReady()) { openSettings(false); status('Chưa kết nối Claude — mở ⚙️ Cài đặt ở thanh bên để nhập API key. Xem các video mẫu thì không cần.', ''); }
}

(capture ? bootCapture : bootStudio)();
