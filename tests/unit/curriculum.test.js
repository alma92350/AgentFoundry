// The learning path stays progressive: no mission introduces too much at once, advanced concepts wait for their level,
// and a new mission shows each card it introduces. tools/curriculum.mjs prints the same map for authors.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { curriculumMap, curriculumProblems, BUDGET, CEILING, GATES, SHOW_FROM } from '../../src/data/curriculum.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const clone = () => ({ ...data, missions: data.missions.map((m) => JSON.parse(JSON.stringify(m))) });

test('K1: the learning path has no problem: budgets, gates, prerequisites, new cards shown', () => {
  assert.deepEqual(curriculumProblems(data), []);
});

test('K2: the map says what each mission introduces and the room left', () => {
  const map = curriculumMap(data);
  assert.equal(map.length, data.missions.length);
  for (let i = 1; i < map.length; i++) assert.ok(map[i - 1].level <= map[i].level, 'ordered by level');
  const m14 = map.find((r) => r.id === 'm14');
  assert.deepEqual([...m14.new.cards].sort(), ['commit_secret_scanner', 'token_env_var', 'token_local_settings', 'token_rotation', 'token_scoped', 'token_settings_file']);
  assert.deepEqual(m14.path, ['m00', 'm03', 'm06', 'm15', 'm11', 'm09']);
  assert.ok(m14.room.cards >= 0 && m14.room.threats >= 0);
  const m09 = map.find((r) => r.id === 'm09');
  for (const c of ['token_env_var', 'token_settings_file', 'commit_secret_scanner']) assert.ok(!m09.new.cards.includes(c), `the token storage lesson moved out of m09: ${c}`);
});

test('K3: the check catches a mission that introduces too much, too early, or without showing it', () => {
  const d1 = clone(); const m14 = d1.missions.find((m) => m.id === 'm14');
  m14.cards.push(...['business_context', 'quarantine_reader', 'sender_check']); // three more level-4 cards: over budget
  assert.ok(curriculumProblems(d1).some((e) => /^m14: introduces \d+ cards at once \(at most 8\)/.test(e)));
  const d2 = clone(); const m02 = d2.missions.find((m) => m.id === 'm02');
  m02.deck.push({ event: 'hacked_account', count: 1 });
  assert.ok(curriculumProblems(d2).some((e) => e === `m02: attack hacked_account before level ${GATES.attack}`));
  const d3 = clone(); d3.missions.find((m) => m.id === 'm05').deck.push({ event: 'secret_exposed', count: 1 });
  assert.ok(curriculumProblems(d3).some((e) => e === `m05: chain secret_exposed before level ${GATES.chain}`));
  const d4 = clone(); const r = d4.missions.find((m) => m.id === 'm14'); r.referenceBuilds = r.referenceBuilds.filter((b) => !b.cards.includes('token_rotation'));
  assert.ok(curriculumProblems(d4).includes('m14: new card token_rotation is in none of its reference builds'));
  const d5 = clone(); d5.missions.find((m) => m.id === 'm01').after = 'm09';
  assert.ok(curriculumProblems(d5).includes('m01: comes after m09, which has a higher level'));
  const d6 = clone(); d6.missions.find((m) => m.id === 'm03').startBuild = ['agent_loop'];
  assert.ok(curriculumProblems(d6).some((e) => e.startsWith('m03: a repair mission')));
});

test('K4: heavy missions are a ceiling, not a licence: new missions get the plain budget; the guide and the check run in CI', () => {
  assert.deepEqual(BUDGET, { cards: 8, threats: 6 });
  for (const [id, c] of Object.entries(CEILING)) { assert.ok(Number(id.slice(1)) < SHOW_FROM, `${id}: only missions older than the check have a ceiling`); assert.ok(c.why); }
  const guide = readFileSync(new URL('../../docs/CURRICULUM.md', import.meta.url), 'utf8');
  for (const k of ['node tools/curriculum.mjs', 'new mission', 'level', 'budget', 'progressive disclosure']) assert.ok(guide.toLowerCase().includes(k.toLowerCase()), k);
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.scripts.check, /curriculum/);
});

test('K5: the curriculum tool prints only problems in CI and exits 0 when there are none; --map prints the whole path (regression: its output was hidden)', async () => {
  const { spawnSync } = await import('node:child_process');
  const root = new URL('../../', import.meta.url);
  const plain = spawnSync(process.execPath, ['tools/curriculum.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(plain.status, 0, plain.stdout + plain.stderr);
  assert.match(plain.stdout, /curriculum: 0 problem\(s\)/);
  assert.doesNotMatch(plain.stdout, /new cards/, 'without --map, no map floods the CI log');
  const map = spawnSync(process.execPath, ['tools/curriculum.mjs', '--map'], { cwd: root, encoding: 'utf8' });
  assert.equal(map.status, 0);
  assert.match(map.stdout, /m14 {2}level 4 {2}after m09/);
  assert.match(map.stdout, /Budget per mission: 8 new cards, 6 new threats/);
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  assert.doesNotMatch(pkg.scripts.check, /curriculum[^&]*>\s*\/dev\/null/, 'the check does not throw the problems away');
});
