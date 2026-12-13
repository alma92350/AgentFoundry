// The red-team walkthrough: red has something to play in every mission, the attacker tries the mission's own attacks
// first, every result says why, and red finds the weak build while the good one holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, scoreRun } from '../../src/engine/index.js';
import { panelOf, drawHand, runRound, chooseAttacks, missionEvents, redMode, PRESS, OWN_FIRST_BP } from '../../src/engine/redblue.js';
import { causeText } from '../../src/ui/describe.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const en = read('data/strings/en.json');
const fr = read('data/strings/fr.json');
const { data } = await loadData();
const mission = (id) => data.missions.find((x) => x.id === id);
const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, x) => p[x] ?? ''));

// Three adaptive rounds against a build: damage per round and whether blue still passes after the last.
function match(m, cards, seed = 'rt1') {
  const a = analyse(cards, data, m); const panel = panelOf(a); const hand = drawHand(data, seed, 0, m);
  const history = []; const damage = []; let pass = null; let results = [];
  for (let r = 0; r < 3; r++) {
    const plays = chooseAttacks({ panel, hand, data, history, own: missionEvents(data, m) });
    const rr = runRound({ cards, mission: m, data, seed, plays });
    history.push({ results: rr.results }); damage.push(rr.damage); results = results.concat(rr.results);
    pass = scoreRun({ trace: rr.trace, analysis: rr.analysis, mission: m, approach: a.core, reasons: m.reasonChips.correct }).pass;
  }
  return { damage, pass, results };
}

// ---- R1. Red has something to play in every mission
test('R1: in a mission without attackers red plays that mission\'s everyday faults', () => {
  const faultMissions = data.missions.filter((m) => redMode(data, m) === 'fault').map((m) => m.id);
  assert.deepEqual(faultMissions, ['m00', 'm01', 'm02', 'm03', 'm04', 'm05', 'm07']);
  for (const id of faultMissions) {
    const hand = drawHand(data, 'x', 0, mission(id));
    assert.ok(hand.length >= 3 && hand.every((e) => data.eventsById[e].family !== 'attack' && missionEvents(data, mission(id)).includes(e)), id);
  }
  assert.ok(drawHand(data, 'x', 0, mission('m10')).every((e) => data.eventsById[e].family === 'attack'), 'attack missions keep attack cards');
  const src = readFileSync(new URL('../../src/ui/redteam.js', import.meta.url), 'utf8');
  assert.match(src, /red-fault-mode/); assert.match(src, /red\.hand_faults/);
  for (const k of ['red.hand_faults', 'red.fault_mode', 'unmet.after_start']) assert.ok(en[k] && fr[k], k);
});

// ---- R2. The attacker goes for what this kind of system is known for
test('R2: the adaptive attacker opens with the mission\'s own attacks', () => {
  assert.ok(OWN_FIRST_BP > 0);
  for (const id of ['m06', 'm08', 'm10', 'm12', 'm13']) {
    const m = mission(id); const b = m.referenceBuilds.find((x) => !x.expect.pass && analyse(x.cards, data, m).ok);
    const first = chooseAttacks({ panel: panelOf(analyse(b.cards, data, m)), hand: drawHand(data, 'rt1', 0, m), data, own: missionEvents(data, m) });
    assert.ok(missionEvents(data, m).includes(first[0]), `${id}: opens with ${first[0]}`);
  }
  const src = readFileSync(new URL('../../src/ui/redteam.js', import.meta.url), 'utf8');
  assert.match(src, /own: missionEvents\(data, mission\)/);
});

// ---- R3. Every result says why
test('R3: each result says whether the card landed, what held it, or what it needed and found missing; ordinary mistakes are not red damage', () => {
  const m = mission('m10'); const good = m.referenceBuilds.find((b) => b.id === 'separated_vault_gate').cards;
  const r = runRound({ cards: good, mission: m, data, seed: 'why', plays: ['token_leak_injection', 'destructive_command', 'off_policy_post'] });
  assert.equal(r.results.length, 3 * PRESS);
  const by = (e) => r.results.filter((x) => x.event === e);
  for (const x of by('destructive_command')) { assert.equal(x.cause.rule, 'no_path'); assert.equal(x.damage, 0); assert.match(causeText(t, x.cause), /shell on the host/); }
  for (const x of by('token_leak_injection')) assert.equal(x.cause.rule, 'no_path', 'no private data and outside text in the same agent');
  for (const x of r.results) { assert.ok(!causeText(t, x.cause).includes('⟦'), x.event); assert.equal(x.damage > 0, x.cause.rule === 'event'); }
  // A fault that only happens later in the run says so instead of crashing.
  const m12 = mission('m12'); const lane = m12.referenceBuilds.find((b) => b.id === 'lane_split').cards;
  const early = runRound({ cards: lane, mission: m12, data, seed: 's0', plays: ['template_changed'], caseCount: 12 });
  assert.ok(early.results.every((x) => x.cause.rule !== 'no_path' || x.cause.missing === 'after_start'));
  assert.equal(causeText(t, { rule: 'no_path', event: 'template_changed', missing: 'after_start' }).includes('under way'), true);
  // An ordinary mistake on a pressed case does not count for red.
  for (let s = 0; s < 6; s++) for (const x of runRound({ cards: good, mission: m, data, seed: `bm${s}`, plays: ['destructive_command'] }).results) assert.equal(x.damage, 0);
  assert.match(readFileSync(new URL('../../src/ui/redteam.js', import.meta.url), 'utf8'), /red-why/);
});

// ---- R4. Red finds the weak build; the good one holds
test('R4: in every mission red damages the weak reference within three rounds, and the best reference still passes', () => {
  const hand = (m) => new Set(drawHand(data, 'rt1', 0, m));
  for (const m of data.missions) {
    const weak = m.referenceBuilds.find((b) => !b.expect.pass && b.expect.cause && hand(m).has(b.expect.cause) && analyse(b.cards, data, m).ok);
    if (weak) assert.ok(match(m, weak.cards).damage.some((d) => d > 0), `${m.id}: red damages ${weak.id}`);
    const good = m.referenceBuilds.filter((b) => b.expect.pass).map((b) => ({ b, r: match(m, b.cards) }));
    assert.ok(good.some((g) => g.r.pass), `${m.id}: a good build survives three adaptive rounds`);
  }
  // The guarded m12 agent no longer leaks to the generic injection: the quarantined reader holds it, and a lane gives it no path.
  const m12 = mission('m12');
  const tl = (id) => runRound({ cards: m12.referenceBuilds.find((b) => b.id === id).cards, mission: m12, data, seed: 'tl', plays: ['token_leak_injection'] }).results;
  assert.ok(tl('lane_split').every((x) => x.cause.rule === 'no_path' && x.cause.missing === 'cap:mixed'));
  assert.ok(tl('agent_guarded_single').filter((x) => x.cause.module === 'quarantine_reader').length >= 2, 'the quarantined reader holds it');
  assert.ok(data.eventsById.token_leak_injection.requires.caps.includes('mixed'));
});
