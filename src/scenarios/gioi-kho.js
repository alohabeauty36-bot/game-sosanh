// Kịch bản 2: 10 Người Giỏi vs 100 Kẻ Khờ — 20 năm sau ai còn sống?
const A = '#8e5cf7', B = '#2fbf5f';
const houseA = (o = {}) => ({ type: 'house', pos: [-12, -1], scale: 1.1, opts: { roof: '#7a4be0' }, ...o });
const boardA = { type: 'board', pos: [-15.5, 4.5], rot: .5, opts: { lines: ['KẾ HOẠCH', '1. Nhà  2. Ruộng'], size: 56 } };
const farmA = (o = {}) => ({ type: 'farm', pos: [-11, 7], opts: { w: 6, d: 2.8, rows: 3, crop: '#3fbf4f', fruit: '#ff5a5a' }, ...o });
const canalA = (o = {}) => ({ type: 'canal', pos: [-11, 9.2], opts: { len: 6.5 }, ...o });
const giant = (o = {}) => ({ type: 'hutMessy', pos: [13, -2.5], scale: 2.1, opts: { seed: 5 }, ...o });
const messyPos = [[7.5, -7], [18, -6], [7.6, 9.5], [18.5, 7.5], [19, 1]];
const messyB = (f = () => ({})) => messyPos.map((p, i) => ({ type: 'hutMessy', pos: p, rot: i * 1.3, opts: { seed: 20 + i }, ...f(i) }));
const farmB = (o = {}) => ({ type: 'farm', pos: [12.5, 9], opts: { w: 6, d: 3.2, rows: 4, neat: false, crop: '#7ccf3f' }, ...o });

export default {
  id: 'gioi-kho',
  title: '10 Giỏi vs 100 Khờ',
  world: { divider: 'fence', rx: 27, rz: 35, seed: 23, trees: 115, palette: { grass: '#86de5a', grass2: '#6cc94a' }, clear: [[-12, 2, 11], [12, 2, 11], [0, 0, 6], [0, -13, 5], [-12, 15, 8], [12, 15, 8], [0, 12, 6]] },
  teams: {
    A: { count: 10, label: 'NGƯỜI GIỎI', icon: '🎓', color: A, shirt: A, accessory: ['glasses', 'cap'], face: 'smart', scale: 1.12 },
    B: { count: 150, label: 'KẺ KHỜ', icon: '🤪', color: B, shirt: B, accessory: ['sprout'], face: 'derp' },
  },
  stats: [{ name: 'Lương thực', icon: '🍖', color: '#ffb347' }, { name: 'Nhà cửa', icon: '🏠', color: '#5fd3ff' }],
  scenes: [
    { // 1 HOOK
      dur: 7, panelsAt: 5.6,
      cam: [{ t: 0, pos: [0, 74, 60], look: [0, 0, -2] }, { t: 7, pos: [0, 36, 47], look: [0, 1, 0] }],
      groups: [
        { team: 'A', layout: { type: 'cluster', c: [-12, 3], sp: 1.6 }, action: 'idle', drop: [.2, .8] },
        { team: 'B', from: 0, to: 100, layout: { type: 'cluster', c: [12, 3], sp: 1.05 }, action: 'dance', drop: [.7, 2.2] },
      ],
      big: [
        { at: [.2, 4.1], y: 640, lines: [{ text: '10 NGƯỜI GIỎI', size: 100, box: A }, { text: 'VS', size: 120, color: '#ffd23f', delay: .45 }, { text: '100 KẺ KHỜ', size: 100, box: B, delay: .8 }] },
        { at: [4.1, 7], y: 700, lines: [{ text: '20 NĂM SAU...', size: 110, color: '#ffd23f' }, { text: 'AI CÒN SỐNG?', size: 104, delay: .35 }] },
      ],
      stats: { A: { pop: 10, v: [.3, 0] }, B: { pop: 100, v: [.3, 0] } },
      lines: [['Mười người giỏi và một trăm kẻ khờ', '10 người GIỎI và 100 kẻ KHỜ'], ['bị thả xuống một hòn đảo hoang.', 'bị thả xuống một hòn đảo hoang.'], ['Hai mươi năm sau, bên nào còn sống?', '20 năm sau, bên nào còn SỐNG?']],
    },
    { // 2 NĂM 1
      dur: 9, label: 'NĂM 1',
      cam: [{ t: 0, pos: [-10.5, 7, 15], look: [-12, 1.8, 1] }, { t: 2.3, pos: [-11, 6.5, 13.5], look: [-12, 1.8, 1] }, { t: 3.0, pos: [12, 9, 20], look: [11.5, 1, 5] }, { t: 3.6, pos: [12, 9, 20], look: [11.5, 1, 5] }, { t: 4.3, pos: [13, 9, 15], look: [13, 1.5, -2.5] }, { t: 9, pos: [13, 8, 13.5], look: [13, 1.8, -2.5] }],
      props: [boardA, houseA({ at: .4, build: 1.8 }), farmA({ at: 1.8 }), { type: 'chickens', pos: [11, 6.5], opts: { n: 6, r: 3.3, speed: 2.6 } }, giant({ at: 4.2, build: 1.6 })],
      groups: [
        { team: 'A', layout: { type: 'circle', c: [-12, -1], r: 3.4, rot: .3 }, action: 'work', face: [-12, -1] },
        { team: 'B', from: 0, to: 30, layout: { type: 'cluster', c: [11, 6.5] }, action: 'chase', r: 3.0, speed: 2.6 },
        { team: 'B', from: 30, to: 100, layout: { type: 'cluster', c: [13, -2.5], sp: 1.05, k0: 28 }, action: 'work', face: [13, -2.5], action2: 'cheer', switchAt: 6.0 },
      ],
      bubbles: [{ team: 'A', i: 2, text: 'Kế hoạch 10 năm 📋', at: [.6, 2.4] }, { team: 'B', i: 3, text: 'Gà ơi đứng lại!! 🐔', at: [2.9, 4.2] }, { team: 'B', i: 92, text: 'XONG NHÀ!! 🏠', at: [6.0, 8.6] }],
      stats: { A: { pop: 10, v: [.45, .4] }, B: { pop: 100, v: [.3, .45] } },
      lines: [['Năm một.', 'NĂM 1.'], ['Người giỏi lên kế hoạch tỉ mỉ.', 'Người giỏi lên kế hoạch tỉ mỉ.'], ['Kẻ khờ thì… đuổi gà.', 'Kẻ khờ thì... đuổi gà. 🐔'], ['Nhưng một trăm đôi tay dựng nhà cực nhanh.', 'Nhưng 100 đôi tay dựng nhà CỰC NHANH!']],
    },
    { // 3 NĂM 3
      dur: 9, label: 'NĂM 3',
      cam: [{ t: 0, pos: [-9, 7, 18], look: [-11, 1, 6] }, { t: 2.7, pos: [-9.5, 6.5, 16.5], look: [-11, 1, 6] }, { t: 3.4, pos: [4.5, 4.5, 12], look: [1.5, 1.4, 3] }, { t: 5.0, pos: [4.2, 4.3, 11], look: [1.5, 1.4, 3] }, { t: 5.8, pos: [13, 10, 20], look: [12.5, 0, 6] }, { t: 9, pos: [13, 9, 18], look: [12.5, 0, 6] }],
      props: [boardA, houseA(), farmA({ opts: { w: 6, d: 2.8, rows: 3, crop: '#3fbf4f', fruit: '#ff5a5a', size: .3 } }), canalA({ at: .8, build: 1.2 }), giant(), ...messyB(i => ({ at: 0 })), farmB({ at: 5.6 })],
      groups: [
        { team: 'A', layout: { type: 'line', a: [-15, 4.3], b: [-7, 4.3] }, action: 'work', face: [-11, 9] },
        { team: 'B', from: 0, to: 9, layout: { type: 'line', a: [1.3, -1], b: [1.3, 6] }, action: 'idle', face: [-6, 5], action2: 'point', switchAt: 4.0 },
        { team: 'B', from: 9, to: 100, layout: { type: 'cluster', c: [12.5, 3], sp: 1.05, k0: 0, sx: 1.3, sz: .7 }, action: 'idle', action2: 'work', switchAt: 5.4, face: [12.5, 9] },
      ],
      bubbles: [{ team: 'A', i: 4, text: 'Tưới nước tự động 💧', at: [.9, 2.8] }, { team: 'B', i: 4, text: 'Ồ... làm vậy hả? 🤔', at: [3.6, 5.1] }, { team: 'B', i: 80, text: 'Bắt chước là nghề! 😆', at: [6.4, 8.9] }],
      stats: { A: { pop: 10, v: [.7, .55] }, B: { pop: 100, v: [.5, .5] } },
      lines: [['Năm ba.', 'NĂM 3.'], ['Người giỏi phát minh hệ thống tưới nước.', 'Người giỏi phát minh hệ thống tưới nước.'], ['Kẻ khờ không hiểu gì…', 'Kẻ khờ không hiểu gì...'], ['nhưng bắt chước cực giỏi.', 'nhưng bắt chước CỰC GIỎI!']],
    },
    { // 4 NĂM 7 — BÃO
      dur: 11, label: 'NĂM 7', tod: { from: 'storm', to: 'day', at: [4.0, 5.0] },
      shake: tau => tau > 1.6 && tau < 2.5 ? .25 : 0,
      fx: [{ type: 'rain', at: [0, 4.4] }, { type: 'lightning', times: [.5, 1.6, 2.8, 3.8] }],
      cam: [{ t: 0, pos: [0, 24, 36], look: [0, 0, 1] }, { t: .7, pos: [0, 23.5, 35], look: [0, 0, 1] }, { t: 1.4, pos: [12.5, 9, 19], look: [12.5, 1, 1] }, { t: 2.6, pos: [12.5, 8.5, 17.5], look: [12.5, 1, 1] }, { t: 3.3, pos: [-11, 7, 14], look: [-12, 2, 0] }, { t: 4.5, pos: [-11, 6.5, 13], look: [-12, 2, 0] }, { t: 5.2, pos: [12.5, 11, 21], look: [12.5, 1, 1] }, { t: 11, pos: [12.5, 12.5, 24], look: [12.5, 1, 1] }],
      props: [
        boardA, houseA(), farmA(), canalA(), farmB(),
        giant({ collapseAt: 1.6, until: 4.9 }), ...messyB(i => ({ collapseAt: 1.8 + i * .18, collapseDir: i % 2 ? 1 : -1, until: 4.9 })),
        giant({ at: 5.6, build: 1.2 }), ...messyB(i => ({ at: 6.0 + i * .35 })),
      ],
      groups: [
        { team: 'A', layout: { type: 'cluster', c: [-12, 3.2], sp: 1.3 }, showAt: 3.5, showStagger: .5, action: 'clap', face: null },
        { team: 'B', from: 0, to: 100, layout: { type: 'cluster', c: [12.5, 3.5], sp: 1.05, sx: 1.2 }, action: 'idle', action2: 'panic', switchAt: 1.7, hideAt: 4.75 },
        { team: 'B', from: 0, to: 100, layout: { type: 'cluster', c: [12.5, 3.5], sp: 1.05, sx: 1.2 }, action: 'work', showAt: 4.75, face: [13, -2.5] },
      ].map(g => g.team === 'B' ? g : g),
      bubbles: [{ team: 'B', i: 6, text: 'NHÀ SẬP RỒI!!! 😭', at: [1.9, 3.1] }, { team: 'A', i: 0, text: 'Nhà chuẩn kỹ thuật ✓', at: [3.7, 4.8] }, { team: 'B', i: 25, text: 'Làm lại! 1 ngày xong! 💪', at: [7.0, 10.0] }],
      stats: { A: { pop: 10, v: [.7, .9] }, B: { pop: 100, v: [.4, .5] } },
      lines: [['Năm bảy. Bão lớn.', 'NĂM 7. BÃO LỚN! ⛈️'], ['Nhà kẻ khờ sập hết.', 'Nhà kẻ khờ SẬP HẾT.'], ['Nhà người giỏi đứng vững.', 'Nhà người giỏi đứng vững.'], ['Nhưng sáng hôm sau,', 'Nhưng sáng hôm sau,'], ['một trăm kẻ khờ dựng lại cả làng.', '100 kẻ khờ dựng lại CẢ LÀNG!']],
    },
    { // 5 NĂM 12
      dur: 9, label: 'NĂM 12',
      cam: [{ t: 0, pos: [-10, 6, 15], look: [-11, 1.5, 5] }, { t: 3.6, pos: [-10.5, 5.5, 13.5], look: [-11, 1.5, 5] }, { t: 4.4, pos: [12, 16, 27], look: [12, 0, 2] }, { t: 9, pos: [12, 18, 30], look: [12, 0, 2] }],
      props: [boardA, houseA(), farmA({ opts: { w: 9, d: 3.2, rows: 4, crop: '#3fbf4f', fruit: '#ff5a5a' } }), canalA(), { type: 'farm', pos: [-12, 12.5], opts: { w: 9, d: 2.6, rows: 3, crop: '#d9c23c' } },
        giant(), ...messyB(), farmB(), farmB({ pos: [12.5, 14], opts: { w: 7, d: 3, rows: 4, neat: false, crop: '#c9d93c' } }),
        ...[[6, 3], [19, 3.5], [10, -8.5]].map((p, i) => ({ type: 'hutMessy', pos: p, opts: { seed: 40 + i } })),
      ],
      groups: [
        { team: 'A', layout: { type: 'line', a: [-16, 10], b: [-6.5, 10] }, action: 'tired', face: [-11, 7] },
        { team: 'B', from: 0, to: 100, layout: { type: 'cluster', c: [12.5, 3], sp: 1.1, sx: 1.25, sz: .8 }, action: 'dance' },
        { team: 'B', from: 100, to: 150, layout: { type: 'cluster', c: [12.5, 3.3], sp: 1.1, k0: 100, sx: 1.25, sz: .8 }, action: 'cheer', scale: .62 },
      ],
      bubbles: [{ team: 'A', i: 5, text: 'Mệt quá... không đủ người! 😵', at: [.8, 3.4] }, { team: 'B', i: 105, text: 'Oa oa! 👶', at: [4.7, 6.6] }, { team: 'B', i: 12, text: 'Đông vui quá! 🎉', at: [6.8, 8.9] }],
      stats: { A: { pop: 10, v: [.5, .9] }, B: { pop: 150, v: [.6, .6] } },
      lines: [['Năm mười hai.', 'NĂM 12.'], ['Mười người giỏi kiệt sức,', '10 người giỏi KIỆT SỨC,'], ['việc nhiều mà người quá ít.', 'việc nhiều mà người quá ít.'], ['Bên kia, kẻ khờ đã đông gấp rưỡi.', 'Bên kia, kẻ khờ đã đông GẤP RƯỠI!']],
    },
    { // 6 NĂM 15 — mở cổng
      dur: 5, label: 'NĂM 15', gateOpen: .5,
      cam: [{ t: 0, pos: [-2, 6.5, 12], look: [1, 1, 0] }, { t: 1.8, pos: [0, 7, 13], look: [3, 1, -1] }, { t: 2.6, pos: [11.5, 7.5, -12], look: [4.5, 1, 0] }, { t: 5, pos: [11, 7, -11], look: [4.5, 1, 0] }],
      props: [houseA(), farmA(), canalA(), ...messyB().slice(2), farmB(), { type: 'board', pos: [4.5, -6.5], opts: { lines: ['Bài 1:', 'Tưới nước 💧'], size: 60 }, at: 1.8 }],
      groups: [
        { team: 'A', layout: { type: 'cluster', c: [-4, 1], sp: 1.3 }, layout2: { type: 'line', a: [1.2, -4.6], b: [7.8, -4.6] }, move: [.6, 2.2], stagger: .4, action: 'point', face: [4.5, 2] },
        { team: 'B', from: 0, to: 60, layout: { type: 'grid', c: [4.5, 1.8], cols: 10, sp: 1.05 }, action: 'study', face: [4.5, -6.5], action2: 'cheer', switchAt: 3.9 },
        { team: 'B', from: 60, to: 150, layout: { type: 'cluster', c: [14, 12], sp: 1.0, sx: .8, sz: .6, k0: 30 }, action: 'work', face: [12.5, 9] },
      ],
      bubbles: [{ team: 'A', i: 3, text: 'Bài 1: Tưới nước 💧', at: [2.4, 3.9] }, { team: 'B', i: 55, text: 'À há! HIỂU RỒI! 💡', at: [3.8, 5] }],
      stats: { A: { pop: 10, v: [.75, .9] }, B: { pop: 150, v: [.75, .7] } },
      lines: [['Năm mười lăm, người giỏi mở cổng.', 'NĂM 15: người giỏi MỞ CỔNG.'], ['Họ dạy, kẻ khờ làm.', 'Họ DẠY, kẻ khờ LÀM.']],
    },
    { // 7 NĂM 20 — thành phố
      dur: 4, label: 'NĂM 20', tod: 'sunset', fence: false,
      cam: [{ t: 0, pos: [-6, 28, 40], look: [0, 0, 0] }, { t: 4, pos: [6, 24, 36], look: [0, 0, 0] }],
      props: [
        houseA(), houseA({ pos: [-17, 7], opts: { roof: '#7a4be0' } }), houseA({ pos: [-7, -7], opts: { roof: '#e04b6b' } }),
        ...[[8, -6], [17, -6], [7.5, 9.5], [18, 8], [13, -2.5]].map((p, i) => ({ type: 'house', pos: p, opts: { roof: ['#2fbf5f', '#e0a12f', '#3d7dd8', '#e04b6b', '#2fbf5f'][i] } })),
        farmA({ opts: { w: 9, d: 3, rows: 4, crop: '#3fbf4f', fruit: '#ff5a5a' } }), farmB({ opts: { w: 7, d: 3.2, rows: 4, neat: true, crop: '#3fbf4f', fruit: '#ffd23f' } }),
        { type: 'tower', pos: [0, -13] }, { type: 'flag', pos: [-2, 5], opts: { color: A } }, { type: 'flag', pos: [2, 5], opts: { color: B } },
      ],
      groups: [
        { team: 'A', layout: { type: 'cluster', c: [-3, 3], sp: 1.3 }, action: 'cheer' },
        { team: 'B', from: 0, to: 150, layout: { type: 'cluster', c: [4, 2], sp: 1.0, k0: 12, sx: 1.4 }, action: 'dance' },
      ],
      stats: { A: { pop: 10, v: [1, 1] }, B: { pop: 150, v: [1, 1] } },
      lines: [['Năm hai mươi, hòn đảo thành thành phố trù phú.', 'NĂM 20: đảo thành THÀNH PHỐ trù phú!']],
    },
    { // 8 KẾT
      dur: 6, label: 'KẾT QUẢ', tod: 'night', fence: false, slam: false,
      cam: [{ t: 0, pos: [0, 8, 19], look: [0, 3.5, -2] }, { t: 6, pos: [0, 12, 27], look: [0, 5.5, -4] }],
      props: [
        houseA(), ...[[8, -6], [17, -6], [13, -2.5]].map((p, i) => ({ type: 'house', pos: p, opts: { roof: ['#2fbf5f', '#e0a12f', '#2fbf5f'][i] } })), houseA({ pos: [-7, -7], opts: { roof: '#e04b6b' } }),
        { type: 'tower', pos: [0, -13] },
        { type: 'fireworks', opts: { bursts: [{ t: .3, pos: [-6, 15, -10], color: '#ff4d6d' }, { t: 1.0, pos: [6, 17, -12], color: '#7dff7a' }, { t: 1.8, pos: [0, 19, -14], color: '#ffd23f' }, { t: 2.7, pos: [-8, 17, -12], color: '#b28dff' }, { t: 3.5, pos: [8, 15, -10], color: '#4dd2ff' }, { t: 4.3, pos: [0, 20, -12], color: '#ffffff' }] } },
      ],
      groups: [
        { team: 'A', layout: { type: 'line', a: [-3, 2], b: [3, 2] }, action: 'cheer' },
        { team: 'B', from: 0, to: 150, layout: { type: 'cluster', c: [0, 2], sp: 1.0, k0: 16, sx: 1.6 }, action: 'dance' },
      ],
      big: [
        { at: [.1, 2.7], y: 640, lines: [{ text: 'CẢ HAI ĐỀU SỐNG!', size: 100, color: '#ffd23f' }, { text: 'vì đã HỢP SỨC 🤝', size: 80, delay: .4 }] },
        { at: [2.7, 6.1], y: 600, lines: [{ text: 'BẠN THUỘC PHE NÀO?', size: 90, color: '#ffd23f' }, { text: '🎓 GIỎI', size: 84, box: A, delay: .3, rot: -4 }, { text: '🤪 KHỜ', size: 84, box: B, delay: .55, rot: 4 }, { text: 'Bình luận ngay 👇', size: 64, delay: .9 }] },
      ],
      stats: { A: { pop: 10, v: [1, 1] }, B: { pop: 150, v: [1, 1] } },
      lines: [['Trí tuệ cần đông người,', 'Trí tuệ cần ĐÔNG NGƯỜI,'], ['đông người cần trí tuệ.', 'đông người cần TRÍ TUỆ.'], ['Bạn thuộc phe nào?', 'Bạn thuộc phe nào?']],
    },
  ],
};
