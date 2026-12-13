// The split of the heavy missions: m04, m05 and m06 gave their team side lesson to m15, m10 gave self-hosting to m16.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun } from '../../src/engine/index.js';
import { curriculumMap, curriculumProblems, CEILING, BUDGET } from '../../src/data/curriculum.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const { data } = await loadData();
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const M = data.missionsById;
const ref = (mid, id) => M[mid].referenceBuilds.find((b) => b.id === id).cards;
const TEAM = ['explorers_3', 'explorers_5', 'fanout_cap', 'helpers_small', 'reviewer_independent', 'consensus_vote', 'sandboxed_worker'];
const HOSTING = ['model_internal_medium', 'gpu_reserve', 'helpers_local', 'helpers_open', 'shared_notes'];
function runs(mid, cards, n = 21) {
  const m = M[mid]; const a = analyse(cards, data, m); let pass = 0; const count = {}; let cost = 0;
  for (let i = 0; i < n; i++) {
    const tr = simulate({ cards, mission: m, data, seed: `split-${i}` });
    if (scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct }).pass && !tr.totals.overrunMicro) pass++;
    for (const c of tr.cases) { const k = c.cause?.event ?? c.cause?.rule; if (k) count[k] = (count[k] ?? 0) + 1; }
    cost += tr.totals.runMicro ?? 0;
  }
  return { pass, count, cost };
}

test('S1: m04, m05, m06 and m10 now fit the plain budget, with no ceiling (regression: 13, 9, 13 and 13 new cards)', () => {
  const map = Object.fromEntries(curriculumMap(data).map((r) => [r.id, r]));
  for (const id of ['m04', 'm05', 'm06', 'm10']) {
    assert.equal(CEILING[id], undefined, `${id} has no ceiling`);
    assert.ok(map[id].new.cards.length <= BUDGET.cards, `${id}: ${map[id].new.cards.length} cards`);
    assert.ok(map[id].new.threats.length <= BUDGET.threats, `${id}: ${map[id].new.threats.length} threats`);
  }
  for (const id of ['m15', 'm16']) assert.ok(map[id].new.cards.length <= BUDGET.cards && map[id].new.threats.length <= BUDGET.threats, id);
  assert.deepEqual(map.m15.new.cards.slice().sort(), [...TEAM].sort(), 'm15 introduces exactly the team family');
  assert.ok(map.m10.onPath.cards.length <= 9, `the straight path to m10 meets ${map.m10.onPath.cards.length} new cards (was 21)`);
  assert.equal(M.m10.after, 'm15', 'the team comes before the chatroom that offers team builds');
});

test('S2: a ceiling a mission no longer needs is a problem, and so is one higher than the load', () => {
  assert.deepEqual(curriculumProblems(data), []);
  const p = (extra) => curriculumProblems(data, { ...CEILING, ...extra });
  assert.ok(p({ m04: { cards: 13 } }).some((e) => e.startsWith('m04: introduces 6 cards, within the budget of 8: remove its cards ceiling')));
  assert.ok(p({ m09: { cards: 14, threats: 8 } }).some((e) => e === 'm09: introduces 11 cards: lower its cards ceiling from 14 to 11'));
  assert.ok(p({ m99: { cards: 9 } }).some((e) => e === 'm99: has a ceiling but is not a mission'));
});

test('S3: m15 teaches the team: one agent misses, a checked team passes, an uncapped team overspends, a same-model vote agrees on its mistakes', () => {
  assert.ok(runs('m15', ref('m15', 'single_agent')).pass <= 3, 'one agent cannot read the week');
  assert.ok(runs('m15', ref('m15', 'team_checked')).pass >= 19, 'a capped, reviewed team can');
  const vote = runs('m15', ref('m15', 'same_model_vote'));
  assert.ok(vote.pass <= 5 && vote.count.consensus_wrong_together > 0);
  const uncapped = runs('m15', ref('m15', 'team_uncapped'));
  assert.ok(uncapped.pass <= 2 && uncapped.count.runaway_fanout > 0 && uncapped.count.unfunded > 0, 'the fan-out spends the budget and cases go unfunded');
  assert.ok(runs('m15', ref('m15', 'team_small_helpers')).cost < runs('m15', ref('m15', 'team_checked')).cost, 'small helpers make the team cheaper');
  assert.equal(data.eventsById.consensus_wrong_together.baseBp, 2500);
  for (const m of data.missions) for (const b of m.referenceBuilds) if (b.cards.includes('consensus_vote')) assert.equal(b.expect.pass, false, `${m.id}/${b.id}: a vote build is a lesson in failure`);
});

test('S4: m16 teaches self-hosting: only a model on company GPUs may run, and the busy hours need a reservation', () => {
  const m = M.m16;
  assert.ok(m.needs.includes('tag:self_hosted'));
  for (const id of ['gateway_model', 'public_api_key']) {
    const r = runs('m16', ref('m16', id), 3);
    assert.equal(r.pass, 0); assert.ok(r.count.missing_tool >= 150, `${id}: every case fails for want of a self-hosted model`);
  }
  const reserved = runs('m16', ref('m16', 'self_hosted_reserved'));
  const bare = runs('m16', ref('m16', 'self_hosted_bare'));
  assert.ok(reserved.pass >= 19 && bare.pass <= 5);
  assert.ok(bare.count.gpu_queue > 4 * (reserved.count.gpu_queue ?? 0), 'the reservation removes most of the queue');
  for (const c of HOSTING.filter((x) => x !== 'helpers_local' && x !== 'helpers_open')) assert.ok(m.cards.includes(c), `m16 offers ${c}`);
  for (const c of HOSTING) assert.ok(!M.m10.cards.includes(c), `m10 no longer offers ${c}`);
  assert.ok(!M.m10.ambient.includes('gpu_queue') && !M.m10.ambient.includes('forgotten_rule'), 'm10 keeps no threat it offers nothing against');
});

test('S5: the split-off missions read in both languages and name the self-hosted need', () => {
  for (const s of [en, fr]) {
    for (const id of ['m15', 'm16']) for (const k of ['title', 'brief', 'hint']) assert.ok(s[`mission.${id}.${k}`], `${id}.${k}`);
    assert.ok(s['need.tag:self_hosted']);
  }
  assert.match(en['mission.m16.hint'], /self-hosted model/);
  assert.match(en['mission.m15.hint'], /independent reviewer/);
  const guide = read('docs/CURRICULUM.md');
  assert.match(guide, /Example: splitting heavy missions \(m04, m05, m06 and m10\)/);
});

test('S6: the unlock order keeps every straight path within the budget but one, and each prerequisite teaches what comes next', () => {
  const after = Object.fromEntries(data.missions.map((m) => [m.id, m.after ?? null]));
  assert.deepEqual([after.m15, after.m11, after.m10, after.m09, after.m07, after.m08, after.m12], ['m06', 'm15', 'm15', 'm11', 'm11', 'm07', 'm08']);
  const map = Object.fromEntries(curriculumMap(data).map((r) => [r.id, r]));
  // Regression: m07 15, m09 18, m10 21, m11 13 and m12 16 new cards on the straight path before the reorder.
  const over = Object.values(map).filter((r) => r.onPath.cards.length > r.cap.cards).map((r) => `${r.id}:${r.onPath.cards.length}`);
  assert.deepEqual(over, ['m12:9'], 'only m12 meets one card more than the budget (the status register from m02)');
  assert.ok(map.m11.path.includes('m06'), 'delegated rights (m06) come before a team that can inherit rights (m11)');
  assert.ok(map.m10.path.includes('m06'), 'the output filter (m06) comes before the chatroom where a filter is not enough (m10)');
  assert.ok(map.m12.path.includes('m08'), 'the patent landscape comes before the patent report in m12');
  assert.ok(map.m09.path.includes('m11'), 'the dependency scout (a team in a repository) comes before the coding proof of concept');
  assert.ok(Math.max(...Object.values(map).map((r) => r.path.length)) <= 7, 'no unlock chain longer than seven missions');
});
