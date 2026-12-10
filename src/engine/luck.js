import { simulate } from './simulate.js';
import { analyse } from './blueprint.js';
import { scoreRun } from './score.js';
import { LUCK_SEEDS, ROBUST_AT, FRAGILE_BELOW } from './constants.js';

// The luck figure: how many of 20 hidden seeds this build passes. Hidden seeds never overlap the scored
// seed or the sandbox seeds, so a lucky run cannot be reproduced by re-rolling.
export function luck({ cards, mission, data, seed, approach = null, reasons = [], spentMicro = 0, extraHalfDays = 0 }) {
  const analysis = analyse(cards, data, mission, extraHalfDays);
  let passes = 0;
  for (let i = 0; i < LUCK_SEEDS; i++) {
    const trace = simulate({ cards, mission, data, seed: `${seed}|luck|${i}`, spentMicro });
    if (scoreRun({ trace, analysis, mission, approach, reasons }).pass) passes++;
  }
  return { passes, of: LUCK_SEEDS, tag: passes >= ROBUST_AT ? 'robust' : passes < FRAGILE_BELOW ? 'fragile' : 'mixed' };
}
