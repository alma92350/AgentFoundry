// The PRD stays in step with what is built: missions, the learning-path budget, disclosure levels and the patch rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUDGET, GATES } from '../../src/data/curriculum.js';
import { UNLOCK_AT } from '../../src/state/disclose.js';
import { PASS_RUNS, PASS_NEEDED } from '../../src/engine/redlab.js';
import { SCOUT_COST } from '../../src/engine/redblue.js';
import { loadData } from '../helpers/load-data.mjs';

const prd = readFileSync(new URL('../../docs/PRD.md', import.meta.url), 'utf8');
const { data } = await loadData();
const words = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];

test('PRD1: the mission count and the mission table match the data', () => {
  const n = data.missions.length;
  assert.ok(prd.includes(`${words[n]} missions cover a tutorial and ${words[n - 1].toLowerCase()} scenarios`), `says ${n} missions`);
  for (const m of data.missions) {
    const num = Number(m.id.slice(1));
    const row = prd.split('\n').find((l) => l.startsWith(`| ${num}. `));
    assert.ok(row, `row for ${m.id}`);
    assert.equal(Number(row.split('|')[3].trim()), m.level, `${m.id} level`);
  }
});

test('PRD2: the header version is the last change-log row', () => {
  const head = prd.match(/Version (\d+\.\d+)/)[1];
  const rows = [...prd.matchAll(/^\| (\d+\.\d+) \| /gm)].map((x) => x[1]);
  assert.equal(rows.at(-1), head);
});

test('PRD3: the learning-path budget, gates, disclosure levels, scout cost and patch rule are the ones in the code', () => {
  assert.ok(prd.includes(`at most ${BUDGET.cards} new cards and ${BUDGET.threats} new threats`));
  assert.ok(prd.includes(`Attacks appear from level ${GATES.attack}, attack chains from level ${GATES.chain} and repairs of a live build from level ${GATES.repair}`));
  assert.ok(prd.includes(`what each card did from level ${UNLOCK_AT.impact}, which model fits the build from level ${UNLOCK_AT.models}, the remaining risk and the incident drill from level ${UNLOCK_AT.risk}`));
  assert.equal(UNLOCK_AT.risk, UNLOCK_AT.drill);
  assert.ok(prd.includes(`The red-team lab appears from level ${UNLOCK_AT.redLab} and scouting from level ${UNLOCK_AT.scout}`));
  assert.ok(prd.includes(`From level ${UNLOCK_AT.scout}, red can spend ${SCOUT_COST} points to scout`));
  assert.ok(prd.includes(`at least ${PASS_NEEDED} of ${PASS_RUNS} runs`));
  for (const id of ['LP1', 'LP2', 'RB1', 'RB2', 'TK1', 'LF1']) assert.match(prd, new RegExp(`^\\| ${id} \\|`, 'm'), id);
  assert.ok(prd.includes('docs/CURRICULUM.md') && prd.includes('node tools/curriculum.mjs --map'));
});
