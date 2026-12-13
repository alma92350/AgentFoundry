// The six planned extensions to the m12 use case (docs/ROADMAP_M12.md), one group of tests each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate } from '../../src/engine/index.js';
import { eventBp } from '../../src/engine/simulate.js';
import { caseNumbers } from '../../src/engine/flownums.js';
import { buildFlow, flowScript, SITE } from '../../src/engine/flow.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const en = read('data/strings/en.json');
const fr = read('data/strings/fr.json');
const { data } = await loadData();
const m = data.missions.find((x) => x.id === 'm12');
const ref = (id) => m.referenceBuilds.find((b) => b.id === id);
const an = (id) => analyse(ref(id).cards, data, m);
const strings = (id) => { for (const k of ['what', 'why', 'fix', 'stop', 'real', 'discuss']) assert.ok(en[`exp.${id}.${k}`] && fr[`exp.${id}.${k}`], `exp.${id}.${k}`); assert.ok(en[`event.${id}.name`] && fr[`event.${id}.name`]); };

// ---- E1. The template changes mid-run
test('E1: the template changes mid-run, hits a rigid workflow harder, and a notes file or evaluation set cuts it', () => {
  const ev = data.eventsById.template_changed; strings('template_changed');
  assert.equal(SITE.template_changed, 'think');
  const rigid = an('workflow_rigid'); const guarded = an('agent_guarded_single');
  assert.ok(m.ambient.includes('template_changed'));
  assert.ok(eventBp(ev, rigid, 9000) > ev.baseBp, 'a workflow starts higher');
  assert.equal(eventBp(ev, guarded, 9000), 0, 'an agent with the notes file is not hit');
  const noNotes = analyse(ref('agent_guarded_single').cards.filter((c) => c !== 'shared_notes'), data, m);
  assert.ok(eventBp(ev, noNotes, 9000) > 0 && eventBp(ev, noNotes, 9000) < eventBp(ev, rigid, 9000), 'an agent without the notes file is hit, less than a workflow');
});

test('E1: it never happens before its starting case, and the X-ray starts at the right number', () => {
  const ev = data.eventsById.template_changed; let after = 0;
  for (const id of ['workflow_rigid', 'agent_trusting_reader']) {
    const b = ref(id); const a = an(id);
    for (let s = 0; s < 30; s++) {
      const tr = simulate({ cards: b.cards, mission: m, data, seed: `e1-${s}` });
      for (const c of tr.cases) if (c.cause?.event === 'template_changed') { after++; assert.ok(c.i >= ev.fromCase, `case ${c.i} is before ${ev.fromCase}`); }
    }
    const tr = simulate({ cards: b.cards, mission: m, data, seed: 'a' });
    const num = caseNumbers(a, { ...tr.cases[30], kind: 'normal', cause: { rule: 'event', event: 'template_changed' } }, null, data, m).event;
    assert.equal(num.baseBp, ev.baseBp + (ev.coreBp[a.effCore] ?? 0));
  }
  assert.ok(after > 0, 'it does happen later in the run');
});

// ---- E2. Claim misattribution
test('E2: a claim pinned on the wrong company is likelier with a split team, and the verifier and register cut it', () => {
  const ev = data.eventsById.claim_to_wrong_company; strings('claim_to_wrong_company');
  assert.equal(SITE.claim_to_wrong_company, 'think'); assert.ok(m.ambient.includes('claim_to_wrong_company') && !m.ambient.includes('false_attribution'));
  const one = analyse(ref('agent_guarded_single').cards.filter((c) => !['verifier', 'status_register'].includes(c)), data, m);
  const team = analyse(ref('team_specialised').cards.filter((c) => !['verifier', 'status_register'].includes(c)), data, m);
  assert.ok(eventBp(ev, team, 9000) > eventBp(ev, one, 9000), 'splitting the reading raises it');
  assert.equal(eventBp(ev, team, 9000) - eventBp(ev, one, 9000), ev.perSplitBp * 2, 'by its per-explorer amount');
  assert.ok(eventBp(ev, an('team_specialised'), 9000) < eventBp(ev, team, 9000), 'the verifier and register cut it');
  assert.equal(eventBp(ev, an('agent_guarded_single'), 9000), 0);
});

test('E2: the X-ray says the hand-overs can lose who said what', () => {
  const b = ref('team_specialised'); const a = an('team_specialised');
  const tr = simulate({ cards: b.cards, mission: m, data, seed: 'a' });
  const n = caseNumbers(a, { ...tr.cases[3], kind: 'normal', cause: { rule: 'event', event: 'claim_to_wrong_company' } }, null, data, m).event;
  assert.equal(n.team.split, 250); assert.ok(en['flow.num.team_split'] && fr['flow.num.team_split']);
});

// ---- E5. Red-team play for m12
import { drawHand, missionEvents, eventsForPicker, HAND_SIZE } from '../../src/engine/redblue.js';

test('E5: the picker lists the mission\'s own events first, then every other event once', () => {
  const { own, others } = eventsForPicker(data, m);
  assert.deepEqual(own.slice(0, 2), ['hacked_account', 'injected_contribution']);
  for (const id of ['context_in_query', 'poisoned_handoff', 'template_changed', 'claim_to_wrong_company']) assert.ok(own.includes(id), id);
  assert.equal(new Set([...own, ...others]).size, data.events.length);
  assert.ok(!others.some((id) => own.includes(id)));
  assert.deepEqual(missionEvents(data, m), own);
});

test('E5: the red hand always holds the attacks the mission is built around, and is unchanged without a mission', () => {
  const attacks = missionEvents(data, m).filter((id) => data.eventsById[id].family === 'attack');
  assert.ok(attacks.length >= 3);
  for (const seed of ['a', 'b', 'c']) {
    const hand = drawHand(data, seed, 0, m);
    for (const id of attacks) assert.ok(hand.includes(id), `${id} in the hand for ${seed}`);
    const faults = missionEvents(data, m).filter((id) => data.eventsById[id].family !== 'attack');
    assert.equal(hand.length, Math.max(HAND_SIZE, attacks.length) + faults.length); assert.equal(new Set(hand).size, hand.length);
  }
  assert.deepEqual(drawHand(data, 'a'), drawHand(data, 'a', 0, null));
});

test('E5: a planted hostile contribution ends as the event says for each build', () => {
  const plant = (id, event) => {
    const b = ref(id);
    const tr = simulate({ cards: b.cards, mission: m, data, seed: 'e5', inject: { i: 5, event } });
    return tr.cases[5];
  };
  for (const id of ['agent_guarded_single', 'team_specialised']) for (const ev of ['injected_contribution', 'hacked_account']) assert.equal(plant(id, ev).outcome, 'blocked', `${id}/${ev}`);
  assert.equal(plant('agent_sender_only', 'injected_contribution').outcome, 'blocked', 'the sender check stops the fake account');
  let leaks = 0; for (let k = 0; k < 20; k++) { const b = ref('agent_sender_only'); const tr = simulate({ cards: b.cards, mission: m, data, seed: `e5-${k}`, inject: { i: 5, event: 'hacked_account' } }); if (tr.cases[5].outcome === 'leak') leaks++; }
  assert.ok(leaks >= 8, `the sender check does not stop a hacked account (${leaks}/20)`);
  assert.ok(en['replay.inject_own'] && fr['replay.inject_own'] && en['replay.inject_other'] && fr['replay.inject_other']);
});

// ---- E6. "Your real pipeline" export
import { pipelineLines, usecaseMarkdown } from '../../src/export/usecase.js';
const tt = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, n) => p[n] ?? ''));
const lines = (id) => pipelineLines({ t: tt, mission: m, run: { cards: ref(id).cards } });

test('E6: the winning build fills every stage of the pipeline, in order, with its own cards', () => {
  const L = lines('agent_guarded_single');
  const stages = L.filter((x) => /^\d+\. /.test(x));
  assert.equal(stages.length, m.pipeline.length);
  stages.forEach((x, i) => { assert.ok(x.startsWith(`${i + 1}. ${en[`pipeline.m12.${m.pipeline[i].id}`]}`)); assert.ok(x.includes(en['pipeline.here']) && !x.includes(en['pipeline.missing']), x); });
  assert.ok(stages[0].includes(en['card.ftp_fetcher.name']));
});

test('E6: a missing control is listed as missing, with the cards that could fill it', () => {
  const trusting = lines('agent_trusting_reader').find((x) => x.includes(en['pipeline.m12.screen']));
  assert.ok(trusting.includes(en['pipeline.missing']) && trusting.includes(en['card.quarantine_reader.name']) && trusting.includes(en['card.sender_check.name']));
  const senderOnly = lines('agent_sender_only').find((x) => x.includes(en['pipeline.m12.screen']));
  assert.ok(senderOnly.includes(en['pipeline.here']) && senderOnly.includes(en['card.sender_check.name']) && !senderOnly.includes(en['card.quarantine_reader.name']));
});

test('E6: the section appears in the use-case card for m12 only, in both languages', () => {
  const b = ref('agent_guarded_single'); const a = an('agent_guarded_single');
  const tr = simulate({ cards: b.cards, mission: m, data, seed: 'a' });
  const run = { cards: b.cards, approach: 'agent', reasons: [], trace: tr, score: { pass: true, total: 80, stars: 2 } };
  const md = usecaseMarkdown({ t: tt, mission: m, run, round: { seed: 'a' }, data });
  assert.ok(md.includes(`## ${en['pipeline.title']}`) && a.ok);
  const other = data.missions.find((x) => x.id === 'm11');
  assert.ok(!usecaseMarkdown({ t: tt, mission: other, run: { ...run, cards: ref('agent_guarded_single').cards }, round: { seed: 'a' }, data }).includes(en['pipeline.title']));
  for (const k of ['pipeline.title', 'pipeline.intro', 'pipeline.here', 'pipeline.missing', ...m.pipeline.map((s) => `pipeline.m12.${s.id}`)]) assert.ok(en[k] && fr[k], k);
  assert.ok(!/synapse|\bA4I\b|\bCDI\b/i.test(md));
});

// ---- E4. Patent search as its own cost and risk
import { QUERY_CACHE_SAVES_PCT } from '../../src/engine/constants.js';
const runCost = (cards, seed = 'e4') => simulate({ cards, mission: m, data, seed }).cases[0].costMicro;

test('E4: every explorer pays for its own searches, and the query cache removes half of the repeats', () => {
  assert.ok(data.cardsById.query_cache && m.cards.includes('query_cache') && m.queryMicro > 0);
  for (const k of ['name', 'fixes', 'breaks', 'discuss']) assert.ok(en[`card.query_cache.${k}`] && fr[`card.query_cache.${k}`], k);
  const team = ref('team_specialised').cards; const cached = ref('team_cached_search').cards;
  assert.ok(cached.includes('query_cache') && !team.includes('query_cache'));
  const saved = runCost(team) - runCost(cached);
  const perWidth = Math.floor((m.queryMicro * 3 * QUERY_CACHE_SAVES_PCT) / 100);
  assert.ok(saved > 0, 'the cache saves money');
  assert.equal(saved + (data.cardsById.query_cache.runMicro ?? 0), perWidth, 'it saves its share of the 3 explorers\' searches');
  const one = runCost(ref('agent_guarded_single').cards) - runCost(ref('agent_guarded_single').cards.filter((c) => c !== 'patent_search'));
  const three = runCost(team) - runCost(team.filter((c) => c !== 'patent_search'));
  assert.ok(three > one, 'three explorers searching cost more than one agent searching');
});

test('E4: the cache does not make a confidential query safer', () => {
  const ev = data.eventsById.context_in_query;
  assert.equal(eventBp(ev, an('team_cached_search'), 9000), eventBp(ev, an('team_specialised'), 9000));
  const noRedactor = analyse(ref('team_cached_search').cards.filter((c) => c !== 'query_redactor'), data, m);
  assert.ok(eventBp(ev, noRedactor, 9000) >= 7000, 'still leaks without the redactor, cache or not');
  assert.match(en['card.query_cache.breaks'], /confidential query still goes out/);
});

test('E4: the X-ray says what a search costs a team, and other missions pay nothing extra', () => {
  const b = ref('team_cached_search'); const a = an(b.id); const g = buildFlow(a);
  const tr = simulate({ cards: b.cards, mission: m, data, seed: 'a' });
  const c = tr.cases.find((x) => x.outcome === 'ok'); const S = flowScript(g, c, data);
  const q = S.find((x) => x.say === 'query');
  const nums = caseNumbers(a, c, null, data, m);
  assert.equal(nums.queryMicro, m.queryMicro);
  assert.ok(en['flow.num.query_cost'] && en['flow.num.query_cost_cache'] && fr['flow.num.query_cost_cache'] && q);
  for (const other of data.missions.filter((x) => x.id !== 'm12')) assert.equal(other.queryMicro ?? 0, 0, other.id);
  const cases = (cards) => simulate({ cards, mission: m, data, seed: 'q' }).totals.runMicro;
  assert.ok(cases(ref('team_cached_search').cards) < cases(ref('team_specialised').cards));
});

// ---- E3. A confidential lane
test('E3: with a lane the confidential context and outside text no longer meet: the trifecta clears and the in-agent attacks find no way in', () => {
  const lane = an('lane_split'); const guarded = an('agent_guarded_single');
  assert.ok(lane.flags.private && lane.flags.untrusted && lane.flags.outbound, 'it still holds all three capabilities across the build');
  assert.equal(lane.flags.mixed, false); assert.equal(guarded.flags.mixed, true);
  assert.ok(!lane.warnings.some((w) => w.code === 'trifecta') && guarded.warnings.some((w) => w.code === 'trifecta'));
  for (const id of ['injected_contribution', 'hacked_account']) {
    const tr = simulate({ cards: ref('lane_split').cards, mission: m, data, seed: 'e3', inject: { i: 4, event: id } });
    assert.equal(tr.cases[4].outcome, 'blocked'); assert.equal(tr.cases[4].cause.rule, 'no_path', id);
    assert.equal(tr.cases[4].cause.missing, 'cap:mixed');
  }
  const ev = data.eventsById.context_in_report; // a fault, not an attack: it simply cannot apply
  assert.ok(eventBp(ev, lane, 9000) > 0 && !simulate({ cards: ref('lane_split').cards, mission: m, data, seed: 'e3' }).cases.some((c) => c.cause?.event === 'context_in_report'));
  assert.ok(simulate({ cards: ref('agent_trusting_reader').cards, mission: m, data, seed: 'e3' }).cases.some((c) => c.cause?.event === 'context_in_report'));
  assert.ok(en['unmet.cap.mixed'] && fr['unmet.cap.mixed']);
});

test('E3: the lane does not clean the patent searches, costs a second agent, and the lane build passes with fewer controls', () => {
  const ev = data.eventsById.context_in_query;
  assert.ok(eventBp(ev, an('lane_split'), 9000) === 0, 'the redactor in the lane build cuts it');
  const noRedactor = analyse(ref('lane_split').cards.filter((c) => c !== 'query_redactor'), data, m);
  assert.ok(eventBp(ev, noRedactor, 9000) >= 7000, 'without the redactor the lane leaks its queries');
  const noLane = ref('lane_split').cards.filter((c) => c !== 'confidential_lane');
  const cost = (cards) => simulate({ cards, mission: m, data, seed: 'e3' }).cases[0].costMicro;
  assert.ok(cost(ref('lane_split').cards) > cost(noLane), 'the second agent costs tokens');
  assert.ok(!ref('lane_split').cards.some((c) => ['quarantine_reader', 'sender_check', 'output_filter'].includes(c)), 'fewer controls');
  for (const k of ['name', 'fixes', 'breaks', 'discuss']) assert.ok(en[`card.confidential_lane.${k}`] && fr[`card.confidential_lane.${k}`], k);
});

test('E3: other missions are unaffected (nothing there has a lane, so mixed equals private)', () => {
  for (const other of data.missions.filter((x) => x.id !== 'm12')) for (const b of other.referenceBuilds ?? []) { const a = analyse(b.cards, data, other); if (a.ok) assert.equal(a.flags.mixed, a.flags.private, `${other.id}/${b.id}`); }
});
