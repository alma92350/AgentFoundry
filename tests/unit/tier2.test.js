import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreAnswers, recordTest, learningSummary } from '../../src/state/learning.js';
import { playerSheet, decodeSheet, classRows, classAverage, classCsv, MAX_SHEET_BYTES } from '../../src/state/classsheet.js';
import { attackPoints } from '../../src/engine/redblue.js';
import { checkLocale } from '../../src/data/validate.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const en = read('data/strings/en.json');
const fr = read('data/strings/fr.json');
const learning = read('data/learning.json');
const { data } = await loadData();

test('learning test: scoring and the record rules', () => {
  const qs = learning.questions;
  assert.equal(qs.length, 5);
  const right = qs.map((q) => q.correct);
  assert.equal(scoreAnswers(qs, right), 5);
  assert.equal(scoreAnswers(qs, [9, 9, 9, 9, 9]), 0);
  assert.equal(scoreAnswers(qs, null), 0);
  let save = recordTest({}, 'before', qs, [0, 0, 0, 0, 0]);
  assert.deepEqual(learningSummary(save), { before: scoreAnswers(qs, [0, 0, 0, 0, 0]), after: null });
  save = recordTest(save, 'before', qs, right);
  assert.equal(save.learning.before.score, scoreAnswers(qs, [0, 0, 0, 0, 0]), 'the first test is never overwritten');
  save = recordTest(save, 'after', qs, right);
  assert.equal(learningSummary(save).after, 5);
  assert.equal(recordTest(save, 'after', qs, [1, 2]), save, 'a wrong-length answer list is ignored');
  assert.equal(recordTest(save, 'sideways', qs, right), save);
  assert.equal(recordTest(save, 'after', qs, [0, 0, 7, 0, 0]), save, 'out-of-range answers are ignored');
});
test('learning questions have strings in English and French', () => {
  for (const q of learning.questions) for (const k of ['text', 'o0', 'o1', 'o2', 'why']) {
    assert.ok(en[`learn.${q.id}.${k}`], `en ${q.id}.${k}`); assert.ok(fr[`learn.${q.id}.${k}`], `fr ${q.id}.${k}`);
  }
  assert.ok(new Set(learning.questions.map((q) => q.correct)).size > 1, 'the right answer is not always in the same place');
});
test('class sheet: export, import and the class table', () => {
  const save = { progress: { m00: { stars: 3, best: 92 }, m01: { stars: 0, best: 40 } }, guesses: [{ first: true, ok: true }, { first: true, ok: false }, { first: false, ok: true }], learning: { before: { score: 2 }, after: { score: 4 } } };
  const sheet = playerSheet(save, data.missions, 'Ana\u0007 B');
  assert.ok(!/[\u0000-\u001f]/.test(sheet.name));
  assert.deepEqual([sheet.firstGuesses, sheet.firstCorrect, sheet.before, sheet.after], [2, 1, 2, 4]);
  const back = decodeSheet(JSON.stringify(sheet));
  assert.equal(back.ok, true);
  const rows = classRows([back.sheet, { ...back.sheet, name: 'Bo', before: 3, after: 3 }]);
  assert.equal(rows[0].gain, 2);
  assert.equal(rows[1].gain, 0);
  assert.equal(classAverage(rows).gain, 1);
  assert.ok(classCsv(rows).split('\n')[0].startsWith('name,stars'));
});
test('class sheet: hostile files are refused or cleaned', () => {
  assert.equal(decodeSheet('x'.repeat(MAX_SHEET_BYTES + 1)).reason, 'size');
  assert.equal(decodeSheet('nope').reason, 'format');
  assert.equal(decodeSheet('{"app":"agent-foundry","kind":"build"}').reason, 'format');
  const r = decodeSheet(JSON.stringify({ app: 'agent-foundry', kind: 'results', v: 1, name: '=cmd|calc', missions: [{ id: 'm00', stars: 99, best: -5 }], firstGuesses: 5, firstCorrect: 50, before: 99, after: 'x' }));
  assert.equal(r.ok, true);
  assert.deepEqual([r.sheet.missions[0].stars, r.sheet.missions[0].best, r.sheet.firstCorrect, r.sheet.before, r.sheet.after], [3, 0, 5, 5, null]); // a score that is not a number is no score (breakwalk.test.js)
  assert.ok(classCsv(classRows([r.sheet])).includes("\"'=cmd|calc\""), 'spreadsheet formulas are neutralised');
});
test('attack points come from the data', () => {
  for (const e of data.events.filter((x) => x.family === 'attack')) {
    assert.ok(Number.isInteger(e.attackPoints) && e.attackPoints >= 1 && e.attackPoints <= 10, e.id);
    assert.equal(attackPoints(e), e.attackPoints);
  }
});
test('French now covers cards, event names and mission briefs', () => {
  assert.deepEqual(checkLocale(en, fr), []);
  const missing = (re) => Object.keys(en).filter((k) => re.test(k) && !(k in fr));
  assert.deepEqual(missing(/^card\./), []);
  assert.deepEqual(missing(/^event\..*\.name$/), []);
  assert.deepEqual(missing(/^mission\./), []);
  assert.deepEqual(missing(/^(team|red|editor|live|session|class|learn)\./), []);
});
test('touch rules exist for coarse pointers', () => {
  const css = readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8');
  assert.ok(/@media \(pointer: coarse\)[^}]*min-height: 44px/s.test(css));
});
