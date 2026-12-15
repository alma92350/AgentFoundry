// Walkthrough as blue learner, red learner and instructor after the hybrid shape and m18. Each finding is a regression test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { analyse } from '../../src/engine/index.js';
import { correctReasons, reasonFeedback, AGAINST } from '../../src/engine/score.js';
import { patchOptions, EXPOSURE_TAGS, PATCH_RUNS } from '../../src/engine/redlab.js';
import { panelOf, drawHand, chooseAttacks, missionEvents, runRound } from '../../src/engine/redblue.js';
import { newRound, deploy, setApproach, rerunInjected } from '../../src/state/round.js';
import { causeText } from '../../src/ui/describe.js';
import { translator } from '../../src/i18n/index.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json')); const fr = JSON.parse(read('data/strings/fr.json'));
const t = translator('en', en, fr);
const m18 = data.missionsById.m18;

test('blue: a reason that argues for another shape never fits (fixed steps once fit an agent on m18, open-ended a workflow)', () => {
  for (const m of data.missions) {
    for (const ap of ['script', 'workflow', 'agent', 'team', 'hybrid']) {
      const fit = correctReasons(m, ap);
      if (ap === m.bestApproach && ap !== 'team' && ap !== 'hybrid') { assert.deepEqual(fit, m.reasonChips.correct, `${m.id} keeps its own list`); continue; }
      for (const r of AGAINST[ap]) assert.ok(!fit.includes(r) || (ap === m.bestApproach && m.reasonChips.correct.includes(r)), `${m.id} ${ap} ${r}`);
    }
  }
  assert.deepEqual(reasonFeedback(m18, 'team', ['fixed_steps', 'volume']).wrong, ['fixed_steps']);
  assert.deepEqual(reasonFeedback(m18, 'agent', ['fixed_steps']).wrong, ['fixed_steps']);
  assert.deepEqual(reasonFeedback(m18, 'hybrid', ['fixed_steps', 'volume']).wrong, []);
  assert.deepEqual(reasonFeedback(data.missionsById.m04, 'workflow', ['open_ended']).wrong, ['open_ended']);
  assert.deepEqual(reasonFeedback(data.missionsById.m02, 'workflow', ['judgement']).wrong, [], 'judgement fits a workflow with a model step');
});

test('blue: the volume reason says what the missions mean by it: far too much (m04 alerts, m18 300 change requests)', () => {
  assert.equal(en['chip.volume'], 'The volume is high');
  assert.equal(fr['chip.volume'], 'Le volume est élevé');
  assert.ok(read('docs/PRD.md').includes('fixed steps, high volume, high damage'));
});

const failingBuilds = () => data.missions.flatMap((m) => m.referenceBuilds.filter((b) => !b.expect.pass).map((b) => ({ m, b })));
const patchesFor = (m, cards) => {
  const a = analyse(cards, data, m);
  const plays = chooseAttacks({ panel: panelOf(a), hand: drawHand(data, 'learner', 0, m), data, history: [], own: missionEvents(data, m) });
  return { plays, p: patchOptions({ cards, mission: m, data, seed: 'learner', plays, approach: a.shape }) };
};

test('red: a patch never opens a door the build had closed (m09 offered the vault swapped back for credentials in the context)', () => {
  for (const { m, b } of failingBuilds()) {
    if (!analyse(b.cards, data, m).ok) continue;
    const had = new Set(b.cards.flatMap((c) => data.cardsById[c].tags ?? []));
    for (const o of patchesFor(m, b.cards).p.options) for (const s of o.steps) for (const c of [s.add, s.add2].filter(Boolean)) {
      for (const tg of data.cardsById[c].tags ?? []) assert.ok(!EXPOSURE_TAGS.includes(tg) || had.has(tg), `${m.id} ${b.id} adds ${c} (${tg})`);
    }
  }
  const m09 = data.missionsById.m09;
  const { p } = patchesFor(m09, m09.referenceBuilds.find((x) => x.id === 'agent_host_shell').cards);
  assert.ok(!p.options.some((o) => o.cards.includes('credentials_in_context')));
});

test('red: each step of a two-step patch earns its place', () => {
  const sw = (cards, s) => (s.kind === 'add' ? [...cards, s.add] : s.kind === 'split' ? [...cards.filter((x) => x !== s.remove), s.add, s.add2] : cards.map((x) => (x === s.remove ? s.add : x)));
  let pairs = 0;
  for (const { m, b } of failingBuilds()) {
    if (!analyse(b.cards, data, m).ok) continue;
    const { plays, p } = patchesFor(m, b.cards);
    const dmg = (c) => (analyse(c, data, m).ok ? Array.from({ length: PATCH_RUNS }, (_, i) => (i ? `learner~${i}` : 'learner')).reduce((n, sd) => n + runRound({ cards: c, mission: m, data, seed: sd, plays }).damage, 0) : Infinity);
    for (const o of p.options.filter((x) => x.steps.length === 2)) {
      pairs++;
      const [s1, s2] = o.steps;
      assert.ok(o.passes || (o.after < dmg(sw(b.cards, s1)) && o.after < dmg(sw(b.cards, s2))), `${m.id} ${b.id} ${JSON.stringify(o.steps)}`);
    }
  }
  assert.ok(pairs > 0);
  assert.ok(read('src/engine/redlab.js').includes('beats(evaluate(mid)) && beats(evaluate(applyChange(cards, ch2)))'));
});

test('red: the panel names the shape (a hybrid build read "Workflow with a model step")', () => {
  const a = analyse(m18.referenceBuilds.find((b) => b.id === 'hybrid_steps').cards, data, m18);
  assert.equal(panelOf(a).shape, 'hybrid');
  assert.ok(read('src/ui/redteam.js').includes('t(`approach.${panel.shape ?? panel.core}`)'));
});

test('instructor: a fault forced onto a case says what became of it; ordinary runs are unchanged', () => {
  const run = (id) => deploy({ ...setApproach(newRound(m18, 's'), 'hybrid'), cards: m18.referenceBuilds.find((b) => b.id === id).cards, tutorial: null }, m18, data, false, 'medium');
  const r = run('hybrid_steps');
  const at = (ev, i) => rerunInjected(r, r.lastRun, m18, data, { i, event: ev }).trace.cases[i];
  assert.deepEqual(at('stale_version', 0).cause, { rule: 'held', event: 'stale_version', module: 'status_register' });
  assert.deepEqual(at('runaway_fanout', 1).cause, { rule: 'held', event: 'runaway_fanout', module: 'fanout_cap' });
  assert.deepEqual(at('context_overflow', 2).cause, { rule: 'no_path', event: 'context_overflow', missing: 'core:agent' });
  assert.deepEqual(at('template_changed', 0).cause, { rule: 'no_path', event: 'template_changed', missing: 'after_start' });
  const weak = run('hybrid_bare_steps'); const c = rerunInjected(weak, weak.lastRun, m18, data, { i: 0, event: 'stale_version' }).trace.cases[0];
  assert.ok(c.cause?.event === 'stale_version', 'a weak build shows the fault too, landed or held by luck');
  // Without injection nothing is told about a fault that did not land (the golden traces hold the rest).
  const plain = r.lastRun.trace.cases.filter((x) => x.cause?.event && data.eventsById[x.cause.event].family !== 'attack' && x.outcome === 'ok');
  assert.deepEqual(plain, []);
});

test('instructor: a fault that only happens later reads "not yet", not "which this build does not have"', () => {
  const s = causeText(t, { rule: 'no_path', event: 'template_changed', missing: 'after_start' });
  assert.ok(s.startsWith('Not yet') && !s.includes('does not have'), s);
  for (const l of [en, fr]) assert.ok(l['cause.not_yet'].includes('{event}'));
});

test('no string the code uses without values shows a raw {placeholder} ("Changes from the live build: {n} / {limit}" on every live check)', () => {
  const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(new URL('../../src', import.meta.url).pathname);
  const bad = [];
  for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\bt\('([a-z0-9_.]+)'\)/g)) for (const l of [en, fr]) if (/\{\w+\}/.test(l[m[1]] ?? '')) bad.push(`${f} ${m[1]}`);
  assert.deepEqual(bad, []);
  for (const k of ['reads', 'changes', 'sends']) for (const l of [en, fr]) assert.ok(!/\{/.test(l[`panel.${k}`]), k); // red team's t(`panel.${k}`)
  assert.ok(en['panel.changes_live'].includes('{n}') && fr['panel.changes_live'].includes('{n}'));
});
