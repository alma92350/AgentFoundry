import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../helpers/load-data.mjs';
import { newRound, toggleCard, setApproach, canDeploy, deploy, MAX_DEPLOYS } from '../../src/state/round.js';

const { data } = await loadData();
const m00 = data.missionsById.m00; const m03 = data.missionsById.m03;

test('mission 0 starts with the scripted demo of the suggested agent', () => {
  let r = newRound(m00, 'seed');
  assert.equal(r.tutorial.step, 'demo');
  r = deploy(r, m00, data);
  assert.equal(r.tutorial.step, 'ran'); assert.equal(r.demo.trace.cases.length, 10);
  assert.equal(r.deploys, 0, 'the demo does not use a deploy');
});
test('cannot deploy without an approach or with an invalid build', () => {
  let r = { ...newRound(m03, 's'), cards: ['workflow_engine', 'model_small'] };
  assert.equal(canDeploy(r, m03, data).reason, 'no_approach');
  r = setApproach(r, 'workflow');
  assert.equal(canDeploy(r, m03, data).ok, true);
  r = { ...r, cards: [] };
  assert.equal(canDeploy(r, m03, data).reason, 'invalid');
});
test('five deploys per round on the same seed; instructor can override', () => {
  let r = setApproach(newRound(m03, 'same'), 'workflow');
  for (const c of ['workflow_engine', 'model_workhorse', 'transcript_reader', 'minutes_writer']) r = toggleCard(r, c);
  for (let k = 0; k < MAX_DEPLOYS; k++) r = deploy(r, m03, data);
  assert.equal(r.deploys, MAX_DEPLOYS);
  assert.equal(canDeploy(r, m03, data).reason, 'limit');
  assert.throws(() => deploy(r, m03, data), /limit/);
  assert.equal(canDeploy(r, m03, data, true).ok, true);
  assert.equal(r.runs[0].trace.header.seed, r.runs[1].trace.header.seed);
  assert.equal(JSON.stringify(r.runs[0].trace), JSON.stringify(r.runs[1].trace), 'same build and seed: same result');
});
test('toggleCard adds and removes', () => {
  let r = newRound(m03, 's'); r = toggleCard(r, 'verifier'); assert.deepEqual(r.cards, ['verifier']);
  r = toggleCard(r, 'verifier'); assert.deepEqual(r.cards, []);
});

test('a build that runs long is never blocked: the time points shrink one per day over, to zero', async () => {
  const { analyse, simulate, scoreRun } = await import('../../src/engine/index.js');
  
  const m = data.missions.find((x) => x.id === 'm07'); const b = m.referenceBuilds.find((x) => x.id === 'agent_curated_verified');
  const time = (extra) => { const a = analyse(b.cards, data, m, extra); return scoreRun({ trace: simulate({ cards: b.cards, mission: m, data, seed: 'tm' }), analysis: a, mission: m, approach: 'agent', reasons: m.reasonChips.correct }).parts.time; };
  const full = time(0); const over = (days) => time((m.deadlineDays - analyse(b.cards, data, m).buildHalfDays / 2 + days) * 2);
  assert.ok(full > 0 && over(3) < full && over(3) > over(8) && over(8) > 0, 'time points shrink gradually'); assert.equal(over(40), 0);
  const r = { ...newRound(m, 's'), approach: 'agent', cards: b.cards };
  assert.equal(canDeploy(r, m, data).ok, true);
});

test('a build over the credit budget can still be deployed; without a budget limit the run overspends and earns no cost points', async () => {
  const { analyse, simulate, scoreRun } = await import('../../src/engine/index.js');
  const m = { ...data.missionsById.m07, budgetCredits: 20 }; const cards = m.referenceBuilds.find((x) => x.id === 'agent_curated_verified').cards.filter((c) => c !== 'budget_limit');
  const a = analyse(cards, data, m);
  assert.ok(a.ok && a.warnings.some((w) => w.code === 'over_budget'), 'over budget is a warning, not an error');
  const r = { ...newRound(m, 's'), approach: 'agent', cards };
  assert.equal(canDeploy(r, m, data).ok, true);
  const tr = simulate({ cards, mission: m, data, seed: 'ob' });
  assert.ok(tr.totals.overrunMicro > 0 && !tr.cases.some((c) => c.outcome === 'unfunded'));
  const sc = scoreRun({ trace: tr, analysis: a, mission: m, approach: 'agent', reasons: m.reasonChips.correct });
  assert.equal(sc.parts.cost, 0); assert.ok(sc.detail.overrunMicro > 0);
  const lim = [...cards, 'budget_limit']; const m2 = { ...m, budgetCredits: analyse(lim, data, m).buildCredits + 3 };
  const t2 = simulate({ cards: lim, mission: m2, data, seed: 'ob' });
  assert.ok(t2.cases.some((c) => c.outcome === 'unfunded') && !t2.totals.overrunMicro, 'a budget limit stops the run at the budget');
});
