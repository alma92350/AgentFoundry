// The six planned extensions to the m12 use case (docs/ROADMAP_M12.md), one group of tests each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate } from '../../src/engine/index.js';
import { eventBp } from '../../src/engine/simulate.js';
import { caseNumbers } from '../../src/engine/flownums.js';
import { SITE } from '../../src/engine/flow.js';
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
    assert.equal(hand.length, Math.max(HAND_SIZE, attacks.length)); assert.equal(new Set(hand).size, hand.length);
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
