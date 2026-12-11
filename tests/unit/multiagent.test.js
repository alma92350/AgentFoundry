import test from 'node:test';
import assert from 'node:assert/strict';
import { exploreSuccessBp, simulate } from '../../src/engine/simulate.js';
import { analyse } from '../../src/engine/index.js';
import { buildFlow, flowScript } from '../../src/engine/flow.js';
import { eventBp } from '../../src/engine/simulate.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const m = data.missionsById.m11;
const base = ['agent_loop', 'model_workhorse', 'system_prompt', 'chat_reader', 'repo_branch_rw', 'verifier', 'budget_limit'];
const ref = (id) => m.referenceBuilds.find((b) => b.id === id).cards;

test('explorers raise the chance of a find, with diminishing returns, and never below one agent', () => {
  for (const p of [2000, 5000, 8000]) {
    const one = exploreSuccessBp(p, 1); const three = exploreSuccessBp(p, 3); const five = exploreSuccessBp(p, 5);
    assert.equal(one, p);
    assert.ok(three > p && five >= three, `${p}: ${p} ${three} ${five}`);
    assert.ok(five - three <= three - p, 'the third explorer helps more than the fifth');
    assert.ok(five <= 10000);
  }
});

test('copies of one model help less than independent agents would', () => {
  const p = 5000; const independent = 10000 - Math.floor(((10000 - p) ** 3) / 10000 ** 2);
  assert.ok(exploreSuccessBp(p, 3) < independent);
});

test('a single agent is not exposed to fan-out attacks, a team is', () => {
  const single = analyse(base, data, m); const team = analyse([...base, 'explorers_3'], data, m);
  const ev = data.eventsById.poisoned_handoff;
  const tr = simulate({ cards: base, mission: m, data, seed: 'ma' });
  assert.ok(tr.cases.some((c) => c.cause?.rule === 'no_path' && c.cause.event === 'poisoned_handoff'));
  assert.ok(!single.tags.has('fanout') && team.tags.has('fanout'));
  assert.ok(eventBp(ev, team, 8000) > 0);
});

test('sandboxed workers and an independent reviewer lower the chance of a poisoned handoff', () => {
  const ev = data.eventsById.poisoned_handoff;
  const bare = eventBp(ev, analyse([...base, 'explorers_3'], data, m), 8000);
  const sand = eventBp(ev, analyse([...base, 'explorers_3', 'sandboxed_worker'], data, m), 8000);
  const both = eventBp(ev, analyse([...base, 'explorers_3', 'sandboxed_worker', 'reviewer_independent'], data, m), 8000);
  assert.ok(bare > sand && sand > both, `${bare} ${sand} ${both}`);
});

test('the right team beats one agent, the careless team does not, and a team costs more', () => {
  const run = (cards) => { const tr = simulate({ cards, mission: m, data, seed: 'ma2', caseCount: 50 }); return tr.totals; };
  const single = run(ref('single_agent_verified')); const good = run(ref('fanout_checked')); const careless = run(ref('fanout_unguarded'));
  assert.ok(good.successBp > single.successBp, `${good.successBp} vs ${single.successBp}`);
  assert.ok(careless.successBp < good.successBp);
  assert.ok(good.runMicro > single.runMicro, 'fan-out costs more');
});

test('a vote over copies of one model can agree on a wrong answer, a reviewer reduces that', () => {
  const ev = data.eventsById.consensus_wrong_together;
  const vote = eventBp(ev, analyse(ref('same_model_vote'), data, m), 8000);
  const reviewed = eventBp(ev, analyse([...ref('same_model_vote'), 'reviewer_independent'], data, m), 8000);
  assert.ok(vote > reviewed);
});

test('the flow shows the fan-out and the poisoned handoff', () => {
  const g = buildFlow(analyse(ref('fanout_unguarded'), data, m));
  assert.ok(g.subs.some((n) => n.id === 'explorers_3'));
  const tr = simulate({ cards: ref('fanout_unguarded'), mission: m, data, seed: 'ma3' });
  let sawFan = false; let sawHandoff = false;
  for (const c of tr.cases) for (const s of flowScript(g, c, data)) { if (s.say === 'fanout') { sawFan = true; assert.equal(s.n, 3); } if (s.say === 'handoff') sawHandoff = true; }
  assert.ok(sawFan && sawHandoff);
  const checked = buildFlow(analyse(ref('fanout_checked'), data, m));
  assert.ok(checked.guards.some((n) => n.id === 'reviewer_independent') && checked.guards.some((n) => n.id === 'fanout_cap'));
});

test('medium and hard add a score bonus to a passing build only, and never change the stars', async () => {
  const { scoreRun, LEVEL_BONUS } = await import('../../src/engine/score.js');
  const win = m.referenceBuilds.find((b) => b.id === 'fanout_checked'); const lose = m.referenceBuilds.find((b) => b.id === 'fanout_unguarded');
  const score = (b, level) => { const a = analyse(b.cards, data, m); return scoreRun({ trace: simulate({ cards: b.cards, mission: m, data, seed: 'lv' }), analysis: a, mission: m, approach: 'agent', reasons: m.reasonChips.correct, level }); };
  const easy = score(win, 'easy'); const med = score(win, 'medium'); const hard = score(win, 'hard');
  assert.ok(easy.pass && easy.bonus === 0);
  assert.equal(med.total, easy.total + LEVEL_BONUS.medium); assert.equal(hard.total, easy.total + LEVEL_BONUS.hard);
  assert.ok(LEVEL_BONUS.hard > LEVEL_BONUS.medium && LEVEL_BONUS.medium > 0);
  assert.equal(med.stars, easy.stars); assert.equal(hard.stars, easy.stars);
  const bad = score(lose, 'hard'); assert.ok(!bad.pass && bad.bonus === 0);
});
