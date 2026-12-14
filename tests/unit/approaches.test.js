// Walkthrough of every way to approach a mission (Dec 2026). For each mission and approach, the best build a Medium
// player can make (tests/helpers/climb.mjs). Regressions: where a mission says one agent is enough, a cheap team
// outscored the single agent (m07 95 against 90, m08 98 against 94); m17's answer key said "agent" though a team scored
// 93 against 86; a lead with only a reviewer, chosen as a team, was not counted as one; a mismatch was never explained.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun, correctReasons } from '../../src/engine/index.js';
import { teamed, TEAM_TAGS } from '../../src/engine/score.js';
import { answerKey } from '../../src/data/offer.js';
import { bestBuild } from '../helpers/climb.mjs';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const best = new Map();
const of = (m, ap) => { const k = `${m.id}/${ap}`; if (!best.has(k)) best.set(k, bestBuild({ mission: m, data, approach: ap })); return best.get(k); };
const oneAgent = data.missions.filter((m) => m.reasonChips.correct.includes('one_agent_enough') && m.cards.some((c) => data.cardsById[c].family === 'multiagent'));

test('where one agent is enough, the best single agent beats the best team', () => {
  assert.deepEqual(oneAgent.map((m) => m.id), ['m07', 'm08', 'm09', 'm10']);
  for (const m of oneAgent) {
    const a = of(m, 'agent'); const tm = of(m, 'team');
    assert.equal(a.pass, a.runs, `${m.id}: a reliable single agent exists`);
    assert.ok(tm.pass === tm.runs, `${m.id}: a team still passes (it is not a wrong build, only the wrong shape)`);
    assert.ok(a.mean > tm.mean, `${m.id}: agent ${a.mean} against team ${tm.mean}`);
    const hy = of(m, 'hybrid'); // a workflow with agent steps is more agents too
    assert.ok(a.mean >= hy.mean, `${m.id}: agent ${a.mean} against a workflow with agent steps ${hy.mean}`);
  }
});

test('a team in such a mission passes but earns no approach points, and is told why', () => {
  const m = data.missionsById.m07; const b = m.referenceBuilds.find((x) => x.id === 'team_small_checked'); const a = analyse(b.cards, data, m);
  for (const ap of ['team', 'agent']) {
    const sc = scoreRun({ trace: simulate({ cards: b.cards, mission: m, data, seed: 'one' }), analysis: a, mission: m, approach: ap, reasons: correctReasons(m, ap) });
    assert.ok(sc.pass); assert.equal(sc.parts.approach, 0, ap); assert.equal(sc.detail.teamNotNeeded, true);
  }
  const single = m.referenceBuilds.find((x) => x.id === 'agent_curated_verified'); const sa = analyse(single.cards, data, m);
  assert.equal(scoreRun({ trace: simulate({ cards: single.cards, mission: m, data, seed: 'one' }), analysis: sa, mission: m, approach: 'agent', reasons: m.reasonChips.correct }).detail.teamNotNeeded, false);
  const d = read('src/ui/debrief.js');
  assert.ok(d.includes("'data-fid': 'team-not-needed'") && d.includes("'data-fid': 'approach-mismatch'"));
});

test('a team is a lead with any second agent: a reviewer alone counts', () => {
  const m = data.missionsById.m07;
  const lead = ['agent_loop', 'model_workhorse', 'curated_corpus', 'report_writer', 'shared_notes', 'source_manifest', 'verifier', 'budget_limit'];
  assert.equal(teamed(analyse(lead, data, m)), false);
  assert.equal(teamed(analyse([...lead, 'reviewer_independent'], data, m)), true);
  for (const c of data.cards.filter((x) => x.family === 'multiagent' && x.id !== 'fanout_cap')) assert.ok(c.tags.some((tg) => TEAM_TAGS.includes(tg)), c.id);
});

test('choosing one shape and building another is named in the debrief', () => {
  const m = data.missionsById.m12; const b = m.referenceBuilds.find((x) => x.id === 'agent_guarded_single'); const a = analyse(b.cards, data, m);
  const sc = scoreRun({ trace: simulate({ cards: b.cards, mission: m, data, seed: 'mm' }), analysis: a, mission: m, approach: 'team', reasons: correctReasons(m, 'team') });
  assert.equal(sc.detail.mismatch, true); assert.equal(sc.detail.built, 'agent');
  const ok = scoreRun({ trace: simulate({ cards: b.cards, mission: m, data, seed: 'mm' }), analysis: a, mission: m, approach: 'agent', reasons: m.reasonChips.correct });
  assert.equal(ok.detail.mismatch, false);
  for (const l of ['en', 'fr']) { const S = JSON.parse(read(`data/strings/${l}.json`)); assert.match(S['debrief.approach_mismatch'], /\{chosen\}.*\{built\}/); assert.ok(S['debrief.team_not_needed']); }
});

test('m17: a team clearly beats the single agent, so the answer key says team, and that one agent also passes', () => {
  const m = data.missionsById.m17;
  assert.ok(of(m, 'team').mean > of(m, 'agent').mean + 5);
  const k = answerKey(m, data);
  assert.equal(k.approach, 'team'); assert.equal(k.alsoAgent, true); assert.deepEqual(k.agentReasons, m.reasonChips.correct);
});

test('the answer key is the approach that scores best (within 3 points), for every mission with team cards', () => {
  for (const m of data.missions.filter((x) => x.cards.some((c) => data.cardsById[c].family === 'multiagent'))) {
    const k = answerKey(m, data); const mine = of(m, k.approach);
    assert.ok(mine && mine.pass === mine.runs, `${m.id}: the key's approach ${k.approach} has a reliable build`);
    for (const ap of ['workflow', 'agent', 'team', 'hybrid'].filter((x) => x !== k.approach)) {
      const o = of(m, ap); if (!o || o.pass < o.runs) continue;
      assert.ok(mine.mean + 3 >= o.mean, `${m.id}: the key says ${k.approach} (${mine.mean}), but ${ap} scores ${o.mean}`);
    }
    assert.equal(k.teamNoPoints, k.alsoTeam && m.reasonChips.correct.includes('one_agent_enough'), m.id);
  }
});

test('the instructor\'s key says when a team earns no points, in both languages', () => {
  const k = answerKey(data.missionsById.m07, data); assert.equal(k.teamNoPoints, true);
  assert.ok(read('src/ui/workshop.js').includes("key.teamNoPoints ? 'brief.key_team_nopts'"));
  for (const l of ['en', 'fr']) { const S = JSON.parse(read(`data/strings/${l}.json`)); assert.ok(S['brief.key_team_nopts']); assert.match(S['brief.key_agent'], /\{reasons\}/); }
});

test('the mismatch is checked both ways: one agent chosen and a team built halves the approach points too', async () => {
  const { builtShape } = await import('../../src/engine/score.js');
  const m = data.missionsById.m11; const b = m.referenceBuilds.find((x) => x.id === 'fanout_checked'); const a = analyse(b.cards, data, m);
  assert.equal(builtShape(a), 'team');
  const run = (ap) => scoreRun({ trace: simulate({ cards: b.cards, mission: m, data, seed: 'both' }), analysis: a, mission: m, approach: ap, reasons: correctReasons(m, ap) });
  const asTeam = run('team'); const asAgent = run('agent');
  assert.equal(asTeam.detail.mismatch, false); assert.equal(asAgent.detail.mismatch, true);
  assert.ok(asAgent.parts.approach < asTeam.parts.approach, 'm11 needs a team: calling it one agent is the wrong answer');
  assert.equal(asAgent.detail.built, 'team');
});
