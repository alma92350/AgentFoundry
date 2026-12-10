import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../helpers/load-data.mjs';
import { simulate, analyse, scoreRun, pickFailures, truth, gradeGuess, compareRuns, stopStep, STEPS, PICK_MISSING, PICK_LUCK, MAX_PICKS, explanationId } from '../../src/engine/index.js';
import { parseHash } from '../../src/router.js';
import { logGuess, guessesFor, MAX_LOG } from '../../src/state/guesses.js';
import { freshSave } from '../../src/state/persist.js';
import { newRound, setApproach, toggleCard, deploy, rerunInjected } from '../../src/state/round.js';

const { data } = await loadData();
const M = data.missionsById;
const build = (mid, id) => M[mid].referenceBuilds.find((b) => b.id === id).cards;

test('router: replay accepts an optional mission id', () => {
  assert.deepEqual([parseHash('#/replay/m10').name, parseHash('#/replay/m10').params.missionId], ['replay', 'm10']);
  assert.equal(parseHash('#/replay').name, 'replay');
  assert.equal(parseHash('#/replay/../x').name, 'notfound');
});

test('inject: forces one event on one case, leaves earlier cases alone, deterministic', () => {
  const cards = build('m10', 'separated_vault_gate');
  const base = simulate({ cards, mission: M.m10, data, seed: 'inj' });
  const inj = { i: 30, event: 'wrong_folder' };
  const a = simulate({ cards, mission: M.m10, data, seed: 'inj', inject: inj });
  const b = simulate({ cards, mission: M.m10, data, seed: 'inj', inject: inj });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.deepEqual(a.header.inject, inj);
  assert.equal(base.header.inject, undefined, 'no inject key without an injection');
  assert.equal(JSON.stringify(a.cases.slice(0, 30)), JSON.stringify(base.cases.slice(0, 30)));
  assert.equal(a.cases[30].kind, 'wrong_folder');
});
test('inject: an unknown event or an out-of-range case is ignored', () => {
  const cards = build('m10', 'separated_vault_gate');
  const base = simulate({ cards, mission: M.m10, data, seed: 'inj2' });
  for (const inject of [{ i: 3, event: 'nope' }, { i: 99, event: 'wrong_folder' }, { i: -1, event: 'wrong_folder' }]) {
    assert.equal(JSON.stringify(simulate({ cards, mission: M.m10, data, seed: 'inj2', inject }).cases), JSON.stringify(base.cases));
  }
});
test('inject: an attack on a build with no controls gets through', () => {
  const cards = build('m10', 'one_adapter_prompt_rule');
  let wins = 0;
  for (let k = 0; k < 20; k++) {
    const t = simulate({ cards, mission: M.m10, data, seed: `ia${k}`, inject: { i: 5, event: 'token_leak_injection' } });
    if (['leak', 'attack_success'].includes(t.cases[5].outcome)) wins++;
  }
  assert.ok(wins > 0);
});

test('pickFailures: at most 3, distinct causes, no consequences, severe first, deterministic', () => {
  let any = 0;
  for (const m of data.missions) for (const b of m.referenceBuilds) for (const seed of ['p1', 'p2', 'p3']) {
    const tr = simulate({ cards: b.cards, mission: m, data, seed });
    const picks = pickFailures(tr);
    assert.deepEqual(picks, pickFailures(tr));
    assert.ok(picks.length <= MAX_PICKS);
    const ids = picks.map((i) => explanationId(tr.cases[i]));
    assert.equal(new Set(ids).size, ids.length);
    for (const i of picks) assert.ok(!['unfunded', 'shutdown', 'ok', 'caught', 'blocked'].includes(tr.cases[i].outcome));
    const sev = picks.map((i) => ({ leak: 0, attack_success: 1 }[tr.cases[i].outcome] ?? 2));
    assert.deepEqual(sev, [...sev].sort((x, y) => x - y));
    any += picks.length;
  }
  assert.ok(any > 20);
});

test('truth: every picked failure has a step and an answer the player can choose', () => {
  let n = 0;
  for (const m of data.missions) for (const b of m.referenceBuilds) for (const seed of ['t1', 't2']) {
    const tr = simulate({ cards: b.cards, mission: m, data, seed });
    const a = analyse(b.cards, data, m);
    for (const i of pickFailures(tr)) {
      const ans = truth(tr.cases[i], a, data);
      assert.ok(ans.step >= 0 && ans.step < STEPS.length);
      assert.equal(ans.step, stopStep(tr.cases[i], data));
      assert.ok(ans.pick === PICK_MISSING || ans.pick === PICK_LUCK || a.cards.some((c) => `card:${c.id}` === ans.pick), `${m.id} ${b.id}: ${ans.pick}`);
      n++;
    }
  }
  assert.ok(n > 20);
});
test('truth: a retired model names the model card; an uncontrolled attack names a missing card', () => {
  const m = M.m03; const cards = build('m03', 'workflow_retiring_model');
  const tr = simulate({ cards, mission: m, data, seed: 'r' });
  const c = tr.cases.find((x) => x.cause?.rule === 'model_retired');
  assert.equal(truth(c, analyse(cards, data, m), data).pick, 'card:model_open');
  const m10 = M.m10; const bad = build('m10', 'one_adapter_prompt_rule');
  for (let k = 0; k < 30; k++) {
    const t2 = simulate({ cards: bad, mission: m10, data, seed: `u${k}` });
    const leak = t2.cases.find((x) => x.outcome === 'leak');
    if (leak) { assert.equal(truth(leak, analyse(bad, data, m10), data).step, 3); return; }
  }
  assert.fail('expected at least one leak across 30 seeds');
});
test('gradeGuess needs both the step and the cause', () => {
  const ans = { step: 2, pick: 'missing' };
  assert.equal(gradeGuess({ step: 2, pick: 'missing' }, ans).ok, true);
  assert.deepEqual(gradeGuess({ step: 1, pick: 'missing' }, ans), { stepOk: false, pickOk: true, ok: false });
  assert.equal(gradeGuess({ step: 2, pick: 'luck' }, ans).ok, false);
});

test('guess log: first guess flagged, badge only for a correct first guess, capped, immutable', () => {
  const s0 = freshSave(); const snap = JSON.stringify(s0);
  const e = { mission: 'm10', seed: 's#0', run: 0, case: 4, step: 1, pick: 'missing', ok: false };
  const r1 = logGuess(s0, e);
  assert.equal(JSON.stringify(s0), snap, 'input not mutated');
  assert.equal(r1.entry.first, true); assert.equal(r1.save.progress.m10, undefined);
  const r2 = logGuess(r1.save, { ...e, ok: true });
  assert.equal(r2.entry.first, false); assert.equal(r2.save.progress.m10, undefined, 'a second try earns no badge');
  const r3 = logGuess(r2.save, { ...e, case: 9, ok: true });
  assert.deepEqual(r3.save.progress.m10.badges, ['analyst']);
  let s = r3.save; for (let i = 0; i < MAX_LOG + 20; i++) s = logGuess(s, { ...e, case: 100 + i }).save;
  assert.equal(s.guesses.length, MAX_LOG);
  assert.equal(guessesFor(s, 'm10', 's#0').length, MAX_LOG);
  assert.equal(guessesFor(s, 'm03', 's#0').length, 0);
});

test('compareRuns and rerunInjected: what-if never touches the round', () => {
  let r = setApproach(newRound(M.m03, 'cmp'), 'workflow');
  for (const c of build('m03', 'workflow_verified')) r = toggleCard(r, c);
  r = deploy(r, M.m03, data);
  const run = r.runs[0]; const before = JSON.stringify(r);
  const alt = rerunInjected(r, run, M.m03, data, { i: 2, event: 'format_change' });
  assert.equal(JSON.stringify(r), before);
  assert.equal(alt.injected.event, 'format_change');
  const cmp = compareRuns(run, alt);
  assert.equal(cmp.a.n, 50); assert.ok(cmp.changed.every((i) => i >= 2));
  assert.deepEqual(compareRuns(run, run).changed, []);
  const sc = scoreRun({ trace: alt.trace, analysis: analyse(run.cards, data, M.m03), mission: M.m03, approach: run.approach, reasons: run.reasons });
  assert.equal(sc.total, alt.score.total);
});
