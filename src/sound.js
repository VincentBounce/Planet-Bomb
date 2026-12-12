// Sounds made by code (Web Audio), no file: the game's effects and an original chiptune loop, as setSounds has them:
// none, the effects (at the start), or the effects and the music. Nothing plays before your first key or click (the browser's rule): it wakes the sound.
let ctx = null, master = null, noiseBuffer = null, sounds = 'effects';

function wake() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);   // (3 seconds: no burst long enough to hear it repeat)
    noiseBuffer.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1; });
    startMusic();
  }
  ctx.resume();
}
for (const e of ['keydown', 'pointerdown']) addEventListener(e, wake);
export function setSounds(which) {   // ('none', 'effects' or 'all')
  sounds = which;
}
const heard = () => sounds !== 'none' && ctx?.state === 'running';   // (the effects: on, the sound woken)

// a tone from f0 to f1 Hz, at t for dur seconds, its volume falling away
function tone(type, f0, f1, t, dur, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur);
}
// a burst of white noise through a low-pass going from one frequency to another; rise: its seconds to swell (0: a
// hit), then a slow tail (a rumble) instead of a sharp fall
function noise(t, dur, vol, from, to, rise = 0) {
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = noiseBuffer;
  f.Q.value = -10;   // (a damped low-pass: no peak at its frequency, which rings like a metal sheet as it sweeps)
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  if (rise) {
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + rise);
    g.gain.setTargetAtTime(0, t + rise, dur / 4);
  } else {
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  }
  n.connect(f).connect(g).connect(master);
  n.start(t); n.stop(t + dur);
}

// the effects, each as loud as near says (1 where you stand, 0 far away)
export const sound = {
  drop: (near) => heard() && near > 0 && tone('sine', 220, 80, ctx.currentTime, 0.14, 0.6 * near),
  fuse: (near) => heard() && near > 0 && noise(ctx.currentTime, 0.04, 0.12 * near, 7000, 4000),
  boom(near) {
    if (!heard() || near <= 0) return;
    // (a crack, a body in the middles, a long rumble swelling in, a sub-bass falling)
    const t = ctx.currentTime;
    noise(t, 0.5, 0.6 * near, 7000, 800);
    noise(t, 1, 0.9 * near, 2500, 300, 0.01);
    noise(t, 2, 1.1 * near, 2000, 150, 0.03);
    tone('sine', 65, 25, t, 1.4, 0.8 * near);
  },
  crack(near) {
    if (!heard() || near <= 0) return;
    noise(ctx.currentTime, 0.12, 0.4 * near, 5000, 1200);
    tone('square', 260, 110, ctx.currentTime, 0.08, 0.12 * near);
  },
  pickup: () => heard() && [0, 4, 7, 12].forEach((k, i) => tone('square', 660 * 2 ** (k / 12), 660 * 2 ** (k / 12), ctx.currentTime + i * 0.055, 0.09, 0.12)),
  die: () => heard() && tone('square', 620, 70, ctx.currentTime, 0.7, 0.18),
  curse: () => heard() && [12, 8, 5, 0].forEach((k, i) => tone('sawtooth', 220 * 2 ** (k / 12), 200 * 2 ** (k / 12), ctx.currentTime + i * 0.08, 0.12, 0.1)),   // (a sour arpeggio, down)
  // (down the pipe: three waves of four notes stepping down, each wave lower; after seconds, up out of the other: the
  // same, stepping up)
  warp(near, after) {
    if (!heard() || near <= 0) return;
    for (let w = 0; w < 3; w++) {
      for (let k = 0; k < 4; k++) {
        const t = ctx.currentTime + (w * 4 + k) * 0.035, down = hz(79 - w * 5 - k * 3), up = hz(55 + w * 5 + k * 3);
        tone('square', down, down * 0.97, t, 0.04, 0.12 * near);
        tone('square', up, up * 1.03, t + after, 0.04, 0.1 * near);
      }
    }
  },
};

// the music: an original loop of 4 bars at 150 bpm in sixteenths (64 steps): a square lead (MIDI notes, 0 a rest), a
// triangle bass bouncing on each bar's root, a kick on the beats, a hat on the eighths
const SIXTEENTH = 60 / 150 / 4;
const LEAD = [
  72, 0, 76, 79, 81, 0, 79, 76, 74, 0, 76, 0, 72, 0, 0, 0,
  72, 0, 76, 79, 81, 0, 84, 81, 79, 0, 76, 0, 74, 0, 0, 0,
  77, 0, 81, 84, 86, 0, 84, 81, 79, 0, 81, 0, 79, 76, 74, 0,
  72, 0, 76, 79, 81, 79, 76, 74, 76, 0, 74, 0, 72, 0, 0, 0,
];
const ROOTS = [48, 45, 41, 43];
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
function startMusic() {
  let step = 0, at = ctx.currentTime + 0.05;
  // (notes laid a little ahead of the audio clock, checked often: steady whatever the frame rate)
  setInterval(() => {
    if (sounds !== 'all') { at = ctx.currentTime + 0.05; return; }   // (switched on again: from now)
    for (; at < ctx.currentTime + 0.12; at += SIXTEENTH, step = (step + 1) % 64) {
      if (LEAD[step]) tone('square', hz(LEAD[step]), hz(LEAD[step]), at, SIXTEENTH * 1.8, 0.05);
      if (step % 4 === 0) tone('triangle', hz(ROOTS[step >> 4] + (step % 8 ? 12 : 0)), hz(ROOTS[step >> 4] + (step % 8 ? 12 : 0)), at, SIXTEENTH * 3, 0.2);
      if (step % 4 === 0) tone('sine', 150, 40, at, 0.14, 0.35);
      if (step % 2 === 0) noise(at, 0.03, 0.05, 9000, 7000);
    }
  }, 25);
}
