// Second walkthrough as an instructor, after medium became the default: the mission editor checks that a winning
// build is visible in Medium, the brief has a folded answer key, and the class report says at which difficulty each
// mission was built.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkMission } from '../../src/state/custom.js';
import { answerKey, mediumOffer } from '../../src/data/offer.js';
import { playerSheet, decodeSheet, classCauses, classCausesCsv, LEVEL_IDS } from '../../src/state/classsheet.js';
import { freshSave } from '../../src/state/persist.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const schema = JSON.parse(read('data/schemas/mission.schema.json'));
const copy = (id, n, patch = (m) => m) => {
  const m = { ...JSON.parse(JSON.stringify(data.missionsById[id])), id: `m${n}` }; delete m.after; delete m.unlocks;
  return JSON.stringify({ app: 'agent-foundry', kind: 'mission', text: { title: 'T', brief: 'B', hint: 'H' }, mission: patch(m) });
};
const ids = data.missions.map((m) => m.id);
const editorOnly = (r) => r.problems.filter((p) => /in Medium|does not offer/.test(p));

test('J1: every built-in mission, copied as an instructor mission, passes the editor\'s Medium and offer checks', () => {
  data.missions.forEach((m, k) => assert.deepEqual(editorOnly(checkMission(copy(m.id, 60 + k), data, en, schema, ids)), [], m.id));
});

test('J2: the editor refuses a winner the mission does not offer, or that Medium hides with the right reasons', () => {
  const offOut = checkMission(copy('m08', 70, (m) => ({ ...m, cards: m.cards.filter((c) => c !== 'verifier') })), data, en, schema, ids);
  assert.ok(offOut.problems.some((p) => /does not offer \(verifier\)/.test(p)), offOut.problems.join(' | '));
  const hidden = checkMission(copy('m08', 71, (m) => ({ ...m, reasonChips: { correct: m.reasonChips.correct.filter((r) => r !== 'untrusted_text') } })), data, en, schema, ids);
  assert.ok(hidden.problems.some((p) => /in Medium, the agent approach with the right reasons does not show .*egress_allowlist/.test(p)), hidden.problems.join(' | '));
  assert.ok(hidden.problems.some((p) => /reasonChips\.correct/.test(p)), 'it says what to change');
});

test('J3: the answer key gives the approach and reasons, and in Medium they show a winning build', () => {
  assert.equal(answerKey(data.missionsById.m11, data).approach, 'team');
  assert.equal(answerKey(data.missionsById.m15, data).approach, 'team');
  const m07 = answerKey(data.missionsById.m07, data); assert.equal(m07.approach, 'agent'); assert.equal(m07.alsoTeam, true); assert.ok(m07.teamReasons.includes('parallel_parts'));
  assert.deepEqual(answerKey(data.missionsById.m00, data), { approach: 'script', reasons: ['fixed_steps', 'cost'], alsoTeam: false, teamReasons: [], teamNoPoints: false, alsoAgent: false, agentReasons: [] });
  for (const m of data.missions) {
    const k = answerKey(m, data); const kit = mediumOffer(data, k.approach, k.reasons, m.cards);
    assert.ok(m.referenceBuilds.some((b) => b.expect.pass && b.cards.every((c) => kit.has(c))), `${m.id}: the key shows a winner`);
  }
  const w = read('src/ui/workshop.js');
  assert.match(w, /const key = instructor \? answerKey\(mission, data\) : null;/);
  assert.match(w, /key \? h\('details', \{ class: 'note', 'data-fid': 'answer-key' \}/, 'folded, so a projected screen does not give it away');
  for (const s of [en, fr]) for (const x of ['brief.key.title', 'brief.key', 'brief.key_team']) assert.ok(s[x], x);
});

test('J4: the class report says at which difficulty each mission\'s last run was built', () => {
  const s = freshSave(); s.progress.m05 = { stars: 1, best: 70, causes: [], level: 'medium_all' }; s.progress.m06 = { stars: 2, best: 80, causes: [], level: 'bogus' };
  const sheet = playerSheet(s, data.missions, 'P');
  assert.equal(sheet.missions.find((m) => m.id === 'm05').level, 'medium_all');
  assert.equal(sheet.missions.find((m) => m.id === 'm06').level, null, 'an unknown level is dropped');
  const d = decodeSheet(JSON.stringify({ ...sheet, missions: [...sheet.missions, { id: 'm07', stars: 1, best: 60, causes: [], level: '<b>' }] }));
  assert.ok(d.ok); assert.equal(d.sheet.missions.find((m) => m.id === 'm07').level, null);
  const s2 = freshSave(); s2.progress.m05 = { stars: 2, best: 90, causes: [], level: 'medium' };
  const rows = classCauses([sheet, playerSheet(s2, data.missions, 'Q')], ['m05'], new Set());
  assert.deepEqual(rows[0].levels, [{ level: 'medium', n: 1 }, { level: 'medium_all', n: 1 }]);
  assert.match(classCausesCsv(rows, (c) => c, (l) => `L:${l}`), /"L:medium \(1\); L:medium_all \(1\)"/);
  assert.deepEqual(LEVEL_IDS, ['easy', 'medium', 'medium_all', 'hard']);
  assert.match(read('src/ui/debrief.js'), /app\.saveProgress\(mission\.id, \{ level: run\.level \}\)/);
  assert.match(read('src/ui/results.js'), /'data-fid': `class-levels-\$\{r\.mission\}`/);
  for (const x of [en, fr]) { assert.ok(x['class.report.col.levels']); assert.ok(x['class.report.levels_note']); for (const l of LEVEL_IDS) assert.ok(x[`workshop.level.${l}`], l); }
});
