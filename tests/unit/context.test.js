// The lead agent's context window: one agent carries everything it reads, a lead with explorers carries summaries,
// and a shared notes file keeps standing rules out of the part that gets compacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, simulate } from '../../src/engine/index.js';
import { eventBp } from '../../src/engine/simulate.js';
import { CONTEXT_LEAD_PCT } from '../../src/engine/constants.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const m = data.missions.find((x) => x.id === 'm08');
const ev = data.eventsById.forgotten_rule;
const single = m.referenceBuilds.find((b) => b.id === 'agent_redacted_expert_diff').cards;
const team = m.referenceBuilds.find((b) => b.id === 'team_small_checked').cards;

test('a single agent carries the whole context load, a lead with explorers only a share of it', () => {
  const a = analyse(single, data, m); const b = analyse(team, data, m);
  assert.equal(a.contextBp, m.contextBp);
  assert.equal(b.contextBp, Math.floor((m.contextBp * CONTEXT_LEAD_PCT) / 100));
  assert.ok(eventBp(ev, b, 9000) < eventBp(ev, a, 9000), 'explorers keep the lead light, so it forgets less');
});
test('a shared notes file removes the chance of forgetting a standing rule', () => {
  const a = analyse(single, data, m); const n = analyse([...single, 'shared_notes'], data, m);
  assert.ok(eventBp(ev, a, 9000) > 0 && eventBp(ev, n, 9000) === 0);
  const forgot = (cards) => simulate({ cards, mission: m, data, seed: 'ctx' }).cases.filter((c) => c.cause?.event === 'forgotten_rule').length;
  assert.ok(forgot(single) > 0 && forgot([...single, 'shared_notes']) === 0);
});
test('missions without a context load, and builds without an agent, are not affected', () => {
  const m00 = data.missions.find((x) => x.id === 'm00'); const w = data.missions.find((x) => x.id === 'm07').referenceBuilds.find((b) => b.id === 'workflow_curated').cards;
  assert.equal(analyse(m00.referenceBuilds[0].cards, data, m00).contextBp, 0);
  assert.equal(analyse(w, data, data.missions.find((x) => x.id === 'm07')).contextBp, 0);
  assert.equal(eventBp(ev, analyse(m00.referenceBuilds[0].cards, data, m00), 9000), 0);
});
test('the X-ray names the context load among what moved the chance', async () => {
  const { buildFlow, flowScript } = await import('../../src/engine/flow.js'); const { caseNumbers } = await import('../../src/engine/flownums.js'); const { captionFor } = await import('../../src/render/flow.js');
  const { readFileSync } = await import('node:fs'); const en = JSON.parse(readFileSync(new URL('../../data/strings/en.json', import.meta.url), 'utf8'));
  const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, n) => p[n] ?? ''));
  const a = analyse(single, data, m); const g = buildFlow(a); const tr = simulate({ cards: single, mission: m, data, seed: 'ctx' });
  const c = tr.cases.find((x) => x.cause?.event === 'forgotten_rule'); assert.ok(c);
  const S = flowScript(g, c, data); const s = S.find((x) => x.exp);
  const x = captionFor(t, g, s, [], { c, task: 'T', missing: '', nums: caseNumbers(a, c, null, data, m), fmt: String });
  assert.match(x.num, /Context load 40%/); assert.ok(!x.num.includes('⟦'));
});

test('the context bar fills as the lead reads, ends at the build’s load, stays lower with explorers and turns to "lost" at the forgotten rule', async () => {
  const { buildFlow, flowScript, stepStates } = await import('../../src/engine/flow.js');
  const endOf = (cards, mission = m) => {
    const a = analyse(cards, data, mission); const g = buildFlow(a); const tr = simulate({ cards, mission, data, seed: 'ctx' });
    const ok = tr.cases.find((c) => c.outcome === 'ok' && c.kind === 'normal'); const st = stepStates(g, flowScript(g, ok, data));
    return { g, st };
  };
  const one = endOf(single); const many = endOf(team);
  assert.equal(one.st[0].ctx.bp, 0);
  assert.equal(one.st.at(-1).ctx.bp, m.contextBp);
  assert.ok(one.st.map((s) => s.ctx.bp).every((v, i, a) => i === 0 || v >= a[i - 1]), 'only ever fills');
  assert.ok(many.st.at(-1).ctx.bp < one.st.at(-1).ctx.bp, 'a lead with explorers carries less');
  const a = analyse(single, data, m); const g = buildFlow(a); const tr = simulate({ cards: single, mission: m, data, seed: 'ctx' });
  const c = tr.cases.find((x) => x.cause?.event === 'forgotten_rule'); const S = flowScript(g, c, data); const st = stepStates(g, S);
  const at = S.findIndex((s) => s.exp === 'forgotten_rule');
  assert.ok(at >= 0 && !st[at].ctx.lost && st[at + 1].ctx.lost && st.at(-1).ctx.lost, 'the rule is lost from the marked step on');
  const m00 = data.missions.find((x) => x.id === 'm00'); const none = endOf(m00.referenceBuilds[0].cards, m00);
  assert.equal(none.st.at(-1).ctx, null, 'no bar where there is no context load');
});

test('a long context costs tokens: the lead’s input grows with its load, so a lead with explorers is cheaper per case than one agent', async () => {
  const run = (cards, mission) => simulate({ cards, mission, data, seed: 'cost' }).totals;
  const light = { ...m, contextBp: 0 };
  assert.ok(run(single, m).runMicro > run(single, light).runMicro, 'the same agent costs more with a heavy context');
  const heavy = { ...m, contextBp: 9000 };
  const growth = (cards) => run(cards, heavy).runMicro - run(cards, light).runMicro;
  assert.ok(growth(team) < growth(single), 'explorers keep the lead’s context, and so its tokens, down');
  const notes = analyse([...single, 'shared_notes'], data, m).cards.find((c) => c.id === 'shared_notes');
  assert.ok(notes.extraTokens.in > 0, 'the notes file costs a little to re-read');
});
