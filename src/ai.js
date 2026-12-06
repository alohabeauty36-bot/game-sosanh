// Kết nối AI + dịch vụ cho trang xưởng phim, chạy được cả trong Claude lẫn ngoài Claude.
//  - Trong Claude (artifact): dùng claude.use('sample' | 'tts' | 'db' | 'downloads').
//  - Ngoài Claude (mở bằng CHAY_GAME hoặc npm run dev): gọi thẳng Claude API bằng API key người dùng
//    nhập ở thẻ "Cài đặt", đọc bằng giọng của trình duyệt, lưu dữ liệu vào localStorage, tải file bằng thẻ <a>.

export const MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 — nhanh, rẻ (khuyên dùng)' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 — viết hay nhất, đắt hơn' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 — rẻ nhất, kịch bản đơn giản hơn' },
];
export const DEFAULT_MODEL = MODELS[0].id;
const API_URL = 'https://api.anthropic.com/v1/messages';
const KEY = 'gss.apiKey', PREFS = 'gss.prefs';

// ---------------------------------------------------------------- tuỳ chọn người dùng
const safe = fn => { try { return fn(); } catch (e) { return null; } };
export const prefs = {
  get() { return { model: DEFAULT_MODEL, rate: 1.05, liveVoice: '', exportVoice: 'Thiện Minh', ...(safe(() => JSON.parse(localStorage.getItem(PREFS) || '{}')) || {}) }; },
  set(patch) { const v = { ...prefs.get(), ...patch }; safe(() => localStorage.setItem(PREFS, JSON.stringify(v))); return v; },
};
export const apiKey = {
  get() { return safe(() => sessionStorage.getItem(KEY)) || safe(() => localStorage.getItem(KEY)) || ''; },
  remembered() { return !!safe(() => localStorage.getItem(KEY)); },
  set(k, remember) { this.clear(); safe(() => (remember ? localStorage : sessionStorage).setItem(KEY, k)); },
  clear() { safe(() => localStorage.removeItem(KEY)); safe(() => sessionStorage.removeItem(KEY)); },
};
export const maskKey = k => k ? k.slice(0, 10) + '…' + k.slice(-4) : '';

// ---------------------------------------------------------------- Claude API trực tiếp
export class ApiError extends Error { constructor(code, message) { super(message); this.code = code; } }

function explain(status, body) {
  const msg = body?.error?.message || '';
  if (status === 401) return new ApiError('bad_key', 'API key không đúng hoặc đã bị thu hồi. Vào ⚙️ Cài đặt để nhập lại.');
  if (status === 403) return new ApiError('forbidden', 'API key không có quyền dùng model này. ' + msg);
  if (status === 404) return new ApiError('model', 'Không tìm thấy model — chọn model khác trong ⚙️ Cài đặt. ' + msg);
  if (status === 429 || status === 529) return new ApiError('rate_limited', 'Claude đang bận hoặc vượt giới hạn, thử lại sau ít phút.');
  if (status === 400 && /credit|billing|balance/i.test(msg)) return new ApiError('billing', 'Tài khoản API hết tín dụng — nạp thêm ở console.anthropic.com (Plans & Billing).');
  return new ApiError('api_' + status, `Lỗi Claude API (${status}): ${msg || 'không rõ'}`);
}

async function post(key, body, signal) {
  let r;
  try {
    r = await fetch(API_URL, {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError('network', 'Không kết nối được tới Claude API — kiểm tra Internet (hoặc tường lửa/VPN chặn api.anthropic.com).');
  }
  if (!r.ok) { let b = null; try { b = await r.json(); } catch (e) { } throw explain(r.status, b); }
  return r;
}

// Lấy JSON từ câu trả lời (bỏ ```json … ``` và chữ thừa trước/sau).
export function parseJson(text) {
  let s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new ApiError('bad_json', 'Claude không trả về JSON. Thử lại một lần nữa.');
  try { return JSON.parse(s.slice(a, b + 1)); }
  catch (e) { throw new ApiError('bad_json', 'JSON của Claude bị lỗi hoặc bị cắt ngang — thử lại (hoặc chọn model khác).'); }
}

// Đọc JSON người dùng dán vào (từ ChatGPT/Gemini…): chấp nhận khối ```json, chữ thừa trước/sau, dấu phẩy thừa,
// chú thích dòng; báo rõ khi bị thiếu đoạn cuối.
export function parsePastedJson(text) {
  let s = String(text || '').replace(/^\uFEFF/, '').replace(/\u00A0/g, ' ').trim();
  const fence = /```(?:json|JSON)?\s*([\s\S]*?)```/.exec(s); if (fence && fence[1].includes('{')) s = fence[1];
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0) throw new ApiError('bad_json', 'Không thấy kịch bản JSON trong đoạn đã dán. Hãy chép cả khối mã ```json mà ChatGPT trả về (nút "Copy code").');
  const body = b > a ? s.slice(a, b + 1) : s.slice(a);
  try { return JSON.parse(body); } catch (e) { }
  const loose = body.replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1');
  try { return JSON.parse(loose); } catch (e) { }
  // Đếm ngoặc để đoán có bị cắt cụt không
  let depth = 0, inStr = false, esc = false;
  for (const c of body) { if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; } else if (c === '"') inStr = true; else if (c === '{' || c === '[') depth++; else if (c === '}' || c === ']') depth--; }
  if (depth > 0 || inStr) throw new ApiError('bad_json', 'Kịch bản bị thiếu đoạn cuối (ChatGPT viết chưa xong). Nhắn ChatGPT "viết lại gọn hơn, đủ tới dấu } cuối" rồi dán lại.');
  throw new ApiError('bad_json', 'JSON bị lỗi cú pháp. Nhắn ChatGPT "kiểm tra lại, trả về JSON hợp lệ trong một khối ```json" rồi dán lại.');
}

// Đọc luồng SSE của Messages API, gọi onText với toàn bộ chữ đã nhận.
async function streamText(res, onText) {
  const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', stop = null;
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; }
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { text += ev.delta.text; onText?.({ text }); }
      else if (ev.type === 'message_delta' && ev.delta?.stop_reason) stop = ev.delta.stop_reason;
      else if (ev.type === 'error') throw explain(ev.error?.type === 'overloaded_error' ? 529 : 500, ev);
    }
  }
  return { text, stop };
}

const SHORTER = '\n\nLƯU Ý: lần trước câu trả lời quá dài nên bị cắt ngang. Lần này viết GỌN: JSON liền một dòng, không thụt lề; rút các đoạn mô tả dài (shot.prompt ≤ 300 ký tự, shot.visual ≤ 150 ký tự) còn khoảng một nửa; notes tối đa 2 ý; variants tối đa 1. Giữ đủ mọi trường bắt buộc.';

export function apiSampler(key, model = DEFAULT_MODEL) {
  return {
    kind: 'api', model,
    async text(prompt, { onText, maxTokens = 32000, signal } = {}) {
      let mt = maxTokens;
      for (;;) {
        try {
          const res = await post(key, { model, max_tokens: mt, stream: true, messages: [{ role: 'user', content: prompt }] }, signal);
          return await streamText(res, onText);
        } catch (e) {
          // Model nào cho viết ít hơn thì API báo "max_tokens: 32000 > 8192 …" → hạ xuống đúng mức đó rồi gửi lại.
          const lim = e?.code === 'api_400' && /max_tokens:\s*\d+\s*>\s*(\d+)/.exec(e.message);
          if (lim && +lim[1] < mt) { mt = +lim[1]; continue; }
          throw e;
        }
      }
    },
    async json(prompt, opts = {}) {
      let { text, stop } = await this.text(prompt, opts);
      if (stop === 'max_tokens') {   // bị cắt: tự viết lại một lần, gọn hơn
        opts.onRetry?.();
        ({ text, stop } = await this.text(prompt + SHORTER, opts));
        if (stop === 'max_tokens') throw new ApiError('too_long', 'Kịch bản vẫn quá dài dù đã viết gọn — bỏ chọn "🎬 Đạo diễn duyệt & nâng cấp" hoặc rút ngắn ý tưởng rồi thử lại.');
      }
      return parseJson(text);
    },
  };
}

// Gửi 1 yêu cầu nhỏ để kiểm tra key + model. Trả về tên model nếu ổn, ném ApiError nếu không.
export async function testKey(key, model = DEFAULT_MODEL) {
  if (!/^sk-ant-/.test(key)) throw new ApiError('bad_key', 'API key phải bắt đầu bằng "sk-ant-". Lấy key ở console.anthropic.com → API Keys.');
  const r = await post(key, { model, max_tokens: 8, messages: [{ role: 'user', content: 'Trả lời đúng một chữ: OK' }] });
  const j = await r.json(); return j.model || model;
}

// ---------------------------------------------------------------- giọng đọc của trình duyệt (khi không có Claude TTS)
export function browserVoices() {
  if (!window.speechSynthesis) return [];
  const all = speechSynthesis.getVoices();
  const vi = all.filter(v => /^vi/i.test(v.lang));
  return (vi.length ? vi : all).map(v => ({ id: v.voiceURI, label: `${v.name}${v.localService ? '' : ' (online)'} — ${v.lang}`, lang: v.lang }));
}
export function onVoicesChanged(fn) { if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', fn); }

// Bộ đọc cùng giao diện với claude.use('tts'): speak(lines) · stop() · onLine(cb) · onState(cb)
export function browserTTS(getOpts) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return null;
  let lineCb = () => { }, stateCb = () => { }, token = 0;
  return {
    kind: 'browser',
    onLine(cb) { lineCb = cb; }, onState(cb) { stateCb = cb; },
    stop() { token++; speechSynthesis.cancel(); stateCb({ state: 'idle', reason: 'viewer_stopped' }); },
    speak(lines) {
      const my = ++token; speechSynthesis.cancel();
      const arr = typeof lines === 'string' ? [{ text: lines }] : lines;
      const { voice, rate } = getOpts();
      const v = speechSynthesis.getVoices().find(x => x.voiceURI === voice);
      return new Promise((resolve, reject) => {
        arr.forEach((ln, i) => {
          const u = new SpeechSynthesisUtterance(ln.text);
          u.lang = ln.language === 'en' ? 'en-US' : (v?.lang || 'vi-VN'); if (v && ln.language !== 'en') u.voice = v;
          u.rate = Math.max(.5, Math.min(2, (ln.rate || 1) * (rate || 1) / 1.05));
          u.onstart = () => { if (my === token) { stateCb({ state: 'speaking' }); lineCb({ line: i, id: ln.id }); } };
          u.onend = () => { if (i === arr.length - 1) { if (my === token) stateCb({ state: 'idle', reason: 'completed' }); resolve(); } };
          u.onerror = e => { if (e.error === 'interrupted' || e.error === 'canceled') resolve(); else reject({ code: e.error }); };
          speechSynthesis.speak(u);
        });
      });
    },
  };
}
// Bọc claude.use('tts') để chèn giọng (buttery/airy/glassy/rounded) + tốc độ người dùng chọn.
export function claudeTTS(t, getOpts) {
  return {
    kind: 'claude',
    onLine: cb => t.onLine(cb), onState: cb => t.onState(cb), stop: () => t.stop(),
    speak(lines) {
      const { voice, rate } = getOpts();
      const arr = (typeof lines === 'string' ? [{ text: lines }] : lines).map(l => ({ ...l, ...(voice ? { voice } : {}), rate: Math.max(.7, Math.min(1.5, (l.rate || 1) * (rate || 1) / 1.05)) }));
      return t.speak(arr);
    },
  };
}
export const CLAUDE_VOICES = [['', 'Giọng mặc định của bạn'], ['buttery', 'Buttery — ấm, mượt'], ['airy', 'Airy — nhẹ, trong'], ['glassy', 'Glassy — rõ, sắc'], ['rounded', 'Rounded — tròn, dày']];

// ---------------------------------------------------------------- lưu trữ
// Giao diện chung: listStories · putStory · getLessons · setLessons · listMetrics · putMetric
export function claudeStore(db) {
  return {
    kind: 'claude',
    async listStories() {
      const snap = await db.collection('stories').orderBy('created', 'desc').limit(60).get();
      return snap.docs.map(d => { const x = d.data(); try { return { id: d.id, title: x.title, story: JSON.parse(x.story), created: x.created }; } catch (e) { return null; } }).filter(Boolean);
    },
    putStory: e => db.collection('stories').doc(e.id).set({ title: e.title, story: JSON.stringify(e.story), created: e.created }),
    async getLessons() { const ls = await db.doc('lessons/main').get(); return ls.exists ? (ls.data().items || []) : []; },
    setLessons: items => db.doc('lessons/main').set({ items, at: Date.now() }),
    async listMetrics() { const ms = await db.collection('metrics').limit(200).get(); return ms.docs.map(d => ({ id: d.id, ...d.data() })); },
    putMetric: (id, row) => db.collection('metrics').doc(id).set(row),
  };
}
export function localStore() {
  const rd = (k, d) => safe(() => JSON.parse(localStorage.getItem(k) || 'null')) ?? d;
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { throw { code: 'storage_full' }; } };
  return {
    kind: 'local',
    async listStories() { return rd('gss.stories', []); },
    async putStory(e) { const all = rd('gss.stories', []).filter(x => x.id !== e.id); all.unshift(e); wr('gss.stories', all.slice(0, 60)); },
    async getLessons() { return rd('gss.lessons', []); },
    async setLessons(items) { wr('gss.lessons', items); },
    async listMetrics() { return rd('gss.metrics', []); },
    async putMetric(id, row) { const all = rd('gss.metrics', []).filter(m => m.id !== id); all.unshift({ id, ...row }); wr('gss.metrics', all.slice(0, 200)); },
  };
}

// ---------------------------------------------------------------- tải file
export function browserDownloads() {
  return {
    async save({ filename, data }) {
      const url = URL.createObjectURL(data); const a = document.createElement('a');
      a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    },
  };
}

// ---------------------------------------------------------------- máy chủ nội bộ (tools/gss.py)
// Khi trang được mở qua CHAY_GAME, gss.py có thêm /api/... để nghe thử giọng VieNeu và xuất MP4.
export const local = {
  async call(path, opts = {}) {
    const r = await fetch('/api/' + path, { ...opts, headers: { 'X-GSS': '1', ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) } });
    const type = r.headers.get('content-type') || '';
    if (!r.ok) { let m = ''; try { m = (await r.json()).error; } catch (e) { } throw new ApiError('local_' + r.status, m || `Máy chủ nội bộ báo lỗi ${r.status}`); }
    return type.includes('json') ? r.json() : r.blob();
  },
  async info() { if (location.protocol === 'file:') return null; try { const j = await this.call('info'); return j?.app === 'game-sosanh' ? j : null; } catch (e) { return null; } },
};
