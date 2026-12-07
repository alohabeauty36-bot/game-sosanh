# Định dạng kịch bản (story JSON)

Một file trong `stories/<id>.json`. Trình biên dịch `src/story.js` kiểm tra và làm sạch mọi trường: giá trị sai được thay bằng mặc định, chữ quá dài bị cắt, tổng thời lượng các cảnh giữa được co giãn về 46,4 giây. Ví dụ đầy đủ: `stories/toan-ly-v2.json` (2 phe), `stories/nui-lua-4phe.json` (4 phe, thời đại, thảm họa), `stories/tuyet-3phe.json` (3 phe, hàng rào), `stories/gioi-kho-sim.json` (mô phỏng + 3 hook).

## Cấp gốc

| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `title` | chuỗi | Tên video |
| `lang` | `vi` \| `en` | Ngôn ngữ chữ cố định trên hình (mặc định `vi`) |
| `biome` | `island` `desert` `snow` `jungle` `volcano` `mars` | Bối cảnh |
| `divider` | `river` \| `fence` | Ranh giới giữa các phe (3–4 phe tự thành chữ T / chữ thập) |
| `map` | `{seed, land?, flora?, back?}` | Bản đồ (máy tự gán khi lưu — AI không cần viết). `seed` quyết định bờ biển, sông, đồi và kiểu bản đồ; `land` (dao, quandao, thunglung, vachda, vinh, ruongbac, damlay, dongco), `flora` (xanh, thong, anhdao, thu, nhietdoi, tre, bachduong, nam, xuongrong, bang, kho, phale), `back` (bien, nui, doi, mesa, karst, daoxa, nuilua) ép kiểu nếu hợp bối cảnh — xem `src/mapgen.js` |
| `teams` | object `A`, `B`[, `C`, `D`] | Các phe (xem dưới) |
| `stats` | 2 × `{name, icon}` | Hai chỉ số trên bảng (bị thay bằng Lương thực/Công nghệ khi có `sim`) |
| `teaser` | `{text, vo}` | Chữ sốc + câu đọc ở 1,6 giây đầu |
| `climax` | số | Chỉ số (từ 0) của cảnh cao trào được chiếu trước trong teaser; bỏ trống = tự tìm cảnh có thảm họa, không có thảm họa thì lấy cảnh ở khoảng 70% (thảm họa, công trình, đếm ngược đều tuỳ chọn — video tính cách, thi đấu, học tập… không cần) |
| `hook` | `{top, bottom, q1, q2, vo}` | Chữ đối đầu (2 phe), câu hỏi 2 dòng, lời đọc mở đầu |
| `scenes` | mảng 3–8 cảnh | Thân video |
| `ending` | `{question, A, B[, C, D], big, vo}` | Câu hỏi kết, nhãn lựa chọn từng phe, câu chốt, lời đọc |
| `credit` | chuỗi | "@tên" khán giả gợi ý ý tưởng → huy hiệu "💡 Ý tưởng của …" |
| `caption`, `hashtags` | chuỗi, mảng | Dùng cho `tools/caption.py` |
| `variants` | mảng `{name, climax?, teaser?, hook?}` | Phương án mở đầu khác cho A/B (`tools/make_variants.sh`) |
| `bible` | `{style, setting, characters: {A, B…}}` (tiếng Anh) | Phong cách, bối cảnh, ngoại hình nhân vật chính — giữ nhất quán ở mọi cảnh, dùng trong prompt AI |
| `notes` | mảng chuỗi | Gợi ý của đạo diễn để làm cảnh đắt giá hơn (hiện trên trang + bảng phân cảnh) |
| `review` | `{hook, visual, consistency, camera, pacing, ending}` 0–10 | Điểm đạo diễn chấm ở bước duyệt |
| `voice` | tên giọng VieNeu (xem `vieneu/giong.json`) | Giọng mặc định khi xuất bằng VieNeu (nút 🎬 Xuất MP4 trên trang) |
| `sim` | `{runs, winRate, timeline}` | Kết quả mô phỏng (từ `simulate()`); có trường này thì số liệu cảnh lấy theo mô phỏng |

## Phe (`teams.X`)

| Trường | Giá trị |
|---|---|
| `label` | ≤ 14 ký tự, IN HOA |
| `icon` | 1 emoji |
| `color` | `#RRGGBB` (màu áo, bảng, mái nhà) |
| `count` | 1–150 (3–4 phe: ≤ 80) |
| `look` | `smart` \| `derp` |
| `acc` | tối đa 2: `glasses cap goggles hardhat sprout crown bow tophat helmet headband` |
| `style` | `neat` (xây ngay hàng, mọc từ dưới lên) \| `messy` (xây lệch, bật ra) |
| `hero` | Tên nhân vật chính |
| `era` | 0–4 thời đại ban đầu (0 đồ đá, 1 gỗ, 2 gạch, 3 hiện đại, 4 tương lai) |

## Cảnh (`scenes[i]`)

| Trường | Ý nghĩa |
|---|---|
| `label` | Mốc thời gian hiển thị ("NGÀY 1", "NĂM 7"…) |
| `dur` | 5–14 giây; engine tự kéo dài cảnh cho đủ đọc hết `vo` ở tốc độ bình thường, rồi giãn/nén đều để cả video dài hơn 1 phút và dưới 3 phút (`MIN_SECONDS` 61, `MAX_SECONDS` 178); tối đa 16 cảnh |
| `tod` | `day` `sunset` `night` `storm` |
| `mood` | `happy` `tense` `sad` `epic` (bỏ trống = tự chọn theo sự kiện) |
| `focus` | 1–3 đoạn máy quay: `A`…`D`, `heroA`…`heroD` (cận mặt), `both` (toàn cảnh), `mid` (giữa đảo) |
| `A`, `B`, … | Hành vi từng phe (xem dưới) |
| `events` | Sự kiện (xem dưới) |
| `bubbles` | `[{team, text}]` ≤ 30 ký tự; bong bóng đầu tiên của phe do nhân vật chính nói |
| `pop` | `{A: số, …}` dân số cuối cảnh (tăng = có trẻ em, nhỏ hơn) |
| `stats` | `{A: [x, y], …}` giá trị 0–1 cho 2 chỉ số |
| `vo` | `[[câu đọc, phụ đề], …]` — câu đọc viết số bằng chữ; phụ đề dùng chữ số, từ IN HOA được tô cam |
| `shot` | `{cam, angle, visual, sfx, prompt}` — phân cảnh của đạo diễn. `cam` điều khiển máy quay thật: `static` `dollyIn` `dollyOut` `pan` `orbit` `crane` `lowAngle` `topDown` (áp lên góc máy của `focus`); 4 trường còn lại chỉ để làm bảng phân cảnh: góc máy bằng lời, mô tả hình ảnh 3D, âm thanh/SFX, prompt AI tiếng Anh. `teaser`, `hook`, `ending` cũng có thể có `shot` (không dùng `cam`) |

### Hành vi phe trong cảnh

| Trường | Giá trị |
|---|---|
| `action` / `then` | `idle wave cheer work think sit eat tired panic wander dance point clap study sleep cry angry` (`then` = đổi giữa đoạn máy quay của phe) |
| `face` / `heroFace` | `happy cry shock love angry sleep smug` (cả phe / riêng nhân vật chính) |
| `era` | Thời đại mới từ cảnh này → mọi `home` của phe "lột xác" |
| `symbols` | Ký hiệu bay lên đầu, vd `["π","∑"]`, `["💤"]` |
| `build` | `[{type, n, text?}]` công trình MỚI: `home hutMessy hutNeat house tent farm tree well pile crate flag tower board sign campfire lamppost waterwheel` (`board`/`sign` dùng `text`; `lamppost` thắp đèn cả làng; `waterwheel` chỉ khi có sông và 2 phe) |

### Sự kiện (`events`)

| Sự kiện | Hiệu ứng |
|---|---|
| `storm` | Mưa, sét, trời tối rồi tạnh |
| `collapseX` | Nhà phe X sập |
| `meteorX` | Thiên thạch rơi trúng phe X: nổ, hố, nhà sập, phe hoảng loạn |
| `slimeX` | Dịch slime xanh tràn vào phe X |
| `earthquake` | Rung mạnh, vết nứt; nhà của phe `messy` hoặc thời đại ≤ 1 sập |
| `flood` | Nước dâng rồi rút |
| `volcano` | Núi lửa phun (chỉ biome `volcano`): dung nham bay, khói, tro rơi |
| `blackout` | Mất điện (chuyển sang đêm nếu đang ngày) |
| `bridgeCollapse` (+`byA`) | Chỉ 2 phe có sông: cầu gỗ sập, nhân vật chính rơi xuống sông |
| `bridgeBuild` | Xây cầu vòm nối các phe (hoặc mở cổng rào) — giữ đến hết video |
| `planeXY` | Máy bay giấy từ phe X sang phe Y |
| `fireworks`, `rocket` | Pháo hoa, tên lửa phóng |
| `merge` | Các phe tiến về giữa đảo |

Mọi sự kiện kịch tính tự có quay chậm, zoom giật, rung máy và nhạc căng.

## Mô phỏng (`sim`)

```json
"sim": { "runs": 1000, "winRate": {"A": 0.276, "B": 0.724},
         "timeline": [ {"A": {"food": .37, "tech": .28, "pop": 10, "era": 1}, "B": {...}, "events": [{"type": "storm", "team": null}]}, ... ] }
```

Tạo bằng `npm run sim -- <config>.json` (xem `stories/sim-config.example.json`) hoặc trong trang web (ô "🎲 Mô phỏng 1.000 lần trước"). Mỗi phần tử `timeline` ứng với một cảnh; sự kiện được thêm tự động vào cảnh tương ứng.
