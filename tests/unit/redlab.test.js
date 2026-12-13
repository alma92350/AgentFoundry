// Red-team lab extensions, for a blue team that learns from red: the risk that stays in a good build, the same
// red cards on the reference builds, patch and replay, two-card chains, an instructor's class hand, the attack report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse } from '../../src/engine/index.js';
import { runRound, chainsIn } from '../../src/engine/redblue.js';
import { residualRisk, referenceCompare, referencePair, patchOptions, handCode, parseHand, RISK_SEEDS, SHARED_HAND_MAX } from '../../src/engine/redlab.js';
import { attackReport } from '../../src/export/redreport.js';
import { crossCheck } from '../../src/data/validate.js';
import { parseHash } from '../../src/router.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const { data } = await loadData();
const mission = (id) => data.missions.find((x) => x.id === id);
const build = (m, id) => m.referenceBuilds.find((b) => b.id === id).cards;
const tr = (S) => (k, p = {}) => (S[k] === undefined ? `⟦${k}⟧` : S[k].replace(/\{(\w+)\}/g, (_, x) => p[x] ?? ''));
const missing = (a) => a.warnings.filter((w) => w.code === 'missing_need').length;
const both = (keys) => { for (const k of keys) { assert.ok(en[k], `en ${k}`); assert.ok(fr[k], `fr ${k}`); } };

test('X1: even a good build has risk: red cards that still land on a passing build are listed, worst first, with the fix', () => {
  // The checked team that passes m11 still lets a poisoned hand-off through now and then (m06 lost its team build in the split).
  const m11 = mission('m11');
  const risk = residualRisk({ cards: build(m11, 'fanout_checked'), mission: m11, data });
  assert.ok(risk.some((x) => x.event === 'poisoned_handoff'), 'the hidden weakness of the checked team');
  const m10 = residualRisk({ cards: build(mission('m16'), 'self_hosted_reserved'), mission: mission('m16'), data }); // the self-hosted chat build moved from m10 to m16
  assert.ok(m10.some((x) => x.event === 'off_policy_post'), 'public posting stays a risk in a passing self-hosted chat build without an egress allow-list');
  for (const r of [risk, m10]) for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].damage >= r[i].damage);
  for (const x of risk) { assert.ok(x.landed > 0 && x.landed <= x.of); assert.equal(x.of % RISK_SEEDS.length, 0); assert.ok(en[`exp.${x.event}.stop`]); }
  assert.deepEqual(residualRisk({ cards: build(m11, 'fanout_checked'), mission: m11, data }), risk, 'deterministic');
  assert.deepEqual(residualRisk({ cards: ['no_such_card'], mission: m11, data }), []);
  both(['debrief.risk.title', 'debrief.risk.intro', 'debrief.risk.pass_note', 'debrief.risk.button', 'debrief.risk.line', 'debrief.risk.none']);
  const src = read('src/ui/debrief.js');
  for (const k of ['residualRisk', 'risk-run', 'risk-pass', 'debrief.risk.pass_note', 'red.blue_fix']) assert.ok(src.includes(k), k);
});

test('X2: the same red cards on the best and weakest reference builds show why the good build is built that way', () => {
  for (const m of data.missions) {
    const { best, weak } = referencePair(m, data);
    assert.ok(best?.expect.pass && analyse(best.cards, data, m).ok, `${m.id} best`);
    assert.ok(weak && !weak.expect.pass && analyse(weak.cards, data, m).ok, `${m.id} weak`);
  }
  const m = mission('m06');
  const res = referenceCompare({ cards: build(m, 'agent_shared_account'), mission: m, data, seed: 'x2', plays: ['rights_overreach'] });
  assert.deepEqual(res.map((x) => x.role), ['yours', 'best', 'weak']);
  const by = Object.fromEntries(res.map((x) => [x.role, x]));
  assert.ok(by.weak.damage > by.best.damage, 'the weak reference takes more damage than the best');
  assert.ok(by.yours.landed.includes('rights_overreach'));
  both(['red.ref.title', 'red.ref.intro', 'red.ref.button', 'red.ref.yours', 'red.ref.best', 'red.ref.weak', 'red.ref.landed', 'red.ref.nothing']);
  assert.ok(read('src/ui/redteam.js').includes('referenceCompare'));
});

test('X3: patch and replay: one-card changes replayed on the same red cards and cases; none hides damage by dropping a need', () => {
  const m = mission('m06'); const cards = build(m, 'agent_shared_account');
  const p = patchOptions({ cards, mission: m, data, seed: 'a', plays: ['rights_overreach'] });
  assert.ok(p.before > 0 && p.options.length > 0);
  const top = p.options[0];
  assert.deepEqual([top.kind, top.add, top.remove], ['swap', 'delegated_rights', 'shared_account']);
  assert.equal(top.after, 0); assert.equal(top.passes, true);
  for (const mid of ['m08', 'm10', 'm12', 'm13']) {
    const mm = mission(mid); const weak = referencePair(mm, data).weak.cards; const start = missing(analyse(weak, data, mm));
    const plays = [...new Set([...mm.deck.map((d) => d.event)])].slice(0, 3);
    const q = patchOptions({ cards: weak, mission: mm, data, seed: 'x3', plays });
    for (const o of q.options) {
      assert.ok(o.after < q.before, `${mid}: a patch cuts damage`);
      assert.ok(missing(analyse(o.cards, data, mm)) <= start, `${mid}: ${o.add} does not drop a need`);
      assert.equal(['x3', 'x3~1', 'x3~2'].reduce((n, sd) => n + runRound({ cards: o.cards, mission: mm, data, seed: sd, plays }).damage, 0), o.after, 'the replay is the same red cards on the same cases, over PATCH_RUNS runs');
    }
    for (let i = 1; i < q.options.length; i++) assert.ok(Number(q.options[i - 1].passes) >= Number(q.options[i].passes), 'patches that pass the mission come first');
  }
  const good = mission('m06').referenceBuilds.find((b) => b.expect.pass).cards;
  assert.deepEqual(patchOptions({ cards: good, mission: m, data, seed: 'x3', plays: ['rights_overreach'] }).options, [], 'nothing to patch when nothing landed');
  both(['red.patch.title', 'red.patch.intro', 'red.patch.button', 'red.patch.add', 'red.patch.swap', 'red.patch.none', 'red.patch.passes', 'red.patch.fails']);
  assert.ok(read('src/ui/redteam.js').includes('patchOptions'));
});

test('X4: two-card chains: when both land in one round the second does more harm, and the chain says why', () => {
  const chained = data.events.filter((e) => e.chain);
  assert.ok(chained.length >= 3);
  for (const e of chained) { assert.equal(e.family, 'attack'); assert.equal(data.eventsById[e.chain.then].family, 'attack'); both([`chain.${e.id}`]); }
  const fake = [{ event: 'token_leak_injection', damage: 3 }, { event: 'hacked_account', damage: 3 }, { event: 'secret_exposed', damage: 0 }];
  assert.deepEqual(chainsIn(fake, data), [{ first: 'token_leak_injection', then: 'hacked_account', bonus: 2 }]);
  assert.deepEqual(chainsIn(fake.slice(0, 1), data), [], 'one card alone is no chain');
  const m = mission('m10'); const plays = ['secret_exposed', 'hacked_account'];
  const r = runRound({ cards: build(m, 'one_adapter_filter'), mission: m, data, seed: 'x', plays });
  assert.ok(r.chains.some((c) => c.first === 'secret_exposed'));
  assert.equal(r.damage, r.results.reduce((n, x) => n + x.damage, 0) + r.chains.reduce((n, c) => n + c.bonus, 0));
  const good = runRound({ cards: build(m, 'separated_vault_gate'), mission: m, data, seed: 'x', plays });
  assert.deepEqual(good.chains, [], 'the good build breaks the chain');
  const bad = data.events.map((e) => (e.id === 'secret_exposed' ? { ...e, chain: { then: 'forgotten_rule', bonus: 2 } } : e));
  const errs = crossCheck({ cards: { cards: data.cards }, events: { events: bad }, prices: { models: [] }, missions: [] }, en);
  assert.ok(errs.some((x) => /secret_exposed: a chain links two different attacks/.test(x)));
  assert.ok(read('src/ui/redteam.js').includes("'red-chain'"));
  both(['red.chain']);
});

test('X5: an instructor shares a fixed red hand as a link; every table plays the same cards against its own build', () => {
  assert.equal(handCode(['a', 'b', 'a']), 'a,b');
  assert.deepEqual(parseHand('hacked_account,nope,hacked_account,secret_exposed', data), ['hacked_account', 'secret_exposed']);
  assert.equal(parseHand('', data), null); assert.equal(parseHand(undefined, data), null); assert.equal(parseHand('nope', data), null);
  assert.equal(parseHand(data.events.map((e) => e.id).join(','), data).length, SHARED_HAND_MAX);
  const ids = ['token_leak_injection', 'hacked_account'];
  const route = parseHash(`#/redteam/m10?hand=${handCode(ids)}`);
  assert.equal(route.params.missionId, 'm10');
  assert.deepEqual(parseHand(route.query.hand, data), ids);
  const src = read('src/ui/redteam.js');
  for (const k of ['route.query?.hand', 'red-share', 'red-shared', 'instructor']) assert.ok(src.includes(k), k);
  both(['red.shared', 'red.share.button', 'red.share.label']);
});

test('X6: the attack report is Markdown with each round, why each card landed or held, chains and blue\'s fixes', () => {
  const m = mission('m10'); const cards = build(m, 'one_adapter_filter'); const plays = ['secret_exposed', 'hacked_account'];
  const r = runRound({ cards, mission: m, data, seed: 'x', plays });
  const log = [{ red: 'A', blue: 'B', adaptive: false, plays, results: r.results, chains: r.chains, damage: r.damage, blueScore: 40 }, { red: 'B', blue: 'A', adaptive: true, plays: ['off_policy_post'], results: [], chains: [], damage: 0, blueScore: 80 }];
  for (const S of [en, fr]) {
    const md = attackReport({ t: tr(S), mission: m, log, cards });
    assert.ok(!md.includes('⟦'), `no missing string: ${md.match(/⟦[^⟧]*⟧/)?.[0]}`);
    assert.ok(md.startsWith(`# ${S['redrep.title']}`));
    assert.ok(md.includes(tr(S)('redrep.round', { n: 2 })));
    assert.ok(md.includes(S['exp.hacked_account.stop']), 'blue\'s fix for what landed');
    assert.ok(md.includes(S['chain.secret_exposed']), 'the chain and why');
    assert.ok(md.includes(S['redrep.lessons']));
  }
  assert.ok(attackReport({ t: tr(en), mission: m, log: [log[1]], cards }).includes(en['redrep.none']));
  assert.ok(read('src/ui/redteam.js').includes('attackReport'));
  both(['redrep.button', 'redrep.title', 'redrep.round', 'redrep.adaptive', 'redrep.lessons', 'redrep.none', 'redrep.note']);
});

test('X7: two-card patches: tried only when no single change makes the build pass, and kept only when better than every single change', async () => {
  const { PAIR_TRIES } = await import('../../src/engine/redlab.js');
  assert.ok(PAIR_TRIES > 0);
  const m = mission('m09'); const cards = build(m, 'agent_host_shell');
  const plays = ['destructive_command', 'malicious_package'];
  const p = patchOptions({ cards, mission: m, data, seed: 's', plays, approach: m.bestApproach });
  const top = p.options[0];
  assert.equal(top.kind, 'two'); assert.equal(top.steps.length, 2); assert.equal(top.after, 0, 'a two-card fix that stops the damage');
  assert.deepEqual(top.steps.map((x) => x.add).sort(), ['code_sandbox', 'lockfile_pin']);
  const singles = patchOptions({ cards, mission: m, data, seed: 's', plays, approach: m.bestApproach, limit: 999 }).options.filter((o) => o.steps.length === 1);
  assert.ok(!singles.some((o) => o.passes), 'no single change was enough');
  for (const o of p.options.filter((x) => x.kind === 'two')) {
    assert.ok(o.passes || o.after < Math.min(p.before, ...singles.map((x) => x.after)), 'a pair beats every single change');
    assert.ok(missing(analyse(o.cards, data, m)) <= missing(analyse(cards, data, m)));
    const [a, b] = o.steps; assert.notEqual(b.remove, a.add, 'the second change does not undo the first');
  }
  // when a single change already passes, no pairs are offered
  const m06 = mission('m06');
  const q = patchOptions({ cards: build(m06, 'agent_shared_account'), mission: m06, data, seed: 'a', plays: ['rights_overreach'], limit: 999 });
  assert.ok(q.options.some((o) => o.passes) && q.options.every((o) => o.steps.length === 1));
  assert.deepEqual(patchOptions({ cards, mission: m, data, seed: 's', plays, approach: m.bestApproach }), p, 'deterministic');
  const src = read('src/ui/redteam.js');
  for (const k of ["'two'", 'red.patch.two', 'red.patch.step.add', 'red.patch.step.swap']) assert.ok(src.includes(k), k);
  both(['red.patch.two', 'red.patch.step.add', 'red.patch.step.swap']);
});

test('X8: m10: a split adapter (read-only reader, templated poster) is a patch, and the templated poster cuts off-policy posting', () => {
  const ev = data.eventsById.off_policy_post;
  assert.ok(ev.reducers.some((r) => r.tag === 'templated' && r.bp < 0), 'a templated poster cannot say anything off-template');
  assert.ok(data.cardsById.chat_poster.tags.includes('templated'));
  const m = mission('m10'); const plays = ['token_leak_injection', 'off_policy_post', 'poisoned_handoff'];
  const base = build(m, 'one_adapter_prompt_rule');
  const vault = base.map((x) => (x === 'credentials_in_context' ? 'secret_vault' : x));
  const split = [...vault.filter((x) => x !== 'chat_adapter_rw'), 'chat_reader', 'chat_poster'];
  for (const seed of ['s', 'a', 'b']) assert.ok(runRound({ cards: split, mission: m, data, seed, plays }).damage <= runRound({ cards: vault, mission: m, data, seed, plays }).damage, 'the split never does worse');
  assert.ok(residualRisk({ cards: split, mission: m, data }).every((x) => x.event !== 'off_policy_post') || residualRisk({ cards: vault, mission: m, data }).find((x) => x.event === 'off_policy_post').damage > residualRisk({ cards: split, mission: m, data }).find((x) => x.event === 'off_policy_post').damage);
  for (const id of ['one_adapter_prompt_rule', 'one_adapter_filter']) {
    const p = patchOptions({ cards: build(m, id), mission: m, data, seed: 's', plays, approach: 'agent' });
    const top = p.options[0];
    assert.equal(top.passes, true);
    const vaultOnly = p.options.find((o) => o.steps.length === 1 && o.add === 'secret_vault');
    assert.ok(!vaultOnly || top.after < vaultOnly.after, `${id}: vault and split beat the vault alone`);
    const kinds = top.steps.map((x) => x.kind).sort();
    assert.deepEqual(kinds, ['split', 'swap']);
    const sp = top.steps.find((x) => x.kind === 'split');
    assert.deepEqual([sp.remove, [sp.add, sp.add2].sort()], ['chat_adapter_rw', ['chat_poster', 'chat_reader']]);
    assert.ok(top.cards.includes('secret_vault') && !top.cards.includes('chat_adapter_rw'));
    assert.ok(p.options.filter((o) => o.passes).every((o) => o.after >= top.after));
  }
  const src = read('src/ui/redteam.js');
  for (const k of ["'split'", 'red.patch.split', 'red.patch.step.split']) assert.ok(src.includes(k), k);
  both(['red.patch.split', 'red.patch.step.split']);
});
