# Game So Sánh — xưởng phim chibi 3D

Phần mềm làm video short **63 giây** (hơn 1 phút — đủ điều kiện TikTok Creator Rewards) cho kênh TikTok **"Game So Sánh"**: từ một ý tưởng như *"10 người giỏi vs 100 kẻ khờ, 20 năm sau ai còn sống?"*, Claude viết kịch bản, game 3D chibi (Three.js) tự dựng đảo, nhân vật, công trình và diễn theo kịch bản, rồi bộ công cụ quay lại thành MP4 dọc 1080×1920 có lời đọc, phụ đề chạy từng chữ, nhạc và hiệu ứng âm thanh.

```
Ý tưởng ──► Kịch bản (story JSON) ──► Engine 3D diễn ──► Quay ~1.900 khung hình ──► Giọng đọc + nhạc + SFX ──► MP4 63s
            (Claude / tự viết)        (src/)              (tools/capture.py)        (tools/vo.py, audio.py)    (out/)
```

## Tính năng chính

| Nhóm | Có gì |
|---|---|
| Đạo diễn 3D | Claude viết như một 3D Animation Director theo 8 nguyên tắc (hook 3 giây, kể bằng hình ảnh, nhất quán tạo hình, chuẩn sản xuất, nhịp phim) → **bước đạo diễn duyệt** chấm 6 tiêu chí rồi viết lại bản tốt hơn → **bảng phân cảnh 5 cột** (góc máy, hình ảnh 3D, âm thanh, prompt AI tiếng Anh) xem trên trang / chép Markdown / tải CSV / xuất kèm video. 8 chuyển động máy thật trong game (dolly, pan, orbit, crane, góc thấp, từ trên xuống). Ô "🎨 Nhân vật & bối cảnh cố định" để giữ nhân vật của kênh qua mọi video |
| Công thức giữ chân | Mở đầu bằng cảnh cao trào + tua ngược, hook "Đoán trước đi 👇", 6–8 cảnh 5–7 giây, câu mở vòng, cú lật ~70%, kết bằng câu hỏi tranh cãi |
| Lao động như thật | Thợ xúc đất, bổ cuốc, cưa gỗ, chặt cây, trồng cây, khuân ván/gạch/đất qua lại; **xây nhà** có giàn giáo, nhà lên dần móng → tường → mái; **xây cầu** có đống gỗ, thợ khuân và đóng búa ở hai đầu; **đào hầm** xuyên núi / dưới sông / dưới tường (cửa hầm khoét dần, đống đất, xe goòng, đào thông loé sáng) |
| Làng sống động | Mỗi người một việc: nấu nồi bên bếp lửa, ngồi ăn quanh bếp, trẻ con chạy đuổi, chẻ củi, ngồi câu cá bên sông, cấy ruộng cạnh đàn gà, đi dạo; ban đêm quây quần bên bếp; đàn bò ở đảo xanh/rừng; khói bếp bay từ ống khói |
| Sự sống nền & tiếng động | Chim bay đàn, mây trôi, cá nhảy, bướm, đom đóm ban đêm; tiếng búa, rìu, cuốc, xẻng, cưa, chim hót, cá quẫy, bò rống, xe goòng khớp từng nhát làm việc (cả lúc xem trước lẫn video MP4) |
| Tương tác giữa các phe | Buôn bán qua cầu/cổng/hầm (người gánh hàng đi trên mặt cầu), họp chợ hai bên bờ, nấp bụi cây do thám phe bên kia, phe thắng ra bờ trêu phe thua tức tối, vẫy chào nhau; máy quay tự quay vào chỗ đó |
| Đồng hồ đếm ngược | "⏳ BÃO TỚI: CÒN 20 NGÀY" hiện dưới nhãn ngày từ 2 cảnh trước biến cố, tới cảnh biến cố đếm giây, tích tắc dồn dập, nháy đỏ 3 giây cuối rồi "💥 HẾT GIỜ!" đúng lúc thảm họa ập tới |
| Kịch tính & kết mở | Prompt bắt mức cược tăng dần, khoảnh khắc tưởng thua, cú lật; **kết mở** — không chốt ai thắng, dừng ở lưỡng nan, câu hỏi khiến người xem phải nghĩ và nói lý do; cảnh kết "BẠN QUYẾT ĐỊNH" (không pháo hoa, nhạc căng) |
| Nhân vật | Chibi instanced (tới 200 nhân vật), nhân vật chính có tên, 7 biểu cảm (vui, khóc, sốc, mắt tim, giận, ngủ, đắc ý), 10 phụ kiện, 17 hành động |
| Thế giới | 6 bối cảnh (đảo, sa mạc, băng tuyết, rừng rậm, núi lửa, sao Hỏa), 2–4 phe chia bằng sông, hàng rào, **dãy núi** (đỉnh tuyết, đèo) hoặc **tường thành** (tháp canh, cổng) — đổi được ở ô *Ranh giới*, ngày/hoàng hôn/đêm/bão. **Mỗi kịch bản một bản đồ mới** (bờ biển, đảo nhỏ, đồi, hồ, sông uốn, rừng theo cụm, sắc màu riêng — lưu trong kịch bản nên xem trước và MP4 giống nhau); nút 🗺 Bản đồ khác |
| Tiến hóa | Nhà theo 5 thời đại: đồ đá → gỗ → gạch → cao tầng → tương lai, có hiệu ứng "lột xác" |
| Thảm họa | Bão, thiên thạch, núi lửa phun, động đất, lũ, dịch slime, mất điện, sập nhà, sập cầu — tự quay chậm, zoom giật, rung máy |
| Âm thanh | Nhạc đổi theo không khí (vui/căng/buồn/hoành tráng), ~25 SFX tổng hợp, tiếng líu ríu cho bong bóng thoại, giọng đọc tạm offline hoặc VieNeu-TTS |
| Mô phỏng | Monte Carlo 1.000 lần theo đặc điểm từng phe → tỉ lệ thắng + diễn biến thật làm nội dung video |
| Đa dạng kênh | So kịch bản mới với 5 kịch bản gần nhất (bối cảnh, cặp đối đầu, thảm họa, số phe, ranh giới) → ô 🔁 cảnh báo + gợi ý; prompt tự dặn AI chọn khác — tránh bị YouTube/TikTok hạn chế kiếm tiền vì nội dung lặp lại |
| Sản xuất | Thử nhiều hook (A/B), chạy theo lô, caption TikTok/Shorts/Reels, bản YouTube 16:9 ghép nhiều video có chương, bản tiếng Anh |
| Không tốn API | **⚙️ Cài đặt → 🆓 ChatGPT** (mặc định khi chưa có API key): mọi nút AI — ✨ viết, 🎲 mô phỏng, 🎬 đạo diễn, 📚 hàng loạt, 💬 bình luận, 🧠 bài học, 🇬🇧 tiếng Anh — mở hộp thoại chép prompt / dán câu trả lời của ChatGPT. Thẻ **🆓 Viết kịch bản bằng ChatGPT**: chép prompt (kèm nhân vật cố định của kênh, bài học từ số liệu) → dán vào ChatGPT/Gemini → dán câu trả lời về trang là có kịch bản; có cả prompt "đạo diễn duyệt" để nâng cấp; tích 🎲 Mô phỏng thì làm 2 lượt (ChatGPT chấm điểm các phe → máy tự mô phỏng 1.000 lần → ChatGPT viết kịch bản theo kết quả) |
| Trang web | "Xưởng phim": nhập ý tưởng → Claude viết kịch bản → xem game diễn, quay video, lọc ý tưởng từ bình luận, nhập số liệu kênh để AI rút bài học. Chạy trong Claude, hoặc ngoài Claude với API key riêng; ⚙️ Cài đặt có chọn giọng xem trước, chọn/nghe thử 25 giọng VieNeu và nút xuất MP4 thẳng từ trang |

## Chạy bằng 1 file — mọi thao tác trên trình duyệt (khuyên dùng)

| Máy | Làm gì |
|---|---|
| **Windows 10/11** | Tải **[CHAY_GAME.bat](https://raw.githubusercontent.com/alohabeauty36-bot/game-sosanh/main/CHAY_GAME.bat)** (chuột phải → *Save link as…*), đặt vào thư mục bất kỳ (vd `D:\GameSoSanh`), **bấm đúp**. |
| **macOS** | Tải `CHAY_GAME.command`, bấm đúp (lần đầu: chuột phải → *Open*). Cần Python 3.10+ từ python.org. |
| **Linux** | `bash CHAY_GAME.command` |

File này tự làm hết:
1. Nếu chỉ có mỗi file → tự tải phần mềm từ GitHub vào thư mục `game-sosanh` bên cạnh.
2. Nếu máy chưa có Python 3.10+ → (Windows) tự tải Python 3.12 cài riêng vào `.runtime\python`, không cần quyền admin.
3. **Trình duyệt tự mở** trang khởi động: `tools/gss.py` kiểm tra và cài môi trường Python riêng `.venv` + thư viện, Node.js, ffmpeg, trình duyệt quay video (Chromium của Playwright, không được thì Edge/Chrome có sẵn), giọng đọc tạm, build game — từng bước hiện ✅ trên trang. Lần sau chỉ vài giây.
4. Trang tự chuyển sang **xưởng phim**. Mọi việc đều bấm trên trang, không cần gõ lệnh:
   - **⚙️ Cài đặt**: API key Claude, giọng xem trước, giọng VieNeu (nghe thử).
   - Dưới kịch bản: **🎬 Xuất MP4 — giọng VieNeu** · **Xuất nhanh (giọng tạm)** · **🔀 Xuất tất cả hook (A/B)**.
   - **🖥 Máy của bạn**: hàng đợi (xem tiến độ, xoá video đang chờ) · 📚 xuất nhiều video một lúc · 🎞 danh sách video đã xuất (xem, tải, caption) · 📺 ghép bản YouTube 16:9 · 📂 mở thư mục video · ⬆️ cập nhật từ GitHub (giữ kịch bản; thư mục tải bằng `git clone` thì tự cập nhật bằng git, không xung đột với `git pull`) · 🔧 kiểm tra/cài lại · ⏻ tắt phần mềm · 📜 nhật ký.

Từ lần thứ 2 trên Windows, phần mềm **chạy ngầm** (không hiện cửa sổ đen); bấm đúp CHAY_GAME khi đang chạy chỉ mở lại trình duyệt. Tự tắt sau 20 phút không mở trang (nếu không có video đang xuất). Nhật ký: `.runtime/nhat-ky.txt` (mỗi dòng có ngày giờ) hoặc trang **📜 Xem nhật ký** (`/web/nhat-ky.html`): theo dõi trực tiếp, lọc ❌ lỗi / ⚠️ cảnh báo / ⏳ tiến độ, tìm kiếm không cần gõ dấu, nhảy tới lỗi, xem cả file gồm các lần chạy trước, chép hoặc tải .txt để gửi cho Claude. Lần đầu (và trên Mac) vẫn có một cửa sổ dòng lệnh để hiện log — chỉ cần để đó, không phải gõ gì.

Video xuất ra nằm trong `out/`. Gỡ sạch: xoá thư mục phần mềm (mọi thứ cài thêm nằm trong `.runtime/` và `.venv/`). Cho người rành máy tính: `CHAY_GAME.bat hien` (giữ cửa sổ log), `CHAY_GAME.bat make <id>`, `CHAY_GAME.bat vieneu <id> "Hải Đăng"`, `CHAY_GAME.bat ab <id>`, `CHAY_GAME.bat setup`.

## Cài đặt thủ công (cho lập trình viên)

Cần **Node.js 18+**, **Python 3.10+**, **ffmpeg**.

```bash
npm install                       # three.js, esbuild, font Baloo 2
pip install -r requirements.txt
python -m playwright install chromium
tools/download_model.sh           # giọng đọc tạm tiếng Việt (~67 MB) vào models/
npm run build                     # dist/bundle.js cho trang quay
```

## Dùng nhanh

```bash
# 1) Xem game trong trình duyệt (xưởng phim, cần Internet để tải three.js từ CDN)
npm run dev                       # mở http://localhost:8123/web/
                                  # khung hình quay: http://localhost:8123/index.html?s=toan-ly-v2&capture=1

# 2) Xuất video từ một kịch bản có sẵn trong stories/
tools/make_video.sh toan-ly-v2 "Toan vs Ly.mp4"          # -> out/Toan vs Ly.mp4 (~15 phút trên CPU)

# 3) Thử 3 phiên bản hook (chỉ quay lại 7,6 giây đầu)
tools/make_variants.sh gioi-kho-sim "10 Gioi vs 100 Kho"  # -> out/... - hook 1/2/3.mp4

# 4) Chạy theo lô + caption
printf "toan-ly-v2|Toan vs Ly\nnui-lua-4phe|4 nghe nui lua\n" > list.txt
tools/batch.sh list.txt

# 5) Bản YouTube 16:9 ghép nhiều video, có chương
tools/compile_long.sh "Tuyen tap 1.mp4" "out/Toan vs Ly.mp4::Toán vs Lý" "out/4 nghe nui lua.mp4::4 nghề trên đảo núi lửa"

# 6) Chạy mô phỏng riêng
npm run sim -- stories/sim-config.example.json
```

Xem nhanh một khung hình mà không quay cả video: `python tools/shot.py <story-id> 3,20,45 /tmp/thu` (cần `npm run serve` đang chạy).

## Giọng đọc VieNeu-TTS

Giọng tạm (Piper vais1000) đủ để duyệt. Giọng xuất bản dùng **VieNeu-TTS v3 Turbo**, chạy trên máy của bạn:

```bash
python tools/make_job.py toan-ly-v2                   # tạo vieneu/jobs/toan-ly-v2.json
cd vieneu && pip install vieneu
python lam_giong.py jobs/toan-ly-v2.json --voice "Thiện Minh"   # -> giong_toan-ly-v2.zip
cd .. && tools/finish_vieneu.sh toan-ly-v2 vieneu/giong_toan-ly-v2.zip "Toan vs Ly (VieNeu).mp4"
```

`python lam_giong.py --list` để xem 25 giọng Bắc/Trung/Nam (danh sách cũng nằm trong `vieneu/giong.json`, dùng chung cho tools/gss.py và trang web). Phụ đề được căn lại theo độ dài thật của từng câu.

Cách dễ nhất: bấm đúp `CHAY_GAME` → **⚙️ Cài đặt → Giọng xuất video**, chọn giọng, bấm **▶ Nghe thử giọng này**, rồi bấm **🎬 Xuất MP4** dưới kịch bản — máy tự cài VieNeu (lần đầu), tạo giọng và xuất video vào `out/`. Giọng đã chọn được ghi vào kịch bản (trường `voice`).

## Trang "xưởng phim" (web/)

`npm run build:web` tạo `web/dist/game.js`. `web/index.html` tải three.js từ jsDelivr và font từ Google Fonts. Trang chạy được ở cả hai nơi:

| Mở ở đâu | Viết kịch bản bằng Claude | Giọng đọc khi xem | Lưu dữ liệu | Xuất MP4 |
|---|---|---|---|---|
| Trong Claude (artifact) | `claude.use('sample')`, không cần key | Giọng Claude (buttery/airy/glassy/rounded) | `claude.use('db')` | Quay trong trình duyệt |
| Ngoài Claude — bấm đúp `CHAY_GAME` (hoặc `npm run dev`) | **API key** nhập ở ⚙️ Cài đặt, gọi thẳng `api.anthropic.com` | Giọng tiếng Việt của trình duyệt/Windows | `localStorage` | Nút 🎬 Xuất MP4 / hàng loạt / A/B / bản YouTube, chạy trên máy qua `tools/gss.py` (chỉ khi mở bằng CHAY_GAME) |

**Cài API key:** vào [console.anthropic.com](https://console.anthropic.com/settings/keys) → nạp tín dụng (*Plans & Billing*) → *API Keys* → *Create Key*; dán vào ⚙️ Cài đặt → **Lưu & kiểm tra** (trang gửi 1 yêu cầu nhỏ để thử key). Chọn model: Sonnet 5.5 (mặc định), Opus 5.5 hoặc Haiku 5.5. Key chỉ lưu trong trình duyệt của máy đó (bỏ chọn "Nhớ key" để chỉ giữ trong tab) và chỉ gửi tới `api.anthropic.com`.

Muốn có nhạc/giọng sẵn cho các video mẫu, đặt `audio/<id>.mp3` và `timing/<id>.json` vào `web/`.

## Cấu trúc thư mục

```
index.html            trang quay (capture) dùng bởi tools/
src/                  engine game (Three.js) + trình biên dịch kịch bản + AI prompt + mô phỏng
  scenarios/          2 kịch bản viết tay đời đầu (định dạng engine thô)
stories/              kịch bản ở định dạng "story JSON" (định dạng chính)
tools/                quay video, giọng đọc, âm thanh, A/B, lô, caption, bản YouTube; gss.py = trình chạy 1 chạm
CHAY_GAME.bat         bấm đúp để tự cài + mở trình duyệt (Windows); CHAY_GAME.command cho Mac/Linux
vieneu/               script tạo giọng VieNeu-TTS trên máy bạn + giong.json (25 giọng)
web/                  trang xưởng phim (index.html) + trang khởi động/cài đặt (khoi-dong.html) + trang nhật ký (nhat-ky.html)
docs/                 hướng dẫn code và định dạng kịch bản
```

Sinh ra khi chạy (không commit): `dist/`, `web/dist/`, `timing/`, `audio/`, `render/`, `out/`, `models/`, `.runtime/`, `.venv/`.

## Tài liệu

- [docs/HUONG_DAN_CODE.md](docs/HUONG_DAN_CODE.md) — giải thích từng file code, luồng chạy, cách mở rộng (thêm bối cảnh, đạo cụ, hành động, thảm họa…).
- [docs/DINH_DANG_KICH_BAN.md](docs/DINH_DANG_KICH_BAN.md) — đặc tả đầy đủ story JSON kèm ví dụ.

## Giấy phép tài nguyên

- three.js (MIT), font Baloo 2 qua @fontsource (OFL), font Montserrat trong `tools/fonts/` (OFL, xem `OFL-Montserrat.txt`).
- Mô hình giọng tạm Piper vi_VN vais1000 tải từ bản phát hành sherpa-onnx (không kèm trong repo).
- Nhạc và hiệu ứng âm thanh đều được tổng hợp bằng code, không dùng file ghi âm của bên thứ ba.
