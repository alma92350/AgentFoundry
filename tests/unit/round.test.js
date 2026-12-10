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
test('two deploys per round on the same seed; instructor can override', () => {
  let r = setApproach(newRound(m03, 'same'), 'workflow');
  for (const c of ['workflow_engine', 'model_workhorse', 'transcript_reader', 'minutes_writer']) r = toggleCard(r, c);
  r = deploy(r, m03, data); r = deploy(r, m03, data);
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
