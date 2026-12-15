// Walkthrough after "my boss broke the process and could not restart it". A round could get stuck with no way back from
// the workshop: out of deploys (5) or sandbox tests, a timer that ran out for a player outside instructor mode, or a
// wrecked repair; the only restart was a button on the debrief, and the round is kept in the browser, so a reload brought
// the same stuck round back. A screen that threw left a blank page, and the kept round broke it again after every reload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newRound, restartRound, untouched, cleanRounds, withoutRound, canDeploy, toggleCard, setApproach, MAX_DEPLOYS } from '../../src/state/round.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const m03 = data.missionsById.m03; const m13 = data.missionsById.m13; const m00 = data.missionsById.m00;
const ids = data.missions.map((m) => m.id);

test('out of deploys: starting over gives a fresh round on the same seed, and deploying is possible again', () => {
  const cards = m03.referenceBuilds.find((b) => b.expect.pass).cards;
  const stuck = { ...setApproach({ ...newRound(m03, 'seed1'), cards }, 'workflow'), deploys: MAX_DEPLOYS };
  assert.deepEqual(canDeploy(stuck, m03, data), { ok: false, reason: 'limit' });
  const r = restartRound(stuck, m03);
  assert.equal(r.seed, 'seed1'); assert.equal(r.deploys, 0); assert.deepEqual(r.runs, []); assert.deepEqual(r.sandboxes, []);
  assert.equal(canDeploy({ ...setApproach(r, 'workflow'), cards }, m03, data).ok, true);
});

test('a wrecked repair gets its live build back; a timer is cleared; the tutorial demo is not replayed', () => {
  const wrecked = { ...newRound(m13, 's'), cards: [] };
  assert.deepEqual(restartRound(wrecked, m13).cards, m13.startBuild);
  assert.equal(restartRound({ ...newRound(m03, 's'), timer: { minutes: 5, endsAt: 1 } }, m03).timer, undefined);
  const after = { ...newRound(m00, 's'), tutorial: { step: 'ran' }, demo: { kind: 'demo' } };
  assert.deepEqual(restartRound(after, m00).tutorial, { step: 'ran' });
  assert.deepEqual(restartRound(newRound(m00, 's'), m00).tutorial, { step: 'demo' });
});

test('the button shows only when there is something to start over', () => {
  assert.equal(untouched(newRound(m03, 's'), m03), true);
  assert.equal(untouched(newRound(m13, 's'), m13), true, 'a repair that has not been touched');
  assert.equal(untouched(toggleCard(newRound(m03, 's'), 'verifier'), m03), false);
  assert.equal(untouched(toggleCard(newRound(m13, 's'), m13.startBuild[0]), m13), false);
  assert.equal(untouched({ ...newRound(m03, 's'), timer: { minutes: 5, endsAt: 1 } }, m03), false);
  assert.equal(untouched({ ...newRound(m03, 's'), deploys: 1 }, m03), false);
});

test('rounds kept in the browser that do not fit this version are dropped at start; good ones are kept', () => {
  const good = newRound(m03, 's');
  const run = { kind: 'main', trace: { cases: [], totals: {} }, score: {}, cards: [], reasons: [] };
  const kept = cleanRounds({
    m03: { ...good, runs: [run] },
    m99: { ...good, missionId: 'm99' }, // a mission that is gone
    m05: { ...good }, // missionId does not match its key
    m04: { ...newRound(data.missionsById.m04, 's'), cards: 5 },
    m06: { ...newRound(data.missionsById.m06, 's'), runs: [{ kind: 'main', score: {} }] }, // a run with no trace
    m07: { ...newRound(data.missionsById.m07, 's'), deploys: '2' },
    m08: null,
  }, ids);
  assert.deepEqual(Object.keys(kept), ['m03']);
  assert.deepEqual(cleanRounds(null, ids), {}); assert.deepEqual(cleanRounds('x', ids), {});
  assert.deepEqual(Object.keys(withoutRound({ m03: good, m04: good }, 'm03')), ['m04']);
});

test('the workshop always offers starting over (two clicks), and the timer freeze does not disable it', () => {
  const w = read('src/ui/workshop.js');
  assert.ok(w.includes("untouched(round, mission) ? null : twice({ type: 'button'"));
  assert.ok(w.includes("'data-fid': 'restart' }"));
  assert.ok(w.includes('() => update(restartRound(round, mission))'));
  const freeze = w.match(/root\.querySelectorAll\('([^']+)'\)\) el\.disabled = true/)[1];
  assert.ok(!freeze.includes('restart') && !freeze.includes('deploybar'), freeze);
});

test('a screen that throws shows a way back, and the kept rounds are cleaned at start', () => {
  const main = read('src/main.js');
  assert.match(main, /try \{ node = screens\[route\.name\]\(app, route\); \} catch \(e\) \{ console\.error\(e\); node = recoverScreen\(app, route\); \}/);
  assert.ok(main.includes('rounds: cleanRounds(resume?.rounds ?? {}, data.missions.map((m) => m.id), Object.keys(data.cardsById)),'));
  const rec = read('src/ui/recover.js');
  for (const fid of ['recover-restart', 'recover-fresh', 'recover-board']) assert.ok(rec.includes(`'data-fid': '${fid}'`), fid);
  assert.ok(rec.includes('withoutRound(store.get().rounds, id)'));
});

test('the words, in both languages: what starting over keeps, and where to find it when stuck', () => {
  for (const l of ['en', 'fr']) {
    const S = JSON.parse(read(`data/strings/${l}.json`));
    for (const k of ['workshop.restart', 'workshop.restart_sure', 'workshop.restart_sure_repair', 'recover.title', 'recover.body', 'recover.restart', 'recover.fresh', 'recover.board']) assert.ok(S[k], `${l} ${k}`);
    for (const k of ['deploy.block.limit', 'sandbox.block.limit', 'timer.up']) assert.match(S[k], l === 'en' ? /start (this mission|the mission) over|Starting the mission over/i : /[Rr]ecommence/, `${l} ${k}`);
  }
});
