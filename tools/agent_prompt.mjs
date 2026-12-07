// Cầu nối Node cho 🤖 Agent (tools/agent.py): dùng ĐÚNG prompt, kiểm tra kịch bản và bảng phân cảnh của trang web,
// để kịch bản agent viết giống hệt kịch bản viết trên trang.
// usage: node tools/agent_prompt.mjs <write|review|check|hint>  < input.json  > output.json
//   write  {idea, recent?:[story], bible?, lessons?:[str], credit?} → {system, user}
//   review {story, bible?}                                         → {system, user}
//   check  {story}                                                 → {ok, error?, storyboard?, title?}
//   hint   {recent:[story]}                                        → {hint}
//   tpl    {cfg:{on,short,items,last}, idea}                       → {id, name, prompt} | {} — 📝 prompt mẫu ngẫu nhiên đã điền ý tưởng
//   tpl_idea {idea, story, name}                                   → {idea, story} — ý tưởng + câu chuyện gửi sang bước viết JSON
//   map    {biome, recent:[story]}                                 → {seed} bản đồ mới khác kiểu các video gần đây (src/mapgen.js newMap)
//   external / external_review: như write / review nhưng là prompt dán vào ChatGPT (một khối, kèm dặn trả về ```json```) → {prompt}
import { SYSTEM, buildRequest, directorReviewRequest, externalRequest, externalReviewRequest } from '../src/prompt.js';
import { recentHint } from '../src/variety.js';
import { compileStory } from '../src/story.js';
import { storyboardMarkdown } from '../src/storyboard.js';
import { newMap } from '../src/mapgen.js';
import { pickTemplate, fillTemplate, ideaWithStory, cleanStory } from '../src/templates.js';

const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const inp = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
const entries = list => (Array.isArray(list) ? list : []).filter(s => s && typeof s === 'object').map(story => ({ story, title: story.title }));
// Prompt của trang = SYSTEM + phần riêng. Tách ra để agent gửi SYSTEM làm "system" có cache (rẻ hơn ~10 lần ở lần gọi sau).
const split = full => full.startsWith(SYSTEM) ? { system: SYSTEM, user: full.slice(SYSTEM.length).trim() } : { system: '', user: full };

const mode = process.argv[2];
let out;
if (mode === 'write') {
  const recent = recentHint(entries(inp.recent));
  out = split(buildRequest(String(inp.idea || ''), { recent, bible: inp.bible || '', lessons: inp.lessons || [], credit: inp.credit || '' }));
} else if (mode === 'external') {
  out = { prompt: externalRequest(String(inp.idea || ''), { recent: recentHint(entries(inp.recent)), bible: inp.bible || '', lessons: inp.lessons || [], credit: inp.credit || '' }) };
} else if (mode === 'external_review') {
  out = { prompt: externalReviewRequest(inp.story, { bible: inp.bible || '' }) };
} else if (mode === 'review') {
  out = split(directorReviewRequest(inp.story, { bible: inp.bible || '' }));
} else if (mode === 'check') {
  try {
    const scn = compileStory(inp.story);
    out = { ok: true, title: inp.story?.title || '', storyboard: storyboardMarkdown(scn) };
  } catch (e) { out = { ok: false, error: String(e?.message || e) }; }
} else if (mode === 'hint') {
  out = { hint: recentHint(entries(inp.recent)) };
} else if (mode === 'tpl') {
  const t = pickTemplate(inp.cfg || {});
  out = t ? { id: t.id, name: t.name, prompt: fillTemplate(t.text, String(inp.idea || ''), { short: inp.cfg?.short !== false }) } : {};
} else if (mode === 'tpl_idea') {
  const story = cleanStory(inp.story);
  out = { story, idea: ideaWithStory(String(inp.idea || ''), story, String(inp.name || '')) };
} else if (mode === 'map') {
  out = newMap(String(inp.biome || 'island'), Array.isArray(inp.recent) ? inp.recent : []);
} else { console.error('mode phải là write | review | check | hint | map'); process.exit(2); }
process.stdout.write(JSON.stringify(out));
