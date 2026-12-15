// The break walk as CI tests: the hostile inputs and odd plays used to push the game's limits, run on every change, so a
// hole that was closed stays closed. tests/unit/limits.test.js holds the first findings (tampered saves and rounds, Object
// method ids, errors outside drawing); this file holds the sweeps themselves and the later findings. The browser half is
// in tests/e2e/smoke.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { loadAll } from '../../src/data/load.js';
import { prepareData } from '../../src/engine/data.js';
import { analyse } from '../../src/engine/index.js';
import { applyMutators, decodeSession } from '../../src/engine/mutators.js';
import { newRound, deploy, sandbox, canDeploy, canSandbox, setApproach, rerunInjected, cleanRounds, MAX_DEPLOYS, APPROACH_IDS } from '../../src/state/round.js';
import { load, restoreSave, backupSummary, loadSession, NAMESPACE } from '../../src/state/persist.js';
import { decodeSheet, classRows, classAverage, classCsv, classCauses, classTokens } from '../../src/state/classsheet.js';
import { decodeBuild, evaluateBuild } from '../../src/export/share.js';
import { checkMission } from '../../src/state/custom.js';
import { parseHash } from '../../src/router.js';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const { data, raw } = await loadAll((p) => read(p));
const strings = JSON.parse(read('data/strings/en.json'));
const ids = data.missions.map((m) => m.id); const cardIds = Object.keys(data.cardsById);
const finite = (o) => (typeof o === 'number' ? Number.isFinite(o) : o && typeof o === 'object' ? Object.values(o).every(finite) : true);

test('sweep: every mission takes empty, full, repeated, unknown and wrong-typed builds, any approach, odd seeds, without throwing', () => {
  for (const m of data.missions) {
    const ref = m.referenceBuilds[0].cards;
    for (const cards of [[], cardIds, [...ref, ...ref], ['zzz', '__proto__', 'constructor'], [null, 5, {}]]) {
      assert.doesNotThrow(() => analyse(cards, data, m), m.id);
      for (const approach of [null, '', 'bogus', ...APPROACH_IDS]) for (const seed of ['', 'x'.repeat(5000), '🙂']) {
        const r = { ...newRound(m, seed), cards, approach, tutorial: null, reasons: ['bogus', 'one_agent_enough', 'one_agent_enough'] };
        assert.doesNotThrow(() => { if (canDeploy(r, m, data).ok) assert.ok(finite(deploy(r, m, data, false, 'insane').lastRun.score)); }, `${m.id} ${approach}`);
        assert.doesNotThrow(() => { if (canSandbox(r, m, data).ok) sandbox(r, m, data); }, `${m.id} sandbox`);
        if (seed !== '') break;
      }
    }
  }
});

test('sweep: an injection out of range or naming no event changes nothing and never throws', () => {
  const m = data.missionsById.m03; const cards = m.referenceBuilds.find((b) => b.expect.pass).cards;
  const r = deploy({ ...setApproach(newRound(m, 's'), 'workflow'), cards }, m, data);
  for (const inject of [{ i: -1, event: 'secret_exposed' }, { i: 1e9, event: 'secret_exposed' }, { i: 0, event: 'nope' }, { i: 0, event: '__proto__' }, { i: NaN, event: 'stale_version' }]) {
    const x = rerunInjected(r, r.lastRun, m, data, inject);
    assert.deepEqual(x.trace.cases.map((c) => c.outcome), r.lastRun.trace.cases.map((c) => c.outcome), JSON.stringify(inject));
  }
});

test('sweep: duplicate or unknown mutators apply each known one once; a kept session keeps only known ones, once', () => {
  const m = data.missionsById.m03;
  assert.equal(applyMutators(m, ['budget_cut', 'budget_cut', 'nope', null], data).budgetCredits, applyMutators(m, ['budget_cut'], data).budgetCredits);
  const s = loadSession({ getItem: () => JSON.stringify({ seed: 'abc', mutators: ['nope', 'budget_cut', 'budget_cut', 5, '__proto__'], rounds: {}, match: null }) });
  assert.deepEqual(s.mutators, ['budget_cut']);
});

const deep = (n) => '['.repeat(n) + ']'.repeat(n);
const NASTY = ['', ' ', '﻿{}', 'null', '[]', '0', '"x"', deep(5000), '{"__proto__":{"polluted":1}}', '{"constructor":{"prototype":{"polluted":1}}}',
  '{"app":"agent-foundry","kind":"results","v":1,"name":"‮evil","missions":[{"id":"__proto__","stars":"3","best":1e309,"causes":["a",{}],"approach":"constructor"}],"firstGuesses":-5,"firstCorrect":1e9,"before":"x","after":7}',
  JSON.stringify({ app: 'agent-foundry', kind: 'results', v: 1, missions: Array(5000).fill({ id: 'm01', stars: 3 }) }),
  '{"app":"agent-foundry","saveVersion":1,"settings":{"__proto__":{"polluted":1}},"progress":{"__proto__":{"stars":3}}}',
  '{"app":"agent-foundry","saveVersion":99,"settings":{},"progress":{}}', '{"app":"agent-foundry","saveVersion":0,"settings":{},"progress":{}}',
  '{"app":"agent-foundry","kind":"build","v":1,"name":"x","missionId":"m03","seed":"s","cards":[],"reasons":[],"approach":null,"__proto__":{"polluted":1}}',
  `AF1.${'a'.repeat(30)}.0.abcd`, 'af1.seed.f.0000', `#/workshop/${'a'.repeat(100000)}`, 'x'.repeat(300 * 1024)];

test('sweep: every file and code reader takes hostile text without throwing, and nothing pollutes Object.prototype', () => {
  for (const s of NASTY) {
    const k = s.slice(0, 30);
    assert.doesNotThrow(() => { const r = decodeSheet(s); if (r.ok) { const rows = classRows([r.sheet]); classAverage(rows); classCsv(rows); classCauses([r.sheet], ids, new Set()); classTokens([r.sheet], ids, new Set(), new Set()); } }, `sheet ${k}`);
    try { backupSummary(restoreSave(s)); } catch (e) { assert.ok(e instanceof Error && !(e instanceof TypeError), `backup ${k}: ${e.message}`); }
    assert.doesNotThrow(() => load({ getItem: (key) => (key === `${NAMESPACE}save` ? s : null) }), `save ${k}`);
    assert.doesNotThrow(() => { const r = decodeBuild(s, data); if (r.ok) evaluateBuild(r.build, data); }, `build ${k}`);
    assert.doesNotThrow(() => decodeSession(s), `session ${k}`);
    assert.doesNotThrow(() => loadSession({ getItem: () => s }), `kept session ${k}`);
    assert.doesNotThrow(() => parseHash(s), `link ${k}`);
    assert.doesNotThrow(() => checkMission(s, data, strings, raw.missionSchema, ids), `mission ${k}`);
  }
  assert.equal(({}).polluted, undefined); assert.equal(Object.prototype.stars, undefined);
  assert.equal(decodeSheet(NASTY[11]).reason, 'size');
  for (const s of ['null', '[]', '0', '"x"']) assert.throws(() => restoreSave(s), /not an Agent Foundry save/, `finding: a backup of ${s} hit a TypeError`);
});

test('finding: a class file whose before or after score is not a number has no score (it read as 0 and pulled the gain down)', () => {
  const r = decodeSheet(JSON.stringify({ app: 'agent-foundry', kind: 'results', v: 1, name: 'Z', missions: [], firstGuesses: 0, firstCorrect: 0, before: 'x', after: 4 }));
  assert.equal(r.sheet.before, null); assert.equal(r.sheet.after, 4); assert.equal(classRows([r.sheet])[0].gain, null);
  assert.equal(decodeSheet(JSON.stringify({ app: 'agent-foundry', kind: 'results', v: 1, missions: [], before: 9, after: null })).sheet.before, 5);
});

test('finding: a custom mission with a huge deck count crashed the check; huge budgets, deadlines and run lengths were accepted', () => {
  const wrap = (m) => JSON.stringify({ app: 'agent-foundry', kind: 'mission', v: 1, mission: m, text: { title: 'T', brief: 'B', hint: 'H' } });
  for (const src of ['m06', 'm13', 'm18']) {
    const base = JSON.parse(read(`data/missions/${src}.json`)); base.id = 'm55'; delete base.after; delete base.unlocks;
    const paths = []; const walk = (o, p) => { for (const [k, v] of Object.entries(o)) { if (typeof v === 'number') paths.push([...p, k]); else if (v && typeof v === 'object') walk(v, [...p, k]); } }; walk(base, []);
    for (const path of paths) for (const val of [-1, 0, 1.5, 1e9, 1e300]) {
      const m = JSON.parse(JSON.stringify(base)); let o = m; for (const k of path.slice(0, -1)) o = o[k]; o[path.at(-1)] = val;
      let r; assert.doesNotThrow(() => { r = checkMission(wrap(m), data, strings, raw.missionSchema, ids); }, `${src} ${path.join('.')}=${val}`);
      if (val >= 1e9 || val < 0 || !Number.isInteger(val)) assert.equal(r.ok, false, `${src} ${path.join('.')}=${val} must be refused`);
      if (r.ok) { // accepted: it must play
        const d = prepareData({ ...raw, missions: [...raw.missions, r.wrapper.mission] }); const mm = d.missionsById.m55;
        const b = mm.referenceBuilds.find((x) => x.expect.pass); const rd = { ...setApproach(newRound(mm, 's'), analyse(b.cards, d, mm).shape), cards: b.cards, tutorial: null };
        if (canDeploy(rd, mm, d).ok) assert.ok(finite(deploy(rd, mm, d, false, 'medium').lastRun.score), `${src} ${path.join('.')}=${val}`);
      }
    }
  }
  const schema = JSON.parse(read('data/schemas/mission.schema.json'));
  for (const k of ['budgetCredits', 'deadlineDays', 'cardLimit', 'changeLimit', 'parCards', 'costParMicro', 'runDays', 'queryMicro']) assert.ok(Number.isInteger(schema.properties[k].maximum), k);
  assert.equal(schema.properties.deck.items.properties.count.maximum, 50);
  for (const m of data.missions) assert.doesNotThrow(() => checkMission(wrap({ ...JSON.parse(read(`data/missions/${m.id}.json`)) }), data, strings, raw.missionSchema, []), `the bounds fit ${m.id}`);
  // A file that breaks the check itself is a problem, not a crash (no schema here, so cards is not even a list).
  const r = checkMission(wrap({ id: 'm55', cards: 5, deck: [], ambient: [], reasonChips: { correct: [] }, needs: [], referenceBuilds: [] }), data, strings, null, ids);
  assert.equal(r.ok, false); assert.match(r.problems[0], /could not be checked/);
});

test('finding: no screen hands a null to the DOM, where native append and replaceChildren write it as the text "null" (the editor report read "not valid JSONnull")', () => {
  const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(new URL('src', root).pathname);
  const bad = [];
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/\.(replaceChildren|append|prepend|before|after|replaceWith)\(/g)) {
      let i = m.index + m[0].length; let depth = 1; const args = []; let cur = ''; let q = null;
      for (; i < s.length && depth; i++) {
        const ch = s[i];
        if (q) { cur += ch; if (ch === q && s[i - 1] !== '\\') q = null; continue; }
        if (ch === "'" || ch === '"' || ch === '`') { q = ch; cur += ch; continue; }
        if ('([{'.includes(ch)) depth++;
        if (')]}'.includes(ch)) depth--;
        if (depth === 1 && ch === ',') { args.push(cur); cur = ''; continue; }
        if (depth) cur += ch;
      }
      args.push(cur);
      if (args.some((a) => /(^|[?:]\s*)null\s*$/.test(a.trim()))) bad.push(`${f.split('/src/')[1]}:${s.slice(0, m.index).split('\n').length}`);
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(read('src/ui/replay.js').includes('explanation(c)].filter(Boolean));'), 'the replay reveal drops a missing explanation');
});

test('finding: hammering a kept round past its limits, or tampering it, never gives more than the limits', () => {
  const m = data.missionsById.m03; const cards = m.referenceBuilds.find((b) => b.expect.pass).cards;
  const R0 = { ...setApproach(newRound(m, 'abc'), 'workflow'), cards };
  const cases = { negDeploys: { deploys: -100 }, hugeDeploys: { deploys: 1e9 }, badSandboxes: { sandboxes: [null, 5, {}] }, badLastRun: { lastRun: { kind: 'main', trace: null } }, badTimer: { timer: { minutes: 'x', endsAt: 'y' } }, badMicro: { sandboxMicro: 'lots', sandboxHalfDays: -9 }, badTutorial: { tutorial: { step: 5 } }, badApproach: { approach: 'constructor' }, unknownCards: { cards: ['nope', ...cards, ...cards, '__proto__'] } };
  for (const [name, patch] of Object.entries(cases)) {
    const r = cleanRounds({ m03: { ...R0, ...patch } }, ids, cardIds).m03;
    if (!r) continue; // dropped: a fresh round is made when the mission opens
    assert.ok(r.deploys >= 0 && r.deploys <= MAX_DEPLOYS, name);
    assert.deepEqual(r.cards, [...new Set(r.cards)].filter((c) => data.cardsById[c]), name);
    let x = r; for (let i = 0; i < 10; i++) if (canDeploy(x, m, data).ok) x = deploy(x, m, data);
    assert.ok(x.deploys <= MAX_DEPLOYS, name);
  }
});
