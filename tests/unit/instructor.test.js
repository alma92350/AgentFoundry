// Walkthrough as an instructor: the screens follow the learning path, a wipe of the class asks twice, an import says
// what happened to every file, and hidden explanations stay hidden on the red-team screen too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathOrder } from '../../src/state/unlocks.js';
import { resultsRows } from '../../src/state/results.js';
import { classCauses } from '../../src/state/classsheet.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const order = pathOrder(data.missions).map((m) => m.id);

test('I1: the learning path runs by level, and a mission comes after the one that opens it', () => {
  assert.deepEqual([...order].sort(), data.missions.map((m) => m.id).sort());
  assert.equal(order[0], 'm00');
  const at = new Map(order.map((id, k) => [id, k]));
  for (let k = 1; k < order.length; k++) assert.ok(data.missionsById[order[k - 1]].level <= data.missionsById[order[k]].level, `${order[k - 1]} before ${order[k]}`);
  for (const m of data.missions) if (m.after && data.missionsById[m.after].level === m.level) assert.ok(at.get(m.after) < at.get(m.id), `${m.after} before ${m.id}`);
  // Regression: file order put the level-2 team mission (m15) and the level-3 missions 16 and 17 after the level-4 ones.
  for (const id of ['m15', 'm16', 'm17']) assert.ok(at.get(id) < at.get('m12'), id);
  assert.ok(at.get('m15') < at.get('m07'));
});

test('I2: an instructor mission whose prerequisite is unknown, or a loop in the data, is still listed', () => {
  const ms = [{ id: 'x2', level: 1, after: 'nope' }, { id: 'a', level: 0 }, { id: 'l1', level: 2, after: 'l2' }, { id: 'l2', level: 2, after: 'l1' }];
  assert.deepEqual(pathOrder(ms).map((m) => m.id), ['a', 'x2', 'l1', 'l2']);
  assert.deepEqual(ms.map((m) => m.id), ['x2', 'a', 'l1', 'l2'], 'the input is not changed');
});

test('I3: every screen that lists missions lists them along the path', () => {
  for (const f of ['src/ui/board.js', 'src/ui/results.js', 'src/ui/replay.js', 'src/ui/redteam.js', 'src/ui/team.js']) {
    const src = read(f);
    assert.match(src, /pathOrder\(data\.missions\)/, f);
    assert.doesNotMatch(src, /(?<!pathOrder\()data\.missions\.(map|filter)\(/, f);
  }
  const rows = resultsRows({ progress: {}, guesses: [] }, pathOrder(data.missions));
  assert.deepEqual(rows.map((r) => r.mission), order);
  const sheets = [{ missions: order.map((id) => ({ id, stars: 1, best: 80, causes: [] })) }];
  assert.deepEqual(classCauses(sheets, order, new Set()).map((r) => r.mission), order);
});

test('I4: clearing the class sheet or the guesses asks a second time, and names how much goes', () => {
  const src = read('src/ui/results.js');
  assert.match(src, /export function twice\(/);
  assert.match(src, /if \(!armed\) \{ armed = true; b\.textContent = sure;[^}]*return; \} act\(\);/);
  assert.match(src, /twice\(\{[^}]*'data-fid': 'class-clear'[^}]*\}, t\('class\.clear'\), t\('class\.clear\.sure', \{ n: rows\.length \}\)/);
  assert.match(src, /twice\(\{[^}]*'data-fid': 'results-clear'[^}]*\}, t\('results\.clear'\), t\('results\.clear\.sure'/);
  assert.doesNotMatch(src, /onclick: \(\) => set\(\[\]\)/);
  for (const s of [en, fr]) for (const k of ['class.clear.sure', 'results.clear.sure']) assert.match(s[k], /\{n\}/, k);
});

test('I5: importing several files reports every file, and how many were added', () => {
  const src = read('src/ui/results.js');
  assert.match(src, /rs\.forEach\(\(r, k\) =>/);
  assert.match(src, /notes\.push\(t\('class\.err\.file', \{ file, why: t\(`class\.err\.\$\{r\.reason\}`\) \}\)\)/);
  assert.match(src, /t\('class\.added', \{ n: list\.length - sheets\.length, total: list\.length \}\)/);
  assert.doesNotMatch(src, /break;/, 'a full class still reports the files after it');
  for (const s of [en, fr]) { assert.match(s['class.added'], /\{n\}.*\{total\}/); assert.match(s['class.err.file'], /\{file\}.*\{why\}/); }
});

test('I6: with explanations hidden, the red-team result does not give away how blue stops red', () => {
  const src = read('src/ui/redteam.js');
  assert.match(src, /const hideFix = instructor && !!store\.get\(\)\.save\.settings\.hideExpl/);
  assert.match(src, /r\.damage > 0 && !hideFix \? \[' ', h\('b', \{\}, t\('red\.blue_fix'\)\)/);
  assert.match(src, /hideFix && last\.damage > 0 \? h\('p', \{ class: 'note', 'data-fid': 'red-fix-hidden' \}, t\('red\.fix_hidden'\)\)/);
  assert.ok(en['red.fix_hidden'] && fr['red.fix_hidden']);
});
