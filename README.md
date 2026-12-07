# Game So Sánh — xưởng phim chibi 3D

Phần mềm làm video **1–3 phút** (hơn 1 phút — đủ điều kiện TikTok Creator Rewards; dài theo câu chuyện, mỗi cảnh đủ thời gian đọc hết lời và để cảm xúc lắng, dưới 3 phút) cho kênh TikTok **"Game So Sánh"**: từ một ý tưởng như *"10 người giỏi vs 100 kẻ khờ, 20 năm sau ai còn sống?"*, Claude viết kịch bản, game 3D chibi (Three.js) tự dựng đảo, nhân vật, công trình và diễn theo kịch bản, rồi bộ công cụ quay lại thành MP4 dọc 1080×1920 có lời đọc, phụ đề chạy từng chữ, nhạc và hiệu ứng âm thanh.

```
Ý tưởng ──► Kịch bản (story JSON) ──► Engine 3D diễn ──► Quay 1.800–5.300 khung hình ──► Giọng đọc + nhạc + SFX ──► MP4 1–3 phút
            (Claude / tự viết)        (src/)              (tools/capture.py)        (tools/vo.py, audio.py)    (out/)
```

## Tính năng chính

| Nhóm | Có gì |
|---|---|
| Đạo diễn 3D | Claude viết như một 3D Animation Director theo 8 nguyên tắc (hook 3 giây, kể bằng hình ảnh, nhất quán tạo hình, chuẩn sản xuất, nhịp phim) → **bước đạo diễn duyệt** chấm 6 tiêu chí rồi viết lại bản tốt hơn → **bảng phân cảnh 5 cột** (góc máy, hình ảnh 3D, âm thanh, prompt AI tiếng Anh) xem trên trang / chép Markdown / tải CSV / xuất kèm video. 8 chuyển động máy thật trong game (dolly, pan, orbit, crane, góc thấp, từ trên xuống). Ô "🎨 Nhân vật & bối cảnh cố định" để giữ nhân vật của kênh qua mọi video |
| Công thức giữ chân | Mở đầu bằng cảnh cao trào + tua ngược, hook "Đoán trước đi 👇", 7–16 cảnh (cảnh chuyển 5–7 giây, cảnh cảm xúc 9–14 giây), câu mở vòng, cú lật ~70%, kết bằng câu hỏi tranh cãi |
| Lao động như thật | Thợ xúc đất, bổ cuốc, cưa gỗ, chặt cây, trồng cây, khuân ván/gạch/đất qua lại; **xây nhà** có giàn giáo, nhà lên dần móng → tường → mái; **xây cầu** có đống gỗ, thợ khuân và đóng búa ở hai đầu; **đào hầm** xuyên núi / dưới sông / dưới tường (cửa hầm khoét dần, đống đất, xe goòng, đào thông loé sáng) |
| Làng sống động | Mỗi người một việc: nấu nồi bên bếp lửa, ngồi ăn quanh bếp, trẻ con chạy đuổi, chẻ củi, ngồi câu cá bên sông, cấy ruộng cạnh đàn gà, đi dạo; ban đêm quây quần bên bếp; đàn bò ở đảo xanh/rừng; khói bếp bay từ ống khói |
| Sự sống nền & tiếng động | Chim bay đàn, mây trôi, cá nhảy, bướm, đom đóm ban đêm; tiếng búa, rìu, cuốc, xẻng, cưa, chim hót, cá quẫy, bò rống, xe goòng khớp từng nhát làm việc (cả lúc xem trước lẫn video MP4) |
| Tương tác giữa các phe | Buôn bán qua cầu/cổng/hầm (người gánh hàng đi trên mặt cầu), họp chợ hai bên bờ, nấp bụi cây do thám phe bên kia, phe thắng ra bờ trêu phe thua tức tối, vẫy chào nhau; máy quay tự quay vào chỗ đó |
| Đồng hồ đếm ngược | "⏳ BÃO TỚI: CÒN 20 NGÀY" hiện dưới nhãn ngày từ 2 cảnh trước biến cố, tới cảnh biến cố đếm giây, tích tắc dồn dập, nháy đỏ 3 giây cuối rồi "💥 HẾT GIỜ!" đúng lúc thảm họa ập tới |
| Kịch tính & kết mở | Prompt bắt mức cược tăng dần, khoảnh khắc tưởng thua, cú lật; **kết mở** — không chốt ai thắng, dừng ở lưỡng nan, câu hỏi khiến người xem phải nghĩ và nói lý do; cảnh kết "BẠN QUYẾT ĐỊNH" (không pháo hoa, nhạc căng) |
| Nhân vật | Chibi instanced (tới 200 nhân vật), nhân vật chính có tên, 7 biểu cảm (vui, khóc, sốc, mắt tim, giận, ngủ, đắc ý), 10 phụ kiện, 17 hành động |
| Thế giới | 6 bối cảnh (đảo, sa mạc, băng tuyết, rừng rậm, núi lửa, sao Hỏa), 2–4 phe chia bằng sông, hàng rào, **dãy núi** (đỉnh tuyết, đèo) hoặc **tường thành** (tháp canh, cổng) — đổi được ở ô *Ranh giới*, ngày/hoàng hôn/đêm/bão. **Mỗi kịch bản một bản đồ mới, nhìn khác hẳn trong video**: 8 kiểu địa hình (đảo xanh, quần đảo, thung lũng giữa núi, đảo vách đá, vịnh & bán đảo, đồi ruộng bậc thang, đầm lầy nhiều hồ, đồng cỏ hoa) × 12 kiểu cây/mùa (cây xanh, rừng thông, hoa anh đào, mùa thu, dừa, rừng tre, bạch dương, nấm khổng lồ, xương rồng, pha lê băng, cây khô, pha lê) × 7 cảnh xa phía chân trời (biển mở, dãy núi tuyết, đồi xanh, núi mặt bàn, núi đá vôi trên biển kiểu Hạ Long, đảo xa, núi lửa) × 5 màu trời, chọn hợp bối cảnh; kèm bờ biển, sông uốn, đồi, hồ riêng. Viết trên trang / làm hàng loạt / agent: bản đồ mới tự **khác kiểu 6 video gần nhất**. Lưu trong kịch bản nên xem trước và MP4 giống nhau; ô *Kiểu bản đồ* + nút 🗺 Bản đồ khác |
| Tiến hóa | Nhà theo 5 thời đại: đồ đá → gỗ → gạch → cao tầng → tương lai, có hiệu ứng "lột xác" |
| Thảm họa | Bão, thiên thạch, núi lửa phun, động đất, lũ, dịch slime, mất điện, sập nhà, sập cầu — tự quay chậm, zoom giật, rung máy |
| Âm thanh | Nhạc đổi theo không khí (vui/căng/buồn/hoành tráng), ~25 SFX tổng hợp, tiếng líu ríu cho bong bóng thoại, giọng đọc tạm offline hoặc VieNeu-TTS |
| Mô phỏng | Monte Carlo 1.000 lần theo đặc điểm từng phe → tỉ lệ thắng + diễn biến thật làm nội dung video |
| Đa dạng kênh | So kịch bản mới với 5 kịch bản gần nhất (bối cảnh, cặp đối đầu, thảm họa, số phe, ranh giới) → ô 🔁 cảnh báo + gợi ý; prompt tự dặn AI chọn khác — tránh bị YouTube/TikTok hạn chế kiếm tiền vì nội dung lặp lại |
| Sản xuất | Thử nhiều hook (A/B), chạy theo lô, caption TikTok/Shorts/Reels, bản YouTube 16:9 ghép nhiều video có chương, bản tiếng Anh |
| 🎓 Học trò | Màn hình **🎓 Học trò**: agent học viết kịch bản từ **thầy ChatGPT**. 📒 Lưu mọi lượt hỏi–đáp với ChatGPT và mọi kịch bản hoàn chỉnh của thầy (`.runtime/hoctro/`). 📚 *Học việc*: thầy viết như cũ; cứ N video, học trò (AI chạy trên máy bằng **Ollama** + card NVIDIA, mặc định Qwen 2.5 14B) đọc bài mẫu hay nhất của thầy và làm bài thi trên cùng ý tưởng, thầy chấm 1–10 + lời dặn (học trò đọc lời dặn ở bài sau). 🎓 *Tốt nghiệp* khi đủ số bài thầy + ≥ 5 bài thi + điểm trung bình ≥ điểm duyệt (mặc định 20 bài, 9 điểm): học trò viết trước; bài hỏng / không qua kiểm tra trên máy → thầy viết lại; bài qua kiểm tra **luôn được thầy ChatGPT chấm — đạt ≥ 9 điểm mới làm video**, dưới thì thầy viết lại; điểm tụt → quay lại học việc. Ép tốt nghiệp / học việc bằng tay, 📝 thi thử, 📦 tải dữ liệu học (.jsonl) |
| 📋 Danh sách ý tưởng | Màn hình **📋 Danh sách ý tưởng**: dán ý tưởng của bạn, mỗi dòng một ý tưởng (gạch đầu dòng/số thứ tự tự bỏ). 🤖 Agent (cả 📅 mỗi ngày, ♾️ liên tục và 🧪 chạy thử) làm các ý tưởng này **trước**, lần lượt từ trên xuống (⤒ ↑ ↓ đổi thứ tự, 🎬 làm ngay, 🗑 xoá); danh sách hết thì Claude tự tìm ý tưởng mới. **Không bao giờ làm lại ý tưởng đã làm**: kiểm tra trùng lúc thêm vào danh sách, lúc agent chọn và ngay trước khi viết kịch bản — so với mọi video agent đã làm, mọi kịch bản trong `stories/`, kịch bản và ý tưởng viết trên trang (bỏ dấu, bỏ từ thừa, so cặp "X vs Y"); ý tưởng đã làm được giữ mãi trong sổ. Viết tay trên trang bằng ý tưởng trùng thì trang hỏi lại |
| 📝 Prompt mẫu | Màn hình **📝 Prompt mẫu**: lưu nhiều prompt "viết câu chuyện từ MỘT ý tưởng" (dán vào, hoặc 📥 nhập nhiều file .txt), bật/tắt, sửa, xoá, đếm số lần dùng, 🎲 ghép thử. Mỗi lần viết kịch bản — nút ✨, 📚 hàng loạt, ChatGPT chép/dán, 🤖 agent — máy lấy **ngẫu nhiên** một prompt đang bật (không lặp lại prompt vừa dùng), điền ý tưởng vào chỗ `[DÁN Ý TƯỞNG … VÀO ĐÂY]` / `[Ý TƯỞNG]` / `{{Ý TƯỞNG}}` ở cuối prompt (không có thì thêm vào cuối), tuỳ chọn ghi thêm "video ngắn 63 giây" → AI viết câu chuyện → bước sau dựng câu chuyện thành kịch bản game JSON như cũ. Lưu ở `.runtime/prompt-mau.json` trên máy (agent dùng chung); tắt hoặc chưa có prompt thì viết như trước |
| Không tốn API | **⚙️ Cài đặt → 🆓 ChatGPT** (mặc định khi chưa có API key): mọi nút AI — ✨ viết, 🎲 mô phỏng, 🎬 đạo diễn, 📚 hàng loạt, 💬 bình luận, 🧠 bài học, 🇬🇧 tiếng Anh — mở hộp thoại chép prompt / dán câu trả lời của ChatGPT. Thẻ **🆓 Viết kịch bản bằng ChatGPT**: chép prompt (kèm nhân vật cố định của kênh, bài học từ số liệu) → dán vào ChatGPT/Gemini → dán câu trả lời về trang là có kịch bản; có cả prompt "đạo diễn duyệt" để nâng cấp; tích 🎲 Mô phỏng thì làm 2 lượt (ChatGPT chấm điểm các phe → máy tự mô phỏng 1.000 lần → ChatGPT viết kịch bản theo kết quả) |
| 🤖 Agent tự làm video | **Bộ não Claude tự chạy mỗi ngày — hoặc ♾️ liên tục** (làm xong video là làm tiếp, không giới hạn; chỉ giới hạn số video đăng TikTok/ngày): tra xu hướng khán giả Việt trên mạng → nghĩ 2N+4 ý tưởng so sánh, chấm điểm viral → **loại ý tưởng trùng** với mọi video/kịch bản đã làm (Claude được xem danh sách + máy tự so cặp "X vs Y") → chọn 1–3 ý tưởng điểm cao nhất, khác thể loại → viết kịch bản bằng đúng prompt đạo diễn (+ đạo diễn duyệt) → xuất MP4 giọng VieNeu → hàng chờ đăng TikTok giờ vàng. Có định hướng nội dung, giới hạn chi tiêu tháng, nút "💡 chỉ đề xuất ý tưởng" |
| Tự động đăng TikTok | **📤 Tự động đăng TikTok**: hàng chờ video, máy tự mở Chrome đăng lên TikTok Studio (chú thích + hashtag từ caption) vào **giờ vàng** cho khán giả Việt Nam — 1–3 video/ngày, mỗi ngày 3 giờ ưu tiên sửa được, lệch ngẫu nhiên vài phút, bật lại máy trễ < 45 phút vẫn đăng bù; 🧪 chạy thử (điền hết nhưng không bấm Đăng), 🚀 đăng ngay, lịch sử kèm ảnh chụp, video VieNeu mới xuất tự vào hàng chờ, giữ máy không ngủ, tự chạy ngầm khi bật Windows |
| Giao diện | Kiểu phần mềm thương mại: **thanh bên** với các màn hình 🎬 Xưởng phim · 🤖 Agent · 🎞 Video & xuất · 📤 Đăng TikTok · 📈 Số liệu · ⚙️ Cài đặt (số/chấm trạng thái trên từng mục), mỗi màn hình nhiều nội dung chia **tab con**; nhớ màn hình đang mở; trên điện thoại thành thanh tab ngang |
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

## Tự động đăng TikTok theo giờ vàng

1. Mở phần mềm bằng `CHAY_GAME` → kéo xuống thẻ **📤 Tự động đăng TikTok** → bấm **🔑 Đăng nhập TikTok**. Một cửa sổ Chrome mở ra: đăng nhập (quét QR bằng app TikTok là nhanh nhất), cửa sổ tự đóng. Chỉ cần làm 1 lần.
   *Vì sao không dùng thẳng Chrome bạn đang đăng nhập?* Chrome khoá hồ sơ đang mở và từ bản 136 chặn phần mềm điều khiển hồ sơ mặc định (chống mã độc lấy cookie), nên phần mềm dùng hồ sơ Chrome riêng `.runtime/tiktok-chrome` chỉ để đăng TikTok. Chrome thường của bạn không bị đụng tới.
2. Ở **🎞 Video đã xuất**, bấm **📤 TikTok** cạnh video muốn đăng (video giọng VieNeu mới xuất tự vào hàng chờ). Sửa chú thích trong ô nếu muốn; bấm **🧪 Chạy thử** để xem Chrome tải video + điền chú thích đúng chưa (không đăng).
3. Video nào bạn **đã tự đăng tay** thì bấm **✋ Đã đăng tay** ở hàng chờ (hoặc tích chọn nhiều video → **✋ Gỡ các video đã chọn**; ở 🎞 Video đã xuất cũng có nút này): video được gỡ khỏi hàng chờ, hiện ✅ Đã đăng và không bao giờ tự vào hàng chờ lại. Nhầm thì bấm ↩ để bỏ đánh dấu.
4. Tích **Bật tự động đăng**, chọn 1–3 video/ngày. Để phần mềm chạy (đóng tab được, không tắt máy) — tới giờ vàng máy tự đăng video đầu hàng chờ. Tuỳ chọn: giữ máy không ngủ, tự chạy ngầm khi bật Windows, hiện cửa sổ Chrome khi đăng.

Giờ vàng mặc định (giờ Việt Nam, ưu tiên 1 / 2 / 3): T2 19:30 · 07:00 · 12:00 — T3 19:30 · 07:30 · 12:00 — T4 20:00 · 12:00 · 07:00 — T5 20:00 · 07:30 · 12:00 — T6 20:00 · 13:30 · 07:00 — T7 20:30 · 10:00 · 17:00 — CN 20:30 · 09:00 · 13:00. Dựa trên: người Việt xem TikTok nhiều nhất sáng 6–9h, trưa 11:30–13:30, tối 19–23h (tối 19–21h ổn định nhất); đăng sớm hơn đỉnh 30–60 phút; nghiên cứu 7,1 triệu bài của Buffer (2026) — thứ 7 mạnh nhất, 9h sáng chủ nhật là khung đơn lẻ tốt nhất; kênh dưới 50.000 follower nên 1–2 video/ngày. Sau 2–4 tuần, xem TikTok Studio → Phân tích → Người theo dõi → "Thời điểm hoạt động nhiều nhất" (giờ UTC, +7 tiếng) rồi sửa bảng giờ trên trang. Chi tiết: `tools/lich_dang.py`.

Lưu ý: TikTok đổi giao diện thì bước tự đăng có thể lỗi — trang báo ❌ kèm ảnh chụp, video vẫn nằm trong hàng chờ (thử lại tối đa 3 lần). Nếu đã bấm Đăng mà không thấy xác nhận, máy ghi ⚠️ "Cần kiểm tra" và **không** đăng lại để tránh trùng.

## 🤖 Agent tự làm video mỗi ngày

1. Mở phần mềm bằng `CHAY_GAME` → thẻ **🤖 Agent tự làm video** → dán API key Claude (hoặc để trống nếu đã nhập ở ⚙️ Cài đặt) → **💾 Lưu key**.
2. Bấm **💡 Chỉ đề xuất ý tưởng** để xem agent nghĩ ra gì (~$0,05), hoặc **▶ Làm video ngay** để chạy thử trọn một lượt.
3. Chọn **Chế độ**:
   - **📅 Mỗi ngày**: tích **Bật agent tự động mỗi ngày**, chọn 1–3 video/ngày và giờ chạy (mặc định 01:30 — xong trước giờ vàng buổi sáng). Máy tắt lúc đó thì agent chạy bù khi bật phần mềm trong ngày.
   - **♾️ Liên tục**: tích **Bật agent — làm video liên tục**. Làm xong video này là agent làm video tiếp theo, **không giới hạn số video** (viết kịch bản video sau ngay trong lúc video trước đang xuất, nên máy luôn bận mà hàng đợi xuất không phình). Giới hạn duy nhất là **số video đăng TikTok mỗi ngày** (📤 Đăng TikTok, 1–3 video/ngày vào giờ vàng) — video làm dư nằm trong hàng chờ đăng, thẻ 🤖 hiện hàng chờ "đủ đăng mấy ngày". Ý tưởng lấy từ sổ; sổ cạn mới tìm ý tưởng mới (mỗi lần ~10 ý tưởng, Claude ≈ $0,06 → chưa tới 1 xu mỗi video); video kế tiếp chọn thể loại khác 2 video vừa làm. Lỗi liên tiếp (ChatGPT hết lượt, mất mạng, xuất video lỗi) thì nghỉ 5 → 10 → 20 → 40 → 60 phút rồi tự làm tiếp. **⏹ Dừng agent** ở chế độ này là tắt luôn chế độ liên tục. Giới hạn chi tiêu tháng vẫn còn hiệu lực (chỉ để chặn tiền API, không phải giới hạn số video).

   Nên bật luôn **📤 Tự động đăng TikTok** và "Tự chạy ngầm khi bật Windows".

Mỗi lượt: Claude tra mạng xem khán giả Việt đang quan tâm gì (trend TikTok, mùa thi, lễ Tết…), đề xuất ý tưởng kèm điểm viral 1–10, loại ý tưởng trùng với mọi thứ kênh đã làm (kịch bản trong `stories/`, kịch bản viết trên trang, ý tưởng agent từng làm/bỏ), chọn ý tưởng điểm cao nhất khác thể loại nhau, viết kịch bản + đạo diễn duyệt, kiểm tra bằng engine, rồi đưa vào hàng đợi xuất video. Ý tưởng chưa dùng nằm lại trong sổ — bấm 🎬 để làm, ✖ để bỏ, hoặc ✍️ để chép vào ô ý tưởng và viết tay. 🧭 Định hướng nội dung: gõ chủ đề muốn ưu tiên / không muốn làm. Agent tự dùng 🎨 nhân vật cố định và 🧠 bài học từ số liệu kênh.

**🧠 Bộ não — dùng ChatGPT Plus thay Claude API:** ở thẻ 🤖 chọn "Tìm ý tưởng bằng" / "Viết kịch bản bằng" = **ChatGPT Plus trên Chrome**, bấm **🔑 Đăng nhập ChatGPT** một lần — nút có ở thẻ 🤖 và ở **⚙️ Cài đặt → 💬 Tài khoản ChatGPT trên Chrome** (đăng nhập tài khoản Plus trong cửa sổ Chrome riêng `.runtime/chatgpt-chrome`; đã đăng nhập sẵn thì cửa sổ để mở cho bạn xem/đổi tài khoản, đóng lại là xong). Tới lượt viết, máy tự mở Chrome vào chatgpt.com (chat mới), dán prompt đạo diễn, chờ ChatGPT viết xong (tự bấm "Tiếp tục tạo"), lấy khối JSON về, kiểm tra bằng engine (lỗi thì nhờ viết lại gọn hơn), rồi làm video tiếp. Mặc định (chế độ chủ kênh chọn): **Claude chỉ được gọi khi tìm ý tưởng** (≈ $2/tháng, có tra mạng); còn lại đều bằng ChatGPT — ① ChatGPT **lập prompt kịch bản chi tiết** từ ý tưởng (thể loại, các phe + nhân vật chính, bối cảnh, hook, 6–8 nhịp cảnh, cú lật, kết lưỡng nan; kèm hook/câu hỏi kết/trend Claude đã tìm), ② ChatGPT viết kịch bản JSON theo prompt đó, ③ ChatGPT đạo diễn duyệt. Tắt bước ① ở 🤖 → ⚙️ Tuỳ chọn; chọn ChatGPT cả bước tìm ý tưởng thì không cần API key. Lưu ý: điều khoản OpenAI không cho lấy câu trả lời bằng công cụ tự động — tài khoản có thể bị hỏi xác minh/hạn chế, bạn tự cân nhắc; giao diện ChatGPT đổi thì bộ chọn nằm ở `SEL` trong `tools/chatgpt.py`.

Chi phí (Claude Sonnet 5.5): ≈ $0,05–0,07 tìm ý tưởng/ngày + ≈ $0,25 mỗi kịch bản có đạo diễn duyệt (≈ $0,13 nếu tắt duyệt) → 2 video/ngày ≈ $17/tháng. Có **giới hạn chi tiêu mỗi tháng** (mặc định $20), chạm là agent dừng; đã có ≥ 6 video chờ đăng thì lượt hẹn giờ tự nghỉ. Key và sổ ý tưởng nằm ở `.runtime/agent/agent.json` trên máy bạn.

## 🧪 Chạy thử trọn quy trình (tìm lỗi)

Thanh bên → **🧪 Chạy thử A→Z**: một nút chạy hết các bước cho 1 video — 💡 tìm ý tưởng (hoặc dùng ý tưởng của bạn) → 📝 ChatGPT lập prompt kịch bản → ✍️ ChatGPT viết kịch bản → 🎬 đạo diễn duyệt → 🎞 dựng game & xuất MP4 (giọng VieNeu hoặc giọng tạm cho nhanh) → 📤 đăng TikTok ngay (đăng thật / chạy thử không bấm Đăng / không đăng). Mỗi bước hiện ⏳/✅/⚠️/❌ kèm thời gian và lời nhắn; bên cạnh là **nhật ký trực tiếp** (tự cuộn, lọc chỉ lỗi/cảnh báo, tìm kiếm, chép / tải .txt để gửi cho Claude). Bước nào lỗi thì lượt chạy dừng ở đó và tô đỏ bước đó. Nút ⏹ Dừng: dừng sau bước đang chạy.

**Chống treo & gỡ rối:** ChatGPT được coi là viết xong khi hết nút Dừng và chữ đứng yên 6 giây, hoặc khi khối JSON đã đủ ngoặc và đứng yên 10 giây (kể cả nút Dừng còn hiện — lỗi treo 20 phút trước đây); chữ đứng yên 3 phút → tự lấy phần đã viết; 4 phút không thấy câu trả lời → báo lỗi kèm ảnh chụp + HTML trang (`.runtime/chatgpt-loi/`); tối đa 10 phút/lượt. Bước đang chạy hiện 🟢/🟠/🔴 theo thời gian im lặng, có nút **⏭ Lấy câu trả lời hiện có** (ChatGPT) và **⛔ Huỷ bước này** (ChatGPT, xuất video, đăng TikTok). **🐞 Chế độ gỡ rối**: hiện cửa sổ ChatGPT, ghi trạng thái chi tiết mỗi 10 giây, chụp màn hình liên tục — xem trực tiếp ở thẻ 🖥 Màn hình ChatGPT. Claude API: 2 phút không nhận được chữ nào → báo lỗi thay vì chờ.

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
tools/make_video.sh toan-ly-v2 "Toan vs Ly.mp4"          # -> out/Toan vs Ly.mp4 (~15 phút trên CPU cho video 1 phút, ~40 phút cho video 3 phút)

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
tools/                quay video, giọng đọc, âm thanh, A/B, lô, caption, bản YouTube; gss.py = trình chạy 1 chạm;
                      tiktok.py + lich_dang.py = tự động đăng TikTok theo giờ vàng;
                      agent.py + agent_prompt.mjs = 🤖 agent tự tìm ý tưởng, viết kịch bản, làm video mỗi ngày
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
