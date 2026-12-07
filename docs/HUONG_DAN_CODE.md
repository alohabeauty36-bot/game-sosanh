# Hướng dẫn code

Tài liệu này giải thích từng file, luồng dữ liệu và cách mở rộng engine. Đọc kèm [DINH_DANG_KICH_BAN.md](DINH_DANG_KICH_BAN.md).

## 1. Luồng tổng thể

```
stories/<id>.json  ──compileStory()──►  scenario  ──new Engine()──►  renderFrame(t) ──► canvas 1080×1920
 (story JSON)        src/story.js        (cảnh, máy quay,     src/engine.js         3D (WebGL) + HUD (2D)
                                          nhóm nhân vật,
                                          đạo cụ, HUD, thoại)
```

- **Tất định theo thời gian**: `Engine.renderFrame(t)` vẽ khung hình chỉ từ `t` (giây) — không có trạng thái tích lũy giữa các khung. Nhờ vậy có thể quay từng khung ở 30 fps dù máy chậm, tua bất kỳ, và quay lại một cảnh riêng lẻ.
- **Hai chế độ của trang** (`src/main.js`): `index.html?s=<id>&capture=1` là chế độ quay (tools/ gọi `window.renderFrame(t)` để lấy JPEG); không có `capture` là chế độ "xưởng phim" (web/).
- **Pipeline xuất video** (`tools/make_video.sh`): `dumplines.py` → `vo.py` → `capture.py` → `audio.py` → `final.sh`.

## 2. Engine (`src/`)

### `src/util.js` — tiện ích dùng chung
- Hàm easing (`smooth`, `easeInOut`, `easeOutBack`, `easeOutBounce`), `hash(i, seed)` (số giả ngẫu nhiên tất định), `rng(seed)`, `noise2` (value noise cho địa hình).
- `toon(color)` — vật liệu `MeshToonMaterial` 4 bậc sáng (phong cách hoạt hình), có cache theo màu.
- `samplePath(keys, t)` — nội suy máy quay giữa các khóa `{t, pos, look, fov}`.
- `textCanvasTexture(lines)` — chữ trên bảng/biển hiệu 3D.

### `src/world.js` — địa hình, bối cảnh, ranh giới
- `BIOMES` — bảng màu đất/nước/trời, kiểu cây, cờ đặc biệt (`lava`, `noWater`, `snowfall`, `volcano`) cho 6 bối cảnh.
- `buildWorld(cfg)` → `{group, heightAt(x,z), riverX, riverZ, divDist, water, sky, stars, fence, volcano, setGate, setFence, pal}`.
  - Đảo elip `rx × rz`, chiều cao = mặt nạ elip + noise; sông được khoét theo `divDist` (khoảng cách tới mạng ranh giới).
  - `divider`: `river|fence` (2 phe, đường dọc), `river3|fence3` (chữ T: ngang + nửa dưới dọc), `river4|fence4` (chữ thập).
  - Cây/đá/hoa dùng `InstancedMesh` (vài draw call cho hàng trăm cây); `clear` = các vòng tròn không trồng cây (chỗ đứng của các phe).
  - Núi lửa phía sau đảo, sông dung nham (dải phát sáng theo đường sông), biển tối khi biome `volcano`.
- Có `cfg.map` (từ `mapParams`): `landMask()` = elip méo theo bờ biển riêng + đảo nhỏ, nhưng vùng chơi (|x| ≤ ~23, z từ ~-31 tới ~24 — chỗ các phe, ô xây, cầu) luôn được giữ là đất (`protect`); đồi/hồ chỉ đặt ngoài các vòng `clear` và xa ranh giới; vùng các phe đứng phẳng hơn (`clearW`). Không có `cfg.map` → địa hình y như cũ.
- Ranh giới (`divider`): `river` (khoét lòng sông, cầu), `fence` (cọc gỗ; cổng mở = dỡ cọc quanh `gateC`; cảnh kết dỡ hết), `mountains` (`ridgeAt()`: chuỗi đỉnh nón cao 2,8–6 trên sống núi, đỉnh tuyết trừ sa mạc/núi lửa/sao Hỏa; nhánh ngang 3–4 phe là đồi thấp ≤ 1,7 để máy quay cận nhân vật phe sau nhìn qua; đèo thấp quanh `gateC`, tảng đá chắn đèo = `doors`), `wall` (tường đá theo bối cảnh, lỗ châu mai, tháp canh mái đỏ; nhánh ngang thấp; 2 cánh cổng gỗ / rào ở ngã ba = `doors`). Với núi/tường, `setGate`/`setFence(false)` chỉ ẩn `doors` (mở đường), không dỡ ranh giới; `story.js` đẩy đám đông cảnh kết ra xa đường giữa (`wide`). 2 phe: lối qua ở z = -4 (chỗ cầu, máy bay giấy).
- **Thêm bối cảnh mới**: thêm một mục vào `BIOMES` (màu + `trees`), nếu cần kiểu cây mới thì thêm nhánh `else if (T === '...')` trong phần vegetation; thêm tên vào `BIOMES` trong `src/story.js` và vào prompt.

### Lao động như thật
- Hành động mới (`ACTIONS` trong `story.js`, tư thế trong `engine.js computeCrowd`): `dig` (xẻng), `mine` (cuốc chim, giơ qua đầu rồi bổ), `chop` (rìu), `saw` (cưa tấm ván kê trước mặt), `plant` (ngồi xổm, tay chạm đất), `carry` (đi tới `G.carry.to` vác `G.load` = `plank` | `sack` màu `G.loadColor` trên đầu rồi quay về tay không). Dụng cụ là các InstancedMesh `shovel`, `pick`, `axe`, `saw`, `plank`, `sack` trong `chibi.js` (vertex colors, gốc = chỗ tay cầm); pose đặt `tool`, `toolPos`, `toolRot`, `hL`/`hR` (vị trí tay), `load`, `loadPos`.
- **Xây nhà**: công trình mới (`STRUCT`) có `construct: 1.9` → `makeProp` dựng giàn giáo quanh bounding box và cho nhà lên 3 nấc (móng → tường → mái); đống `lumber` (ván, hoặc gạch khi thời đại ≥ 2) ở mép vùng phe; mỗi công trình (tối đa 3) 2 thợ `work` + 1 thợ `carry`.
- **Xây cầu** (`bridgeBuild`, sông): mỗi đầu cầu một đống ván, 2 thợ đóng búa, 2 thợ khuân ván (phe gần đầu cầu đó).
- **Đào hầm** (`tunnel` 2 phe, `tunnelXY` 3–4 phe): prop `tunnel` (khung gỗ chống, lòng hầm khoét dần, đống đất lớn dần, xe goòng, loé sáng khi thông; `kind` mountain/ground) ở hai bên ranh giới; mỗi bên 2 thợ `mine`, 2 thợ `carry` bao đất, 1 thợ `dig`; cửa hầm giữ lại các cảnh sau (`persist`); `focus 'mid'` của cảnh đó quay chéo trước cửa hầm (`tunCam`).
- Thợ lấy từ cuối đám đông người lớn của phe (`jobs[k]` → nhóm `points`), dân số không đổi; khi có thảm họa thì thợ cũng chạy hoảng loạn.

### Làng sống động (mỗi người một việc)
- `story.js` dựng cho mỗi phe một góc sinh hoạt `village[k]`: bếp lửa nấu nồi (`cookfire`), gốc chẻ củi (`woodblock`), đàn bò (`cows`, chỉ đảo xanh/rừng); các prop này được đặt lại ở mọi cảnh sau và cảnh kết.
- Trong cảnh "bình thường" (action thuộc `CALM`, không có `merge`, phe hiện ≥ 14 người), một phần dân (tối đa 13, khoảng 35% trừ số thợ) được tách thành nhóm `life`: 1 người `cook` (khuấy nồi), 2 người `eat` quanh bếp (đêm 4 người, và ban đêm chỉ còn nấu + ăn), 3 đứa trẻ `chase` chạy vòng (scale .72), 1 người `chop` củi, 2 người `fish` ngồi câu ở bờ sông (chỉ map sông), 2 người `plant` + đàn gà (nếu có ruộng), 2 người `wander`.
- Tư thế mới `fish` (ngồi, cần câu `rod` có phao đỏ, giật cần) và `cook` (cầm muôi `ladle` khuấy vòng) trong `computeCrowd`; dụng cụ trong `chibi.js`.
- Nhà (`home`, `house`, `hutNeat`, `hutMessy`) khoảng một nửa có ống khói nhả khói (`SMOKY` trong `props.js`), ẩn khi đang xây hoặc đổ sập.

### Tương tác giữa các phe (`story.js`)
- Sự kiện kịch bản: `trade`/`tradeXY` (buôn bán), `spyXY` (X nấp bụi nhìn trộm Y), `tauntXY` (X trêu, Y tức), `greet`/`greetXY` (vẫy chào). Không có thì tự chọn cho cặp láng giềng `PAIRS[si % PAIRS.length]` (bỏ qua cảnh thảm họa, merge, xây cầu, đào hầm, máy bay giấy): một phe ăn mừng (cheer/dance/clap) còn phe kia buồn (cry/tired/sleep/angry) → `taunt`; có lối qua → `trade`; cảnh chẵn và một phe đang xây → `spy`; cảnh lẻ → `greet`.
- `border(X, Y)` cho điểm giữa ranh giới `m`, hướng `n` (X → Y), `t` (dọc ranh giới); người đứng cách ranh giới `STAND` (sông 3,9; núi 5,7; tường 3; rào 2,1).
- Lối qua `crossOf(X, Y)` chỉ tính những gì có TỪ CẢNH TRƯỚC: cầu vòm (`hadBridge`, người đi bám mặt cầu nhờ `G.deck` trong `computeCrowd`), cổng/đèo (`hadGate`, đi thẳng qua `gateC`), hầm đã đào (`tunnelsDone`, hàng phe kia được khuân ra từ cửa hầm). Không có lối qua thì `trade` = họp chợ hai bên bờ (vẫy + thùng hàng).
- Người tương tác lấy từ cuối đám đông như thợ (`jobs[k]`), có ký hiệu bay lên riêng (`sym` → fx `symbols` với `from`/`to`). Tư thế mới `peek` (ngồi nấp, nhổm lên nhìn) và prop `bush`.
- Máy quay: `focus 'mid'` của cảnh quay vào chỗ tương tác (`intCam` = [x, z, nx, nz, back, side, h]): góc qua vai từ phe X sang Y; buôn bán qua cầu quay ngang chính diện cầu; do thám ở sông/rào quay từ bên kia nhìn ngược lại (thấy mặt người ló khỏi bụi), ở tường/núi quay cao sau lưng; qua hầm dùng góc trước cửa hầm (`tunCam`). Sự kiện tương tác do kịch bản ghi tự thêm `mid` vào focus.

### Đồng hồ đếm ngược (`story.js` → `hud.js`)
- Kịch bản: `countdown: {scene, text}`; không có thì tự đặt vào cảnh cao trào `ci` nếu cảnh đó có biến cố (`climaxInfo[ci] != null`, `ci ≥ 1`), chữ mặc định "BIẾN CỐ".
- Hiện từ 2 cảnh trước cảnh biến cố: nếu nhãn cảnh có số tăng dần ("NGÀY 40" → "NGÀY 60") thì đếm theo đơn vị đó ("⏳ BÃO TỚI: CÒN 20 NGÀY"), không thì đếm giây; cảnh biến cố luôn đếm giây tới khoảnh khắc ập đến (đổi từ thời gian ảo sang thời gian thật qua `slowmo`), rồi "💥 HẾT GIỜ!" 1,5 giây. 3 giây cuối nháy đỏ-vàng và nảy theo nhịp.
- `scene.countdown = {r0, hit, sec, over, days}` (r0 = số giây còn lại lúc đầu cảnh); `scene.ticks` = [[giây, âm lượng, cao]] → `engine.sfxEvents` phát `tick` (10 giây cuối, 3 giây cuối mỗi nửa giây, cao giọng). Bong bóng thoại và bảng tên nhân vật chính lùi xuống dưới đồng hồ.

### `src/ambient.js` — sự sống nền
- `buildAmbient(world, centers)` → `{group, update(t, {night, rain})}`: 2 đàn chim bay chữ V (ban ngày, 13 giây một lượt), 7 đám mây trôi (tối lại khi đêm/mưa), tối đa 4 chỗ cá nhảy có vòng nước (sông hoặc biển; không có ở dung nham/không nước), 10 con bướm quanh làng (ban ngày, không ở sa mạc/sao Hỏa/núi lửa/tuyết), 28 đom đóm (đêm, không mưa).
- `fishJumpTimes(total)` dùng chung cho hình (cá nhảy) và tiếng (`plop`) để khớp nhau.

### Tiếng động theo việc làm
- `engine.sfxEvents()` sinh nhịp đều theo nhóm đang làm: `hammer` (work), `mine`, `chop`, `shovel` (dig), `saw`; nhóm sinh hoạt `life` nhỏ tiếng hơn (g .4, thưa hơn 2,2 lần); thêm `build` khi công trình mọc lên, `cart` khi đào hầm, `chirp` (chim hót, cảnh ngày), `plop` (cá nhảy), `moo` (bò).
- Hai bản tổng hợp giống nhau: `src/audio.js` (xem trước trong trình duyệt) và `tools/audio.py` (xuất MP4, có `WCACHE`); mỗi event có hệ số âm lượng `g`.

### Kịch tính & kết mở
- `DIRECTOR` (`src/prompt.js`) có 8 nguyên tắc; 6 = **lao động như ngoài đời**, 7 = **kịch tính tăng dần** (mức cược tăng mỗi cảnh, xung đột thật, khoảnh khắc "tưởng thua chắc", đồng hồ đếm ngược, câu treo), 8 = **kết mở** (không chốt thắng thua, không giảng đạo lý, dừng ở lưỡng nan/cú lật chưa giải; câu hỏi không có đáp án hiển nhiên, rủ người xem nói lý do). Khung thời gian: mở vòng ~cảnh 3–4, tưởng thua ~60%, cú lật ~75–85%, cảnh cuối mood "tense". `EXAMPLE` viết theo đúng tinh thần đó. Đạo diễn duyệt chấm thêm `drama`.
- `ending.mood`: `open` (prompt mặc định) → cảnh kết nhãn "BẠN QUYẾT ĐỊNH", không pháo hoa, nhạc `tense`, đám đông `think`/`point` mặt `shock`, máy đẩy vào, chữ "Chọn & nói VÌ SAO"; `celebrate` (kịch bản cũ chưa có `mood`) → như trước (pháo hoa, nhảy múa, máy kéo ra).

### 📋 Danh sách ý tưởng (`src/listui.js`, `agent.py`)
- Mục trong sổ `agent.json → ideas` có `src: 'list'`, `order` (thứ tự). `add_list(text)` tách dòng (`clean_line` bỏ gạch đầu dòng / số), loại dòng < 8 ký tự, trùng video đã làm (`made_ideas`) → ghi `state: 'dup'` kèm `dup_of`, trùng ý tưởng đang chờ → bỏ. `list_pending()`, `move_list(id, -1|1|'top')`.
- `made_ideas(d, skip)`: ý tưởng/tiêu đề agent đã hoặc đang làm (`MADE` = queued_pending, writing, queued, done) + tiêu đề `stories/` + `known` (tiêu đề & ý tưởng trang web gửi qua `agent-sync`, giữ 3.000). `save()` không bao giờ tỉa mục `MADE` hay mục danh sách.
- Chọn ý tưởng (`run`, `pipeline`): `take_fresh()` lấy theo thứ tự danh sách, mục trùng → `dup`; còn thiếu mới tới `pool_of()` (đề xuất của Claude, không gồm danh sách) hoặc `find_ideas()`. `make_video()` kiểm tra trùng lần cuối trước khi viết.
- API (`gss.py`): POST `idea-list {text}` → `{…view, result: {added, done_dups, wait_dups, short}}`, `idea-move {id, step}`, `idea-check {idea}` → `{dup_of}` (trang hỏi lại khi viết tay / bỏ khi 📚 hàng loạt), `agent-idea {id, action: drop|restore|delete}`. GET `agent` thêm `list`, `list_pending`. Trang lưu `story.idea` để chống trùng.

### 📝 Prompt mẫu (`src/templates.js`, `src/tplui.js`)
- `templates.js` (không DOM, agent dùng qua `agent_prompt.mjs tpl | tpl_idea`): `slotOf()` tìm chỗ điền ý tưởng cuối cùng (`[ … Ý TƯỞNG … ]`, `{{Ý TƯỞNG}}`, `{{idea}}`), `fillTemplate(text, idea, {short})` thay vào đó (không có → thêm "Ý TƯỞNG ĐẦU VÀO:" ở cuối; `short` thêm `SHORT_NOTE` 63 giây — trong ngoặc nếu chỗ điền nằm giữa câu), `pickTemplate(cfg)` ngẫu nhiên trong các prompt đang bật, tránh `cfg.last`, `ideaWithStory()` ghép ý tưởng + "CÂU CHUYỆN GỐC" cho bước viết JSON, `cleanStory()`.
- Lưu: `.runtime/prompt-mau.json` `{on, short, last, items:[{id, name, text, on, uses, last_used, created}]}` — `gss.py` GET/POST `templates`, POST `templates-use {id}`; `agent.tpl_load/tpl_save/tpl_used` (khoá `TPL_LOCK`). Mở trang ngoài máy → `localStorage['gss.templates']` (lần đầu chạy bằng CHAY_GAME tự chuyển lên máy).
- Dùng ở: `main.js generateOne()` → `storyFromTemplate()` (`sample.text`; hộp thoại ChatGPT có chế độ chữ `relayAsk(…, raw)`), thẻ ChatGPT chép/dán (`pendingTpl`: bước 1 prompt mẫu → dán câu chuyện → `importTale()` chép bước 2), `agent.write_story()` → `tpl_story()` thay bước BRIEF khi `tpl_active()`; tên prompt ghi vào `story.template` / `story.agent.template` và sổ ý tưởng.

### `src/mapgen.js` — bản đồ riêng cho từng kịch bản
- Mỗi kịch bản mang `map: {seed, land?, flora?, back?}`: `saveStory()` (`main.js`) gán `newMap(biome, recentStories())` khi lưu kịch bản mới (agent: `agent.new_map()` → `agent_prompt.mjs map`, luôn ghi đè seed AI tự đặt); bản tiếng Anh, bản "đạo diễn nâng cấp" giữ seed của bản gốc; các bản hook A/B (`gss.py make_variants`) chép nguyên kịch bản nên cùng bản đồ. Chưa có seed (kịch bản cũ, mẫu) → `fallbackSeed()` tính từ tên, các phe, bối cảnh — xem trước và quay MP4 vẫn khớp. Nút **🗺 Bản đồ khác** đổi seed.
- `mapParams(seed)`: kích thước đảo, bờ biển (sóng hài + bán đảo/vịnh), 0–3 đảo nhỏ, độ gồ ghề + vị trí nhiễu, 1–3 đồi, 0–3 hồ, độ uốn/pha của sông, rừng theo cụm (ngưỡng, mật độ, tỉ lệ cây kim), số đá, sắc màu, vị trí/kích thước núi lửa.
- **Kiểu bản đồ** `mapStyle(seed, biome, map)` → `{land, flora, back, sky}` (rng riêng `seed ^ 0x5bd1e995`, nên `mapParams` của seed cũ không đổi). `land` ∈ `LANDS` (dao, quandao, thunglung, vachda, vinh, ruongbac, damlay, dongco), `flora` ∈ `FLORAS`, `back` ∈ `BACKS`, `sky` = chỉ số `SKIES` (chỉ đảo xanh/rừng rậm); mỗi bối cảnh chỉ nhận các kiểu trong `LAND_OK/FLORA_OK/BACK_OK` (`landsFor(biome)`); `map.land/flora/back` ghi đè nếu hợp bối cảnh. `newMap(biome, recent, land?)` thử tới 80 seed, lấy seed ít trùng kiểu với 6 kịch bản gần nhất (trọng số: địa hình 3, cây 2, cảnh xa 1,5, trời 0,5; 2 video gần nhất ×3). `mapLabel()` = mô tả tiếng Việt (tooltip nút 🗺, thông báo). `story.js` đưa `style` vào `world`.
- `world.js` dùng `style`: địa hình chỉ đắp ngoài vùng chơi (`outerW`, vùng các phe/cầu vẫn phẳng) — `quandao` thêm 6–10 đảo nhỏ, `vinh` thêm vịnh/bán đảo sâu, `thunglung` biến phía sau + hai bên thành núi (mặt đất kéo dài thêm), `vachda` gờ đá cao quanh bờ, `ruongbac` 3–5 đồi bậc thang (`stepped`, bậc sáng tối xen kẽ), `damlay` 6–9 hồ nhỏ + lau sậy, `dongco` đồi thoải + ~750 bông hoa. Kiểu cây: `roundTrees`/`pineTrees` (xanh, thông, anh đào, mùa thu, bạch dương), dừa (thân nghiêng + 7 tàu lá + quả), tre (khóm 4–6 cây), nấm khổng lồ (lẫn cây), xương rồng, cây khô, pha lê/băng. `backdrop(kind)`: cảnh xa trên cung phía sau đảo (bán kính 60–175, máy quay nhìn về −z) — chỉ khối hình học đơn giản, sương mù làm mờ. Màu trời ban ngày đi qua `pal.sky` (engine trộn vào `TOD.day`, gồm cả màu biển). Tốc độ quay không đổi (~0,6–0,8 giây/khung trên CPU).
- `riverFns(p)`: đường sông — `story.js` dùng để đặt cầu/bánh xe nước đúng trên sông, `world.js` để khoét lòng sông. Không có `p` → công thức cũ (2 kịch bản viết tay trong `src/scenarios/` đặt cầu bằng tay).

### `src/chibi.js` — đám đông chibi (`class Crowd`)
- Mỗi **bộ phận** (thân, đầu, tóc, mắt, lông mày, má hồng, miệng, tay, chân, nước mắt, mồ hôi, phụ kiện…) là **một `InstancedMesh`** cho mọi nhân vật → 200 nhân vật vẫn chỉ ~35 draw call.
- `update(states)` nhận mảng trạng thái `{x, y, z, yaw, scale, pose}` (hoặc `null` = ẩn) và ghép ma trận: gốc nhân vật × ma trận đầu × vị trí bộ phận.
- `pose`: `walk/phase` (bước đi), `bob`, `armL/armR` (giơ tay 0–1), `hammer` (gõ búa + cầm dụng cụ), `chin` (tay chống cằm), `wave`, `sit`, `nod/tilt/look` (đầu), `squash`, `sweat`, `mouth`, `blink`, `expr` (biểu cảm), `tearT`.
- Biểu cảm (`expr`): `happy` (mắt cười), `cry` (nước mắt rơi + lông mày buồn), `shock` (mắt to, miệng O, lông mày nhướn), `love` (mắt đỏ), `angry` (lông mày cau), `sleep`, `smug` (một bên nhướn).
- Kiểu mặt đội: `face: 'smart' | 'derp'` (mắt lệch ngộ nghĩnh). Phụ kiện: `glasses, cap, goggles, hardhat, sprout, crown, bow, tophat, helmet, headband`.
- **Thêm phụ kiện**: `add('ten', geometry, material, soLuongMoiNguoi)` trong constructor, thêm vào danh sách ẩn khi `!s`, rồi `set(...)/hide(...)` theo `acc.has('ten')` trong `update`; thêm tên vào `ACCS` của `src/story.js`.

### `src/props.js` — đạo cụ, công trình, hiệu ứng
- `PROPS.<loại>(opts)` trả về `{obj, update?(tau, age, env), extra?, absolute?}`:
  - Công trình: `home` (theo thời đại `era` 0–4), `hutMessy`, `hutNeat`, `house`, `tent`, `farm`, `tree`, `well`, `pile`, `crate`, `flag`, `tower`, `board`, `sign`, `campfire`, `lamppost`, `waterwheel`, `canal`, `bridgeWood` (có thể sập), `bridgeArch` (xây dần).
  - Hiệu ứng: `paperplane`, `rocket`, `fireworks`, `splash`, `chickens`, `meteor`, `eruption`, `slimes`, `cracks`.
  - `env = {t, tau, night, blackout}` để đèn/cửa sổ sáng ban đêm, tắt khi mất điện.
- `makeProp(spec, world)` bọc đạo cụ với hoạt ảnh chung: `at` (bật ra với bụi mây), `build` (mọc từ dưới lên), `upgrade` (tia vàng khi lên thời đại), `collapseAt` (đổ sập), `until` (biến mất), `pos/rot/scale/y`. Đạo cụ `absolute` tự đặt vị trí theo thế giới.
- **Thêm đạo cụ**: viết `PROPS.tenMoi(o)` trả về `{obj, update}`; muốn AI dùng được thì thêm tên vào `BUILD_TYPES` (`src/story.js`) và vào prompt; muốn có âm thanh thì thêm sự kiện trong `Engine.sfxEvents()`.

### `src/hud.js` — lớp chữ 2D
- `drawHUD(g, S)` vẽ lên canvas 2D đè trên ảnh 3D: bảng chỉ số các phe (2 phe / 3 cột / lưới 2×2, huy hiệu thời đại, dân số), nhãn mốc thời gian, ký hiệu bay lên, bong bóng thoại bám theo đầu nhân vật, chữ lớn (`big`), chữ "slam" đầu cảnh, bảng tên nhân vật chính, **phụ đề chạy từng chữ**, hiệu ứng tua băng, huy hiệu (`badges`), bảng **kết quả mô phỏng** (`simBars`), chớp trắng.
- Vùng an toàn TikTok: chữ quan trọng nằm trong khoảng x 40–940, y 140–1560 (tránh nút bên phải và caption phía dưới).

### `src/engine.js` — `class Engine`
- `constructor(canvas3d, canvas2d, scenario)`: dựng renderer, thế giới, đám đông, đạo cụ của mọi cảnh (ẩn sẵn), hệ mưa/tuyết/tro; tính `start` cho từng cảnh; đặt máy quay theo độ cao địa hình (`ground`).
- `renderFrame(t)` theo thứ tự:
  1. Tìm cảnh; nếu cảnh là **teaser** (`mirror`) thì diễn lại một đoạn của cảnh cao trào.
  2. Áp **quay chậm** (`slowmo`), máy quay (`cam`), **zoom giật** (`punch`), rung (`shake`, `quake`).
  3. Bầu trời/ánh sáng theo `tod` (day/sunset/night/storm, có thể chuyển dần) + tông màu bối cảnh.
  4. Mực nước (`flood`), mất điện (`blackoutAt`), cổng rào (`gateOpen`).
  5. Cập nhật đạo cụ, tính trạng thái đám đông (`computeCrowd`), mưa/tuyết/tro, chớp sét.
  6. Render 3D → vẽ lên canvas 2D → `drawHUD`.
- `computeCrowd(scene, tau)`: mỗi **nhóm** (`groups[]`) có `team, from, to, layout, layout2+move` (đi bộ sang vị trí mới), `action` (+`action2` đổi lúc `switchAt`), `face`, `expr/heroExpr`, `drop` (rơi từ trời), `fallAt` (rơi xuống sông), `yAbs`, `scale`, `showAt/hideAt`. Nhân vật số 0 của phe là **nhân vật chính** (to ×1.4, đứng đầu đám đông, luôn nhìn máy quay).
- Bố cục (`layoutPos`): `cluster` (xếp hoa hướng dương), `grid`, `line`, `circle`, `points`.
- `sfxEvents()` sinh danh sách sự kiện âm thanh `{t, type, ...}` từ kịch bản (pop, whoosh, slam, crash, thunder, firework, babble, mood, rewind, impact, meteor, eruption, flood, quake…) — dùng chung cho `tools/audio.py` và `src/audio.js`.

### `src/story.js` — trình biên dịch kịch bản
- `validateStory(raw)`: làm sạch mọi trường (giới hạn độ dài, danh sách giá trị cho phép, màu hex), chuẩn hóa tổng thời lượng cảnh giữa = 46,4 s; nếu có `sim` thì **ghi đè** chỉ số, dân số, thời đại, sự kiện bằng số liệu mô phỏng.
- `CAM_MOVES` + `move()`: chuyển động máy theo `shot.cam` của đạo diễn, áp lên góc máy của từng đoạn `focus`.
- `compileStory(raw)` → scenario của engine:
  - Cấu trúc video dài 61–178 s (hơn 1 phút cho TikTok Creator Rewards, dưới 3 phút): **teaser 1,6 s** (`mirror` cảnh cao trào + `rewind`) → **hook 6–8 s** (`S.hookDur`; rơi từ trời, chữ đối đầu, câu hỏi, huy hiệu mô phỏng/ý tưởng khán giả) → **tối đa 16 cảnh** (`MAX_SCENES`) → **kết 7–16 s** (`S.endDur`; pháo hoa, bảng % mô phỏng, câu hỏi bình luận). `validateStory()` kéo dài mỗi cảnh cho đủ đọc hết `vo` ở tốc độ `VO_RATE` 1,05 + khoảng lắng, rồi giãn/nén đều các cảnh giữa để tổng nằm trong `MIN_SECONDS`–`MAX_SECONDS`; ghi `S.seconds`. `VIDEO_SECONDS` (63) chỉ còn dùng cho 2 kịch bản viết tay đời đầu (`padScenario`).
  - `zonesFor(n)`: vị trí đám đông + 8–12 ô xây dựng cho từng phe (2/3/4 phe); `crossings(n)`: vị trí cầu.
  - Máy quay theo `focus`: cảnh phe (`A`…`D`), cận mặt nhân vật chính (`heroA`…), toàn cảnh (`both`), giữa đảo (`mid`); di chuyển 0,45 s giữa các đoạn.
  - Công trình **giữ lại** qua các cảnh (`kept`), nâng cấp thời đại, sập khi thảm họa; tự gắn quay chậm/zoom/rung, cho phe bị ảnh hưởng hoảng loạn, chọn nhạc (`autoMood`).
  - `voTiming`: ước lượng thời điểm từng câu thoại (khi có giọng thật, `tools/vo*.py` ghi đè bằng độ dài thật).
  - Chuỗi cố định có bản tiếng Việt/tiếng Anh (`TXT`), chọn theo `lang`.

### `src/simulate.js` — mô phỏng Monte Carlo
- `simulate({teams, steps, hazards, runs, seed})`: mỗi phe có `count`, `era`, `traits {smart, strong, teamwork, luck}` (1–10). Mỗi bước: lương thực tăng theo sức lao động × đoàn kết × hiệu quả quy mô (`P/(P+8)`) × công nghệ, trừ tiêu thụ; công nghệ tăng theo trí tuệ × √dân số; dân số tăng khi no, giảm khi đói; thảm họa ngẫu nhiên gây thiệt hại giảm dần theo công nghệ/may mắn/thể lực. Điểm cuối = 40% dân số giữ được + 30% lương thực + 30% công nghệ.
- `winRate` là phần trăm nguyên chia 100, tổng đúng 100% (`pct100`, chia phần dư lớn nhất) — trang, prompt và bảng cuối video hiện cùng số.
- Trả về `{runs, winRate, winner, timeline}` — `timeline` là một lần chạy tiêu biểu của phe thắng nhiều nhất (ưu tiên lần có thảm họa để video có kịch tính).
- `simEvents(step, biome)` đổi thảm họa mô phỏng thành sự kiện của engine.
- Các hệ số là lựa chọn thiết kế cho game, chỉnh trong `runOnce` nếu muốn cân bằng lại.

### `src/prompt.js` — chỉ dẫn cho Claude
- `DIRECTOR`: 5 nguyên tắc đạo diễn (hook 3 giây, kể bằng hình ảnh, nhất quán tạo hình, chuẩn sản xuất, nhịp phim). `SYSTEM`: vai trò Đạo diễn sáng tạo / 3D Animation Director, khung 60 s, đặc tả JSON (cả `bible`, `shot`, `notes`), nguyên tắc nội dung; `EXAMPLE`: kịch bản mẫu Toán vs Lý có đủ phân cảnh.
- `directorReviewRequest(story, {bible})`: bước 2 — đạo diễn chấm 6 tiêu chí rồi trả về bản viết lại tốt hơn (+ `review`, `notes`). Trang bật bằng ô "🎬 Đạo diễn duyệt & nâng cấp" (mặc định bật) hoặc nút "🎬 Đạo diễn nâng cấp" cho kịch bản có sẵn.
- `buildRequest(…, {bible})`: chèn "Nhân vật & bối cảnh cố định của kênh" người dùng nhập (lưu ở `prefs.bible`).
- `buildRequest(idea, {sim, credit, lessons})`: ghép ý tưởng + kết quả mô phỏng + tên khán giả + bài học từ số liệu kênh.
- `externalRequest(idea, o)` / `externalReviewRequest(story, o)`: như `buildRequest` / `directorReviewRequest` + `EXTERNAL_TAIL` (dặn ChatGPT/AI khác trả đúng một khối ```json hợp lệ) — cho thẻ "🆓 Viết kịch bản bằng ChatGPT". `externalSimSetupRequest(idea)`: lượt 1/2 khi tích 🎲 Mô phỏng — ChatGPT chỉ chấm đặc điểm các phe; trang (`importSimSetup` trong `src/main.js`) chạy `simulate()` 1.000 lần trên máy, giữ kết quả trong `sessionStorage['gss.freeSim']` và chép prompt lượt 2 (`buildRequest` kèm `sim`); kịch bản dán về được gắn `sim` như cách dùng Claude API.
- `simSetupRequest`, `commentsRequest`, `lessonsRequest`, `translateRequest`: các bước phụ (chấm đặc điểm phe, lọc bình luận, rút bài học, dịch sang tiếng Anh).

### `src/audio.js` — âm thanh trong trình duyệt
- `renderSoundtrack(duration, events, seed)`: dùng `OfflineAudioContext` tổng hợp nhạc theo `mood` + SFX theo `events` thành một `AudioBuffer` (dùng khi xem trên trang và khi quay video trong trình duyệt). Bản Python tương ứng (chất lượng cao hơn) là `tools/audio.py`.

### `src/variety.js` — độ đa dạng nội dung
- `features(story)`: "khuôn" của kịch bản — bối cảnh, ranh giới, số phe, tên các phe (bỏ "PHE ", emoji), thảm họa (từ `events` và `sim.timeline`). Nhân vật chính lặp lại không tính (làm series là tốt).
- `similarity(a, b)` → điểm 0–9 + lý do: cùng cặp đối đầu 3, cùng bối cảnh 2, cùng kiểu thảm họa (Jaccard ≥ .5) 2, cùng ranh giới 1, cùng số phe 1.
- `varietyReport(story, recent)`: so với 5 kịch bản gần nhất (`recentEntries()` trong `main.js`, bỏ mẫu có sẵn và bản tiếng Anh) → cảnh báo khi điểm ≥ 6, bối cảnh lặp ≥ 2 lần, thảm họa lặp ≥ 3 lần, hoặc cả chuỗi cùng số phe + ranh giới; kèm gợi ý bối cảnh/thảm họa chưa dùng. Trang hiện ở ô 🔁 trên nút Xuất MP4.
- `recentHint(recent)`: tóm tắt những gì video gần đây đã dùng, `buildRequest`/`simSetupRequest` chèn vào mục "ĐA DẠNG KÊNH" để Claude/ChatGPT tự chọn khác.

### `src/storyboard.js` — bảng phân cảnh chuẩn sản xuất
- `storyboard(scn)` → các dòng 5 cột *Cảnh số / Thời lượng · Góc máy & Chuyển động Camera · Mô tả hình ảnh & Hành động 3D · Âm thanh / SFX / Lời thoại · Prompt AI tiếng Anh* cho teaser, hook, từng cảnh, kết. Lấy từ `shot` đạo diễn viết; thiếu thì tự dựng từ hành động/sự kiện/bối cảnh (prompt tiếng Anh ghép từ `bible`).
- `storyboardMarkdown`, `storyboardCSV` (có BOM để Excel đọc đúng tiếng Việt). Trang web hiện bảng (nút 🎞), chép Markdown, tải CSV; khi xuất MP4 qua máy, file `<tên video> - phan canh.md` nằm cạnh video.

### `src/ai.js` — kết nối Claude, giọng đọc, lưu trữ (trong và ngoài Claude)
- `apiSampler(key, model)`: gọi Messages API trực tiếp từ trình duyệt (header `anthropic-dangerous-direct-browser-access`), stream để báo tiến độ, `json()` bóc JSON khỏi câu trả lời (`parseJson`). `max_tokens` 32.000 (model nào cho ít hơn thì tự hạ theo thông báo lỗi của API); bị cắt (`stop_reason: max_tokens`) thì tự gửi lại một lần kèm yêu cầu viết gọn (`SHORTER`, gọi `onRetry`). Các prompt xin JSON liền một dòng để đỡ tốn token. `testKey()` gửi 1 yêu cầu nhỏ để kiểm tra key/model. Lỗi 401/429/529/hết tín dụng được đổi thành câu tiếng Việt (`err.code`: `bad_key`, `rate_limited`, `billing`, `network`…).
- Chế độ AI (`prefs.aiMode`, chọn ở ⚙️ Cài đặt): `auto` (có API key → `apiSampler`, chưa có → ChatGPT) | `chatgpt` | `api`. Trong Claude luôn dùng `claude.use('sample')`. Chế độ ChatGPT: `getSample()` trả `relaySampler()` (`src/main.js`) — mỗi `json(prompt)` mở hộp thoại `<dialog id="relay">`: tự chép `prompt + RELAY_TAIL` (`src/prompt.js`), người dùng dán câu trả lời → `parsePastedJson`; Esc/✖ → lỗi `cancelled` (dừng cả lô). Nhờ vậy mọi nút AI (viết, mô phỏng, đạo diễn, hàng loạt, bình luận, bài học, tiếng Anh) chạy qua ChatGPT mà không phải viết lại luồng.
- `parsePastedJson(text)`: đọc kịch bản người dùng dán từ ChatGPT — bỏ chữ thừa và khối ```json, chấp nhận dấu phẩy thừa/chú thích dòng, báo riêng trường hợp bị thiếu đoạn cuối.
- `apiKey`, `prefs`: key (localStorage nếu "Nhớ key", không thì sessionStorage) và tuỳ chọn `{model, rate, liveVoice, exportVoice}` trong `localStorage['gss.prefs']`.
- `claudeTTS()` / `browserTTS()`: cùng giao diện `speak(lines) · stop() · onLine · onState` — bản Claude chèn `voice`/`rate`, bản trình duyệt dùng Web Speech API (ưu tiên giọng `vi-*`).
- `claudeStore(db)` / `localStore()`: `listStories · putStory · getLessons · setLessons · listMetrics · putMetric`.
- `local.call()`: gọi API nội bộ của `tools/gss.py` (header `X-GSS: 1`).
- `MODELS`: danh sách model trong ô chọn — sửa ở đây khi có model mới.

### `src/tabs.js` — điều hướng dạng tab (giao diện kiểu phần mềm thương mại)
- `web/index.html`: thanh bên `.side` (logo, `.nav` các màn hình, chân có `#ai-badge` + `#pc-badge`) + `.content` chứa các `<section class="view" data-view=…>`: `studio` (🎬 Xưởng phim: thẻ ✍️ Tạo kịch bản + thẻ 🎬 Kịch bản + màn hình game), `agent`, `videos`, `tiktok` (3 màn hình này mang `data-local`, chỉ hiện khi chạy bằng CHAY_GAME — `revealLocal()` trong `setupMachine`), `metrics`, `settings`. Dưới 860px thanh bên thành thanh tab ngang.
- Tab con: trong thẻ `.tabhost`, `<div class="subtabs" data-group=G>` có nút `[data-sub=K]` ↔ `.pane[data-pane=K]`. Pane có thuộc tính `hidden` (vd `#cg-set`, `#live-box`) thì nút tab con tự ẩn (MutationObserver — chỉ gán `hidden` khi khác giá trị để không lặp vô tận). Nhóm: `create`, `agent`, `videos`, `tiktok`, `set`.
- API: `setupTabs()`, `showTab(name)`, `showSub(group, key)`, `revealLocal()`, `setBadge(name, text, kind)` (số/chấm trên thanh bên: `agent` ⏳/BẬT/!, `tiktok` số video chờ, `videos` ⏳ đang xuất, `settings` ! chưa kết nối AI), `setSubCount(group, key, n)`. Màn hình và tab con đang mở được nhớ trong `localStorage` (`gss.tab`, `gss.sub.<nhóm>`).
- Kịch bản / Bảng phân cảnh là nút chuyển `#sb-seg` (`#sb-off` / `#sb-toggle`). Thanh xuất video `.exportbar` dính đáy thẻ khi cuộn.

### 🧪 Chạy thử trọn quy trình (`src/pipelineui.js`, `gss.py` → `pipeline_run`, `agent.pipeline`)
- `agent.pipeline(stage, idea, cancel, **enq)`: tìm 1 ý tưởng (hoặc dùng `idea`) → `make_video(d, it, stage, kind=…, ref=…, tiktok=False)`; `write_story(d, it, stage)` gọi `stage(key, state, msg)` cho `brief` / `write` / `review` (state: run, ok, warn, error, skip).
- `gss.pipeline_run(opts)` (luồng riêng): `PIPE = {state, started, log_from (LOG_SEQ lúc bắt đầu), stages[{key,label,state,msg,t0,secs}], video, shot, error}`; chờ việc xuất video bằng `item['evt']` (worker đặt `item['res']` rồi `evt.set()`), cập nhật lời nhắn theo `CUR['step']`; rồi `tt_add` + `tt_post(dry=…)` (nay trả về mục lịch sử). Lỗi → tô đỏ bước đang chạy, các bước sau = `cancel`. API: GET `pipeline`, POST `pipeline {idea?, voice: vieneu|tam, post: real|dry|none}`, `pipeline-stop` (cờ `PIPE_STOP`, kiểm tra giữa các bước).
- Chống treo (`tools/chatgpt.py do_ask`): xong khi (không nút Dừng + chữ đứng yên 3 lượt × 2 giây) hoặc (`json_done()` + đứng yên ≥ 10 giây) hoặc đứng yên `STALL` 180 giây hoặc quá `--timeout` (600); không có câu trả lời sau `NOANS` 240 giây → `Fail('stall')`. Câu trả lời tìm theo `ANSWER_SEL` (nhiều bộ chọn dự phòng); xác nhận đã gửi bằng `USER_SEL`/nút Dừng (bấm Gửi lại 1 lần). Ảnh trực tiếp `.runtime/chatgpt-live.png` (10 giây, `--debug` 4 giây), dòng `🔎` trạng thái (30 giây, `--debug` 10 giây); lỗi → `dump()` ảnh + HTML vào `.runtime/chatgpt-loi/`, đường dẫn trả trong `shot`. Lệnh từ trang qua `.runtime/chatgpt-lenh.txt`: `take` | `abort`.
- Giao diện ChatGPT mới (12/2026, `data-web-deployment="codex-web"`): ô chat là `<textarea id="pending-conversation-input" aria-label="Hỏi ChatGPT">`, nút gửi `button[aria-label="Gửi"]`, nút hồ sơ `button[aria-label="Mở menu hồ sơ"]`; câu trả lời không còn `data-message-author-role`. Vì vậy `do_ask` đọc câu trả lời theo thứ tự: bộ chọn `ANSWER_SEL` → khối mã trên trang (`page_code`) → JSON cuối trong chữ của `main` (`dom_json`/`last_json`) → **API của chính trang** (`api_answer`: `/api/auth/session` lấy accessToken, `/backend-api/conversation/<id>` lấy tin nhắn assistant cuối, `status == finished_successfully` = xong chắc chắn; mã cuộc trò chuyện từ URL `/c/<id>` hoặc thuộc tính `data-conversation-id`). Gọi API mỗi 5 giây.
- `gss.py`: `tt_run` giữ `state['proc']`, `run()` giữ `CUR['proc']`; `pipe_step_action(take|abort)` (POST `pipeline-step`) gửi lệnh cho ChatGPT (huỷ cứng sau 20 giây), giết tiến trình đăng TikTok hoặc bước xuất video của agent/chạy thử. `LAST_SAY` → `quiet` (giây im lặng) trong `pipe_view`; cài đặt agent `debug` → `cg_ask` thêm `--debug --show`. `agent._request`: timeout 120 giây khi đọc luồng, 360 giây khi không luồng; `_lines()` đổi TimeoutError thành AgentError.
- Giao diện: màn hình `pipeline` (thanh bên 🧪 Chạy thử A→Z, `data-local`); nhật ký trực tiếp đọc `/api/log?since=<seq>` mỗi giây khi đang chạy (từ `log_from` nếu chọn "Từ lượt chạy thử"), tô màu lỗi/cảnh báo/xong.

### `src/main.js` — khởi động trang
- `bootCapture()`: nạp kịch bản (`toan-ly`, `gioi-kho`, `example` hoặc `stories/<id>.json`) + `timing/<id>.json`, mở `window.renderFrame`, `window.sfx`, `window.lines` cho tools/.
- `bootStudio()`: giao diện xưởng phim — danh sách kịch bản (mẫu + đã lưu), phát/tua, giọng đọc trực tiếp, quay video (`MediaRecorder`), viết kịch bản, mô phỏng, hàng loạt, bình luận, số liệu kênh và bài học, đổi hook, bản tiếng Anh. Trong Claude dùng `claude.use('sample'|'tts'|'db'|'downloads')`; ngoài Claude dùng các bản thay thế trong `src/ai.js`.
- Thẻ **⚙️ Cài đặt** (`setupApiForm`, `setupVoiceForm`): API key + model, giọng xem trước + tốc độ, giọng VieNeu xuất video (nghe thử qua `/api/voice-sample`).
- Khi trang mở qua `gss.py` (`local.info()` trả về `app: game-sosanh`): nút **🎬 Xuất MP4 / giọng tạm / A/B** (`exportVideo`), thẻ **🖥 Máy của bạn** (`setupMachine`: hàng đợi `pollJob`, xuất hàng loạt `batchExport`, video đã xuất `loadVideos`, ghép YouTube `compileLong`, cập nhật, cài lại, tắt, nhật ký), kịch bản trong `stories/` hiện với dấu 💻 (`loadServerStories`), `heartbeat` 20 giây/lần — máy chủ khởi động lại thì chuyển về `khoi-dong.html`, tắt thì hiện băng đỏ.
- `web/khoi-dong.html`: trang tĩnh (không cần build) hiện tiến độ `/api/setup`, xong thì chuyển sang `/web/`.
- `web/nhat-ky.html`: trang tĩnh xem nhật ký. Chế độ 🟢 Trực tiếp gọi `/api/log?since=` mỗi giây (5 giây khi tab ẩn), tự nối tiếp khi phần mềm khởi động lại (`boot` đổi); 📄 Cả file đọc `/api/log-file?old=1`. Lọc theo loại dòng (`classify()`: lỗi, cảnh báo, tiến độ, xong, việc), ẩn đầu ra lệnh con (dòng thụt 5 dấu cách do `run()` ghi), tìm không phân biệt dấu (`fold()`), nhảy lỗi trước/sau, chép/tải phần đang hiện. Tham số URL: `?lv=err&q=…&src=file`.

### `src/scenarios/` — kịch bản viết tay đời đầu
`toan-ly.js`, `gioi-kho.js` viết thẳng ở định dạng scenario của engine (máy quay, nhóm, đạo cụ từng giây). Hữu ích để xem engine hoạt động ở mức thấp nhất; kịch bản mới nên viết bằng story JSON.

## 3. Công cụ (`tools/`)

| File | Việc | Ghi chú |
|---|---|---|
| `gss.py` | **Trình chạy 1 chạm** (được `CHAY_GAME.bat` / `CHAY_GAME.command` gọi). Lệnh mặc định `app`: tạo `.venv` rồi tự chạy lại trong đó; nếu phần mềm đã chạy sẵn thì chỉ mở trình duyệt; mở máy chủ nội bộ + trình duyệt vào `web/khoi-dong.html`, cài đặt chạy nền (`setup()` ghi tiến độ vào `SETUP`); hàng đợi xuất video (`QUEUE` + luồng `worker`); cập nhật từ GitHub rồi khởi động lại ngầm (`do_update`/`restart`: thư mục là bản clone Git → `git_update()` — cất thay đổi cũ vào `git stash`, file chưa theo dõi trùng tên với file mới thì bỏ nếu giống hệt, khác thì dời vào `.runtime/sao-luu/<giờ>/`, chỉ fast-forward, có commit riêng thì dừng; bản tải zip → `zip_update()` chép đè, giữ `stories/`); tự tắt khi chạy ngầm và 20 phút không ai mở trang. Đầu ra mọi lệnh con được chép vào `.runtime/nhat-ky.txt` (`run()`), trên Windows không bật cửa sổ (`NO_WINDOW`). Chạy bằng `pythonw` (CHAY_GAME từ lần 2) = không cửa sổ | `python tools/gss.py [app\|hien\|setup\|make\|vieneu\|ab]`; `app --nobrowser` = chạy ngầm không mở trình duyệt (tự bật cùng Windows) |
| API nội bộ của `gss.py` | Trang web gọi khi mở qua `CHAY_GAME`. GET: `info`, `ping`, `setup`, `job`, `videos`, `stories`, `log?since=<seq>&n=` (dòng mới hơn số thứ tự `seq`, kèm `gap` khi đã trôi khỏi bộ đệm 3.000 dòng, `boot`), `log-file?old=1` (cả file nhật ký dạng text, kèm bản `.cu` cũ), `voice-sample?voice=…` (`vieneu/nghe_thu.py`, cache `.runtime/giong_mau/`). POST: `export {story, engine: vieneu\|tam\|ab, voice, variant}` (lưu `stories/<slug>.json` rồi thêm vào hàng đợi; `{builtin: 'toan-ly'\|'gioi-kho', engine}` xuất 2 kịch bản mẫu đời đầu), `compile {files, name}` (bản YouTube), `queue-clear`, `setup {reset}`, `update`, `open-out`, `quit`. Video trong `out/` mở trực tiếp qua `/out/<tên>` | Chỉ nhận yêu cầu có header `X-GSS: 1` và Host/Origin là localhost |
| `lich_dang.py` | Lịch **giờ vàng** đăng TikTok (thuần tính toán, không phụ thuộc gì): `DEFAULT_SLOTS` 7 ngày × 3 giờ theo thứ tự ưu tiên (giờ VN, nguồn ghi ở đầu file), `day_times()` lấy N giờ đầu theo `per_day`, lệch ngẫu nhiên ±`jitter` phút cố định theo khoá ngày-giờ (`jitter_min`), `due_slot()` = khung đã tới giờ, chưa quá `grace` (45) phút, chưa có trong `done`; `upcoming()`; `tiktok_caption()` lấy phần `=== TIKTOK ===` trong `<video> - caption.txt` | `python -c "import lich_dang"` để thử |
| `tiktok.py` | Đăng video qua **TikTok Studio** bằng Chrome thật (Playwright `launch_persistent_context`, kênh `chrome` → `msedge` → Chromium), hồ sơ riêng `.runtime/tiktok-chrome` (Chrome khoá hồ sơ đang mở và từ bản 136 chặn điều khiển hồ sơ mặc định). `login` mở cửa sổ cho người dùng đăng nhập, chờ cookie `sessionid`; `check` đọc cookie (headless) + tên tài khoản; `post` chọn file vào `input[type=file]` (cả trong iframe), gõ chú thích vào ô `contenteditable` (hashtag gõ từng chữ rồi bấm gợi ý trùng khớp, đưa con trỏ về cuối), kiểm tra chú thích đủ chữ + đủ hashtag, chờ nút `[data-e2e=post_video_button]` bật và hết thanh tiến độ, đóng thông báo "Đã hiểu/Got it", bấm Đăng, xác nhận "Đăng ngay", chờ chuyển sang trang quản lý bài đăng. `--dry` = điền hết nhưng không bấm Đăng; `--shot` ảnh chụp cuối. Kết quả JSON có `stage`: `login` / `before` (an toàn để thử lại) / `after` (đã bấm Đăng mà không thấy xác nhận → không tự thử lại) / `done` / `dry`. Dòng `» …` là tiến độ cho trang web | `TT_UPLOAD_URL`, `TT_PROFILE`, `TT_CHANNEL` để thử với trang giả |
| Tự động đăng trong `gss.py` | Dữ liệu `.runtime/dang-tiktok.json` (cài đặt, `queue`, `history`, `done`, `account`, `last_post`). Luồng `tt_scheduler` (20 giây/lần): giữ máy thức khi bật (`keep_awake`: `SetThreadExecutionState` / `caffeinate`), kiểm tra đăng nhập 12 giờ/lần, tới `due_slot` mà hàng chờ có video → đánh dấu khung đã dùng rồi `tt_post` video đầu hàng (bỏ khung nếu vừa đăng chưa đủ `min_gap` 150 phút; hàng chờ trống thì chưa đánh dấu để video thêm kịp trong 45 phút vẫn được đăng). `tt_post`: `done`/`after` → ra khỏi hàng chờ, `before` lỗi 3 lần → bỏ, `login` → giữ lại. `TT_BUSY` = một cửa sổ Chrome mỗi lúc. Video giọng VieNeu xuất xong tự vào hàng chờ (`auto_add`). Đang bật tự động đăng thì không tự tắt sau 20 phút. Windows: `tt_autostart` ghi `Startup/Game So Sanh - tu dang TikTok.vbs` chạy `pythonw gss.py app --nobrowser`. API: GET `tiktok`; POST `tiktok-settings {enabled, per_day, slots, jitter, keep_awake, show, auto_add, autostart, reset_slots}`, `tiktok-add {video, caption?}`, `tiktok-queue {id, action: remove\|up\|down\|top\|caption\|manual, caption}`, `tiktok-manual {videos, posted}` (✋ đã đăng tay: gỡ khỏi hàng chờ + ghi vào `posted`; `posted: false` = bỏ đánh dấu). `posted` = danh sách video đã đăng (tự động hoặc tay, tối đa 2.000) — `tt_add(auto=True)` (tự thêm sau khi xuất) bỏ qua video trong đó, thêm tay thì gắn cờ `posted_before`, `tiktok-post {id, dry}`, `tiktok-login`, `tiktok-check`. Ảnh chụp ở `.runtime/tiktok-anh/` | Giao diện: `src/autopost.js` (thẻ 📤 trong `web/index.html`, nút 📤 TikTok cạnh mỗi video) |
| `agent.py` | 🤖 **Agent tự làm video** — bộ não Claude chạy trên máy (nhập vào `gss.py` như `lich_dang`). Dữ liệu `.runtime/agent/agent.json`: cài đặt (`enabled`, `per_day` 1–3, `run_at`, `model`, `review`, `research`, `auto_post`, `voice`, `direction`, `avoid`, `budget` USD/tháng), `key`, `ideas` (sổ ý tưởng: `proposed` → `queued_pending` → `writing` → `queued` → `done` / `error` / `dropped` / `dup`), `runs`, `spent[YYYY-MM]`, `known` (tiêu đề kịch bản trình duyệt gửi lên), `bible`, `lessons`, `last_auto`, `auto_fail`. Một lượt `run()`: (1) `find_ideas` — `ask_with_search` gọi Messages API **không luồng** với công cụ `web_search_20260209` (không dùng được thì `web_search_20250305`, rồi không tìm), xử lý `pause_turn`; prompt `research_prompt` kèm hôm nay, định hướng/điều cấm của chủ kênh, bài học, `recentHint` và ~250 ý tưởng đã có → `{trends, ideas:[{idea,title,genre,hook,dilemma,trend,why,score}]}` (2N+4 ý tưởng). (2) chống trùng: `similar()` (bỏ dấu, bỏ từ vô nghĩa `STOP`, so cặp đối đầu quanh "vs" theo cả hai chiều = 1/0,9, còn lại Jaccard/độ chứa từ) với mọi thứ đã làm (`past_ideas`: sổ agent + `stories/` + `known`) ≥ 0,62 → `dup`; trùng ý tưởng còn chờ trong sổ → làm mới điểm thay vì thêm bản mới. (3) `pick()` chọn N ý tưởng điểm cao nhất trong ý tưởng mới + ý tưởng chờ ≤ 21 ngày, khác thể loại. (4) `write_story`: prompt lấy từ `agent_prompt.mjs write` (SYSTEM gửi làm `system` có `cache_control` 1 giờ), `stream_text` đọc SSE; `max_tokens` → viết lại kèm `SHORTER`; `check` lỗi → viết lại 1 lần; tuỳ chọn bước `review` (giữ bản đầu nếu bản duyệt lỗi). (5) thêm `voice`, `map.seed`, `agent:{idea, at, score}` → `save_story` → `enqueue` việc `vieneu` có `agent_id`, `tiktok` (worker gọi `mark_video` khi xong, `tiktok=True` thì tự vào hàng chờ đăng). Chi phí = `usage` × bảng `MODELS` + $0,01/lượt tìm; chạm `budget` thì dừng. `due()`: đã bật, có key, chưa chạy hôm nay, đã qua `run_at` (máy bật trễ → chạy bù); lỗi → thử lại sau 1 giờ, tối đa 3 lần/ngày (chỉ khi `mode == 'daily'`). **♾️ Chế độ liên tục** (`mode == 'loop'`, `MODES`): `run(loop=True)` làm 1 video/vòng — sổ còn ý tưởng chờ (`pool_of`, ≤ 21 ngày) thì lấy luôn, sổ cạn mới `find_ideas(d, LOOP_REFILL)` (10 ý tưởng); chọn tránh thể loại của 2 video vừa làm (`recent_genres`, dựa trên `made_at` ghi trong `make_video`). Vòng không làm được video, hoặc worker báo xuất lỗi (`mark_video`), → `note_fail` tăng `loop_fail {n, at, msg}`; `loop_wait()` = nghỉ `LOOP_WAIT` 5/10/20/40/60 phút; làm được thì xoá. `loop_due()`: bật + loop + có key/ChatGPT + chưa chạm `budget` + hết nghỉ. Không có giới hạn số video/ngày hay `AG_MAX_BACKLOG` — chỉ còn giới hạn đăng TikTok/ngày | `python -c "import agent"`; thử không tốn tiền: thay `agent._request` bằng hàm giả trả JSON/SSE |
| `chatgpt.py` | Bộ não ChatGPT Plus (không tốn API) cho agent: Playwright mở Chrome với hồ sơ riêng `.runtime/chatgpt-chrome` (dùng chung `open_ctx` của `tiktok.py`, tham số `profile`). `login` (chờ cookie `__Secure-next-auth.session-token` hoặc nút hồ sơ), `check`, `ask --prompt-file --out [--show] [--timeout]`: vào `CG_URL` (chat mới), `wait_ready` (nhận màn hình Cloudflare → `blocked`), `keyboard.insert_text` cả prompt vào `#prompt-textarea`, bấm nút Gửi khi bật, chờ: có câu trả lời mới, không còn nút Dừng, chữ không đổi ~6 giây; bấm "Tiếp tục tạo" nếu có; nhận "hết lượt/lỗi" → `limit`. Lấy khối `pre code` dài nhất có "{" trong câu trả lời cuối (không có → cả câu trả lời). Bộ chọn ở `SEL` (có dự phòng). `gss.py`: `cg_ask()` (khoá `CG_BUSY`, `tt_run(script='chatgpt')`), `cg_login_or_check()`, API POST `chatgpt-login {check?}`; trạng thái đăng nhập lưu ở `agent.json` → `cg`. `agent.py`: `idea_brain` / `script_brain` ∈ `BRAINS` (`claude` \| `chatgpt`), `needs_key()`, prompt ChatGPT = `agent_prompt.mjs external` / `external_review` (prompt của trang + `EXTERNAL_TAIL`), ý tưởng = `research_prompt + RELAY`, đọc bằng `parse_pasted()`; `brief` (mặc định bật, chỉ khi viết bằng ChatGPT): `make_brief()` gửi `BRIEF` + ý tưởng + hook/dilemma/trend/why của Claude → `{"prompt": …}` (ChatGPT hay xuống dòng thật trong chuỗi → lấy bằng regex), rồi `write_story()` ghép vào ý tưởng dưới nhãn "PROMPT KỊCH BẢN CHI TIẾT" trước khi gọi `agent_prompt.mjs external`; lỗi thì viết thẳng từ ý tưởng. `load()` có `v`: bản cũ (< 2) được đặt một lần về `idea_brain=claude`, `script_brain=chatgpt`, `brief=True` | Thử với trang giả: `CG_URL=http://127.0.0.1:8199/ CG_PROFILE=/tmp/p TT_CHANNEL=chromium xvfb-run python tools/chatgpt.py ask …` (`CG_HEADLESS=1` để chạy ẩn) |
| `agent_prompt.mjs` | Cầu nối Node để agent dùng **đúng code của trang web**: `write` (→ `{system, user}` từ `buildRequest` + `recentHint`), `review` (`directorReviewRequest`), `check` (`compileStory` → `{ok, error, storyboard}` bảng phân cảnh Markdown), `hint`. Đọc JSON từ stdin, in JSON | `echo '{"story":…}' \| node tools/agent_prompt.mjs check` |
| Agent trong `gss.py` | `node_json()` gọi `agent_prompt.mjs`; `agent_enqueue()`; luồng `agent_scheduler` (30 giây/lần — 15 giây ở chế độ liên tục; giữ máy thức nếu bật "không cho máy ngủ" ở thẻ TikTok); chế độ mỗi ngày bỏ lượt hẹn giờ khi đã có ≥ `AG_MAX_BACKLOG` (6) video chờ đăng/chờ xuất. Chế độ liên tục: agent rảnh, 🧪 chạy thử không chạy, `agent_waiting()` = 0 (không còn video của agent chờ xuất — video trước đang xuất thì vẫn viết video sau) và `agent.loop_due()` → `agent.run(reason='liên tục', loop=True)`. POST `agent-settings {mode}` đổi chế độ (xoá `loop_fail`); POST `agent-stop` ở chế độ liên tục còn tắt `enabled`. GET `agent` thêm `mode`, `modes`, `pool`, `made_today`, `loop_fail`, `loop_wait`, `tt_queue`, `agent_waiting`. Đang bật agent thì phần mềm không tự tắt; đang chạy agent thì không cập nhật. API: GET `agent`; POST `agent-settings`, `agent-key {key \| clear}` (thử key bằng 1 yêu cầu nhỏ rồi lưu), `agent-sync {titles, bible, lessons}`, `agent-run {n?, propose?}`, `agent-make {id}`, `agent-idea {id, action: drop\|restore}` | Giao diện: `src/agentui.js` (thẻ 🤖 trong `web/index.html`); `main.js` gửi `agent-sync` khi mở trang, lưu kịch bản, đổi nhân vật cố định, cập nhật bài học |
| `vieneu/giong.json` | 25 giọng VieNeu v3 Turbo `{name, gender, region, style, featured}` — gss.py và trang web cùng đọc | Lấy từ `voices_v3_turbo.json` của gói `vieneu` |
| `common.py`, `env.sh` | Đường dẫn gốc repo, cổng server, cách mở Chromium | Biến môi trường: `GSS_PORT` (8123), `CHROME_PATH`, `GSS_GPU=1` (dùng GPU thật thay SwiftShader), `GSS_TTS_MODEL`, `PYTHON` |
| `shot.py` | Chụp vài khung hình để duyệt | `python tools/shot.py <id> 3,20,45 /tmp/thu` |
| `dumplines.py` | Lấy danh sách câu thoại + thời điểm bắt đầu từ kịch bản đã biên dịch | → `timing/<id>.lines.json` |
| `vo.py` | Giọng đọc tạm (sherpa-onnx, Piper vi_VN) từng câu, tự tăng tốc nếu dài | → `audio/<id>_vo.wav`, `timing/<id>.json` |
| `make_job.py` | Tạo job cho VieNeu | → `vieneu/jobs/<id>.json` |
| `vo_from_wavs.py` | Nhập file giọng VieNeu (zip/thư mục), căn phụ đề theo độ dài thật | ffmpeg `atempo` nếu câu quá dài |
| `capture.py` | Quay từng cảnh: `renderFrame(t)` → JPEG → ffmpeg H.264 → `render/<id>/sNN.mp4`; tham số thứ 2 = chỉ quay vài cảnh | ~0,35–0,5 s/khung trên CPU |
| `audio.py` | Nhạc theo mood (Karplus-Strong, bass, trống) + SFX + tiếng líu ríu + giọng đọc, ducking | → `render/<id>/mix.wav` |
| `final.sh` | Ghép cảnh + âm thanh, chuẩn hóa -14 LUFS | → `out/<tên>.mp4` |
| `make_video.sh` | Toàn bộ pipeline | |
| `finish_vieneu.sh` | Pipeline với giọng VieNeu | |
| `make_variants.sh` | Thử nhiều hook từ `variants` | chỉ quay lại cảnh 0–1 |
| `batch.sh`, `caption.py` | Chạy lô + caption TikTok/Shorts/Reels + bình luận ghim | |
| `compile_long.sh` | Bản YouTube 16:9: thẻ "Phần N" + video dọc trên nền mờ + file chương | đối số `file.mp4::Tiêu đề` (đường dẫn tính từ gốc repo) |
| `sim.mjs` | Chạy mô phỏng từ dòng lệnh | `npm run sim -- stories/sim-config.example.json` |
| `download_model.sh` | Tải mô hình giọng tạm | |

## 4. Mở rộng thường gặp

- **Thêm hành động nhân vật**: thêm `case 'ten':` trong `computeCrowd` (`src/engine.js`) đặt các trường `pose`, thêm vào `ACTIONS` (`src/story.js`) và prompt.
- **Thêm thảm họa**: (1) đạo cụ/hiệu ứng trong `props.js` hoặc tham số cảnh trong `engine.js`; (2) nhánh `if (ev.has('ten'))` trong `compileStory` đặt thời điểm, `slowmo`, `punch`, `panicAt`; (3) âm thanh trong `sfxEvents` + `tools/audio.py` + `src/audio.js`; (4) thêm vào regex `DISASTER`, prompt, và (tuỳ chọn) `HAZ` của `simulate.js`.
- **Đổi khung thời gian**: `VIDEO_SECONDS` và `TEASER, HOOK, END` trong `src/story.js` (`MIDDLE` tự tính = phần còn lại); sửa cả câu "KHUNG … GIÂY" trong `src/prompt.js`. 2 kịch bản viết tay đời đầu được `padScenario()` kéo dài cảnh cuối cho đủ. `tools/capture.py` ghi `render/<id>/duration.txt`, `tools/audio.py` đọc file đó nên nhạc/giọng luôn khớp độ dài video.
- **Đổi độ phân giải/fps**: `W, H` trong `src/hud.js`, `FPS` trong `tools/capture.py`.
- **Kiểm tra nhanh sau khi sửa**: `npm run build && npm run serve`, rồi `python tools/shot.py <id> <các mốc giây> /tmp/thu` và xem ảnh.

## 5. Lưu ý kỹ thuật

- Mọi chuyển động phải là hàm của thời gian (`tau`/`t`) và `hash()` — không dùng `Math.random()` trong engine, nếu không mỗi lần quay sẽ khác nhau và quay lại một cảnh sẽ không khớp.
- `capture.py` mở trang với SwiftShader (render bằng CPU) để chạy được trên máy chủ không có GPU; trên máy có GPU đặt `GSS_GPU=1` để nhanh hơn nhiều.
- Chữ trên hình dùng font Baloo 2 (có tiếng Việt) và Noto Color Emoji cho emoji; trên máy thiếu emoji font, emoji sẽ hiện ô vuông.
- Trang web dùng three.js từ CDN (`web/index.html`, importmap) — phiên bản phải khớp `package.json` (0.187.0).
