"""Lịch "giờ vàng" đăng TikTok cho khán giả Việt Nam (giờ máy tính, UTC+7) — dùng bởi tools/gss.py.

Khung giờ mặc định (tổng hợp tháng 12/2026):
  - Thói quen xem TikTok ở Việt Nam: sáng 6–9h, nghỉ trưa 11:30–13:30, tối 19–23h; tối 19–21h ổn định nhất.
    Bảng theo ngày (giờ VN): T2 19–21h · T3 19–21:30 · T4 19–22:30 · T5 19–22:30 · T6 19–22h · T7 20–23h · CN 20–23h;
    khung phụ: T2 6–8h, T3 7–9h, T4 11:30–13:30, T5 7–9h, T6 13–15h, T7 9–11:30, CN 8–10:30 (multilogin.com, 7/2026).
  - Nên đăng sớm hơn đỉnh 30–60 phút để TikTok kịp phân phối → đăng 19:30–20:30 thay vì 21h.
  - Buffer (7,1 triệu bài, 2026): thứ 7 mạnh nhất, đỉnh 17h; chủ nhật 9h sáng là khung đơn lẻ tốt nhất.
  - Kênh dưới 50.000 người theo dõi: 1–2 video/ngày (tối; 2 video thì thêm buổi sáng), 3 video thì thêm trưa.
Mỗi ngày 3 giờ theo thứ tự ưu tiên: chọn N video/ngày → lấy N giờ đầu. Giờ thật lệch ngẫu nhiên ±`jitter` phút
(cố định theo ngày, không đổi khi khởi động lại) để không đăng đúng phút tròn như máy.
Khi kênh đủ số liệu, xem TikTok Studio → Phân tích → Người theo dõi → "Thời điểm hoạt động nhiều nhất" và sửa giờ trên trang.
"""
import datetime as dt, hashlib, re

DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']
DEFAULT_SLOTS = {            # weekday() của Python: 0 = thứ 2 … 6 = chủ nhật; giờ đầu = tốt nhất
    '0': ['19:30', '07:00', '12:00'],
    '1': ['19:30', '07:30', '12:00'],
    '2': ['20:00', '12:00', '07:00'],
    '3': ['20:00', '07:30', '12:00'],
    '4': ['20:00', '13:30', '07:00'],
    '5': ['20:30', '10:00', '17:00'],
    '6': ['20:30', '09:00', '13:00'],
}
WHY = {
    '0': 'Tối thứ 2 sau giờ làm; sáng sớm trước giờ làm',
    '1': 'Tối 19–21:30; sáng 7–9h',
    '2': 'Tối kéo dài tới 22:30; nghỉ trưa',
    '3': 'Tối thứ 5 (khung tương tác cao nhất tuần ở VN); sáng 7–9h',
    '4': 'Tối thứ 6 tới 22h; đầu giờ chiều 13–15h',
    '5': 'Tối cuối tuần 20–23h; sáng 9–11:30; 17h (đỉnh thứ 7 của Buffer)',
    '6': 'Tối chủ nhật 20–23h; 9h sáng (khung tốt nhất của Buffer)',
}
DEFAULT_CFG = {'enabled': False, 'per_day': 2, 'slots': DEFAULT_SLOTS, 'jitter': 8, 'grace': 45, 'min_gap': 150,
               'keep_awake': True, 'autostart': False, 'show': False, 'auto_add': True}

def hm(s):
    m = re.fullmatch(r'\s*(\d{1,2}):(\d{2})\s*', str(s or ''))
    if not m or int(m[1]) > 23 or int(m[2]) > 59: return None
    return int(m[1]), int(m[2])

def clean_slots(slots):
    """Giữ đúng 7 ngày × tối đa 3 giờ hợp lệ 'HH:MM'; ngày sai → giờ mặc định."""
    out = {}
    for d in map(str, range(7)):
        got = [f'{h:02d}:{m:02d}' for h, m in filter(None, map(hm, (slots or {}).get(d) or []))][:3]
        out[d] = got or list(DEFAULT_SLOTS[d])
    return out

def day_times(cfg, day):
    """Các giờ đăng (đã sắp xếp) của một ngày theo số video/ngày."""
    n = max(1, min(3, int(cfg.get('per_day') or 2)))
    slots = clean_slots(cfg.get('slots'))[str(day.weekday())][:n]
    return sorted(set(slots), key=hm)

def jitter_min(key, j):
    if not j: return 0
    h = int(hashlib.sha1(key.encode()).hexdigest()[:8], 16)
    return h % (2 * j + 1) - j

def slots_between(cfg, start, end):
    """[(khoá, giờ đăng thật)] trong khoảng [start, end) — khoá 'YYYY-MM-DD HH:MM' theo giờ trên lịch."""
    res, d = [], start.date() - dt.timedelta(days=1)
    while d <= end.date():
        for s in day_times(cfg, d):
            h, m = hm(s); key = f'{d.isoformat()} {s}'
            t = dt.datetime(d.year, d.month, d.day, h, m) + dt.timedelta(minutes=jitter_min(key, int(cfg.get('jitter') or 0)))
            if start <= t < end: res.append((key, t))
        d += dt.timedelta(days=1)
    return sorted(res, key=lambda x: x[1])

def due_slot(cfg, now, done):
    """Khung giờ đến lúc đăng (đã tới giờ, chưa quá `grace` phút, chưa đăng) — hoặc None."""
    grace = dt.timedelta(minutes=int(cfg.get('grace') or 45))
    for key, t in slots_between(cfg, now - grace, now + dt.timedelta(seconds=1)):
        if key not in done: return key, t
    return None

def upcoming(cfg, now, done, n=6):
    """n khung giờ sắp tới (bỏ khung đã đăng)."""
    return [(k, t) for k, t in slots_between(cfg, now, now + dt.timedelta(days=8)) if k not in done][:n]

def tiktok_caption(caption_txt, fallback):
    """Lấy phần === TIKTOK === trong file '<video> - caption.txt' (tools/caption.py viết)."""
    m = re.search(r'=== TIKTOK ===\s*\n(.*?)(?:\n\s*\n|\n===|\Z)', caption_txt or '', re.S)
    cap = (m[1].strip() if m else '') or fallback
    return cap[:2200]
