import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFlow, flowScript, finalStatus, stepStates, failStep, STAGES, ENDS, FACTS, STAGE_IDS, SITE, STATUSES, PAYLOADS, SAYS, W } from '../../src/engine/flow.js';
import { analyse, simulate } from '../../src/engine/index.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const en = read('data/strings/en.json');
const fr = read('data/strings/fr.json');
const { data } = await loadData();

// Every reference build of every mission, a few seeds each.
const runs = [];
for (const m of data.missions) for (const b of m.referenceBuilds ?? []) for (const seed of ['a', 'b', 'c']) {
  const analysis = analyse(b.cards, data, m);
  if (!analysis.ok) continue;
  runs.push({ m, b, graph: buildFlow(analysis), trace: simulate({ cards: b.cards, mission: m, data, seed }) });
}

test('every event says where in the flow it does its damage', () => {
  for (const e of data.events) assert.ok(SITE[e.id], `SITE.${e.id}`);
  for (const k of Object.keys(SITE)) assert.ok(data.eventsById[k], `unknown event ${k}`);
});

test('the flow graph is laid out inside the stage without overlaps', () => {
  assert.ok(runs.length > 20);
  for (const { graph: g, b } of runs) {
    const vis = g.nodes.filter((n) => n.w);
    for (const n of vis) { assert.ok(n.x >= 0 && n.x + n.w <= W, `${b.id} ${n.id} inside width`); assert.ok(n.y + n.h <= g.height, `${n.id} inside height`); }
    for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
      const p = vis[i]; const q = vis[j];
      const hit = p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
      assert.ok(!hit, `${b.id}: ${p.id} overlaps ${q.id}`);
    }
    for (const n of vis) assert.ok(n.x >= g.viewX && n.x + n.w <= g.viewX + g.viewW, `${n.id} inside the cropped view`);
    for (const [a, c] of g.edges) assert.ok(g.by[a] && g.by[c], 'edge ends exist');
    assert.ok(g.core && g.by.task);
  }
});

test('every traced case of every reference build has a valid, deterministic script', () => {
  let n = 0; const outcomes = new Set(); const says = new Set();
  for (const { graph: g, trace } of runs) for (const c of trace.cases) {
    const s1 = flowScript(g, c, data); const s2 = flowScript(g, c, data);
    assert.deepEqual(s1, s2);
    assert.ok(s1.length >= 1, 'script is not empty');
    for (const st of s1) {
      assert.ok(g.by[st.from] && g.by[st.to], `${c.outcome}/${c.kind}: nodes ${st.from} -> ${st.to}`);
      assert.ok(PAYLOADS.includes(st.pk), `pk ${st.pk}`);
      assert.ok(SAYS.includes(st.say), `say ${st.say}`);
      if (st.exp) assert.ok(en[`exp.${st.exp}.what`], `exp ${st.exp}`);
      for (const [k, v] of Object.entries(st.set)) { assert.ok(k === '*' || g.by[k], `set ${k}`); assert.ok(STATUSES.includes(v), `status ${v}`); }
      if (st.ghost) assert.ok(en[`flow.node.${st.ghost}`]);
      says.add(st.say);
    }
    const end = finalStatus(g, s1);
    if (c.outcome === 'ok') assert.ok(end[g.core.id] === 'ok' || end[g.core.id] === 'working' || cause(c, 'no_path'), `ok case ends with a settled core (${c.kind})`);
    if (c.outcome === 'fail') assert.notEqual(end[g.core.id], 'ok', 'a failed case never ends green');
    outcomes.add(c.outcome); n++;
  }
  assert.ok(n > 500, `scripts built for ${n} cases`);
  assert.ok(outcomes.has('ok') && outcomes.has('fail'), [...outcomes].join());
});
function cause(c, rule) { return c.cause?.rule === rule; }

test('the script tells each kind of story', () => {
  const find = (pred) => { for (const r of runs) for (const c of r.trace.cases) if (pred(c, r)) return { c, g: r.graph, s: flowScript(r.graph, c, data) }; return null; };
  const ok = find((c) => c.outcome === 'ok' && c.kind === 'normal'); assert.ok(ok);
  assert.ok(ok.s.some((x) => x.say === 'task') && ok.s.at(-1).say === 'done', 'a normal case runs from task to done');
  assert.ok(ok.s.some((x) => x.pk === 'prompt') || ok.g.core.card.core === 'script');
  const caught = find((c) => c.outcome === 'caught' && c.cause?.module);
  if (caught) { const last = caught.s.at(-3); assert.equal(last.say, 'blocked_at'); assert.equal(caught.s.at(-2).say, 'stop'); assert.equal(caught.s.at(-1).say, 'done'); assert.equal(last.set[last.to === caught.c.cause.module ? last.to : last.from], 'blocked'); }
  const sd = find((c) => c.outcome === 'shutdown'); if (sd) assert.equal(sd.s[0].set['*'], 'off');
  const miss = find((c) => c.cause?.rule === 'missing_tool'); if (miss) assert.equal(miss.s.at(-1).ghost, 'ghost_missing');
  const w = find((c) => c.outcome === 'fail' && c.cause?.rule === 'event'); if (w) assert.ok(w.s.some((x) => x.wrong), 'a fault shows wrong content moving through the build');
});

test('every narration, payload, status and role has English and French text', () => {
  const need = [...SAYS.map((k) => `flow.say.${k}`), ...PAYLOADS.map((k) => `flow.pk.${k}`), ...STATUSES.map((k) => `flow.status.${k}`),
    'flow.title', 'flow.stage', 'flow.legend', 'flow.wrong', 'flow.change', 'flow.step_of', 'flow.steps', 'flow.parts', 'flow.node.task'];
  for (const k of need) { assert.ok(en[k], `en ${k}`); assert.ok(fr[k], `fr ${k}`); }
});

test('every step has a state: the core machine, working memory and parts follow the script', () => {
  let facts = 0;
  for (const { graph: g, trace, b } of runs) {
    const type = g.core.card.core;
    for (const c of trace.cases.slice(0, 12)) {
      const script = flowScript(g, c, data);
      const states = stepStates(g, script);
      assert.equal(states.length, script.length + 1, `${b.id}: one state per step plus the start`);
      assert.deepEqual(states, stepStates(g, script), 'deterministic');
      assert.ok(Object.values(states[0].status).every((v) => v === 'idle') && states[0].core.stage === null && states[0].core.end === null, 'starts idle');
      let lap = 0;
      for (const s of states) {
        if (s.core.stage) assert.ok(STAGES[type].includes(s.core.stage), `${b.id}: ${s.core.stage} is a stage of a ${type}`);
        if (type === 'agent') { assert.ok(s.core.lap >= lap, 'laps never go back'); lap = s.core.lap; } else assert.equal(s.core.lap, 0);
        for (const f of Object.values(s.facts)) { assert.ok(FACTS.includes(f), `fact ${f}`); facts++; }
        assert.ok(s.mem.length <= 5);
      }
      const last = states[states.length - 1];
      assert.ok(ENDS.includes(last.core.end), `${b.id} case ${c.i} (${c.outcome}) ends in a known state (got ${last.core.end})`);
      assert.notEqual(states[1].status, states[0].status, 'states are separate snapshots, so stepping back is just showing an earlier one');
    }
  }
  assert.ok(facts > 50, 'parts carry facts about what they did');
});

test('an agent loops: the lap counter counts the rounds; a script has no model stage', () => {
  const agent = runs.find((r) => r.graph.core.card.core === 'agent' && r.graph.model);
  const c = agent.trace.cases.find((x) => x.outcome === 'ok');
  const states = stepStates(agent.graph, flowScript(agent.graph, c, data));
  assert.equal(Math.max(...states.map((s) => s.core.lap)), 2, 'two rounds of observe, think, decide');
  const seen = new Set(states.map((s) => s.core.stage));
  for (const st of ['observe', 'think', 'decide', 'act']) assert.ok(seen.has(st), `agent visits ${st}`);
  const script = runs.find((r) => r.graph.core.card.core === 'script');
  const sc = script.trace.cases.find((x) => x.outcome === 'ok');
  const seen2 = new Set(stepStates(script.graph, flowScript(script.graph, sc, data)).map((s) => s.core.stage));
  assert.ok(!seen2.has('model') && seen2.has('rules'), 'a script applies rules and never asks a model');
});

test('the failing step is marked, and the secret vault says what it does with the token', () => {
  const r = runs.find((x) => x.trace.cases.some((c) => c.outcome === 'attack_success'));
  const c = r.trace.cases.find((x) => x.outcome === 'attack_success');
  assert.ok(failStep(flowScript(r.graph, c, data)) >= 0, 'a successful attack has a failing step');
  const ok = runs.map((x) => x.trace.cases.find((y) => y.outcome === 'ok' && y.kind === 'normal' && flowScript(x.graph, y, data).length)).find(Boolean);
  assert.ok(ok);
  const vault = runs.find((x) => x.graph.ctx.some((n) => n.card.tags.includes('vault')));
  if (vault) {
    const vc = vault.trace.cases.find((y) => y.outcome === 'ok') ?? vault.trace.cases[0];
    const last = stepStates(vault.graph, flowScript(vault.graph, vc, data)).pop();
    assert.ok(Object.values(last.facts).includes('sealed'), 'the vault shows its token is sealed');
  }
});

test('stage and fact strings exist in English and French', () => {
  for (const id of STAGE_IDS) { assert.ok(en[`flow.stage.${id}`], id); assert.ok(fr[`flow.stage.${id}`], `fr ${id}`); }
  for (const id of FACTS) { assert.ok(en[`flow.fact.${id}`], id); assert.ok(fr[`flow.fact.${id}`], `fr ${id}`); }
});

test('every step of every case says what goes in, what comes out and why, in plain words', async () => {
  const { captionFor } = await import('../../src/render/flow.js');
  const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, n) => p[n] ?? ''));
  for (const { graph: g, trace } of runs) {
    for (const c of trace.cases.slice(0, 12)) for (const stp of flowScript(g, c, data)) {
      const io = captionFor(t, g, stp, [], { c, task: 'Task' }).io;
      for (const k of ['in', 'out', 'why']) assert.ok(io[k] && !io[k].includes('⟦') && io[k].length < (k === 'why' ? 260 : 170) && !/\{/.test(io[k]), `${k}: ${io[k]}`);
    }
  }
});

test('helper agents have their own small loop that follows the fan-out', () => {
  const team = runs.find((r) => r.graph.subs.length && r.trace.cases.some((c) => c.outcome === 'ok'));
  assert.ok(team, 'a reference team build exists');
  const c = team.trace.cases.find((x) => x.outcome === 'ok');
  const states = stepStates(team.graph, flowScript(team.graph, c, data));
  const seen = new Set(states.map((s) => s.subs[team.graph.subs[0].id]).filter(Boolean));
  for (const st of ['observe', 'think', 'act']) assert.ok(seen.has(st), `helper visits ${st}`);
});

test('the fan-out cap is consulted before the helpers start, not after', () => {
  const team = runs.find((r) => r.graph.subs.length && r.graph.guards.some((x) => x.card.tags.includes('fanout_cap')));
  assert.ok(team, 'a reference build has a fan-out cap');
  const c = team.trace.cases.find((x) => x.outcome === 'ok');
  const script = flowScript(team.graph, c, data);
  const cap = script.findIndex((s) => s.say === 'cap_check');
  const fan = script.findIndex((s) => s.say === 'fanout' || s.say === 'delegate');
  assert.ok(cap >= 0 && cap < fan, `cap step ${cap} comes before the first fan-out step ${fan}`);
  assert.equal(script.filter((s) => s.to === script[cap].to && s.say === 'check').length, 0, 'it is not checked again at the end');
});

test('controls on what leaves or how often tools are called run before the first tool call', () => {
  let seen = 0;
  for (const { graph: g, trace } of runs) {
    const early = g.guards.filter((x) => x.card.tags.some((t) => ['query_redaction', 'rate_cap'].includes(t)));
    if (!early.length || !g.readers.length) continue;
    const c = trace.cases.find((x) => x.outcome === 'ok'); if (!c) continue;
    const script = flowScript(g, c, data);
    const search = g.readers.some((r) => r.searches);
    // With a search tool, a control on queries acts before the query leaves; otherwise before the first read.
    const firstRead = script.findIndex((s) => (search ? s.say === 'query' : g.readers.some((r) => r.id === s.to) && s.say === 'request'));
    for (const e of early) { const at = script.findIndex((s) => s.to === e.id); assert.ok(at >= 0 && at < firstRead, `${e.id} before the first read`); seen++; }
  }
  assert.ok(seen > 0, 'a reference build uses one of them');
});

test('step text names the real parts, resources and case, and a stopping control says what it prevented', async () => {
  const { captionFor } = await import('../../src/render/flow.js');
  let blocked = 0; let reads = 0;
  for (const { graph: g, trace } of runs) {
    for (const c of trace.cases) for (const stp of flowScript(g, c, data)) {
      const x = captionFor((k, p) => en[k]?.replace(/\{(\w+)\}/g, (_, n) => p?.[n] ?? '') ?? `⟦${k}⟧`, g, stp, [], { c, task: 'Task' });
      if (stp.say === 'blocked_at') { blocked++; if (stp.exp) assert.match(x.io.why, /Without it: /, 'a control says what it prevented'); assert.ok(x.dig.part, 'dig names the control'); }
      if (stp.say === 'request' && g.by[stp.to]?.card?.caps?.reads?.length) { reads++; assert.ok(x.io.in.includes(en[`res.${g.by[stp.to].card.caps.reads[0]}`]), 'the request names what is read'); }
    }
  }
  assert.ok(blocked > 0 && reads > 0);
});

test('per-case numbers come from the same formulas as the simulation', async () => {
  const { caseNumbers } = await import('../../src/engine/flownums.js');
  const { captionFor } = await import('../../src/render/flow.js');
  const { eventBp, successOdds } = await import('../../src/engine/simulate.js');
  let withEvent = 0; let fan = 0;
  for (const { m, b, graph: g, trace } of runs) {
    const a = analyse(b.cards, data, m);
    const odds = successOdds(a, m, data);
    assert.ok(odds.baseSuccessBp >= 0 && odds.baseSuccessBp <= 10000 && odds.teamBp >= odds.singleBp);
    for (const c of trace.cases.slice(0, 15)) {
      const nu = caseNumbers(a, c, c.i ? trace.cases[c.i - 1] : null, data, m);
      assert.equal(nu.trustAfter, c.trust);
      if (nu.event) { withEvent++; assert.equal(nu.event.finalBp, eventBp(data.eventsById[c.kind !== 'normal' ? c.kind : c.cause.event], a, odds.rel)); }
      const t = (k, p) => en[k]?.replace(/\{(\w+)\}/g, (_, n) => p?.[n] ?? '') ?? `⟦${k}⟧`;
      for (const stp of flowScript(g, c, data)) {
        const x = captionFor(t, g, stp, [], { c, task: 'T', nums: nu, fmt: (v) => String(v) });
        assert.ok(!/⟦|NaN|undefined/.test(x.num), `numbers: ${x.num}`);
        if (stp.say === 'fanout') { fan++; assert.ok(x.num.includes(`${Math.round(odds.teamBp / 10) / 10}%`)); }
        if (stp.say === 'blocked_at' && nu.event) assert.ok(x.num.includes('%'), 'a stopping step gives the event chance');
      }
    }
  }
  assert.ok(withEvent > 20 && fan > 0);
});

test('sandboxed workers wrap every helper: its output passes through the sandbox before the core', () => {
  const r = runs.find((x) => x.graph.subs.length && x.graph.guards.some((n) => n.card.tags.includes('sandboxed_agents')));
  assert.ok(r, 'a reference build uses sandboxed workers');
  const sb = r.graph.guards.find((n) => n.card.tags.includes('sandboxed_agents')).id;
  for (const c of r.trace.cases.slice(0, 20)) {
    const S = flowScript(r.graph, c, data);
    const pass = S.findIndex((s) => s.say === 'sandbox_pass' || (s.say === 'blocked_at' && s.to === sb));
    const back = S.findIndex((s) => s.from === sb && s.to === r.graph.core.id);
    if (pass >= 0 && back >= 0) assert.ok(pass < back, 'the sandbox is passed before the result reaches the core');
    assert.equal(S.filter((s) => s.say === 'check' && s.to === sb).length, 0, 'it is not checked again just before the write');
  }
});

test('the independent reviewer card carries a discussion prompt in both languages', () => {
  assert.ok(en['card.reviewer_independent.discuss'] && fr['card.reviewer_independent.discuss'] && en['card.discuss'] && fr['card.discuss']);
});

test('a search tool is drawn as a reader of an outside service, and the query leak is shown where it happens', () => {
  const r = runs.find((x) => x.graph.readers.some((n) => n.searches));
  assert.ok(r, 'a reference build has a search tool');
  const g = r.graph; const search = g.readers.find((n) => n.searches);
  assert.ok(g.by.src_search && !g.writers.includes(search), 'the tool is a reader and the outside service exists');
  let leak = 0; let normal = 0;
  for (const run of runs.filter((x) => x.graph.readers.some((n) => n.searches))) for (const c of run.trace.cases) {
    const S = flowScript(run.graph, c, data);
    const q = S.findIndex((s) => s.say === 'query_out' || s.say === 'query_leak');
    if (c.kind === 'invention_in_query' && c.outcome === 'leak') { leak++; assert.ok(q >= 0 && S[q].say === 'query_leak' && S[q].wrong, 'the leak happens at the query'); assert.ok(!S.some((s) => s.say === 'hijack'), 'it is not a hijack'); }
    if (c.outcome === 'ok' && q >= 0) { normal++; assert.equal(S[q].say, 'query_out'); assert.ok(S.findIndex((s) => s.say === 'query') < q); }
  }
  assert.ok(leak > 0 && normal > 0);
});
