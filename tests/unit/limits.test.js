// Walkthrough pushing the limits instead of playing for the objective: a hand-edited save or kept round, odd links,
// names that are Object methods, odd builds, and errors outside drawing. Each hole found is a regression test here;
// tests/e2e/smoke.mjs checks the same in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, restoreSave, cleanSave, freshSave, NAMESPACE } from '../../src/state/persist.js';
import { newRound, cleanRounds, canDeploy, deploy, canSandbox, sandbox, setApproach, MAX_DEPLOYS, APPROACH_IDS } from '../../src/state/round.js';
import { encodeBuild, decodeBuild } from '../../src/export/share.js';
import { mediumOffer } from '../../src/data/offer.js';
import { classRows } from '../../src/state/classsheet.js';
import { analyse } from '../../src/engine/index.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const store = (v) => ({ getItem: (k) => (k === `${NAMESPACE}save` ? v : null) });
const ids = data.missions.map((m) => m.id); const cards = Object.keys(data.cardsById);
const m03 = data.missionsById.m03;
const win = m03.referenceBuilds.find((b) => b.expect.pass).cards;

const tampered = {
  saveVersion: 1,
  settings: { volume: 'loud', locale: 'xx', theme: 42, choiceLevel: 'insane', cats: null, audio: 'yes', projector: 'no', instructor: 'yes' },
  progress: { m03: { stars: 99, best: -5 }, m04: { stars: -2, best: 1e9 }, m05: null, m07: 'x', m08: { stars: NaN, best: '90' } },
  custom: [{ x: 1 }, null, 's'], team: 'nope', learning: [1, 2], classSheet: [null, {}, { name: 5, missions: 'x' }, 7], guesses: 'x',
};

test('a hand-edited save is put back in range: stars of 99 once broke the board, a team or class list that is not a list broke their screens', () => {
  const s = load(store(JSON.stringify(tampered)));
  assert.deepEqual(s.progress, { m03: { stars: 3, best: 0 }, m04: { stars: 0, best: 100 }, m08: { stars: 0 } });
  const st = s.settings; const f = freshSave().settings;
  assert.equal(st.volume, f.volume); assert.equal(st.locale, 'en'); assert.equal(st.theme, 'auto'); assert.equal(st.choiceLevel, f.choiceLevel);
  assert.deepEqual(st.cats, f.cats); assert.equal(st.audio, null); assert.equal(st.projector, false); assert.equal(st.instructor, false);
  assert.deepEqual([s.team, s.learning, s.custom, s.guesses], [[], {}, [{ x: 1 }], []]);
  for (const sh of s.classSheet) { assert.equal(typeof sh.name, 'string'); assert.ok(Array.isArray(sh.missions)); }
  assert.doesNotThrow(() => classRows(s.classSheet));
  for (const p of Object.values(s.progress)) assert.ok('★'.repeat(p.stars) + '☆'.repeat(3 - p.stars)); // the board's star line
  assert.equal(cleanSave({ ...freshSave(), settings: { volume: 250 } }).settings.volume, 100);
});

test('a restored backup goes through the same check; a good save is kept as it is', () => {
  const r = restoreSave(JSON.stringify({ app: 'agent-foundry', ...tampered }));
  assert.equal(r.progress.m03.stars, 3); assert.deepEqual(r.team, []);
  const good = { ...freshSave(), progress: { m00: { stars: 2, best: 80, level: 'medium' } }, team: [{ app: 'agent-foundry', kind: 'build', v: 1, name: 'A', missionId: 'm03', seed: 's', mutators: [], cards: win, approach: 'workflow', reasons: [] }] };
  assert.deepEqual(cleanSave(good), good);
});

test('a kept round is put back in range: negative deploys gave extra deploys; unknown and repeated cards are dropped', () => {
  const base = { ...setApproach(newRound(m03, 's'), 'workflow'), cards: win };
  const k = (r) => cleanRounds({ m03: { ...base, ...r } }, ids, cards).m03;
  assert.equal(k({ deploys: -100 }), undefined);
  assert.equal(k({ deploys: MAX_DEPLOYS + 1 }), undefined);
  assert.equal(k({ deploys: 1e9 }), undefined);
  assert.deepEqual(k({ cards: ['nope', '__proto__', ...win, ...win] }).cards, win);
  assert.deepEqual(k({ reasons: ['a', 'a'] }).reasons, ['a']);
  assert.equal(k({ approach: 'constructor' }), undefined);
  assert.equal(k({ sandboxes: [null] }), undefined);
  assert.equal(k({ sandboxes: Array(20).fill({ k: 0, ok: 1, n: 1, costMicro: 0, causes: [] }) }), undefined);
  assert.equal(k({ lastRun: { kind: 'main', trace: null } }), undefined);
  assert.equal(k({ tutorial: 'x' }), undefined);
  assert.equal(k({ timer: { minutes: 'x', endsAt: 'y' } }).timer, null);
  assert.deepEqual([k({ sandboxMicro: 'lots' }).sandboxMicro, k({ sandboxHalfDays: -9 }).sandboxHalfDays], [0, 0]);
  // A real round with runs and sandbox tests is kept.
  let r = deploy(sandbox(base, m03, data), m03, data, false, 'medium');
  r = cleanRounds({ m03: r }, ids, cards).m03;
  assert.equal(r.runs.length, 1); assert.equal(r.sandboxes.length, 1); assert.equal(r.deploys, 1);
});

test('hammering deploy at the limit never passes it', () => {
  let r = { ...setApproach(newRound(m03, 's'), 'workflow'), cards: win };
  for (let i = 0; i < MAX_DEPLOYS + 3; i++) { if (canDeploy(r, m03, data).ok) r = deploy(r, m03, data); else assert.throws(() => deploy(r, m03, data), /limit/); }
  assert.equal(r.deploys, MAX_DEPLOYS);
});

test('ids that are Object methods find nothing: a shared build with card constructor was accepted', () => {
  for (const id of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(data.missionsById[id], undefined, id); assert.equal(data.cardsById[id], undefined, id); assert.equal(data.eventsById[id], undefined, id);
  }
  const b = { app: 'agent-foundry', kind: 'build', v: 1, name: 'T', missionId: 'm03', seed: 's', mutators: [], cards: win, approach: 'workflow', reasons: [] };
  assert.equal(decodeBuild(JSON.stringify({ ...b, cards: ['constructor'] }), data).reason, 'card');
  assert.equal(decodeBuild(JSON.stringify({ ...b, missionId: 'toString' }), data).reason, 'mission');
  assert.deepEqual([...mediumOffer(m03, data, 'constructor', [])], []);
  assert.equal(analyse(['constructor', '__proto__'], data, m03).ok, false);
});

test('team and hybrid builds can be shared (the share check knew only script, workflow and agent)', () => {
  for (const approach of APPROACH_IDS) {
    const b = { app: 'agent-foundry', kind: 'build', v: 1, name: 'T', missionId: 'm03', seed: 's', mutators: [], cards: win, approach, reasons: [] };
    assert.equal(decodeBuild(encodeBuild(b), data).ok, true, approach);
  }
});

test('odd builds, approaches and levels never throw and never give a score that is not a number', () => {
  const finite = (o) => (typeof o === 'number' ? Number.isFinite(o) : o && typeof o === 'object' ? Object.values(o).every(finite) : true);
  for (const m of data.missions) {
    const ref = m.referenceBuilds[0].cards;
    for (const cs of [[], cards, [...ref, ...ref], ['nope', null, 5]]) assert.doesNotThrow(() => analyse(cs, data, m), m.id);
    for (const approach of ['hybrid', 'team', 'bogus']) for (const level of ['easy', 'hard', 'insane']) {
      let r = { ...newRound(m, 'x'.repeat(500)), cards: ref, approach, reasons: ['bogus', 'one_agent_enough'], tutorial: null };
      if (!canDeploy(r, m, data).ok) continue;
      r = deploy(r, m, data, false, level);
      assert.ok(finite(r.lastRun.score), `${m.id} ${approach} ${level}`);
    }
    if (canSandbox({ ...newRound(m, 's'), cards: ref, tutorial: null }, m, data).ok) assert.doesNotThrow(() => sandbox({ ...newRound(m, 's'), cards: ref, tutorial: null }, m, data));
  }
});

test('errors outside drawing show the way back; a file that cannot be read is a bad file; kept builds are rechecked', () => {
  const main = read('src/main.js');
  assert.ok(main.includes("window.addEventListener('error'") && main.includes("window.addEventListener('unhandledrejection'"));
  assert.ok(main.includes('main.replaceChildren(recoverScreen(app, store.get().route));'));
  assert.ok(main.includes('if (!(err instanceof Error)) return;'), 'only real errors');
  assert.ok(main.includes('try { dispose?.(); } catch (e) { console.error(e); }'));
  assert.ok(read('src/ui/results.js').includes(".catch(() => ({ ok: false, reason: 'format' }))"));
  assert.ok(read('src/ui/settings.js').includes(".catch(() => { msg.textContent = t('backup.err.format'); })"));
  assert.ok(read('src/ui/team.js').includes('(save.team ?? []).filter((b) => decodeBuild(JSON.stringify(b), data).ok)'));
  assert.ok(read('src/data/offer.js').includes('Object.hasOwn(APPROACH_FAMILIES, approach)'));
});
