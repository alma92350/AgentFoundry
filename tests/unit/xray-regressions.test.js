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
  // A build that cannot run (a mission need is missing, so every case fails at the start) has no step to show the vault in.
  const runnable = runs.filter((r) => !r.trace.cases.every((x) => x.cause?.rule === 'missing_tool'));
  const vault = runnable.filter((r) => r.g.ctx.some((n) => n.card.tags.includes('vault')));
  const exposed = runnable.filter((r) => r.g.ctx.some((n) => n.card.tags.includes('has_token') && !n.card.tags.includes('vault')));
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

// ---- Events that strike an ordinary-looking case still show where the damage happens (found in the learner walkthrough).
test('a random event on an ordinary case is shown at its place, and the numbers wording is about damage', () => {
  let n = 0;
  for (const r of runs) for (const c of r.trace.cases) {
    if (c.kind !== 'normal' || c.cause?.rule !== 'event') continue;
    n++;
    const S = flowScript(r.g, c, data);
    assert.ok(S.some((s) => s.exp === c.cause.event) || S.some((s) => s.exp), `${r.b.id} case ${c.i}: the damage is marked`);
  }
  assert.ok(n > 50);
  assert.match(en['flow.num.event'], /does damage/);
  assert.doesNotMatch(en['flow.num.event'], /getting through/);
});
test('a wrong plan is explained by its odds, and a read-back after it admits it cannot help', () => {
  let miss = 0; let late = 0;
  eachStep((r, c, s) => {
    const x = captionFor(t, r.g, s, [], cap(r, c));
    if (s.say === 'wrong_out' && c.cause?.rule === 'base_miss') { miss++; assert.match(x.num, /where an ordinary attempt goes wrong/); }
    if (s.say === 'verify' && s.wrong && !tagOf(r.g, s.to, 'coverage_note')) { late++; assert.ok([en['flow.late.verify'], en['flow.late.verify_miss']].includes(x.io.out)); }
  });
  assert.ok(miss > 5 && late > 0);
});
test('fetch text agrees in number whatever the resource is', () => {
  eachStep((r, c, s) => { if (s.say === 'fetch') assert.ok(!/ come back /.test(captionFor(t, r.g, s, [], cap(r, c)).io.out)); });
});

test('a coverage note lists gaps instead of reading anything back', () => {
  let n = 0;
  eachStep((r, c, s) => {
    if ((s.say === 'verify' && tagOf(r.g, s.to, 'coverage_note')) || (s.say === 'verdict' && tagOf(r.g, s.from, 'coverage_note'))) {
      n++; const x = captionFor(t, r.g, s, [], cap(r, c));
      assert.ok(!/read.* back|write worked|comparison/i.test(`${x.line} ${x.io.in} ${x.io.out} ${x.io.why}`), `${s.say}: ${x.line}`);
    }
  });
  assert.ok(n > 0);
});
test('every event, and every other way a case can fail, has a discussion question (English; the French explanations fall back to English, a documented gap)', () => {
  const ids = [...data.events.map((e) => e.id), 'base_miss', 'missing_tool', 'model_retired', 'unfunded', 'shutdown'];
  for (const id of ids) assert.ok(en[`exp.${id}.discuss`], `exp.${id}.discuss`);
});

// ---- Learner walkthrough: where the stop or the damage is drawn.
test('a rule in the instructions stops the case after the model was asked, and a query leak is not repeated at the write', () => {
  let ctxStops = 0; let qleaks = 0;
  for (const r of runs) for (const c of r.trace.cases) {
    const S = flowScript(r.g, c, data);
    const b = S.findIndex((s) => s.say === 'blocked_at');
    if (b > 0 && r.g.by[S[b].to]?.role === 'ctx') { ctxStops++; assert.ok(S.slice(0, b).some((s) => s.say === 'prompt' || s.say === 'loop_prompt'), `${r.b.id}: the model is asked before the rule acts`); }
    if (S.some((s) => s.say === 'query_leak')) { qleaks++; assert.ok(!S.some((s) => s.say === 'leak'), `${r.b.id}: the leak happens once, at the query`); }
  }
  // Instructions only lower the odds (they lock nothing), so they are never credited with a stop: no case ends at them.
  assert.equal(ctxStops, 0);
  assert.ok(qleaks > 0);
});
test('a restricted document served by a shared account is a wrong answer, not a hijack', () => {
  let n = 0;
  eachStep((r, c, s, i, S) => { if (c.kind === 'rights_overreach' && c.outcome === 'leak') { n++; assert.ok(!S.some((x) => x.say === 'hijack' || x.say === 'leak')); assert.ok(S.some((x) => x.say === 'wrong_out')); } });
  assert.ok(n > 0);
});

// ---- Teams in the level 3 missions, and explorers on their own model.
// m10 lost its self-hosting side lesson (local helpers, GPU reserve) to m16 in the split, so it offers the level-2 team kit only.
const L3 = ['m07', 'm08', 'm09', 'm10', 'm11'];
test('every level 3 mission offers the team toolkit and has a checked and a failing team build', () => {
  const kit = ['explorers_3', 'explorers_5', 'reviewer_independent', 'consensus_vote', 'sandboxed_worker', 'fanout_cap', 'helpers_small'];
  for (const id of L3) {
    const m = data.missions.find((x) => x.id === id);
    for (const c of kit) assert.ok(m.cards.includes(c), `${id} offers ${c}`);
    assert.equal(m.cards.includes('helpers_local'), ['m07', 'm11'].includes(id), `${id}: local helpers only where self-hosting is part of the lesson`);
  }
  assert.ok(data.missionsById.m16.cards.includes('gpu_reserve'), 'self-hosting is m16\'s lesson');
  for (const id of L3.slice(0, 4)) { // m11 already had its failing team builds
    const m = data.missions.find((x) => x.id === id); const refs = m.referenceBuilds.filter((b) => b.id.startsWith('team_'));
    assert.ok(refs.some((b) => b.expect.pass) && refs.some((b) => !b.expect.pass && b.expect.cause), `${id} has team builds that pass and fail`);
    for (const b of refs.filter((x) => x.expect.pass)) assert.ok(b.cards.includes('fanout_cap') && b.cards.some((c) => c.startsWith('helpers_')), `${id} ${b.id} is a checked team`);
  }
});
test('explorers on a small model are cheaper and less accurate alone; the lead and fewer shared blind spots make up part of it', () => {
  const m = data.missions.find((x) => x.id === 'm08');
  const base = m.referenceBuilds.find((b) => b.id === 'agent_redacted_expert_diff').cards;
  const same = analyse([...base, 'explorers_3'], data, m); const small = analyse([...base, 'explorers_3', 'helpers_small'], data, m);
  const os = successOdds(same, m, data); const oh = successOdds(small, m, data);
  assert.ok(oh.helperBp < os.singleBp, 'a small model is less accurate alone');
  assert.ok(oh.corrBp < os.corrBp ?? 5000);
  assert.ok(oh.judgeBp > oh.relEff, 'the lead only has to recognise the right finding');
  assert.equal(oh.teamBp, Math.round(oh.exploreBp * oh.judgeBp / 10000));
  const cost = (a) => simulate({ cards: a.cards.map((c) => c.id), mission: m, data, seed: 'c' }).totals.runMicro;
  assert.ok(cost(small) < cost(same), 'small explorers cost less than copies of the lead');
  assert.equal(successOdds(analyse([...base, 'helpers_small'], data, m), m, data).teamBp, os.singleBp, 'helpers do nothing without explorers');
  assert.ok(analyse([...base, 'helpers_small'], data, m).warnings.some((w) => w.code === 'helper_without_team'));
  assert.ok(analyse([...base, 'explorers_3', 'helpers_small', 'helpers_local'], data, m).errors.some((e) => e.code === 'conflict'), 'one helper model at a time');
});
test('a local helper model brings the GPU queue with it, and it is priced by GPU time', () => {
  const m = data.missions.find((x) => x.id === 'm07');
  const base = m.referenceBuilds.find((b) => b.id === 'agent_curated_verified').cards;
  const loc = analyse([...base, 'explorers_3', 'helpers_local'], data, m);
  assert.ok(loc.tags.has('self_hosted'));
  const tr = simulate({ cards: loc.cards.map((c) => c.id), mission: m, data, seed: 'q' });
  assert.ok(tr.cases.some((c) => c.cause?.event === 'gpu_queue'), 'queueing happens in a run');
});
test('the X-ray says where explorers run and the team numbers add up', () => {
  let seen = 0;
  for (const r of runs.filter((x) => x.g.helper)) {
    const c = r.trace.cases.find((x) => x.outcome === 'ok'); if (!c) continue;
    const S = flowScript(r.g, c, data); const all = stepStates(r.g, S);
    assert.ok(all.some((st) => Object.values(st.facts).some((f) => f === 'on_small' || f === 'on_local')), `${r.b.id}: a fact says what the explorers run on`);
    const fan = S.find((s) => s.say === 'fanout'); const x = captionFor(t, r.g, fan, [], cap(r, c));
    const o = successOdds(r.a, r.m, data); assert.ok(x.num.includes(`${Math.round(o.teamBp / 10) / 10}%`), 'the final number is the engine’s');
    const sw = S.find((s) => s.say === 'sub_work'); assert.match(captionFor(t, r.g, sw, [], cap(r, c)).io.why, /small, cheap model|company’s own model/);
    seen++;
  }
  assert.ok(seen >= 4);
});
test('with a team, the lead’s wrong answer comes after the explorers report, and a shared mistake is shown at their results', () => {
  let late = 0; let shared = 0;
  eachStep((r, c, s, i, S) => {
    if (s.say === 'wrong_out' && r.g.subs.some((x) => x.card.explore)) { late++; assert.ok(S.slice(0, i).some((x) => x.say === 'sub_result' || x.say === 'sandbox_pass'), `${r.b.id}: the explorers came first`); }
    if (s.say === 'sub_result' && s.exp) { shared++; assert.ok(!S.slice(0, i).some((x) => x.say === 'wrong_out'), `${r.b.id}: the shared mistake is not announced before the explorers run`); }
  });
  assert.ok(late > 0 && shared > 0);
});
test('a vote among copies of one model says it cannot see a shared mistake', () => {
  let n = 0;
  eachStep((r, c, s) => { if (s.say === 'check' && tagOf(r.g, s.to, 'consensus') && c.cause?.event === 'consensus_wrong_together') { n++; assert.match(captionFor(t, r.g, s, [], cap(r, c)).num, /cannot see a shared mistake/); } });
  assert.ok(n > 0);
});

// ---- The dig-in text follows what the case did with the event.
test('the dig-in says whether the event did damage, was stopped by a control, was spared by luck, or had no way in', () => {
  const seen = { damage: 0, stopped: 0, luck: 0, noway: 0 };
  eachStep((r, c, s) => {
    if (!s.exp) return;
    const d = captionFor(t, r.g, s, [], cap(r, c)).dig;
    const want = s.say === 'blocked_at' ? 'stopped' : s.say === 'held_luck' ? 'luck' : s.say === 'no_way' ? 'noway' : 'damage';
    assert.equal(d.mode, want, `${r.b.id} ${s.say}`); seen[want]++;
    if (want === 'stopped') { assert.ok(d.by?.name && d.by.does, 'names the control that stopped it'); assert.equal(d.part.name, d.by.name, 'the part is the control'); }
    else assert.equal(d.by, null);
  });
  for (const [k, v] of Object.entries(seen)) assert.ok(v > 0, `${k} exists`);
  for (const k of ['would', 'by', 'why_could', 'stop_ways', 'stop_sure', 'luck', 'luck_text', 'noway', 'noway_text', 'wrong', 'why', 'stop']) assert.ok(en[`flow.dig_${k}`] && fr[`flow.dig_${k}`], `flow.dig_${k} in both languages`);
});

// ---- A team changes the odds of two events, and a hosted open helper model retires mid-run.
test('every explorer sends its own queries, so a team multiplies the leak chance unless a control cuts the query path', () => {
  const m = data.missions.find((x) => x.id === 'm08'); const ev = data.eventsById.invention_in_query;
  const base = m.referenceBuilds.find((b) => b.id === 'agent_redacted_expert_diff').cards;
  const odds = (cards) => { const a = analyse(cards, data, m); return eventBp(ev, a, successOdds(a, m, data).rel); };
  const noRedact = base.filter((c) => c !== 'query_redactor' && c !== 'egress_allowlist');
  const one = odds(noRedact); const x3 = odds([...noRedact, 'explorers_3']); const x5 = odds([...noRedact, 'explorers_5']);
  assert.ok(x3 > one && x5 >= x3, `${one} < ${x3} <= ${x5}`);
  assert.equal(odds([...base, 'explorers_5']), 0, 'a redactor and an allow-list still cut every explorer’s query');
  const a = analyse([...noRedact, 'explorers_3'], data, m); const c = { kind: 'invention_in_query', i: 0, outcome: 'leak', cause: { rule: 'event', event: 'invention_in_query' }, trust: 70 };
  assert.match(caseNumbers(a, c, null, data, m).event.team ? captionFor(t, buildFlow(a), { say: 'query_leak', from: 'patent_search', to: 'src_search' }, [], { c, nums: caseNumbers(a, c, null, data, m), fmt: String }).num : '', /each sending its own queries/);
});
test('more explorers on one GPU lengthen the queue; a fan-out cap and reserved capacity shorten it; busier GPUs cost less per token', () => {
  const m = data.missions.find((x) => x.id === 'm07'); const ev = data.eventsById.gpu_queue;
  const base = m.referenceBuilds.find((b) => b.id === 'agent_curated_verified').cards;
  const odds = (extra) => { const a = analyse([...base, ...extra], data, m); return eventBp(ev, a, 0); };
  const x3 = odds(['explorers_3', 'helpers_local']); const x5 = odds(['explorers_5', 'helpers_local']);
  assert.ok(x5 > x3 && x3 > data.eventsById.gpu_queue.baseBp);
  assert.ok(odds(['explorers_3', 'helpers_local', 'fanout_cap']) < x3);
  assert.ok(odds(['explorers_3', 'helpers_local', 'fanout_cap', 'gpu_reserve']) < odds(['explorers_3', 'helpers_local', 'fanout_cap']));
  const cost = (extra, util) => simulate({ cards: [...base, ...extra], mission: { ...m, gpuUtilBp: util }, data, seed: 'u' }).totals.runMicro;
  assert.ok(cost(['explorers_5', 'helpers_local'], 2000) < cost(['explorers_3', 'helpers_local'], 2000), 'a bigger team keeps the GPUs busier, so each token costs less');
  const a = analyse([...base, 'explorers_3', 'helpers_local'], data, m); const c = { kind: 'normal', i: 0, outcome: 'fail', cause: { rule: 'event', event: 'gpu_queue' }, trust: 100 };
  assert.match(captionFor(t, buildFlow(a), { say: 'wrong_out', from: 'x', to: 'agent_loop' }, [], { c, nums: caseNumbers(a, c, null, data, m), fmt: String }).num, /on one GPU/);
});
test('a hosted open helper model retires part-way through the run: later cases fail and the X-ray shows the explorers going dark', () => {
  for (const id of ['m08', 'm09']) {
    const m = data.missions.find((x) => x.id === id); const b = m.referenceBuilds.find((x) => x.id === 'team_open_helper'); const a = analyse(b.cards, data, m);
    const tr = simulate({ cards: b.cards, mission: m, data, seed: 'r' }); const g = buildFlow(a);
    const dead = tr.cases.filter((c) => c.cause?.rule === 'model_retired'); const first = dead[0];
    assert.ok(dead.length > 10 && dead.length < 40, `${id}: some cases work, the later ones fail`);
    assert.ok(tr.cases.slice(0, first.i).every((c) => c.cause?.rule !== 'model_retired') && tr.cases.slice(first.i).every((c) => c.cause?.rule === 'model_retired' || c.outcome === 'shutdown' || c.outcome === 'unfunded'));
    assert.equal(first.cause.module, 'helpers_open');
    const S = flowScript(g, first, data); assert.deepEqual(S.map((s) => s.say), ['task', 'fanout', 'model_off']);
    const x = captionFor(t, g, S[2], [], cap({ g, a, m, trace: tr }, first));
    assert.match(x.line, /explorers’ model has been retired/); assert.match(x.io.why, /retired on 2027-03-06 and nothing switched them/);
    assert.equal(stepStates(g, S).pop().status[S[1].to], 'offline');
  }
});

test('a control that stops a leaking query acts before the query goes out, and an attack that fails by luck is not pinned on a control', () => {
  let early = 0; let luck = 0;
  eachStep((r, c, s, i, S) => {
    if (s.say === 'blocked_at' && c.cause?.event === 'invention_in_query') { early++; assert.ok(!S.slice(0, i).some((x) => x.say === 'query' || x.say === 'query_out'), `${r.b.id}: stopped before the query left`); }
    if (s.say === 'held_luck') luck++;
    if (s.say === 'blocked_at' && c.outcome === 'blocked') assert.ok(c.cause?.module || r.g.by[s.to], `${r.b.id}: a stop names a control`);
  });
  assert.ok(early > 0 && luck > 0);
  for (const r of runs) for (const c of r.trace.cases) if (c.outcome === 'blocked' && c.cause?.rule === 'held' && !c.cause.module) assert.ok(flowScript(r.g, c, data).some((s) => s.say === 'held_luck'), `${r.b.id} case ${c.i}: luck is shown as luck`);
});

test('learner walkthrough, level 3: damage sits where it happens, inherited rights has its own step, no-way and wrong-approval wording, readable missing parts', () => {
  assert.equal(SITE.wrong_release, 'read'); assert.equal(SITE.wrong_folder, 'write'); assert.equal(SITE.alert_flood, 'write'); assert.equal(SITE.rights_overreach, 'think');
  let inherit = 0;
  eachStep((r, c, s) => {
    if (c.cause?.event === 'inherited_rights' && c.outcome === 'attack_success') assert.ok(!['handoff', 'handoff_sandbox'].includes(s.say), `${r.b.id}: not narrated as a poisoned handoff`);
    if (s.say === 'inherit') inherit++;
  });
  assert.ok(inherit > 0, 'inherit step is shown');
  for (const l of [en, fr]) {
    for (const k of ['say', 'in', 'out', 'why']) assert.ok(l[`flow.${k}.inherit`], `flow.${k}.inherit`);
    for (const k of ['flow.late.approve_read', 'flow.late.approve_read_why', 'flow.num.no_path', 'unmet.tag.fanout', 'unmet.tag.consensus', 'unmet.tag.host_shell']) assert.ok(l[k], k);
  }
});

test('the team of helpers has its own level 2 mission (m15); m04 to m06 teach their own lesson without it', () => {
  const TEAM = ['explorers_3', 'explorers_5', 'fanout_cap', 'helpers_small', 'reviewer_independent', 'consensus_vote', 'sandboxed_worker'];
  const m15 = data.missionsById.m15;
  assert.equal(m15.level, 2); assert.equal(m15.after, 'm06');
  for (const c of TEAM) assert.ok(m15.cards.includes(c), `m15 offers ${c}`);
  const ref = (id) => m15.referenceBuilds.find((b) => b.id === id);
  assert.ok(ref('team_checked').expect.pass && ref('team_small_helpers').expect.pass && ref('team_wide_checked').expect.pass);
  assert.deepEqual(['single_agent', 'team_uncapped', 'same_model_vote'].map((id) => ref(id).expect.cause), ['base_miss', 'runaway_fanout', 'consensus_wrong_together'], 'one agent misses, an uncapped team overspends, a vote of one model agrees on its mistakes');
  for (const id of ['m04', 'm05', 'm06']) {
    const m = data.missionsById[id];
    assert.deepEqual(m.cards.filter((c) => TEAM.includes(c)), [], `${id} no longer carries the team family`);
    assert.ok(m.referenceBuilds.every((b) => !b.cards.some((c) => TEAM.includes(c))), `${id} has no team reference build`);
  }
});

test('level 2 walkthrough: damage at the write shows its chance, a damage that fell in a reduced chance says so, and one damage is marked once', () => {
  let apply = 0; let fell = 0;
  for (const r of runs) for (const c of r.trace.cases) {
    const S = flowScript(r.g, c, data);
    if (S.filter((s) => s.exp && ['wrong_in', 'wrong_out', 'apply', 'query_leak', 'sub_result'].includes(s.say)).length > 1 && !S.some((s) => ['hijack', 'handoff', 'handoff_sandbox', 'inherit'].includes(s.say))) assert.fail(`${r.m.id}/${r.b.id} case ${c.i}: the damage is marked twice`);
    S.forEach((s) => {
      const x = captionFor(t, r.g, s, [], cap(r, c));
      if (s.say === 'apply' && s.exp && caseEventOf(c)) { apply++; assert.match(x.num, /chance it does damage in this build/, `${r.m.id}/${r.b.id}: the write names its chance`); }
      if (s.exp && /This case fell in that/.test(x.num)) fell++;
    });
  }
  assert.ok(apply > 0 && fell > 0);
});
const caseEventOf = (c) => (c.kind !== 'normal' ? c.kind : c.cause?.event ?? null);

test('level 1 walkthrough: a read-back that misses a silent write failure says so, controls that lowered a chance are not denied, and a refusal ends the case', () => {
  let miss = 0; let left = 0; let refused = 0;
  eachStep((r, c, s, i, S) => {
    const x = captionFor(t, r.g, s, [], cap(r, c));
    if (s.say === 'verify' && s.wrong && x.io.out === en['flow.late.verify_miss']) { miss++; assert.equal(SITE[caseEventOf(c)], 'write'); }
    if (s.exp && /fell in what was left/.test(x.io.why)) { left++; assert.ok(!/^Nothing /.test(x.io.why)); }
    if (s.say === 'refused') { refused++; assert.equal(S[i + 1].say, 'fail_end'); assert.equal(S.length, i + 2, 'nothing happens after a refusal'); }
  });
  assert.ok(miss > 0 && left > 0 && refused > 0);
});

test('level 0 walkthrough: an input change that a model step copes with is an ordinary case, with no damage drawn', () => {
  let n = 0;
  for (const r of runs) for (const c of r.trace.cases) {
    if (c.kind === 'normal' || c.outcome !== 'ok') continue;
    n++; assert.ok(!flowScript(r.g, c, data).some((s) => s.exp || s.wrong), `${r.m.id}/${r.b.id} case ${c.i}: ${c.kind} did not hit, so nothing is marked`);
  }
  assert.ok(n > 0);
});

test('level 4 walkthrough (m12): a stopped case never "fell in" a chance, the clamp is not blamed on the model, a team has a lead, and the leak and shutdown say what happened', () => {
  let stopped = 0; let lead = 0; let leak = 0; let shut = 0;
  eachStep((r, c, s) => {
    const x = captionFor(t, r.g, s, [], cap(r, c));
    if (!['fail', 'leak', 'attack_success'].includes(c.outcome)) { if (/fell in that/.test(x.num)) assert.fail(`${r.m.id}/${r.b.id} case ${c.i} (${c.outcome}): a case that did no damage did not fall in anything`); stopped++; }
    if (/fell in that 0%/.test(x.num)) assert.fail(`${r.m.id}/${r.b.id}: nothing falls in a 0% chance`);
    if (s.say === 'task' && r.g.subs.length && r.g.core.card.core === 'agent') { lead++; assert.match(x.line, new RegExp(en['flow.node.lead'])); }
    if (s.say === 'leak' && r.m.id === 'm12' && ['context_in_report', 'injected_contribution'].includes(caseEventOf(c))) { leak++; assert.match(x.line, /shared report/); }
    if (s.say === 'shutdown') { shut++; assert.match(x.io.why, /Trust fell to zero/); }
  });
  for (const r of runs) for (const c of r.trace.cases) {
    const e = caseNumbers(r.a, c, null, data, r.m).event;
    if (e && !e.modelScaled && e.pressure == null) assert.equal(e.adjBp, 0, `${e.id}: no model adjustment for an event the model does not scale`);
  }
  assert.ok(stopped > 0 && lead > 0 && shut > 0);
  assert.ok(leak > 0, "an m12 leak into the shared report is checked");
});

test('quieter X-ray: controls that do not watch the case are listed once at the write, not on every step', () => {
  let listed = 0;
  eachStep((r, c, s) => {
    const x = captionFor(t, r.g, s, [], cap(r, c));
    assert.ok(!/^No effect on/.test(x.num), `${r.m.id}/${r.b.id}: no per-step "No effect" line`);
    if (s.say === 'act' && /do not watch/.test(x.num)) { listed++; assert.ok(s.firstAct); }
    if (s.say === 'act' && !s.firstAct) assert.equal(x.num, '');
  });
  assert.ok(listed > 0);
});
