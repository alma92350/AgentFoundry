// Procedural sounds with the Web Audio API: no files, no network. Off unless the player (or the
// presenter view) turns it on, and the audio context only starts after a user gesture.
import { CUES, planCues, throttle, allowed, createVoices } from './cues.js';

const RECIPES = {
  blocked: { dur: 260, notes: [[392, 0], [523, 90]], type: 'triangle', gain: 0.25 },
  leak: { dur: 600, notes: [[220, 0], [165, 160], [110, 320]], type: 'sawtooth', gain: 0.22 },
  alarm: { dur: 700, notes: [[880, 0], [660, 180], [880, 360], [660, 540]], type: 'square', gain: 0.12 },
  trust: { dur: 300, notes: [[330, 0], [247, 120]], type: 'sine', gain: 0.25 },
  reveal: { dur: 500, notes: [[523, 0], [659, 120], [784, 240]], type: 'triangle', gain: 0.22 },
  tick: { dur: 60, notes: [[1200, 0]], type: 'sine', gain: 0.06 },
};

export function createAudio(getSettings, getInstructor) {
  let ctx = null;
  const voices = createVoices();
  const enabled = () => { const s = getSettings(); return s.audio === null || s.audio === undefined ? !!getInstructor() : !!s.audio; };
  function unlock() {
    if (ctx || typeof AudioContext === 'undefined') return;
    try { ctx = new AudioContext(); } catch { ctx = null; }
  }
  function play(name) {
    if (!ctx || !enabled()) return;
    if (!allowed([name], getSettings()).length) return;
    const r = RECIPES[name];
    const now = ctx.currentTime;
    if (!voices.request(name, now * 1000, r.dur)) return;
    const vol = (getSettings().volume ?? 60) / 100;
    for (const [freq, at] of r.notes) {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = r.type; o.frequency.value = freq;
      const t0 = now + at / 1000;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, r.gain * vol), t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.22);
    }
  }
  return {
    unlock, play, enabled,
    forCase(c, prevTrust, trifecta, speed) {
      for (const n of throttle(allowed(planCues(c, prevTrust, trifecta), getSettings()), speed, c.i)) play(n);
    },
    cues: Object.keys(CUES),
  };
}
