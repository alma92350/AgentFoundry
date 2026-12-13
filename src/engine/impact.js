// What each card did for a build: take it out, run the same seeds again, compare. Pure and deterministic.
import { analyse } from './blueprint.js';
import { simulate } from './simulate.js';
import { scoreRun } from './score.js';

export const IMPACT_SEEDS = 7;
const KEEP = new Set(['core', 'model']); // the core and the model are choices, not add-ons: they are never taken out

function measure(cards, mission, data, seeds, approach, reasons) {
  const a = analyse(cards, data, mission);
  if (!a.ok) return { ok: false, missing: [], passes: 0, total: 0 };
  let passes = 0, total = 0;
  for (let s = 0; s < seeds; s++) {
    const r = scoreRun({ trace: simulate({ cards, mission, data, seed: `impact${s}` }), analysis: a, mission, approach: approach ?? a.core, reasons });
    if (r.pass) passes++; total += r.total;
  }
  return { ok: true, missing: a.missing, passes, total: total / seeds };
}

// verdict per card: needed (the build breaks or misses a need without it), helps (it adds 2 points or more),
// hurts (the build scores 2 points or more without it), none (it makes no real difference).
export function cardImpact({ cards, mission, data, approach = null, reasons = [], seeds = IMPACT_SEEDS }) {
  const base = measure(cards, mission, data, seeds, approach, reasons);
  const list = [];
  for (const id of cards) {
    if (KEEP.has(data.cardsById[id]?.family)) continue;
    const m = measure(cards.filter((c) => c !== id), mission, data, seeds, approach, reasons);
    const delta = Math.round(base.total - m.total);
    const newMissing = m.missing.filter((x) => !base.missing.includes(x));
    const verdict = !m.ok || newMissing.length || m.passes <= base.passes - 2 ? 'needed' : delta >= 2 ? 'helps' : delta <= -2 ? 'hurts' : 'none';
    list.push({ id, verdict, delta, passes: m.passes, missing: newMissing[0] ?? null });
  }
  const order = { needed: 0, helps: 1, hurts: 2, none: 3 };
  list.sort((x, y) => order[x.verdict] - order[y.verdict] || y.delta - x.delta || (x.id < y.id ? -1 : 1));
  return { base: { passes: base.passes, total: Math.round(base.total), of: seeds }, cards: list };
}
