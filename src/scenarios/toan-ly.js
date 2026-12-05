// Kịch bản 1: Đảo chia đôi — 100 thiên tài Toán vs 100 thiên tài Lý — 100 ngày sau
const rx = z => Math.sin(z * .11);
const A = '#3d7dd8', B = '#ff8c1a';

const neatHuts = (at0 = null) => {
  const out = []; let i = 0;
  for (const z of [-4.5, 0, 4.5]) for (const x of [-16.5, -12, -7.5]) { out.push({ type: 'hutNeat', pos: [x, z], opts: { roof: A }, at: at0 == null ? 0 : at0 + i * .26 }); i++; }
  return out;
};
const messyPos = [[7.5, -3], [11, -2.5], [14.5, -3.2], [18, -2.5], [9, -6.5], [13, -7], [17, -7], [8, -10.5], [15, -10.5]];
const messyHuts = (at0 = null) => messyPos.map(([x, z], i) => ({ type: 'hutMessy', pos: [x, z], rot: i * 1.7, scale: .85 + (i % 3) * .15, opts: { seed: i + 1 }, at: at0 == null ? 0 : at0 + ((i * 7) % 9) * .3 }));
const lampPos = [[6.2, -.2], [9.3, -.3], [12.8, -.4], [16.3, -.2], [9.6, -4.8], [16, -5], [11.5, -9], [6, -8]];
const lamps = (on0 = null) => lampPos.map((p, i) => ({ type: 'lamppost', pos: p, opts: { onAt: on0 == null ? -1 : on0 + i * .22 }, at: 0 }));
const farmsA = [{ type: 'farm', pos: [-12, -9.5], opts: { w: 9, d: 2.6, rows: 3, crop: '#3fbf4f', fruit: '#ff5a5a' } }];

export default {
  id: 'toan-ly',
  title: 'Toán vs Lý',
  world: { divider: 'river', rx: 27, rz: 36, riverWidth: 5, seed: 11, trees: 120, clear: [[-12, 2, 11], [12, 2, 11], [0, -4, 7], [0, -14, 6], [-12, 15, 8], [12, 15, 8], [0, 12, 6], [-8.5, -13.5, 7], [8.5, -13.5, 7]] },
  teams: {
    A: { count: 100, label: 'PHE TOÁN', icon: '🧮', color: A, shirt: A, accessory: ['glasses'], face: 'smart' },
    B: { count: 100, label: 'PHE LÝ', icon: '⚛️', color: B, shirt: B, accessory: ['goggles'], face: 'smart' },
  },
  stats: [{ name: 'Lương thực', icon: '🍖', color: '#5fd35f' }, { name: 'Công nghệ', icon: '⚡', color: '#ffd23f' }],
  scenes: [
    { // 1 HOOK
      dur: 7, label: '', panelsAt: 5.6,
      cam: [{ t: 0, pos: [0, 78, 62], look: [0, 0, -2] }, { t: 7, pos: [0, 38, 50], look: [0, 1, 0] }],
      groups: [
        { team: 'A', layout: { type: 'cluster', c: [-12, 3], sp: 1.05 }, action: 'wave', drop: [.2, 1.3] },
        { team: 'B', layout: { type: 'cluster', c: [12, 3], sp: 1.05 }, action: 'cheer', drop: [.9, 2.0] },
      ],
      big: [
        { at: [.2, 4.1], y: 640, lines: [{ text: '100 THIÊN TÀI TOÁN', size: 92, box: A }, { text: 'VS', size: 120, color: '#ffd23f', delay: .45 }, { text: '100 THIÊN TÀI LÝ', size: 92, box: B, delay: .8 }] },
        { at: [4.1, 7], y: 700, lines: [{ text: '100 NGÀY SAU...', size: 110, color: '#ffd23f' }, { text: 'AI SỐNG TỐT HƠN?', size: 96, delay: .35 }] },
      ],
      stats: { A: { pop: 100, v: [.5, 0] }, B: { pop: 100, v: [.5, 0] } },
      lines: [['Một hòn đảo bị dòng sông chia đôi.', 'Một hòn đảo bị dòng sông chia đôi.'], ['Một trăm thiên tài Toán,', '100 thiên tài TOÁN,'], ['một trăm thiên tài Lý.', '100 thiên tài LÝ.'], ['Một trăm ngày sau, ai sống tốt hơn?', '100 ngày sau, ai sống tốt hơn?']],
    },
    { // 2 NGÀY 1
      dur: 9, label: 'NGÀY 1',
      cam: [{ t: 0, pos: [14, 18, 21], look: [12, 0, 6.5] }, { t: 3.1, pos: [13.5, 16.5, 19.5], look: [12, 0, 6.5] }, { t: 4.1, pos: [-14, 8, 20], look: [-12, 1, 4] }, { t: 9, pos: [-12.5, 6.5, 16.5], look: [-12, 1, 4] }],
      props: [
        { type: 'campfire', pos: [12, 6.5], at: 1.7, scale: 1.7 },
        { type: 'board', pos: [-12, -3.5], opts: { lines: ['P(mưa) = ?', '0,372...'] }, scale: 1.3 },
      ],
      groups: [
        { team: 'B', from: 0, to: 14, layout: { type: 'circle', c: [12, 6.5], r: 2.3 }, action: 'work', face: [12, 6.5], action2: 'cheer', switchAt: 1.9 },
        { team: 'B', from: 14, to: 100, layout: { type: 'cluster', c: [12, 6.5], sp: 1.0, k0: 30 }, action: 'idle', action2: 'cheer', switchAt: 2.0 },
        { team: 'A', layout: { type: 'grid', c: [-12, 4.5], cols: 12, sp: 1.15 }, action: 'think' },
      ],
      fx: [{ type: 'symbols', team: 'A', chars: ['π', '∑', '√', '∫', '%', '÷', '∞', '?'], at: [3.6, 9], rate: 6 }],
      bubbles: [{ team: 'B', i: 4, text: 'Ma sát = LỬA! 🔥', at: [1.9, 3.5] }, { team: 'A', i: 89, text: 'Xác suất mưa là 37,2%...', at: [4.8, 8.6] }],
      stats: { A: { pop: 100, v: [.5, .05] }, B: { pop: 100, v: [.55, .25] } },
      lines: [['Ngày một.', 'NGÀY 1.'], ['Phe Lý cọ que, tạo ra lửa ngay lập tức.', 'Phe Lý cọ que, có LỬA ngay lập tức!'], ['Còn phe Toán…', 'Còn phe Toán...'], ['vẫn đang tính xác suất trời mưa.', 'vẫn đang tính xác suất trời mưa.']],
    },
    { // 3 NGÀY 10
      dur: 10, label: 'NGÀY 10',
      cam: [{ t: 0, pos: [0, 44, 56], look: [0, 0, -1] }, { t: 1.0, pos: [0, 43, 54], look: [0, 0, -1] }, { t: 1.8, pos: [12, 16, 23], look: [12, 0, 0] }, { t: 3.6, pos: [12, 14.5, 21], look: [12, 0, 0] }, { t: 4.4, pos: [-12, 17, 24], look: [-12, 0, 1] }, { t: 10, pos: [-12, 14, 20], look: [-12, 0, 1] }],
      props: [...neatHuts(4.0), ...messyHuts(.4), ...farmsA.map(f => ({ ...f, at: 6.6 })), { type: 'campfire', pos: [12, 6.5], scale: 1.3 }],
      groups: [
        { team: 'A', layout: { type: 'grid', c: [-12, 11], cols: 14, sp: 1.0 }, action: 'work', face: [-12, 0] },
        { team: 'B', layout: { type: 'cluster', c: [12, 6.5], sp: 1.1, jitter: 1.0, k0: 14 }, action: 'work' },
      ],
      bubbles: [{ team: 'A', i: 92, text: 'Diện tích tối ưu: 100%! 📐', at: [6.6, 9.7] }, { team: 'B', i: 3, text: 'Đòn bẩy! Xong nhà! 💪', at: [2.0, 3.6] }],
      stats: { A: { pop: 100, v: [.62, .2] }, B: { pop: 100, v: [.45, .38] } },
      lines: [['Ngày mười.', 'NGÀY 10.'], ['Phe Lý dựng nhà bằng đòn bẩy,', 'Phe Lý dựng nhà bằng ĐÒN BẨY,'], ['nhanh nhưng lộn xộn.', 'nhanh nhưng lộn xộn.'], ['Phe Toán quy hoạch từng mét vuông,', 'Phe Toán quy hoạch từng mét vuông,'], ['làng thẳng tắp như bàn cờ.', 'làng thẳng tắp như BÀN CỜ.']],
    },
    { // 4 NGÀY 30 — đêm, điện
      dur: 11, label: 'NGÀY 30', tod: { from: 'sunset', to: 'night', at: [.4, 2.6] },
      cam: [{ t: 0, pos: [7.5, 5, 13], look: [3, 1.6, 2] }, { t: 2.2, pos: [8.5, 6, 15], look: [4, 1.6, 2] }, { t: 3.0, pos: [13, 12, 21], look: [11, 0, 0] }, { t: 4.4, pos: [13, 12, 21], look: [11, 0, 0] }, { t: 5.2, pos: [-12, 6.5, 23], look: [-12, 1, 11] }, { t: 11, pos: [-12, 6, 21.5], look: [-12, 1, 11] }],
      props: [
        ...neatHuts(), ...messyHuts(), ...lamps(2.4), ...farmsA, { type: 'campfire', pos: [12, 6.5], scale: 1.3 },
        { type: 'waterwheel', pos: [rx(2) + 2.2, 2], opts: { side: 1 }, at: .6, y: -.25 },
        ...[0, 1, 2, 3, 4, 5].map(i => ({ type: 'pile', pos: [-16.5 + i * 1.8, 16.2], opts: { n: 6, color: '#6b4226' }, at: 0 })),
      ],
      groups: [
        { team: 'B', from: 0, to: 8, layout: { type: 'circle', c: [5.2, 2], r: 1.6 }, action: 'work', face: [3, 2] },
        { team: 'B', from: 8, to: 100, layout: { type: 'cluster', c: [12, 6.5], sp: 1.1, jitter: 1.0, k0: 14 }, action: 'idle', action2: 'cheer', switchAt: 2.9 },
        { team: 'A', layout: { type: 'grid', c: [-12, 11], cols: 14, sp: 1.0 }, action: 'eat' },
      ],
      fx: [{ type: 'symbols', team: 'A', chars: ['÷', '=', '1,25', '×'], at: [5.4, 11], rate: 4 }],
      bubbles: [{ team: 'B', i: 2, text: 'Guồng nước → ĐIỆN! ⚡', at: [.8, 2.4] }, { team: 'B', i: 30, text: 'SÁNG RỒI!!! 💡', at: [3.0, 4.5] }, { team: 'A', i: 92, text: 'Mỗi người đúng 1,25 trái dừa 🥥', at: [5.6, 10.2] }],
      stats: { A: { pop: 100, v: [.82, .25] }, B: { pop: 100, v: [.42, .7] } },
      lines: [['Ngày ba mươi.', 'NGÀY 30.'], ['Phe Lý chế guồng nước,', 'Phe Lý chế guồng nước,'], ['có điện thắp sáng cả làng.', 'có ĐIỆN thắp sáng cả làng!'], ['Phe Toán không có điện,', 'Phe Toán không có điện,'], ['nhưng chia khẩu phần chính xác từng miếng.', 'nhưng chia khẩu phần chính xác từng miếng.'], ['Không ai bị đói.', 'Không ai bị đói.']],
    },
    { // 5 NGÀY 60 — cầu sập
      dur: 10, label: 'NGÀY 60',
      shake: tau => tau > 2.9 && tau < 3.9 ? .3 * (1 - (tau - 2.9)) : 0,
      cam: [{ t: 0, pos: [4, 4.5, 8], look: [0, 1.2, -4] }, { t: 2.7, pos: [3, 5, 9], look: [0, 1, -4] }, { t: 3.9, pos: [2.5, 6, 10], look: [0, .5, -4] }, { t: 4.8, pos: [-3, 7, 0], look: [-7.5, 2, -11.5] }, { t: 10, pos: [-3.5, 6.5, -1.5], look: [-7.5, 2.2, -11.5] }],
      props: [
        { type: 'bridgeWood', pos: [rx(-4), -4], y: -.25, opts: { len: 8.5, collapseAt: 2.9 } },
        { type: 'splash', pos: [rx(-4), -4], y: -.1, opts: { splashAt: 3.4, w: 6 } },
        { type: 'board', pos: [-6.8, -9.5], rot: .3, opts: { lines: ['CẦU VÒM ✓', 'góc 37°', 'tải 12 tấn'], blue: true, size: 54 }, at: 4.5, scale: 1.1 },
        ...messyHuts(), ...neatHuts(),
      ],
      groups: [
        { team: 'B', from: 0, to: 6, layout: { type: 'line', a: [-2.4 + rx(-4), -4], b: [2.6 + rx(-4), -4] }, yAbs: .85, action: 'cheer', action2: 'panic', switchAt: 2.9, fallAt: 2.95 },
        { team: 'B', from: 6, to: 100, layout: { type: 'cluster', c: [8.5, -13.5], sp: 1.0 }, action: 'cheer', action2: 'panic', switchAt: 3.2 },
        { team: 'A', layout: { type: 'cluster', c: [-8.5, -14], sp: 1.0, rot: 1 }, action: 'idle', action2: 'think', switchAt: 4.4 },
      ],
      bubbles: [{ team: 'B', i: 2, text: 'Cầu xong rồi! Nhìn nè! 😎', at: [.6, 2.7] }, { team: 'B', i: 3, text: 'AAAAA!!! 😱', at: [3.2, 4.5] }, { team: 'A', i: 1, text: 'Đã tính trước: sai 3,7°... 🙄', at: [5.4, 9.7] }],
      stats: { A: { pop: 100, v: [.85, .3] }, B: { pop: 100, v: [.42, .58] } },
      lines: [['Ngày sáu mươi.', 'NGÀY 60.'], ['Phe Lý xây cầu sang sông…', 'Phe Lý xây cầu sang sông...'], ['và sập.', 'và... SẬP!'], ['Phe Toán có bản thiết kế hoàn hảo,', 'Phe Toán có bản thiết kế hoàn hảo,'], ['nhưng chẳng ai biết cầm búa.', 'nhưng chẳng ai biết cầm búa.']],
    },
    { // 6 NGÀY 80 — máy bay giấy, cầu vòm
      dur: 7, label: 'NGÀY 80',
      cam: [{ t: 0, pos: [-5.5, 4, 4], look: [-6.5, 2.6, -5] }, { t: 2.6, pos: [5, 4, 4], look: [6, 2.4, -5] }, { t: 3.4, pos: [0, 8.5, 12], look: [0, 1, -4] }, { t: 7, pos: [0, 9.5, 14], look: [0, 1.4, -4] }],
      props: [
        { type: 'paperplane', opts: { from: [-7, 2.4, -5], to: [6.5, 2.2, -5], flyAt: .3, dur: 2.3, arc: 2.2 }, at: 0 },
        { type: 'bridgeArch', pos: [rx(-4), -4], y: -.45, opts: { len: 9.5, buildFrom: 3.2, buildTo: 5.6 }, silent: true },
        ...messyHuts(), ...neatHuts(),
      ],
      groups: [
        { team: 'A', layout: { type: 'cluster', c: [-8.5, -13.5], sp: 1.0 }, action: 'clap', action2: 'cheer', switchAt: 5.7 },
        { team: 'B', layout: { type: 'cluster', c: [8.5, -13.5], sp: 1.0 }, action: 'idle', action2: 'work', switchAt: 3.0, face: [0, -4] },
      ],
      bubbles: [{ team: 'A', i: 0, text: 'Gửi bản vẽ nè! ✈️', at: [.1, 1.8] }, { team: 'B', i: 0, text: 'Ồ! Thiết kế xịn!', at: [2.5, 4.0] }],
      stats: { A: { pop: 100, v: [.9, .6] }, B: { pop: 100, v: [.7, .85] } },
      lines: [['Ngày tám mươi.', 'NGÀY 80.'], ['Một chiếc máy bay giấy bay qua sông.', 'Một chiếc máy bay giấy bay qua sông.'], ['Toán thiết kế, Lý thi công.', 'TOÁN thiết kế, LÝ thi công!']],
    },
    { // 7 NGÀY 100 — kết
      dur: 6, label: 'NGÀY 100', tod: 'night', slam: true,
      cam: [{ t: 0, pos: [0, 7, 17], look: [0, 3.5, -4] }, { t: 6, pos: [0, 12, 27], look: [0, 6, -6] }],
      props: [
        { type: 'bridgeArch', pos: [rx(-4), -4], y: -.45, opts: { len: 9.5 } },
        ...messyHuts(), ...neatHuts(), ...lamps(),
        { type: 'rocket', pos: [-6, -19], opts: { launchAt: 2.6 } },
        { type: 'fireworks', opts: { bursts: [{ t: .8, pos: [-6, 14, -10], color: '#ff4d6d' }, { t: 1.5, pos: [6, 16, -12], color: '#4dd2ff' }, { t: 2.3, pos: [0, 18, -14], color: '#ffd23f' }, { t: 3.1, pos: [-8, 17, -12], color: '#7dff7a' }, { t: 3.8, pos: [8, 15, -10], color: '#ff8cff' }, { t: 4.5, pos: [0, 20, -12], color: '#ffffff' }] } },
        { type: 'flag', pos: [-4.5, -6], opts: { color: A } }, { type: 'flag', pos: [4.5, -6], opts: { color: B } },
      ],
      groups: [
        { team: 'A', from: 0, to: 70, layout: { type: 'cluster', c: [-8, -11], sp: 1.0 }, action: 'cheer' },
        { team: 'B', from: 0, to: 70, layout: { type: 'cluster', c: [8, -11], sp: 1.0 }, action: 'cheer' },
        { team: 'A', from: 70, to: 76, layout: { type: 'line', a: [-3.2, -4.6], b: [-.6, -4.6] }, yAbs: 1.55, action: 'dance' },
        { team: 'B', from: 70, to: 76, layout: { type: 'line', a: [.6, -3.4], b: [3.2, -3.4] }, yAbs: 1.55, action: 'dance' },
      ],
      big: [{ at: [2.2, 6.1], y: 600, lines: [{ text: 'BẠN CHỌN PHE NÀO?', size: 92, color: '#ffd23f' }, { text: '🧮 TOÁN', size: 84, box: A, delay: .3, rot: -4 }, { text: '⚛️ LÝ', size: 84, box: B, delay: .55, rot: 4 }, { text: 'Bình luận ngay 👇', size: 64, delay: .9 }] }],
      stats: { A: { pop: 100, v: [1, 1] }, B: { pop: 100, v: [1, 1] } },
      lines: [['Ngày một trăm: một thành phố khoa học ra đời.', 'NGÀY 100: thành phố khoa học ra đời!'], ['Còn bạn, chọn phe nào?', 'Còn bạn, chọn phe nào?']],
    },
  ],
};
