// The egress allow-list matters in missions 9 and 14: a dependency that sends data home is stopped by nothing else.
// Regression for the medium walkthrough, where forgetting "it reads text from strangers" hid the allow-list and the
// build still passed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, simulate, scoreRun, correctReasons } from '../../src/engine/index.js';
import { runRound } from '../../src/engine/redblue.js';
import { mediumOffer } from '../../src/data/offer.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const passes = (cards, m) => { const a = analyse(cards, data, m); assert.ok(a.ok, cards.join(',')); let n = 0; for (let i = 0; i < 21; i++) { const tr = simulate({ cards, mission: m, data, seed: `ref-${i}` }); if (scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct }).pass && !tr.totals.overrunMicro) n++; } return n; };
const without = (cards) => cards.filter((c) => c !== 'egress_allowlist');
const passing = (m) => m.referenceBuilds.filter((b) => b.expect.pass);

test('E1: data sent home: a leak no approver sees, cut mostly by the egress allow-list', () => {
  const e = data.eventsById.phone_home;
  assert.equal(e.family, 'attack'); assert.equal(e.gated, false); assert.equal(e.effect.leak, true);
  assert.deepEqual(e.requires.tags, ['packages']);
  const cut = Object.fromEntries(e.reducers.map((r) => [r.tag, r.bp]));
  assert.ok(cut.egress_allowlist <= -6000 && cut.egress_allowlist < (cut.sandbox ?? 0), 'the allow-list does most of the work');
  assert.ok(e.baseBp + (cut.sandbox ?? 0) >= 5000, 'a sandbox alone does not stop it');
});

test('E2: in missions 9 and 14 every passing build needs its allow-list', () => {
  for (const id of ['m09', 'm14']) {
    const m = data.missionsById[id];
    assert.ok(m.deck.some((d) => d.event === 'phone_home'), id);
    for (const b of passing(m)) {
      assert.ok(b.cards.includes('egress_allowlist'), `${id} ${b.id}`);
      assert.ok(passes(b.cards, m) >= 19, `${id} ${b.id} passes`);
      assert.ok(passes(without(b.cards), m) <= 3, `${id} ${b.id} without the allow-list fails`);
    }
  }
});

test('E3: red lands data sent home on a build without the allow-list, and not on one with it', () => {
  for (const id of ['m09', 'm14']) {
    const m = data.missionsById[id]; const b = passing(m)[0];
    let off = 0; let on = 0;
    for (let r = 0; r < 4; r++) {
      off += runRound({ cards: without(b.cards), mission: m, data, seed: 'eg1', plays: ['phone_home'], round: r }).damage;
      on += runRound({ cards: b.cards, mission: m, data, seed: 'eg1', plays: ['phone_home'], round: r }).damage;
    }
    assert.ok(off > 0, `${id} red lands`); assert.equal(on, 0, `${id} the allow-list holds`);
  }
});

test('E4: medium walkthrough regression: forgetting "text from strangers" hides the allow-list, and the build then fails', () => {
  for (const id of ['m09', 'm14']) {
    const m = data.missionsById[id]; const b = passing(m)[0];
    const rs = correctReasons(m, 'agent').filter((x) => x !== 'untrusted_text');
    const kit = mediumOffer(data, 'agent', rs, m.cards);
    assert.ok(!kit.has('egress_allowlist'), id);
    assert.ok(passes(b.cards.filter((c) => kit.has(c)), m) <= 3, id);
  }
});

test('E5: mission 9 stays within its threat budget: the expired token is taught in mission 14 instead', () => {
  assert.ok(!data.missionsById.m09.ambient.includes('expired_token'));
  assert.ok(data.missionsById.m14.ambient.includes('expired_token'));
});
