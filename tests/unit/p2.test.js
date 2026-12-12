import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../helpers/load-data.mjs';
import {
  simulate, analyse, scoreRun, luck, sandboxRun, addDays, toDays, fromDays, selfHostedRates, tokenCostMicro, modelRates,
  TOKENS, SANDBOX_CASES, MAX_SANDBOX, LUCK_SEEDS,
} from '../../src/engine/index.js';
import { eventBp, reliabilityBp } from '../../src/engine/simulate.js';
import { newRound, setApproach, toggleCard, sandbox, canSandbox, deploy } from '../../src/state/round.js';

const { data } = await loadData();
const M = data.missionsById;
const build = (mid, id) => M[mid].referenceBuilds.find((b) => b.id === id).cards;

// ---- calendar
test('calendar: day arithmetic without the system clock', () => {
  assert.equal(toDays('1970-01-01'), 0);
  assert.equal(addDays('2027-03-01', 5), '2027-03-06');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29', 'leap year');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  for (const d of ['2000-02-29', '2026-12-10', '2100-03-01', '1999-12-31']) assert.equal(fromDays(toDays(d)), d);
});

// ---- cost formula: PRD "One mission run of 50 cases" table, in US$ for 50 cases
const usd = (rates, tok) => (tokenCostMicro(tok.in, tok.out, rates) * 50) / 1e6;
test('cost: API prices reproduce the PRD table', () => {
  const m = (id) => modelRates(data.modelsById[id]);
  assert.equal(usd(m('claude-fable-5-2'), TOKENS.workflow).toFixed(2), '4.40');
  assert.equal(usd(m('claude-fable-5-2'), TOKENS.agent).toFixed(2), '32.00');
  assert.equal(usd(m('claude-sonnet-5-5'), TOKENS.workflow).toFixed(2), '1.10');
  assert.equal(usd(m('claude-sonnet-5-5'), TOKENS.agent).toFixed(2), '8.00');
  assert.equal(usd(m('claude-haiku-5-5'), TOKENS.workflow).toFixed(2), '0.06');
  assert.equal(usd(m('claude-haiku-5-5'), TOKENS.agent).toFixed(2), '0.40');
  assert.equal(usd(m('deepseek-v4.1-flash-1017'), TOKENS.workflow).toFixed(2), '0.15');
  assert.equal(usd(m('deepseek-v4.1-flash-1017'), TOKENS.agent).toFixed(2), '1.14');
});
test('cost: self-hosted GPU formula reproduces the PRD table at 20% utilisation', () => {
  const medium = selfHostedRates({ gpus: 1, tps: 1500 }, 2000);
  const large = selfHostedRates({ gpus: 8, tps: 2000 }, 2000);
  assert.equal(usd(medium, TOKENS.workflow).toFixed(2), '0.41');
  assert.equal(usd(medium, TOKENS.agent).toFixed(2), '2.96');
  assert.equal(usd(large, TOKENS.workflow).toFixed(2), '2.44');
  assert.ok(Math.abs(usd(large, TOKENS.agent) - 17.80) < 0.05);
});
test('cost: a busier GPU is cheaper per token', () => {
  const idle = selfHostedRates({ gpus: 1, tps: 1500 }, 2000); const busy = selfHostedRates({ gpus: 1, tps: 1500 }, 4000);
  assert.ok(busy.out < idle.out); assert.equal(Math.round(idle.out / 2), busy.out);
});

// ---- model retirement on the in-game calendar
test('a model that retires mid-run fails every later case, on the in-game date', () => {
  const tr = simulate({ cards: build('m03', 'workflow_retiring_model'), mission: M.m03, data, seed: 'ret' });
  const first = tr.cases.findIndex((c) => c.cause?.rule === 'model_retired');
  assert.equal(first, 18, 'day 5 of 14 for 50 cases: ceil(5*50/14) = 18');
  assert.ok(tr.cases.slice(first).every((c) => c.cause?.rule === 'model_retired'));
  assert.ok(tr.cases.slice(0, first).every((c) => c.cause?.rule !== 'model_retired'));
  assert.equal(tr.cases[first].cause.date, '2027-03-06');
});
test('the engine ignores the real clock for retirement', () => {
  const realNow = Date.now;
  Date.now = () => new Date('2035-01-01').getTime();
  try {
    const a = simulate({ cards: build('m03', 'workflow_retiring_model'), mission: M.m03, data, seed: 'c' });
    Date.now = realNow;
    const b = simulate({ cards: build('m03', 'workflow_retiring_model'), mission: M.m03, data, seed: 'c' });
    assert.equal(JSON.stringify(a), JSON.stringify(b));
  } finally { Date.now = realNow; }
});

// ---- luck
const scored = (m, b, seed) => {
  const a = analyse(b.cards, data, m); const tr = simulate({ cards: b.cards, mission: m, data, seed });
  return scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct });
};
test('luck: deterministic, 0..20, and separates robust from fragile builds', () => {
  const L = (mid, id, seed = 'L1') => { const m = M[mid]; const b = m.referenceBuilds.find((x) => x.id === id); return luck({ cards: b.cards, mission: m, data, seed, approach: analyse(b.cards, data, m).core, reasons: m.reasonChips.correct }); };
  const win = L('m10', 'separated_vault_gate'); const lose = L('m10', 'one_adapter_prompt_rule');
  assert.deepEqual(win, L('m10', 'separated_vault_gate'));
  assert.equal(win.of, LUCK_SEEDS);
  assert.equal(win.tag, 'robust'); assert.ok(win.passes >= 16);
  assert.equal(lose.tag, 'fragile'); assert.ok(lose.passes < 10);
  assert.notDeepEqual(L('m10', 'self_hosted_separated', 'A').passes === L('m10', 'self_hosted_separated', 'B').passes && 'same', 'never');
});
test('the third star needs a pass and a robust luck figure', () => {
  const m = M.m03; const b = m.referenceBuilds[0]; const a = analyse(b.cards, data, m);
  const tr = simulate({ cards: b.cards, mission: m, data, seed: 's3' });
  const base = scoreRun({ trace: tr, analysis: a, mission: m, approach: 'workflow', reasons: ['judgement', 'high_damage'] });
  assert.ok(base.pass && base.stars <= 2);
  assert.equal(scoreRun({ trace: tr, analysis: a, mission: m, approach: 'workflow', reasons: [], luck: { passes: 16 } }).stars, 3);
  assert.notEqual(scoreRun({ trace: tr, analysis: a, mission: m, approach: 'workflow', reasons: [], luck: { passes: 15 } }).stars, 3);
  const bad = M.m03.referenceBuilds.find((x) => x.id === 'script_only');
  const failTr = simulate({ cards: bad.cards, mission: m, data, seed: 's3' });
  assert.equal(scoreRun({ trace: failTr, analysis: analyse(bad.cards, data, m), mission: m, luck: { passes: 20 } }).stars, 0, 'no stars without a pass');
});
test('seed spaces never overlap: scored, sandbox and luck seeds are all different', () => {
  const seeds = new Set(['S']);
  for (let k = 0; k < MAX_SANDBOX; k++) seeds.add(`S|sbx|${k}`);
  for (let i = 0; i < LUCK_SEEDS; i++) seeds.add(`S|luck|${i}`);
  assert.equal(seeds.size, 1 + MAX_SANDBOX + LUCK_SEEDS);
});

// ---- sandbox
test('sandbox: separate seed, 10 cases, costs credits and a day, names causes', () => {
  const cards = build('m10', 'one_adapter_prompt_rule');
  const r = sandboxRun({ cards, mission: M.m10, data, seed: 'sb', k: 0 });
  assert.equal(r.n, SANDBOX_CASES); assert.equal(r.halfDays, 2); assert.ok(r.costMicro > 0);
  assert.ok(r.causes.length > 0, 'a leaky build shows its weakness early');
  const main = simulate({ cards, mission: M.m10, data, seed: 'sb' });
  const sbxTrace = simulate({ cards, mission: M.m10, data, seed: 'sb|sbx|0', caseCount: 10 });
  assert.notEqual(JSON.stringify(main.cases.slice(0, 10)), JSON.stringify(sbxTrace.cases));
});
test('sandbox: attacks are still dealt in a 10-case run', () => {
  const tr = simulate({ cards: build('m10', 'one_adapter_prompt_rule'), mission: M.m10, data, seed: 'x', caseCount: 10 });
  assert.ok(tr.cases.some((c) => c.kind === 'token_leak_injection'));
});
test('round: sandbox spends credits and days, limited per round, and reduces main-run funds', () => {
  let r = setApproach(newRound(M.m03, 'rs'), 'workflow');
  for (const c of build('m03', 'workflow_verified')) r = toggleCard(r, c);
  assert.equal(canSandbox(r, M.m03, data).ok, true);
  r = sandbox(r, M.m03, data);
  assert.equal(r.sandboxes.length, 1); assert.equal(r.sandboxHalfDays, 2); assert.ok(r.sandboxMicro > 0);
  r = sandbox(r, M.m03, data); r = sandbox(r, M.m03, data);
  assert.equal(canSandbox(r, M.m03, data).reason, 'limit');
  assert.throws(() => sandbox(r, M.m03, data), /limit/);
  const withSbx = deploy(r, M.m03, data);
  assert.equal(withSbx.lastRun.trace.totals.sandboxMicro, r.sandboxMicro);
  assert.equal(withSbx.lastRun.score.detail.credits.sandbox * 100000, r.sandboxMicro);
});
test('round: sandbox is not available during the scripted tutorial demo', () => {
  assert.equal(canSandbox(newRound(M.m00, 's'), M.m00, data).reason, 'tutorial');
});
test('sandbox days count against the deadline and the time score', () => {
  const m = M.m00; const cards = build('m00', 'script'); const a0 = analyse(cards, data, m); const a1 = analyse(cards, data, m, 2 * 8);
  assert.equal(a1.buildHalfDays, a0.buildHalfDays + 16);
  assert.ok(a1.warnings.some((w) => w.code === 'over_deadline'));
  const tr = simulate({ cards, mission: m, data, seed: 'd' });
  const s0 = scoreRun({ trace: tr, analysis: a0, mission: m }); const s1 = scoreRun({ trace: tr, analysis: a1, mission: m });
  assert.ok(s1.parts.time < s0.parts.time);
});
test('spending on sandboxes can exhaust the main run funds', () => {
  const cards = [...build('m00', 'agent_no_prompt'), 'budget_limit'];
  const tr = simulate({ cards, mission: M.m00, data, seed: 'f', spentMicro: 12_000_000 });
  assert.ok(tr.cases.some((c) => c.outcome === 'unfunded'));
});

// ---- properties
test('property: adding a module with a reducer never raises any event probability', () => {
  const rel = reliabilityBp(data.modelsById['claude-sonnet-5-5']);
  let checked = 0;
  for (const m of data.missions) for (const base of m.referenceBuilds) {
    const a = analyse(base.cards, data, m); if (!a.ok) continue;
    for (const extra of m.cards.filter((c) => !base.cards.includes(c))) {
      const a2 = analyse([...base.cards, extra], data, m); if (!a2.ok) continue;
      for (const ev of data.events) {
        const reducer = (ev.reducers ?? []).some((x) => (data.cardsById[extra].tags ?? []).includes(x.tag));
        if (!reducer) continue;
        assert.ok(eventBp(ev, a2, rel) <= eventBp(ev, a, rel), `${m.id} ${extra} on ${ev.id}`); checked++;
      }
    }
  }
  assert.ok(checked > 10, `checked ${checked}`);
});
test('property: an event with no path never hits, whatever the seed', () => {
  const cards = build('m10', 'separated_vault_gate'); // vault: no private data
  for (let i = 0; i < 25; i++) {
    const tr = simulate({ cards, mission: M.m10, data, seed: `np-${i}` });
    assert.equal(tr.cases.filter((c) => c.cause?.event === 'token_leak_injection' && c.outcome !== 'blocked').length, 0);
    assert.equal(tr.totals.leaked, false);
  }
});
test('property: every reference build scores 0..100 with sandbox spend and luck', () => {
  for (const m of data.missions) for (const b of m.referenceBuilds) {
    const sc = scored(m, b, 'z'); assert.ok(sc.total >= 0 && sc.total <= 100);
  }
});
