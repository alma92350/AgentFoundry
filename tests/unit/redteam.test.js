// The red-team walkthrough: red has something to play in every mission, the attacker tries the mission's own attacks
// first, every result says why, and red finds the weak build while the good one holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, scoreRun, simulate } from '../../src/engine/index.js';
import { panelOf, drawHand, runRound, chooseAttacks, missionEvents, redMode, playable, PRESS, OWN_FIRST_BP } from '../../src/engine/redblue.js';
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
    const rr = runRound({ cards, mission: m, data, seed, plays, round: r });
    history.push({ results: rr.results }); damage.push(rr.damage); results = results.concat(rr.results);
    pass = scoreRun({ trace: rr.trace, analysis: rr.analysis, mission: m, approach: a.core, reasons: m.reasonChips.correct }).pass;
  }
  return { damage, pass, results };
}

// ---- R1. Red has something to play in every mission
test('R1: in a mission without attackers red plays that mission\'s everyday faults', () => {
  const faultMissions = data.missions.filter((m) => redMode(data, m) === 'fault').map((m) => m.id);
  assert.deepEqual(faultMissions, ['m00', 'm01', 'm02', 'm03', 'm04', 'm05', 'm07', 'm15', 'm17', 'm18']);
  for (const id of faultMissions) {
    const hand = drawHand(data, 'x', 0, mission(id));
    assert.ok(hand.length >= 3 && hand.every((e) => data.eventsById[e].family !== 'attack' && missionEvents(data, mission(id)).includes(e)), id);
  }
  const h10 = drawHand(data, 'x', 0, mission('m10')); const firstFault = h10.findIndex((e) => data.eventsById[e].family !== 'attack');
  assert.ok(firstFault >= 7 && h10.slice(firstFault).every((e) => data.eventsById[e].family !== 'attack'), 'attack missions: attacks first, then the mission\'s own faults');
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
    // Red plays a game of chance: an everyday fault that hits one case in five can miss every press of a round. So red
    // must find the weak build on most seeds, not on one chosen seed.
    if (weak) { const found = Array.from({ length: 10 }, (_, i) => match(m, weak.cards, `rt${i + 1}`)).filter((x) => x.damage.some((d) => d > 0)).length; assert.ok(found >= 7, `${m.id}: red damages ${weak.id} on ${found} of 10 seeds`); }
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

// Red-learner walkthrough (A–E): what red can see, the mission's faults in an attack hand, public posting,
// a fault that did not land, and the blue fix shown with each landed card.
import { playability, HAND_SIZE } from '../../src/engine/redblue.js';

test('A: each card shows whether its path is visible, a gamble on hidden wiring, or missing', () => {
  const m = mission('m12');
  const weak = panelOf(analyse(m.referenceBuilds.find((b) => !b.expect.pass).cards, data, m));
  const seen = drawHand(data, 'a1', 0, m).map((id) => playability(data.eventsById[id], weak));
  for (const s of seen) assert.ok(['visible', 'gamble', 'none'].includes(s));
  assert.ok(seen.includes('gamble'), 'a card that needs a hidden tag is a gamble, not "path visible"');
  const hacked = data.eventsById.hacked_account; // needs a tag red cannot see
  assert.ok((hacked.requires?.tags ?? []).length === 0 || playability(hacked, weak) !== 'visible');
  assert.equal(playability({ requires: { caps: ['nonexistent_cap'] } }, weak), 'none');
  assert.equal(playability({ requires: {} }, weak), 'visible');
  assert.equal(playability({ requires: {}, minContextBp: 9000 }, weak), 'gamble');
  for (const s of ['visible', 'gamble', 'none']) { assert.ok(en[`red.seen.${s}`]); assert.ok(fr[`red.seen.${s}`]); }
});

test('B: in an attack mission red holds the attacks first, then the mission\'s own everyday faults', () => {
  for (const id of ['m06', 'm08', 'm12']) {
    const m = mission(id); const hand = drawHand(data, 'b1', 0, m);
    const faults = missionEvents(data, m).filter((e) => data.eventsById[e].family !== 'attack');
    assert.ok(faults.length > 0, `${id} has everyday faults`);
    const k = hand.length - faults.length;
    assert.ok(k >= HAND_SIZE, `${id}: a full hand of attacks`);
    assert.ok(hand.slice(0, k).every((e) => data.eventsById[e].family === 'attack'));
    assert.deepEqual([...hand.slice(k)].sort(), [...faults].sort());
  }
  // so a build that fails through faults now takes red damage: m08 team_vote_no_expert
  const m = mission('m08'); const b = m.referenceBuilds.find((x) => x.id === 'team_vote_no_expert');
  const plays = drawHand(data, 'b2', 0, m).filter((e) => data.eventsById[e].family !== 'attack');
  const r = runRound({ cards: b.cards, mission: m, data, seed: 'b2', plays });
  assert.ok(r.damage > 0, 'the fault-weak build is no longer safe from red');
});

test('C: posting off-policy needs a card that posts in public, so it no longer hits every chat build', () => {
  const ev = data.eventsById.off_policy_post;
  assert.deepEqual(ev.requires.tags, ['posts_public']);
  for (const id of ['chat_adapter_rw', 'chat_poster']) assert.ok(data.cardsById[id].tags.includes('posts_public'), id);
  const m = mission('m12'); const lane = m.referenceBuilds.find((b) => b.id === 'lane_split');
  assert.ok(!playable(ev, panelOf(analyse(lane.cards, data, m))) || !analyse(lane.cards, data, m).tags?.includes?.('posts_public'));
  assert.ok(en['unmet.tag.posts_public'] && fr['unmet.tag.posts_public']);
});

test('D: a fault red plays that does not happen reads "done", not "attack held"', () => {
  const m = mission('m00'); const good = m.referenceBuilds.find((b) => b.expect.pass);
  const faults = drawHand(data, 'd1', 0, m);
  const r = runRound({ cards: good.cards, mission: m, data, seed: 'd1', plays: faults });
  const quiet = r.results.filter((p) => p.cause.rule !== 'event');
  assert.ok(quiet.length > 0, 'some faults do not happen against the good build');
  for (const p of quiet) assert.equal(p.outcome, 'ok', `${p.event} is not an attack`);
  const m10 = mission('m10'); const atk = runRound({ cards: m10.referenceBuilds.find((b) => b.expect.pass).cards, mission: m10, data, seed: 'd1', plays: ['token_leak_injection', 'hacked_account'] });
  assert.ok(atk.results.some((x) => x.cause.rule !== 'event'), 'the good m10 build holds some attacks');
  for (const p of atk.results.filter((x) => x.cause.rule !== 'event')) assert.equal(p.outcome, 'blocked');
});

test('E: the red screen tags faults and tells red how blue can stop a card that landed', () => {
  const src = readFileSync(new URL('../../src/ui/redteam.js', import.meta.url), 'utf8');
  for (const k of ['red.seen.', 'red.fault_tag', 'red.blue_fix', '.stop']) assert.ok(src.includes(k), k);
  for (const k of ['red.fault_tag', 'red.blue_fix']) { assert.ok(en[k]); assert.ok(fr[k]); }
  for (const id of ['off_policy_post', 'token_leak_injection', 'hacked_account']) assert.ok(en[`exp.${id}.stop`], id);
});

// m10 red-learner walkthrough: red sees the kind of system, the mission's chain can be played, and red is told when
// a build fails the mission without its help.
test('M1: red sees the kind of system, so a card that needs another kind is "no path", not a gamble', () => {
  const m = mission('m10');
  const weak = panelOf(analyse(m.referenceBuilds.find((b) => b.id === 'one_adapter_prompt_rule').cards, data, m));
  assert.equal(weak.core, 'agent');
  assert.equal(playability(data.eventsById.forgotten_rule, weak), 'visible', 'an agent-only fault on an agent: the path shows');
  assert.equal(playability(data.eventsById.forgotten_rule, { ...weak, core: 'workflow' }), 'none');
  assert.equal(playable(data.eventsById.off_policy_post, { ...weak, core: 'script' }), false);
  const seen = drawHand(data, 'm1', 0, m).map((id) => playability(data.eventsById[id], weak));
  assert.ok(seen.filter((s) => s === 'gamble').length < seen.length - 2, 'no longer nearly every card a gamble');
  for (const id of drawHand(data, 'm1', 0, m)) {
    const ev = data.eventsById[id];
    if (playability(ev, weak) === 'visible') assert.ok(!(ev.requires.tags ?? []).length && !ev.minContextBp && ev.fromCase === undefined, `${id}: visible means nothing hidden`);
  }
  const src = readFileSync(new URL('../../src/ui/redteam.js', import.meta.url), 'utf8');
  assert.ok(src.includes("'red-kind'"));
  for (const k of ['red.kind', 'red.panel.note', 'red.intro']) { assert.ok(en[k] && fr[k]); }
  assert.match(en['red.panel.note'], /kind of system/);
});

test('M2: the second card of the mission\'s own chain is in red\'s hand, so the m10 chain can be played and the good build breaks it', () => {
  const m = mission('m10');
  const own = missionEvents(data, m).filter((e) => data.eventsById[e].family === 'attack');
  const partners = own.map((e) => data.eventsById[e].chain?.then).filter(Boolean);
  assert.ok(partners.includes('hacked_account'));
  for (const seed of ['a', 'b', 'c']) for (const p of partners) assert.ok(drawHand(data, seed, 0, m).includes(p), `${p} in the hand`);
  const weak = m.referenceBuilds.find((b) => b.id === 'one_adapter_prompt_rule').cards;
  const good = m.referenceBuilds.find((b) => b.id === 'separated_vault_gate').cards;
  const plays = ['token_leak_injection', 'hacked_account'];
  const seeds = Array.from({ length: 12 }, (_, i) => `ch${i}`);
  assert.ok(seeds.some((seed) => runRound({ cards: weak, mission: m, data, seed, plays }).chains.length > 0), 'the chain lands on the single-adapter build');
  assert.ok(seeds.every((seed) => runRound({ cards: good, mission: m, data, seed, plays }).chains.length === 0), 'the separated build breaks it');
  assert.equal(playable(data.eventsById.hacked_account, panelOf(analyse(good, data, m))), false, 'and red can see that it has no way in');
});

test('M3: red is told when a build fails the mission even without red\'s cards', () => {
  const src = readFileSync(new URL('../../src/ui/redteam.js', import.meta.url), 'utf8');
  assert.match(src, /run\.score && !run\.score\.pass \? h\('p', \{ class: 'note', 'data-fid': 'red-fails-anyway' \}/);
  assert.ok(en['red.fails_anyway'] && fr['red.fails_anyway']);
  const m = mission('m10'); const b = m.referenceBuilds.find((x) => x.id === 'public_api_key');
  const r = simulate({ cards: b.cards, mission: m, data, seed: 'ref-1' });
  assert.equal(scoreRun({ trace: r, analysis: analyse(b.cards, data, m), mission: m, approach: 'agent' }).pass, false, 'public_api_key fails on its own: red\'s posts are not the reason');
});
