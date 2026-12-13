// What each card did for a build: take it out, run the same seeds again, compare. Pure and deterministic.
import { analyse } from './blueprint.js';
import { simulate } from './simulate.js';
import { scoreRun } from './score.js';

export const IMPACT_SEEDS = 7;
const KEEP = new Set(['core', 'model']); // the core and the model are choices, not add-ons: they are never taken out

function measure(cards, mission, data, seeds, approach, reasons) {
  const a = analyse(cards, data, mission);
  if (!a.ok) return { ok: false, overLimit: a.errors.every((e) => e.code === 'change_limit'), missing: [], passes: 0, total: 0 };
  let passes = 0, total = 0;
  for (let s = 0; s < seeds; s++) {
    const r = scoreRun({ trace: simulate({ cards, mission, data, seed: `impact${s}` }), analysis: a, mission, approach: approach ?? a.core, reasons });
    if (r.pass) passes++; total += r.total;
  }
  return { ok: true, missing: a.missing, passes, total: total / seeds };
}

// verdict per card: needed (the build breaks or misses a need without it), helps (it adds 2 points or more),
// hurts (the build scores 2 points or more without it), none (it makes no real difference),
// limit (in a repair mission, taking it out would go over the change budget),
// swap (it is needed, but an offered card of the same family does the job clearly better: 2 or more passes more).
export function cardImpact({ cards, mission, data, approach = null, reasons = [], seeds = IMPACT_SEEDS }) {
  const base = measure(cards, mission, data, seeds, approach, reasons);
  const list = [];
  for (const id of cards) {
    if (KEEP.has(data.cardsById[id]?.family)) continue;
    const m = measure(cards.filter((c) => c !== id), mission, data, seeds, approach, reasons);
    const delta = Math.round(base.total - m.total);
    const newMissing = m.missing.filter((x) => !base.missing.includes(x));
    let verdict = !m.ok && m.overLimit ? 'limit' : !m.ok || newMissing.length || m.passes <= base.passes - 2 ? 'needed' : delta >= 2 ? 'helps' : delta <= -2 ? 'hurts' : 'none';
    let swap = null;
    if (verdict === 'needed') { // needed, but is it the right card for the job? Try each offered card of the same family in its place.
      const fam = data.cardsById[id].family;
      for (const alt of mission.cards) {
        if (cards.includes(alt) || data.cardsById[alt]?.family !== fam) continue;
        const s2 = measure(cards.map((c) => (c === id ? alt : c)), mission, data, seeds, approach, reasons);
        if (!s2.ok || s2.missing.length > base.missing.length || s2.passes < base.passes + 2) continue;
        if (!swap || s2.passes > swap.passes || (s2.passes === swap.passes && s2.total > swap.total)) swap = { id: alt, passes: s2.passes, total: s2.total };
      }
      if (swap) verdict = 'swap';
    }
    list.push({ id, verdict, delta, passes: m.passes, missing: newMissing[0] ?? null, ...(swap ? { swap: swap.id, gain: swap.passes - base.passes } : {}) });
  }
  const order = { swap: 0, needed: 1, helps: 2, hurts: 3, none: 4, limit: 5 };
  list.sort((x, y) => order[x.verdict] - order[y.verdict] || y.delta - x.delta || (x.id < y.id ? -1 : 1));
  return { base: { passes: base.passes, total: Math.round(base.total), of: seeds }, cards: list };
}

// X6. How each offered model would do in this build: the same build with only the model swapped, on a few fixed seeds.
export const MODEL_FIT_SEEDS = 3;
export function modelFit({ cards, mission, data, approach = null, reasons = [], seeds = MODEL_FIT_SEEDS }) {
  const current = cards.find((c) => data.cardsById[c]?.family === 'model') ?? null;
  if (!current) return [];
  const out = [];
  for (const id of mission.cards.filter((c) => data.cardsById[c]?.family === 'model')) {
    const swapped = cards.map((c) => (c === current ? id : c));
    const a = analyse(swapped, data, mission);
    if (!a.ok) continue;
    let passes = 0, micro = 0, n = 0; const causes = {};
    for (let s = 0; s < seeds; s++) {
      const tr = simulate({ cards: swapped, mission, data, seed: `fit${s}` });
      if (scoreRun({ trace: tr, analysis: a, mission, approach: approach ?? a.core, reasons }).pass) passes++;
      micro += tr.totals.runMicro; n += tr.cases.length;
      for (const c of tr.cases) if (c.outcome !== 'ok' && c.outcome !== 'blocked' && c.cause) { const k = c.cause.event ?? c.cause.rule; causes[k] = (causes[k] ?? 0) + 1; }
      for (const e of tr.header.preEvents ?? []) causes[e.rule] = (causes[e.rule] ?? 0) + 1000; // a policy breach outranks everything
    }
    const top = Object.entries(causes).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0];
    out.push({ id, current: id === current, passes, of: seeds, microPerCase: Math.round(micro / Math.max(1, n)), cause: top ? top[0] : null });
  }
  return out.sort((x, y) => y.passes - x.passes || x.microPerCase - y.microPerCase);
}
