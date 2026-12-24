import { store } from './store.js';
let ctx;
function tone(freq, at, length, type = 'triangle', vol = .12, wobble = 0) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + length);
  if (wobble) {
    const l = ctx.createOscillator(), lg = ctx.createGain();
    l.frequency.value = 9; lg.gain.value = wobble; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + length);
  }
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + length);
}
const SOUNDS = {
  good: () => { tone(440, 0, .15); tone(660, .09, .25); },
  poor: () => { tone(300, 0, .2); tone(240, .1, .25); },
  wrong: () => tone(160, 0, .18),
  baa: () => { tone(330, 0, .75, 'sawtooth', .07, 26); tone(660, 0, .6, 'triangle', .04, 40); },
};
export function play(name) {
  if (!store.sound) return;
  try { ctx ??= new AudioContext(); ctx.resume(); SOUNDS[name](); } catch { /* no audio here */ }
}
