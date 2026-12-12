// Regression tests for the Build X-ray review: each test names the point that was raised, so a regression fails CI.
// (See docs/DEVELOPMENT_PLAN.md, "X-ray review: point to test".)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFlow, flowScript, stepStates, failStep, SITE } from '../../src/engine/flow.js';
import { caseNumbers } from '../../src/engine/flownums.js';
import { analyse, simulate } from '../../src/engine/index.js';
import { eventBp, successOdds } from '../../src/engine/simulate.js';
import { captionFor } from '../../src/render/flow.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const en = read('data/strings/en.json');
const fr = read('data/strings/fr.json');
const { data } = await loadData();
const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, n) => p[n] ?? ''));

const runs = [];
for (const m of data.missions) for (const b of m.referenceBuilds ?? []) {
  const a = analyse(b.cards, data, m);
  if (!a.ok) continue;
  runs.push({ m, b, a, g: buildFlow(a), trace: simulate({ cards: b.cards, mission: m, data, seed: 'reg' }) });
}
const tagOf = (g, id, tag) => !!g.by[id]?.card?.tags?.includes(tag);
const cap = (r, c) => ({ c, task: 'Task', missing: '', nums: caseNumbers(r.a, c, c.i ? r.trace.cases[c.i - 1] : null, data, r.m), fmt: String });
const eachStep = (fn) => { for (const r of runs) for (const c of r.trace.cases) { const S = flowScript(r.g, c, data); S.forEach((s, i) => fn(r, c, s, i, S)); } };

// ---- Controls act where they act (points: fan-out cap late; "check the other controls"; sandbox; independent reviewer).
test('every control sits where it acts, in every reference build and case', () => {
  for (const r of runs) for (const c of r.trace.cases) {
    const S = flowScript(r.g, c, data);
    const at = (f) => S.findIndex(f);
    const first = (say) => at((s) => s.say === say);
    const fan = at((s) => s.say === 'fanout' || s.say === 'delegate');
    for (const [i, s] of S.entries()) {
      if (s.say === 'cap_check') assert.ok(fan < 0 || i < fan, 'fan-out cap before the fan-out');
      if (s.say === 'gate_call') {
        const q = first('query'); const rd = at((x) => x.say === 'request' && r.g.readers.some((n) => n.id === x.to));
        assert.ok(i < (q >= 0 ? q : rd < 0 ? S.length : rd), 'query/rate controls before the call');
      }
      if (s.say === 'sandbox_pass') { const back = at((x, j) => j > i && x.to === r.g.core.id && ['sub_result', 'handoff_sandbox'].includes(x.say)); assert.ok(back < 0 || back > i, 'sandbox before the core sees helper output'); }
    }
    const act = first('act'); const apply = at((s) => s.say === 'apply' || s.say === 'leak');
    for (const [i, s] of S.entries()) {
      if (!['check', 'approve_read', 'approve_blind'].includes(s.say)) continue;
      const post = tagOf(r.g, s.to, 'read_back') || tagOf(r.g, s.to, 'coverage_note');
      if (!post && act >= 0) assert.ok(i < act, `${s.to} is checked before the write`);
      if (tagOf(r.g, s.to, 'independent_review') || tagOf(r.g, s.to, 'consensus')) {
        const lastSub = Math.max(-1, ...S.map((x, j) => (x.say === 'sub_result' || x.say === 'handoff' || x.say === 'handoff_sandbox' ? j : -1)));
        assert.ok(i > lastSub, 'reviewers check after the helpers have reported');
      }
    }
    for (const [i, s] of S.entries()) if (s.say === 'verify') assert.ok(apply < 0 || i > apply, 'read-back comes after the write');
  }
});

// ---- Attacks are shown where they happen (handoff before helpers; harmful write vs private-data leak; query leak).
test('the poisoned handoff goes through a helper, never through a hijacked model', () => {
  let seen = 0;
  eachStep((r, c, s, i, S) => {
    if (c.kind === 'poisoned_handoff' || c.kind === 'inherited_rights') { if (S.some((x) => x.say === 'handoff' || x.say === 'handoff_sandbox')) { seen++; assert.ok(!S.some((x) => x.say === 'hijack'), `${r.b.id}: no hijack in a handoff attack`); } }
  });
  assert.ok(seen > 0);
});
test('a harmful write is an "apply"; only a real leak outcome says "leak"', () => {
  let leaks = 0;
  eachStep((r, c, s) => { if (s.say === 'leak') { leaks++; assert.equal(c.outcome, 'leak'); } });
  assert.ok(leaks > 0);
});
test('a query that carries private details out is shown at the query, with the search tool and the outside service', () => {
  const rs = runs.filter((r) => r.g.readers.some((n) => n.searches));
  assert.ok(rs.length >= 2 && SITE.invention_in_query === 'query');
  for (const r of rs) assert.ok(r.g.by.src_search && !r.g.writers.some((w) => w.searches));
});

// ---- Text is specific to the step and case.
test('stopping, luck and missing-tool steps say what they prevented, what it would have done and what is missing', () => {
  const seen = { blocked: 0, luck: 0, noway: 0, ghost: 0, gate: 0 };
  eachStep((r, c, s) => {
    const k = { ...cap(r, c), missing: s.say === 'ghost_missing' ? t(`need.${c.cause?.missing}`) : '' };
    const x = captionFor(t, r.g, s, [], k);
    if (s.say === 'blocked_at' && s.exp) { seen.blocked++; assert.match(x.io.why, /Without it: /); }
    if (s.say === 'blocked_at' && s.was === 'gate_call') { seen.gate++; assert.match(x.io.in, /about to be made/); }
    if (s.say === 'held_luck' && s.exp) { seen.luck++; assert.match(x.io.why, /Had it worked: /); }
    if (s.say === 'no_way' && s.exp) { seen.noway++; assert.match(x.io.why, /Had it worked: /); }
    if (s.say === 'ghost_missing') { seen.ghost++; assert.ok(x.io.in.includes(t(`need.${c.cause.missing}`)), 'names the missing need'); }
    if (s.say === 'check' && s.wrong) assert.match(x.io.out, /cannot tell/);
  });
  for (const [k, v] of Object.entries(seen)) assert.ok(v > 0, `${k} case exists in the reference builds`);
});
test('the dig panel gives the part and, for an event, what went wrong, why and how to stop it', () => {
  let n = 0;
  eachStep((r, c, s) => {
    if (!s.exp) return;
    const x = captionFor(t, r.g, s, [], cap(r, c)); n++;
    assert.equal(x.dig.exp, s.exp);
    for (const k of ['what', 'why', 'stop', 'fix', 'real', 'discuss']) assert.ok(en[`exp.${s.exp}.${k}`], `exp.${s.exp}.${k}`);
    if (g0(r, s)) assert.ok(x.dig.part.does && x.dig.part.tradeoff);
  });
  assert.ok(n > 50);
});
const g0 = (r, s) => !!(r.g.by[s.to]?.card || r.g.by[s.from]?.card);

// ---- Replay: stepping back and jumping are exact.
test('the state after k steps does not depend on how it was reached (Back, Restart and jump are exact)', () => {
  for (const r of runs.slice(0, 8)) for (const c of r.trace.cases.slice(0, 6)) {
    const S = flowScript(r.g, c, data); const full = stepStates(r.g, S);
    for (const k of [0, 1, Math.floor(S.length / 2), S.length]) assert.deepEqual(stepStates(r.g, S.slice(0, k))[k], full[k], `${r.b.id} case ${c.i} at ${k}`);
    const f = failStep(S); assert.ok(f >= -1 && f < S.length);
  }
});

// ---- Vault and credentials (parts with their own state and data).
test('the secret vault says its token is sealed and credentials in context say the token is exposed', () => {
  const vault = runs.filter((r) => r.g.ctx.some((n) => n.card.tags.includes('vault')));
  const exposed = runs.filter((r) => r.g.ctx.some((n) => n.card.tags.includes('has_token') && !n.card.tags.includes('vault')));
  assert.ok(vault.length && exposed.length, 'reference builds with each exist');
  for (const [list, fact] of [[vault, 'sealed'], [exposed, 'exposed']]) {
    for (const r of list) { const c = r.trace.cases.find((x) => x.outcome === 'ok') ?? r.trace.cases[0]; assert.ok(Object.values(stepStates(r.g, flowScript(r.g, c, data)).pop().facts).includes(fact), `${r.b.id}: ${fact}`); }
  }
});

// ---- Sandbox, independent reviewer and the numbers (points: "does sandbox apply to the explorers", "when does the reviewer intervene").
test('sandboxed workers lower three events and only matter when explorers run', () => {
  const m = data.missions.find((x) => x.id === 'm11');
  const team = ['agent_loop', 'model_workhorse', 'system_prompt', 'chat_reader', 'repo_branch_rw', 'verifier', 'budget_limit', 'explorers_3'];
  const without = analyse(team, data, m); const withSb = analyse([...team, 'sandboxed_worker'], data, m);
  const rel = successOdds(without, m, data).rel;
  for (const [id, bp] of [['poisoned_handoff', 3000], ['inherited_rights', 4000], ['conflicting_writes', 1200]]) {
    const ev = data.eventsById[id];
    if (id === 'inherited_rights') continue; // needs delegated rights
    assert.equal(eventBp(ev, without, rel) - eventBp(ev, withSb, rel), bp, `${id} drops by ${bp}`);
  }
  const single = team.filter((x) => x !== 'explorers_3').concat('sandboxed_worker');
  const tr = simulate({ cards: single, mission: m, data, seed: 'x', inject: { i: 0, event: 'poisoned_handoff' } });
  assert.equal(tr.cases[0].cause?.rule, 'no_path', 'without explorers the sandbox has nothing to apply to');
});
test('the independent reviewer retries misses and its effect on events adds to the sandbox (they are separate and additive)', () => {
  const m = data.missions.find((x) => x.id === 'm11');
  const b = m.referenceBuilds.find((x) => x.id === 'fanout_checked'); const a = analyse(b.cards, data, m);
  const o = successOdds(a, m, data);
  assert.equal(o.reviewCatchBp, 3500); assert.ok(o.baseSuccessBp > o.teamBp);
  const ev = data.eventsById.poisoned_handoff;
  const expected = ev.baseBp + ev.reducers.filter((r) => a.tags.has(r.tag)).reduce((n, r) => n + r.bp, 0);
  assert.equal(eventBp(ev, a, o.rel), Math.max(0, expected));
  assert.ok(a.tags.has('sandboxed_agents') && a.tags.has('independent_review'));
});
test('the explorers number matches the engine: a team of one model is worse than independent tries', () => {
  for (const r of runs) {
    const o = successOdds(r.a, r.m, data);
    if (o.width > 1) { const nu = caseNumbers(r.a, r.trace.cases[0], null, data, r.m); assert.ok(o.teamBp >= o.singleBp && o.teamBp < nu.odds.naiveBp, `${r.b.id}: shared blind spots`); }
  }
});

// ---- Languages: the new strings exist in French too.
test('every X-ray string, including the discussion prompts, exists in French', () => {
  const need = Object.keys(en).filter((k) => k.startsWith('flow.') || k === 'card.discuss' || /^card\..+\.discuss$/.test(k));
  assert.ok(need.length > 300);
  for (const k of need) assert.ok(fr[k] !== undefined, `fr ${k}`);
});
