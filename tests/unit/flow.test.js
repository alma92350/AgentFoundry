import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFlow, flowScript, finalStatus, SITE, STATUSES, PAYLOADS, SAYS, W } from '../../src/engine/flow.js';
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
