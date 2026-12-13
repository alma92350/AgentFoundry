// The learning-path map: what each mission introduces, the room left in its budget, and any problem.
// Read it before adding a card, a threat or a mission (see docs/CURRICULUM.md). Usage: node tools/curriculum.mjs --map (the whole map) or node tools/curriculum.mjs (problems only, as in CI)
import { readFile } from 'node:fs/promises';
import { loadAll } from '../src/data/load.js';
import { curriculumMap, curriculumProblems, BUDGET } from '../src/data/curriculum.js';

const { data } = await loadAll((p) => readFile(p, 'utf8'));
const showMap = process.argv.includes('--map');
if (showMap) console.log(`Budget per mission: ${BUDGET.cards} new cards, ${BUDGET.threats} new threats (level view).`);
for (const r of showMap ? curriculumMap(data) : []) {
  console.log(`\n${r.id}  level ${r.level}  after ${r.after ?? '-'}  path ${r.path.join(' > ') || '-'}`);
  console.log(`  new cards   ${r.new.cards.length}/${r.cap.cards} (room ${r.room.cards}): ${r.new.cards.join(', ') || '-'}`);
  console.log(`  new threats ${r.new.threats.length}/${r.cap.threats} (room ${r.room.threats}): ${r.new.threats.join(', ') || '-'}`);
  if (r.onPath.cards.length > r.cap.cards) console.log(`  warning: a learner who comes straight along the path meets ${r.onPath.cards.length} new cards here`);
}
const errs = curriculumProblems(data);
console.log(errs.length ? `\n${errs.length} problem(s):\n${errs.map((e) => `- ${e}`).join('\n')}` : '\ncurriculum: 0 problem(s)');
process.exit(errs.length ? 1 : 0);
