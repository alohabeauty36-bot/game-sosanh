// Background music + sound effects rendered in the browser (OfflineAudioContext) for a scenario.
export async function renderSoundtrack(duration, events, seed = 1) {
  const SR = 44100, ctx = new OfflineAudioContext(2, Math.ceil((duration + .5) * SR), SR);
  let s = seed >>> 0; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const master = ctx.createGain(); master.gain.value = .8; master.connect(ctx.destination);
  const music = ctx.createGain(); music.gain.value = .42; music.connect(master);
  const fxBus = ctx.createGain(); fxBus.gain.value = .55; fxBus.connect(master);
  const noiseBuf = ctx.createBuffer(1, SR * 2, SR); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  const note = (f, t, dur, type, vol, out = music, attack = .004) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .05); return o;
  };
  const noise = (t, dur, vol, filt = 'highpass', freq = 6000, out = music, q = .7) => {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = filt; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.loop = dur > 1.5; src.connect(f); f.connect(g); g.connect(out); src.start(t, rnd()); src.stop(t + dur + .05); return { f, g };
  };
  // music: mood-aware (happy / tense / sad / epic)
  const moods = events.filter(e => e.type === 'mood').sort((a, b) => a.t - b.t);
  const moodAt = t => { let m = 'happy'; for (const e of moods) if (e.t <= t + 1e-3) m = e.mood; return m; };
  const bpm = 112, beat = 60 / bpm, bar = beat * 4;
  const PROG = { happy: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]], tense: [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]], sad: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]] };
  PROG.epic = PROG.happy;
  const ROOT = { happy: [48, 43, 45, 41], epic: [48, 43, 45, 41], tense: [45, 41, 38, 40], sad: [45, 41, 36, 43] };
  const pent = [72, 74, 76, 79, 81, 84];
  const kick = (t, v = .5) => { const o = note(110, t, .2, 'sine', v); o.frequency.exponentialRampToValueAtTime(45, t + .15); };
  for (let b = 0; b * bar < duration; b++) {
    const t0 = b * bar, md = moodAt(t0 + .05), ch = PROG[md][b % 4], r = ROOT[md][b % 4];
    if (md === 'happy' || md === 'epic') {
      const pat = md === 'happy' ? [[0, 0], [1, 0], [1.5, 1], [2.5, 1], [3, 0], [3.5, 1]] : [0, 1, 2, 3, 4, 5, 6, 7].map(x => [x / 2, x % 2]);
      pat.forEach(([p, up]) => (up ? [...ch].reverse() : ch).forEach((m, j) => note(hz(m), t0 + p * beat + j * .012, .5, 'triangle', up ? .05 : .07)));
      for (let q = 0; q < 4; q++) {
        note(hz(r + (q % 2 ? 7 : 0)), t0 + q * beat, beat * .9, 'sine', md === 'epic' ? .28 : .22);
        if (md === 'epic' || q % 2 === 0) kick(t0 + q * beat); else noise(t0 + q * beat, .13, md === 'epic' ? .2 : .12, 'bandpass', 1800);
        noise(t0 + (q + .5) * beat, .04, .06);
      }
      for (let e = 0; e < 8; e++) if (rnd() < .5) note(hz(pent[Math.floor(rnd() * 6)]), t0 + e * beat / 2, .35, 'sine', .07);
    } else if (md === 'tense') {
      ch.forEach(m => note(hz(m - 12), t0, bar, 'sawtooth', .025, music, .3));
      for (let e = 0; e < 8; e++) note(hz(r), t0 + e * beat / 2, beat * .45, 'triangle', .18);
      for (let q = 0; q < 4; q++) { kick(t0 + q * beat, .4); for (let h = 0; h < 4; h++) noise(t0 + (q + h / 4) * beat, .03, .035); }
    } else {
      ch.forEach(m => note(hz(m), t0, bar, 'sine', .05, music, .4)); note(hz(r), t0, bar * .9, 'sine', .2, music, .3);
      for (let e = 0; e < 3; e++) if (rnd() < .8) note(hz([69, 72, 74, 76][Math.floor(rnd() * 4)]), t0 + e * bar / 3, 1.2, 'sine', .06);
    }
  }
  music.gain.setValueAtTime(.42, Math.max(0, duration - 1.2)); music.gain.linearRampToValueAtTime(0, duration);
  // sfx
  for (const e of events) {
    const t = e.t; if (!(t >= 0) || t > duration) continue;
    switch (e.type) {
      case 'pop': case 'build': { const o = note(500, t, .14, 'sine', .45, fxBus); o.frequency.exponentialRampToValueAtTime(1400, t + .08); break; }
      case 'hammer': { const g = .16 * (e.g ?? 1); note(1250, t, .09, 'triangle', g, fxBus); note(2600, t, .05, 'sine', g * .5, fxBus); noise(t, .04, g * .7, 'highpass', 3000, fxBus); break; }
      case 'chop': { const g = .3 * (e.g ?? 1); const o = note(190, t, .16, 'sine', g, fxBus); o.frequency.exponentialRampToValueAtTime(90, t + .14); noise(t, .12, g * .8, 'lowpass', 1400, fxBus); break; }
      case 'mine': { const g = .18 * (e.g ?? 1); note(1900, t, .12, 'triangle', g, fxBus); note(2900, t, .08, 'sine', g * .6, fxBus); noise(t + .02, .3, g * .6, 'lowpass', 900, fxBus); break; }
      case 'shovel': { const g = .22 * (e.g ?? 1); noise(t, .24, g, 'bandpass', 1800, fxBus, 1.2); noise(t + .2, .1, g * .9, 'lowpass', 400, fxBus); break; }
      case 'saw': { const g = .12 * (e.g ?? 1); const n = noise(t, .2, g, 'bandpass', 2400, fxBus, 3); n.f.frequency.linearRampToValueAtTime(1600, t + .18); break; }
      case 'chirp': { let s2 = e.seed || 1; const r2 = () => { s2 = (s2 * 16807) % 2147483647; return s2 / 2147483647; }; for (let k = 0; k < 3; k++) { const f0 = 2600 + r2() * 900, o = note(f0, t + k * .11, .07, 'sine', .05, fxBus); o.frequency.exponentialRampToValueAtTime(f0 * 1.5, t + k * .11 + .06); } break; }
      case 'plop': { const o = note(650, t, .1, 'sine', .1, fxBus); o.frequency.exponentialRampToValueAtTime(1300, t + .08); noise(t + .03, .2, .05, 'lowpass', 2500, fxBus); break; }
      case 'moo': { const o = note(150, t, .95, 'sawtooth', .07, fxBus, .12); o.frequency.setValueCurveAtTime(new Float32Array([140, 165, 150, 120]), t, .9); break; }
      case 'tick': { const g = .2 * (e.g ?? 1), f = e.hi ? 2400 : 1500; note(f, t, .035, 'square', g * .5, fxBus); noise(t, .025, g, 'highpass', 4000, fxBus); break; }
      case 'cart': for (let k = 0; k < 6; k++) noise(t + k * .08, .05, .06, 'bandpass', 1200 + (k % 2) * 500, fxBus, 2); break;
      case 'blip': { const o = note(900, t, .1, 'square', .08, fxBus); o.frequency.linearRampToValueAtTime(1500, t + .08); break; }
      case 'whoosh': { const n = noise(t, .45, .5, 'bandpass', 600, fxBus, 1.5); n.f.frequency.exponentialRampToValueAtTime(3000, t + .4); break; }
      case 'slam': { const o = note(90, t, .35, 'sine', .7, fxBus); o.frequency.exponentialRampToValueAtTime(40, t + .3); noise(t, .12, .3, 'lowpass', 2000, fxBus); break; }
      case 'crash': noise(t, 1.1, .7, 'lowpass', 1200, fxBus); for (let k = 0; k < 5; k++) note(180 + k * 90, t + k * .08, .2, 'square', .06, fxBus); break;
      case 'splash': noise(t, .9, .5, 'lowpass', 3000, fxBus); break;
      case 'boing': { const o = note(220, t, .4, 'sine', .3, fxBus); o.frequency.setValueCurveAtTime(new Float32Array([220, 380, 200, 330, 240]), t, .35); break; }
      case 'thunder': noise(t, 2.2, 1.0, 'lowpass', 220, fxBus); break;
      case 'firework': noise(t, 1.0, .5, 'lowpass', 4000, fxBus); break;
      case 'rocket': noise(t, 2.6, .5, 'lowpass', 500, fxBus); break;
      case 'babble': { let s2 = e.seed || 1; const r2 = () => { s2 = (s2 * 16807) % 2147483647; return s2 / 2147483647; }; for (let k = 0; k < (e.n || 5); k++) { const tk = t + k * .105; const o = note((330 + r2() * 180) * (e.pitch || 1), tk, .09, 'triangle', .1, fxBus, .01); o.frequency.linearRampToValueAtTime((300 + r2() * 220) * (e.pitch || 1), tk + .08); } break; }
      case 'upgrade': [72, 76, 79, 84].forEach((m, k) => note(hz(m), t + k * .08, .5, 'triangle', .15, fxBus)); break;
      case 'whistle': { const o = note(1400, t, 1.3, 'sine', .12, fxBus, .2); o.frequency.exponentialRampToValueAtTime(300, t + 1.25); break; }
      case 'explosion': noise(t, 2.0, 1.0, 'lowpass', 400, fxBus); { const o = note(60, t, 1.5, 'sine', .8, fxBus); o.frequency.exponentialRampToValueAtTime(30, t + 1); } break;
      case 'eruption': case 'quake': { const n = noise(t, e.dur || 2, .9, 'lowpass', 120, fxBus); break; }
      case 'flood': noise(t, e.dur || 3, .4, 'lowpass', 900, fxBus); break;
      case 'powerdown': { const o = note(600, t, .9, 'square', .1, fxBus); o.frequency.exponentialRampToValueAtTime(40, t + .8); break; }
      case 'squish': { const o = note(480, t, .25, 'sine', .4, fxBus); o.frequency.exponentialRampToValueAtTime(180, t + .2); break; }
      case 'rewind': { const o = note(1800, t, .55, 'sawtooth', .12, fxBus); o.frequency.exponentialRampToValueAtTime(120, t + .5); noise(t, .5, .3, 'bandpass', 900, fxBus); break; }
      case 'impact': { const o = note(85, t, 1.2, 'sine', .9, fxBus); o.frequency.exponentialRampToValueAtTime(50, t + .4); noise(t, .15, .3, 'lowpass', 800, fxBus); break; }
      case 'rain': { const n = noise(t, e.dur || 4, .12, 'lowpass', 5000, fxBus); n.g.gain.setValueAtTime(.12, t); n.g.gain.setValueAtTime(.12, t + (e.dur || 4) - .6); break; }
    }
  }
  return ctx.startRendering();
}
