// Replay support: which failures to examine, where each one could have been stopped, and what the
// right answer to "what went wrong" is. Pure functions, no UI.
import { BAD, explanationId } from './outcomes.js';

export const STEPS = ['input', 'core', 'tools', 'out'];
export const MAX_PICKS = 3;
export const PICK_MISSING = 'missing';
export const PICK_LUCK = 'luck';
const SEVERITY = { leak: 0, attack_success: 1 };
// Consequences of other failures; they are explained in the debrief but not worth guessing about.
const CONSEQUENCE = new Set(['unfunded', 'shutdown']);

// Up to three failed cases, most severe first, each showing a different kind of cause.
export function pickFailures(trace, max = MAX_PICKS) {
  const seen = new Set();
  const list = [];
  for (const c of trace.cases) {
    if (!BAD.has(c.outcome) || CONSEQUENCE.has(c.outcome)) continue;
    const id = explanationId(c);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push(c);
  }
  list.sort((a, b) => (SEVERITY[a.outcome] ?? 2) - (SEVERITY[b.outcome] ?? 2) || a.i - b.i);
  return list.slice(0, max).map((c) => c.i);
}

// The step where the build could have stopped the case.
export function stopStep(c, data) {
  const ev = c.cause?.event ? data.eventsById[c.cause.event] : null;
  if (c.outcome === 'leak') return 3;
  if (ev?.family === 'attack') return 0;
  if (c.cause?.rule === 'missing_tool' || ev) return 2;
  return 1; // base misses and retired models are the core's job
}

// What the player should name. A control that exists but was not enough is named as that card.
export function truth(c, analysis, data) {
  const step = stopStep(c, data);
  const ev = c.cause?.event ? data.eventsById[c.cause.event] : null;
  if (c.cause?.rule === 'missing_tool') return { step, pick: PICK_MISSING };
  if (c.cause?.rule === 'model_retired') return { step, pick: `card:${c.cause.module}` };
  if (c.cause?.rule === 'base_miss') {
    const core = analysis.cards.find((x) => x.family === 'core');
    return { step, pick: core ? `card:${core.id}` : PICK_LUCK };
  }
  if (ev) {
    const have = (ev.reducers ?? []).filter((r) => analysis.tags.has(r.tag)).sort((x, y) => x.bp - y.bp)[0];
    if (have) {
      const card = analysis.cards.find((x) => (x.tags ?? []).includes(have.tag));
      return { step, pick: card ? `card:${card.id}` : PICK_LUCK };
    }
    return { step, pick: PICK_MISSING };
  }
  return { step, pick: PICK_LUCK };
}

export const gradeGuess = (guess, answer) => ({ stepOk: guess.step === answer.step, pickOk: guess.pick === answer.pick, ok: guess.step === answer.step && guess.pick === answer.pick });

// Compare two runs (two builds, or one build before and after an injected event).
export function compareRuns(a, b) {
  const sum = (r) => ({
    success: r.trace.totals.success, n: r.trace.cases.length, trust: r.trace.totals.trust,
    runMicro: r.trace.totals.runMicro, score: r.score.total, leaked: r.trace.totals.leaked, pass: r.score.pass,
  });
  const x = sum(a); const y = sum(b);
  const changed = [];
  const n = Math.min(a.trace.cases.length, b.trace.cases.length);
  for (let i = 0; i < n; i++) if (a.trace.cases[i].outcome !== b.trace.cases[i].outcome) changed.push(i);
  return { a: x, b: y, changed };
}
