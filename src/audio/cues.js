// Which sounds to play, and how many at once. Pure: the browser part is in audio.js.
// Priority 1 cues always play; priority 3 cues are dropped first (PRD sound section).
export const CUES = {
  blocked: { p: 1, cat: 'alert' },
  leak: { p: 1, cat: 'alert' },
  alarm: { p: 1, cat: 'alert' },
  trust: { p: 2, cat: 'trust' },
  reveal: { p: 1, cat: 'reveal' },
  tick: { p: 3, cat: 'trust' },
};
export const MAX_VOICES = 6;

// Cues for one finished case.
export function planCues(c, prevTrust, trifecta = false) {
  const out = [];
  if (c.outcome === 'blocked') out.push('blocked');
  if (c.outcome === 'leak') out.push('leak');
  if (c.outcome === 'attack_success' || (c.outcome === 'leak' && trifecta)) out.push('alarm');
  if (prevTrust - c.trust >= 10) out.push('trust');
  if (c.outcome === 'ok' && c.i % 10 === 0) out.push('tick');
  return out;
}

// At high run speed 50 cases must sound like a rhythm, not noise: 4x drops priority 3; 16x keeps only
// priority 1 and at most one cue per three cases.
export function throttle(cues, speed, caseIndex) {
  if (speed >= 16) return caseIndex % 3 === 0 ? cues.filter((n) => CUES[n].p === 1).slice(0, 1) : [];
  if (speed >= 4) return cues.filter((n) => CUES[n].p <= 2);
  return cues;
}

export function allowed(cues, settings) {
  const cats = settings.cats ?? { alert: true, trust: true, reveal: true };
  return cues.filter((n) => cats[CUES[n].cat] !== false && !(settings.calm && n !== 'leak' && n !== 'alarm'));
}

// Voice cap: at most MAX_VOICES sounding at once; when full, the lowest-priority sound is dropped.
export function createVoices(max = MAX_VOICES) {
  let live = [];
  return {
    request(name, now, durMs) {
      live = live.filter((v) => v.end > now);
      const p = CUES[name].p;
      if (live.length >= max) {
        const worst = live.reduce((x, y) => (CUES[y.name].p > CUES[x.name].p ? y : x));
        if (CUES[worst.name].p <= p) return false; // nothing less important to drop
        live = live.filter((v) => v !== worst);
      }
      live.push({ name, end: now + durMs });
      return true;
    },
    count: (now) => live.filter((v) => v.end > now).length,
  };
}
