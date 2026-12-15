import { simulate } from './simulate.js';
import { SANDBOX_CASES, SANDBOX_HALF_DAYS } from './constants.js';
import { explanationId } from './outcomes.js';

// A sandbox run: a few cases on its own seed. It costs credits and a build day, and reveals some weaknesses early.
export function sandboxRun({ cards, mission, data, seed, k, spentMicro = 0 }) {
  const trace = simulate({ cards, mission, data, seed: `${seed}|sbx|${k}`, caseCount: SANDBOX_CASES, spentMicro });
  const causes = {};
  for (const c of trace.cases) { const id = explanationId(c); if (id) causes[id] = (causes[id] ?? 0) + 1; }
  return {
    k, ok: trace.totals.success, n: SANDBOX_CASES, causes: Object.entries(causes).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)),
    costMicro: trace.totals.runMicro, halfDays: SANDBOX_HALF_DAYS,
  };
}
