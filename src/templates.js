// 📝 Prompt mẫu của chủ kênh: nhiều prompt "viết câu chuyện từ MỘT ý tưởng". Mỗi lần viết kịch bản (nút ✨ trên trang,
// ChatGPT chép/dán, 🤖 agent) máy lấy NGẪU NHIÊN một prompt đang bật, điền ý tưởng vào chỗ trống ở cuối prompt
// → AI viết CÂU CHUYỆN (lời kể) → bước sau chuyển câu chuyện đó thành kịch bản game JSON (video 1–3 phút) như cũ.
// Không dùng DOM — trang web (src/tplui.js, src/main.js) và agent (tools/agent_prompt.mjs) cùng dùng.

// Chỗ điền ý tưởng: "[DÁN Ý TƯỞNG … VÀO ĐÂY]", "[Ý TƯỞNG]", "{{Ý TƯỞNG}}", "{{idea}}"… (lấy chỗ cuối cùng).
const SLOT = /\[[^\[\]\n]{0,120}?(?:Ý\s*TƯỞNG|Y\s*TUONG|IDEA)[^\[\]\n]{0,120}?\]|\{\{\s*(?:Ý\s*TƯỞNG|Y\s*TUONG|IDEA)\s*\}\}/gi;

// Kênh làm video 1–3 phút: báo thời lượng ngay trong ý tưởng (prompt mẫu thường dặn "nếu ý tưởng ghi thời lượng thì ưu tiên").
export const SHORT_NOTE = 'Thời lượng: video TikTok dài từ hơn 1 phút tới dưới 3 phút — viết câu chuyện khoảng 300–600 chữ (ý tưởng đơn giản viết ngắn, câu chuyện nhiều biến cố viết dài hơn), 2–4 nhân vật chính, 8–15 nhịp diễn biến; trọn vẹn cảm xúc, không cắt cụt.';

/** Vị trí chỗ điền ý tưởng (chỗ cuối cùng) hoặc null. */
export function slotOf(text) {
  let m, last = null; SLOT.lastIndex = 0;
  while ((m = SLOT.exec(String(text || '')))) last = { at: m.index, len: m[0].length, text: m[0] };
  return last;
}

/** Ghép prompt mẫu + ý tưởng. Có chỗ điền → thay vào đó; không có → thêm vào cuối dưới dòng "Ý TƯỞNG ĐẦU VÀO:". */
export function fillTemplate(text, idea, { short = true } = {}) {
  const t = String(text || '').replace(/\s+$/, ''), idea_ = String(idea || '').trim(), s = slotOf(t);
  const tail = s ? t.slice(s.at + s.len) : '', inline = /\S/.test(tail);   // chỗ điền nằm giữa câu → ghi thời lượng trong ngoặc
  const body = idea_ + (!short ? '' : inline ? ` (${SHORT_NOTE.replace(/\.$/, '')})` : '\n\n' + SHORT_NOTE);
  return s ? t.slice(0, s.at) + body + tail : `${t}\n\nÝ TƯỞNG ĐẦU VÀO:\n\n${body}`;
}

export const activeTemplates = cfg => (cfg?.on !== false ? (cfg?.items || []).filter(x => x && x.on !== false && String(x.text || '').trim().length >= 40) : []);

/** Chọn ngẫu nhiên 1 prompt mẫu đang bật (tránh lặp lại prompt vừa dùng nếu còn prompt khác). → mục hoặc null. */
export function pickTemplate(cfg, rand = Math.random) {
  const list = activeTemplates(cfg); if (!list.length) return null;
  const pool = list.length > 1 ? list.filter(x => x.id !== cfg.last) : list;
  return pool[Math.floor(rand() * pool.length)] || list[0];
}

/** Ý tưởng gửi sang bước viết kịch bản JSON: ý tưởng gốc + câu chuyện AI vừa viết theo prompt mẫu. */
export function ideaWithStory(idea, story, name = '') {
  return `${String(idea || '').trim()}\n\nCÂU CHUYỆN GỐC (biên kịch đã viết theo prompt mẫu${name ? ` «${name}»` : ''} của chủ kênh). Chuyển câu chuyện này thành kịch bản game (video 1–3 phút, 7–16 cảnh — mỗi nhịp của câu chuyện thành 1 cảnh, cảnh cảm xúc cho dài 9–14 giây): giữ hook, tên và tính cách nhân vật chính, mục tiêu, các biến cố, chi tiết cài cắm rồi thu hồi, cú lật, cao trào và câu hỏi kết; giữ nhiều lời kể và lời thoại hay của câu chuyện trong vo, kể bằng hình ảnh (các phe = các nhóm nhân vật đối lập trong truyện). Chỉ đổi khi trái với cấu trúc JSON / giá trị cho phép:\n${String(story || '').trim().slice(0, 7000)}`;
}

/** Bỏ phần thừa ChatGPT/Claude hay thêm quanh câu chuyện (khối ```, lời mở "Dưới đây là…"). */
export function cleanStory(text) {
  let t = String(text || '').trim().replace(/^```[\w-]*\n?|```$/g, '').trim();
  t = t.replace(/^(?:dưới đây là|đây là|sure|here is)[^\n]{0,120}:\s*\n/i, '');
  return t.trim();
}

export function newTemplate(name, text) {
  return { id: 't' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: String(name || 'Prompt mẫu').slice(0, 60), text: String(text || ''), on: true, uses: 0, created: Date.now() };
}
