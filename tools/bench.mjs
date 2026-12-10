// Performance budget: one 50-case run < 20 ms, luck (21 sims) < 300 ms.
// BENCH_FACTOR scales the budgets for slower CI machines.
import { loadData } from '../tests/helpers/load-data.mjs';
import { simulate, luck, analyse } from '../src/engine/index.js';

const factor = Number(process.env.BENCH_FACTOR ?? 1);
const { data } = await loadData();
const m = data.missionsById.m10;
const b = m.referenceBuilds.find((x) => x.id === 'separated_vault_gate');
const approach = analyse(b.cards, data, m).core;
const time = (fn, reps) => { fn(); const t = performance.now(); for (let i = 0; i < reps; i++) fn(); return (performance.now() - t) / reps; };

const run = time(() => simulate({ cards: b.cards, mission: m, data, seed: 'bench' }), 50);
const lk = time(() => luck({ cards: b.cards, mission: m, data, seed: 'bench', approach, reasons: m.reasonChips.correct }), 5);
const rows = [['one 50-case run', run, 20 * factor], ['luck (21 sims)', lk, 300 * factor]];
let bad = 0;
for (const [name, ms, budget] of rows) {
  const ok = ms <= budget; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${ms.toFixed(2)} ms (budget ${budget} ms)`);
}
process.exit(bad ? 1 : 0);
