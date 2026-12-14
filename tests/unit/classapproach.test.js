// Instructor walkthrough after every approach was checked: the class report said which difficulty players built at but not
// which approach they chose, so an instructor could not see who chose a team where one agent is enough, or chose one
// shape and built another. Player files now carry the shape chosen and the shape built, and the report counts both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playerSheet, decodeSheet, classCauses, classCausesCsv, approachCell, SHAPE_IDS } from '../../src/state/classsheet.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const file = (name, approach, built) => decodeSheet(JSON.stringify(playerSheet({ progress: { m07: { stars: 1, best: 70, causes: [], approach, built } }, guesses: [] }, data.missions, name))).sheet;

test('a player file carries the shape chosen and built; anything else is dropped', () => {
  const s = file('Ada', 'team', 'agent');
  assert.deepEqual([s.missions[0].approach, s.missions[0].built], ['team', 'agent']);
  const raw = playerSheet({ progress: { m07: { stars: 1, best: 70, causes: [] } }, guesses: [] }, data.missions, 'Bo');
  const bad = decodeSheet(JSON.stringify({ ...raw, missions: [{ ...raw.missions[0], approach: '=cmd()', built: 'swarm' }] })).sheet;
  assert.deepEqual([bad.missions[0].approach, bad.missions[0].built], [null, null]);
  assert.deepEqual(SHAPE_IDS, ['script', 'workflow', 'agent', 'team', 'hybrid']);
});

test('the class report counts each approach and how many built another shape', () => {
  const sheets = [file('A', 'agent', 'agent'), file('B', 'team', 'team'), file('C', 'team', 'agent'), file('D', 'agent', 'agent'), file('E', null, null)];
  const m07 = classCauses(sheets, ['m07'], new Set()).find((r) => r.mission === 'm07');
  assert.deepEqual(m07.approaches, [{ approach: 'agent', n: 2, other: 0 }, { approach: 'team', n: 2, other: 1 }]);
  assert.equal(approachCell(m07, (a) => a, (n) => `${n} other`), 'agent (2); team (2, 1 other)');
  const csv = classCausesCsv([m07]);
  assert.match(csv, /^mission,players,passed,causes,levels,approaches\n/);
  assert.ok(csv.includes('"agent (2); team (2, 1 other)"'));
});

test('the debrief records the shape, and the report shows it, in both languages', () => {
  assert.match(read('src/ui/debrief.js'), /saveProgress\(mission\.id, \{ approach: run\.approach, built: sc\.detail\.built \}\)/);
  const res = read('src/ui/results.js');
  assert.ok(res.includes("'data-fid': `class-approaches-${r.mission}`"));
  assert.ok(res.includes("'causes', 'levels', 'approaches'"));
  for (const l of ['en', 'fr']) { const S = JSON.parse(read(`data/strings/${l}.json`)); assert.ok(S['class.report.col.approaches']); assert.match(S['class.report.built_other'], /\{n\}/); }
});
