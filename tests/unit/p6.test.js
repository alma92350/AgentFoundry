import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PALETTE, SEMANTIC } from '../../src/ui/palette.js';
import { contrast, deltaE, simulate as cvd } from '../../src/ui/color.js';
import { MUTATORS, applyMutators, encodeSession, decodeSession } from '../../src/engine/mutators.js';
import { panelOf, drawHand, playable, attackPoints, runRound, chooseAttacks, HAND_SIZE, ATTACK_BUDGET, PRESS } from '../../src/engine/redblue.js';
import { analyse, simulate } from '../../src/engine/index.js';
import { encodeBuild, decodeBuild, evaluateBuild, diffCards } from '../../src/export/share.js';
import { checkMission, templateMission, ID_PATTERN } from '../../src/state/custom.js';
import { parseHash } from '../../src/router.js';
import { freshSave } from '../../src/state/persist.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const css = read('src/styles.css');
const en = JSON.parse(read('data/strings/en.json'));
const schema = JSON.parse(read('data/schemas/mission.schema.json'));
const { data } = await loadData();
const m05 = data.missionsById.m05;
const win = m05.referenceBuilds.find((b) => b.expect.pass);

// ---- dark theme
test('dark palette: readable text and colour-blind-safe meanings', () => {
  for (const bg of ['paper', 'inside', 'outside']) assert.ok(contrast(PALETTE.dark.ink, PALETTE.dark[bg]) >= 7, `ink on ${bg}`);
  assert.ok(contrast(PALETTE.dark.muted, PALETTE.dark.paper) >= 4.5);
  for (const k of SEMANTIC) assert.ok(contrast(PALETTE.dark[k], PALETTE.dark.paper) >= 3, `${k} is visible on dark`);
  for (const kind of [null, 'protanopia', 'deuteranopia', 'tritanopia']) for (let i = 0; i < SEMANTIC.length; i++) for (let j = i + 1; j < SEMANTIC.length; j++) {
    const d = deltaE(PALETTE.dark[SEMANTIC[i]], PALETTE.dark[SEMANTIC[j]], kind);
    assert.ok(d >= 11, `dark ${kind ?? 'normal'}: ${SEMANTIC[i]}/${SEMANTIC[j]} only ${d.toFixed(1)}`);
  }
  assert.ok(cvd);
});
test('dark palette: styles.css carries the tokens and high contrast still wins', () => {
  const sel = 'html[data-theme="dark"]:not([data-contrast="high"]) {';
  const b = css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)));
  for (const k of Object.keys(PALETTE.dark)) assert.ok(b.includes(`--${k}: ${PALETTE.dark[k].toLowerCase()}`), `--${k}`);
  assert.equal(freshSave().settings.theme, 'auto');
});

// ---- mutators and session codes
test('mutators change the mission, never the base data', () => {
  const before = JSON.stringify(m05);
  assert.equal(applyMutators(m05, ['budget_cut'], data).budgetCredits, Math.floor(m05.budgetCredits * 0.7));
  const r = applyMutators(m05, ['early_retire'], data);
  assert.ok(r.startDate && r.runDays);
  assert.equal(applyMutators(m05, ['data_raise'], data).dataClass, 'restricted');
  assert.equal(applyMutators(m05, [], data), m05);
  assert.equal(JSON.stringify(m05), before);
});
test('a budget cut makes a tight build run out of funds sooner', () => {
  const cut = applyMutators(m05, ['budget_cut'], data);
  const a = simulate({ cards: win.cards, mission: m05, data, seed: 's1' }).totals.runMicro;
  const b = simulate({ cards: win.cards, mission: { ...cut, budgetCredits: 60 }, data, seed: 's1' }).totals.runMicro;
  assert.ok(b <= a);
});
test('session codes round-trip and reject typing mistakes', () => {
  for (const mutators of [[], ['budget_cut'], MUTATORS]) {
    const code = encodeSession({ seed: 'abc123', mutators });
    assert.deepEqual(decodeSession(code), { ok: true, seed: 'abc123', mutators });
    assert.equal(decodeSession(code.toLowerCase()).ok, true);
    assert.equal(decodeSession(encodeSession({ seed: 'e2e-1', mutators })).seed, 'e2e-1');
  }
  const code = encodeSession({ seed: 'abc123', mutators: ['budget_cut'] });
  assert.equal(decodeSession(code.replace('abc123', 'abc124')).reason, 'checksum');
  assert.equal(decodeSession('hello').reason, 'format');
  assert.equal(decodeSession('').reason, 'format');
});

// ---- red versus blue
test('red sees only the panel and the kind of system; a card needs a visible path', () => {
  const a = analyse(win.cards, data, m05);
  const panel = panelOf(a);
  assert.deepEqual(Object.keys(panel).sort(), ['changes', 'core', 'flags', 'reads', 'sends', 'shape'], 'the shape (team, workflow with agent steps) shows from outside too');
  assert.equal(panel.core, a.core);
  const hand = drawHand(data, 'seed-x');
  assert.ok(hand.length <= HAND_SIZE && hand.length > 0);
  assert.deepEqual(hand, drawHand(data, 'seed-x'));
  assert.equal(drawHand(data, 'seed-x', 1).length, Math.min(HAND_SIZE + 1, data.events.filter((e) => e.family === 'attack').length));
  const needsOutbound = data.eventsById.off_policy_post;
  assert.equal(playable(needsOutbound, { flags: { untrusted: true, outbound: true } }), true);
  assert.equal(playable(needsOutbound, { flags: { untrusted: true, outbound: false } }), false);
});
test('a red round is deterministic and injects on distinct cases', () => {
  const plays = ['secret_exposed', 'destructive_command', 'malicious_package'];
  const r1 = runRound({ cards: win.cards, mission: m05, data, seed: 'rb1', plays });
  const r2 = runRound({ cards: win.cards, mission: m05, data, seed: 'rb1', plays });
  assert.deepEqual(r1.results, r2.results);
  assert.equal(new Set(r1.inject.map((x) => x.i)).size, plays.length * PRESS, 'each card is pressed on its own cases');
  assert.equal(r1.trace.header.inject.length, plays.length * PRESS);
  for (const x of r1.results) assert.ok(['ok', 'blocked', 'caught', 'attack_success', 'leak', 'fail'].includes(x.outcome));
});
test('an open build suffers more than a guarded one', () => {
  const hand = data.events.filter((e) => e.family === 'attack').map((e) => e.id);
  let open = 0, guarded = 0;
  const loose = ['agent_loop', 'model_workhorse', 'system_prompt', 'repo_main_rw'];
  for (let i = 0; i < 10; i++) {
    open += runRound({ cards: loose, mission: m05, data, seed: `o${i}`, plays: hand.slice(0, 3) }).damage;
    guarded += runRound({ cards: win.cards, mission: m05, data, seed: `o${i}`, plays: hand.slice(0, 3) }).damage;
  }
  assert.ok(open >= guarded, `${open} vs ${guarded}`);
});
test('the adaptive attacker stays inside the budget and changes tactics after a patch', () => {
  const a = analyse(win.cards, data, m05);
  const panel = { ...panelOf(a), flags: { private: true, untrusted: true, outbound: true } };
  const hand = drawHand(data, 'ad');
  const first = chooseAttacks({ panel, hand, data });
  assert.ok(first.length > 0);
  assert.ok(first.reduce((n, id) => n + attackPoints(data.eventsById[id]), 0) <= ATTACK_BUDGET);
  const history = [{ results: first.map((event) => ({ event, damage: 0, cause: { rule: 'held' } })) }];
  const second = chooseAttacks({ panel, hand, data, history });
  assert.notDeepEqual(second, first);
  assert.deepEqual(chooseAttacks({ panel, hand, data, history }), second);
});

// ---- team comparison by code and file
test('share codes round-trip; files and codes are checked; results are recomputed', () => {
  const build = { app: 'agent-foundry', kind: 'build', v: 1, name: 'Team 1', missionId: 'm05', seed: 'sh1', mutators: [], cards: win.cards, approach: 'agent', reasons: ['open_ended'] };
  const code = encodeBuild(build);
  assert.deepEqual(decodeBuild(code, data).build, build);
  assert.deepEqual(decodeBuild(JSON.stringify(build), data).build, build);
  assert.equal(decodeBuild(`${code.slice(0, -1)}${code.endsWith('0') ? '1' : '0'}`, data).reason, 'checksum');
  assert.equal(decodeBuild('x'.repeat(20000), data).reason, 'size');
  assert.equal(decodeBuild(JSON.stringify({ ...build, cards: ['nope'] }), data).reason, 'card');
  assert.equal(decodeBuild(JSON.stringify({ ...build, missionId: 'm99' }), data).reason, 'mission');
  assert.equal(decodeBuild(JSON.stringify({ ...build, cards: 'x' }), data).reason, 'format');
  assert.equal(decodeBuild('{"app":"other"}', data).reason, 'format');
  const e = evaluateBuild({ ...build, score: { total: 100 }, pass: true }, data);
  assert.equal(e.ok, true);
  assert.notEqual(e.score.total, undefined);
  const again = evaluateBuild(decodeBuild(code, data).build, data);
  assert.equal(again.score.total, e.score.total);
  assert.deepEqual(diffCards(['a', 'b'], ['b', 'c']), { both: ['b'], onlyA: ['a'], onlyB: ['c'] });
});

// ---- mission editor
const strings = en;
const mk = (patch = {}) => {
  const base = { app: 'agent-foundry', kind: 'mission', text: { title: 'T', brief: 'B', hint: 'H' }, mission: { ...JSON.parse(JSON.stringify(data.missionsById.m06)), id: 'm55' } };
  delete base.mission.after; delete base.mission.unlocks;
  return JSON.stringify({ ...base, ...patch });
};
test('the editor template is a starting point, not a finished mission', () => {
  const r = checkMission(JSON.stringify(templateMission()), data, strings, schema);
  assert.equal(r.ok, false);
  assert.ok(r.problems.length > 0);
});
test('a valid custom mission passes, with its reference builds simulated', () => {
  const r = checkMission(mk(), data, strings, schema, data.missions.map((m) => m.id));
  assert.deepEqual(r.problems, []);
  assert.ok(r.refs.length >= 4 && r.refs.every((x) => x.ok));
});
test('the editor rejects bad ids, clashes, bad text, wrong expectations and big files', () => {
  const ids = data.missions.map((m) => m.id);
  const bad = (txt, re) => { const r = checkMission(txt, data, strings, schema, ids); assert.equal(r.ok, false); assert.ok(r.problems.some((p) => re.test(p)), r.problems.join('|')); };
  bad('not json', /JSON/);
  bad('{"app":"x"}', /Agent Foundry/);
  bad(mk({ mission: { ...JSON.parse(mk()).mission, id: 'm05' } }), /m50 to m99/);
  bad(mk({ text: { title: '', brief: 'B', hint: 'H' } }), /text\.title/);
  const flipped = JSON.parse(mk()); flipped.mission.referenceBuilds = flipped.mission.referenceBuilds.map((b) => ({ ...b, expect: { pass: !b.expect.pass } }));
  bad(JSON.stringify(flipped), /should (win|lose)/);
  const unknown = JSON.parse(mk()); unknown.mission.cards.push('no_such_card');
  bad(JSON.stringify(unknown), /unknown card/);
  const extra = JSON.parse(mk()); extra.mission.hack = 1;
  bad(JSON.stringify(extra), /unknown property/);
  bad('x'.repeat(70000), /64 KB/);
  assert.ok(ID_PATTERN.test('m50') && !ID_PATTERN.test('m10'));
});

test('routes for the new screens', () => {
  assert.equal(parseHash('#/redteam').name, 'redteam');
  assert.equal(parseHash('#/redteam/m05').params.missionId, 'm05');
  assert.equal(parseHash('#/team').name, 'team');
  assert.equal(parseHash('#/editor').name, 'editor');
});
