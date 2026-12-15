// Workflow with agent steps (the hybrid shape, Dec 2026). A workflow core with agent cards was accepted but scored as a
// plain workflow, so it slipped past the team rules (m07: 87, as much as the single agent the mission teaches; it passed
// m11 and m15, which teach the team). It is now its own shape and approach, modelled in the engine, and taught by m18.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun, correctReasons } from '../../src/engine/index.js';
import { unmetRequirement, coreBpOf, coreFitOf, successOdds } from '../../src/engine/simulate.js';
import { panelOf, playable } from '../../src/engine/redblue.js';
import { buildFlow, flowScript } from '../../src/engine/flow.js';
import { mediumOffer, answerKey } from '../../src/data/offer.js';
import { bestBuild } from '../helpers/climb.mjs';
import { loadData } from '../helpers/load-data.mjs';
import { APPROACH_IDS } from '../../src/state/round.js';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const m18 = data.missionsById.m18;
const ref = (m, id) => m.referenceBuilds.find((b) => b.id === id).cards;
const hy = ref(m18, 'hybrid_steps');

test('shape: agent cards on a workflow make a hybrid, on an agent a team; agent steps need a model', () => {
  assert.equal(analyse(hy, data, m18).shape, 'hybrid');
  assert.equal(analyse(ref(m18, 'team_lead'), data, m18).shape, 'team');
  assert.equal(analyse(ref(m18, 'workflow_rigid'), data, m18).shape, 'workflow');
  const noModel = analyse(hy.filter((c) => c !== 'model_workhorse'), data, m18);
  assert.equal(noModel.ok, false); assert.ok(noModel.errors.some((e) => e.code === 'steps_no_model'), 'without a model the steps never erred');
  for (const l of ['en', 'fr']) assert.ok(JSON.parse(read(`data/strings/${l}.json`))['err.steps_no_model']);
});

test('engine: the backbone is a workflow (no runaway loop, no lead context, no forgotten rule), its agent steps can still fan out', () => {
  const a = analyse(hy, data, m18);
  for (const id of ['runaway_loop', 'context_overflow', 'forgotten_rule', 'guessed_status']) assert.ok(unmetRequirement(data.eventsById[id], a)?.startsWith('core:'), id);
  assert.equal(unmetRequirement(data.eventsById.runaway_fanout, a), null);
  const tc = data.eventsById.template_changed;
  assert.equal(coreBpOf(tc, a), 0, 'a surprise inside a step is met as an agent meets it');
  assert.equal(coreBpOf(tc, analyse(ref(m18, 'workflow_rigid'), data, m18)), tc.coreBp.workflow);
  assert.equal(coreFitOf(m18, a), m18.coreFit.hybrid);
  assert.equal(coreFitOf(data.missionsById.m11, analyse(['workflow_engine', 'model_workhorse', 'explorers_3', ...ref(data.missionsById.m11, 'fanout_checked').filter((c) => !['agent_loop', 'model_workhorse', 'explorers_3', 'explorers_5'].includes(c) && data.cardsById[c].family !== 'core')], data, data.missionsById.m11)), data.missionsById.m11.coreFit.workflow, 'no hybrid fit: the workflow\'s');
  assert.ok(successOdds(a, m18, data).baseSuccessBp > 0);
});

test('scoring: its own approach points and reasons; a mismatch either way; nothing where one agent is enough', () => {
  const run = (m, cards, ap) => { const a = analyse(cards, data, m); return scoreRun({ trace: simulate({ cards, mission: m, data, seed: 'hy' }), analysis: a, mission: m, approach: ap, reasons: correctReasons(m, ap) }); };
  const right = run(m18, hy, 'hybrid'); const wrong = run(m18, hy, 'workflow');
  assert.equal(right.detail.built, 'hybrid'); assert.equal(right.detail.mismatch, false); assert.equal(wrong.detail.mismatch, true);
  assert.ok(right.parts.approach > wrong.parts.approach);
  assert.ok(right.parts.approach >= m18.approachPts.hybrid - 1, 'm18 gives the hybrid its own points');
  assert.deepEqual(correctReasons(data.missionsById.m15, 'hybrid'), ['fixed_steps', 'parallel_parts', 'second_opinion', 'cheap_helpers', 'light_lead', 'judgement', 'high_damage']);
  const m07 = data.missionsById.m07; const h07 = bestBuild({ mission: m07, data, approach: 'hybrid' });
  const s07 = run(m07, h07.cards, 'hybrid'); assert.equal(s07.detail.teamNotNeeded, true); assert.equal(s07.parts.approach, 0);
});

test('the picker offers it only where it can be built, and its Medium kit is the workflow\'s plus the agent cards', () => {
  const ws = read('src/ui/workshop.js');
  assert.ok(ws.includes('const APPROACHES = APPROACH_IDS;'));
  assert.deepEqual(APPROACH_IDS, ['script', 'workflow', 'agent', 'team', 'hybrid']);
  assert.ok(ws.includes('approachesFor(mission, data).map('));
  // Regression (deploy of v1.21): the call site was not given data, so the workshop threw and never showed (caught only by
  // the browser smoke test). Every call passes it.
  const calls = ws.match(/approachCard\([^)]*\)/g);
  assert.ok(calls.length >= 2); for (const c of calls) assert.match(c, /, data\)$/, c);
  const kit = mediumOffer(data, 'hybrid', correctReasons(m18, 'hybrid'), m18.cards);
  assert.ok(kit.has('workflow_engine') && !kit.has('agent_loop'));
  for (const c of hy) assert.ok(kit.has(c), c);
  for (const l of ['en', 'fr']) assert.ok(JSON.parse(read(`data/strings/${l}.json`))['approach.hybrid']);
});

test('approachesFor: no hybrid before a mission offers a workflow engine and agent cards', async () => {
  const { approachesFor } = await import('../../src/ui/workshop.js');
  assert.ok(!approachesFor(data.missionsById.m00, data).includes('hybrid'));
  assert.ok(!approachesFor(data.missionsById.m14, data).includes('hybrid'));
  assert.deepEqual(approachesFor(m18, data), ['script', 'workflow', 'agent', 'team', 'hybrid']);
});

test('m18 teaches it: the hybrid scores best, a team passes for fewer points, one agent less, a plain workflow fails', () => {
  const b = Object.fromEntries(['workflow', 'agent', 'team', 'hybrid'].map((ap) => [ap, bestBuild({ mission: m18, data, approach: ap })]));
  assert.equal(b.hybrid.pass, b.hybrid.runs); assert.equal(b.team.pass, b.team.runs);
  assert.ok(b.hybrid.mean > b.team.mean + 3, `hybrid ${b.hybrid.mean}, team ${b.team.mean}`);
  assert.ok(b.team.mean > b.agent.mean, `team ${b.team.mean}, agent ${b.agent.mean}`);
  assert.equal(b.workflow.pass, 0);
  const k = answerKey(m18, data); assert.equal(k.approach, 'hybrid'); assert.equal(k.alsoTeam, true);
  assert.equal(m18.after, 'm17'); assert.equal(m18.level, 3);
});

test('red sees the shape: fan-out runaway is playable on a hybrid, a runaway loop is not; the flow draws it', () => {
  const a = analyse(hy, data, m18); const panel = panelOf(a);
  assert.equal(panel.shape, 'hybrid');
  assert.equal(playable(data.eventsById.runaway_fanout, panel), true);
  assert.equal(playable(data.eventsById.runaway_loop, panel), false);
  const g = buildFlow(a);
  const tr = simulate({ cards: hy, mission: m18, data, seed: 'flow' });
  assert.ok(flowScript(g, tr.cases[0], data).length > 0);
});

test('the PRD describes it', () => {
  const prd = read('docs/PRD.md');
  assert.ok(prd.includes('**Workflow with agent steps.**') && prd.includes('| 18. Assess the change requests |'));
});
