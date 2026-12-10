// Rewrites tests/golden/*.json. Run this only when a change to the engine or data is intended.
import { writeFileSync } from 'node:fs';
import { loadData } from '../tests/helpers/load-data.mjs';
import { simulate } from '../src/engine/index.js';

export const GOLDEN_SEED = 'golden-1';
const { data } = await loadData();
let n = 0;
for (const m of data.missions) for (const b of m.referenceBuilds) {
  const trace = simulate({ cards: b.cards, mission: m, data, seed: GOLDEN_SEED });
  writeFileSync(`tests/golden/${m.id}.${b.id}.json`, JSON.stringify(trace, null, 1) + '\n');
  n++;
}
console.log(`rebaselined ${n} golden trace(s)`);
