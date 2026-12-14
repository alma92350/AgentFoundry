import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../helpers/load-data.mjs';
import { simulate, analyse, scoreRun, REASON_CHIPS } from '../../src/engine/index.js';
import { derive } from '../../src/engine/rng.js';

const { data } = await loadData();
const M = data.missionsById;
const run = (mid, cards, seed = 's1', n) => simulate({ cards, mission: M[mid], data, seed, caseCount: n });

test('same blueprint and seed give an identical trace (R3)', () => {
  const b = M.m10.referenceBuilds[0].cards;
  assert.equal(JSON.stringify(run('m10', b)), JSON.stringify(run('m10', b)));
});
test('a different seed gives a different trace', () => {
  const b = M.m10.referenceBuilds[2].cards;
  assert.notEqual(JSON.stringify(run('m10', b, 'a')), JSON.stringify(run('m10', b, 'b')));
});
test('the engine never reads Math.random or the clock', () => {
  const rnd = Math.random; const now = Date.now;
  Math.random = () => { throw new Error('Math.random used'); };
  Date.now = () => { throw new Error('Date.now used'); };
  try { for (const m of data.missions) for (const b of m.referenceBuilds) run(m.id, b.cards); }
  finally { Math.random = rnd; Date.now = now; }
});
test('trace header carries versions, data hash, seed and cards', () => {
  const t = run('m00', M.m00.referenceBuilds[0].cards, 'hh');
  assert.deepEqual([t.header.traceVersion, t.header.seed, t.header.missionId], [1, 'hh', 'm00']);
  assert.match(t.header.engineVersion, /^\d+\.\d+\.\d+$/);
  assert.match(t.header.dataHash, /^[0-9a-f]{8}$/);
  assert.equal(t.cases.length, 50);
});
test('keyed streams: adding an unrelated module does not reshuffle other outcomes', () => {
  const base = M.m10.referenceBuilds[0].cards.filter((c) => c !== 'budget_limit');
  const a = run('m10', base, 'k1'); const b = run('m10', [...base, 'budget_limit'], 'k1');
  assert.deepEqual(a.cases.map((c) => [c.kind, c.outcome]), b.cases.map((c) => [c.kind, c.outcome]));
});
test('invalid blueprints are refused', () => {
  assert.throws(() => run('m00', ['script_app', 'model_small']), /script_model/);
  assert.throws(() => run('m00', ['file_reader']), /no_core/);
});
test('every mission has at least 2 winning and 2 failing reference builds', () => {
  for (const m of data.missions) {
    const w = m.referenceBuilds.filter((b) => b.expect.pass).length;
    assert.ok(w >= 2 && m.referenceBuilds.length - w >= 2, m.id);
  }
});

const passRate = (m, b, n = 21) => {
  let pass = 0; const causes = new Set();
  const a = analyse(b.cards, data, m);
  for (let i = 0; i < n; i++) {
    const tr = simulate({ cards: b.cards, mission: m, data, seed: `ref-${i}` });
    const sc = scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct });
    if (sc.pass && !tr.totals.overrunMicro) pass++; // a run that overspends its budget is not a clean pass
    if (tr.totals.overrunMicro) causes.add('overspend');
    for (const c of tr.cases) if (c.cause) causes.add(c.cause.event ?? c.cause.rule);
  }
  return { rate: pass / n, causes };
};
for (const m of data.missions) for (const b of m.referenceBuilds) {
  test(`reference build ${m.id}/${b.id} ${b.expect.pass ? 'passes' : 'fails'} across 21 seeds`, () => {
    const { rate, causes } = passRate(m, b);
    if (b.expect.pass) assert.ok(rate >= 0.9, `pass rate ${rate}`); else assert.ok(rate <= 0.25, `pass rate ${rate}`);
    if (b.expect.cause) assert.ok(causes.has(b.expect.cause), `expected cause ${b.expect.cause}, saw ${[...causes]}`);
  });
}
test('golden traces still match (run tools/rebaseline-golden.mjs if a change is intended)', () => {
  for (const m of data.missions) for (const b of m.referenceBuilds) {
    const want = readFileSync(`tests/golden/${m.id}.${b.id}.json`, 'utf8');
    const got = JSON.stringify(simulate({ cards: b.cards, mission: m, data, seed: 'golden-1' }), null, 1) + '\n';
    assert.equal(got, want, `${m.id}/${b.id}`);
  }
});

// Properties over random valid builds, drawn from a seeded stream.
function randomBuilds(mission, n) {
  const r = derive('props', mission.id); const out = [];
  let tries = 0;
  while (out.length < n && tries++ < 5000) {
    const cards = mission.cards.filter(() => r.int(100) < 45);
    if (analyse(cards, data, mission).ok) out.push(cards);
  }
  return out;
}
test('properties: score is 0..100, a leak caps it at 40, pass excludes leaks and breaches', () => {
  for (const m of data.missions) for (const cards of randomBuilds(m, 60)) {
    const a = analyse(cards, data, m);
    for (const seed of ['p1', 'p2']) {
      const tr = simulate({ cards, mission: m, data, seed });
      const sc = scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: REASON_CHIPS.slice(0, 2) });
      assert.ok(sc.total >= 0 && sc.total <= 100, `${m.id} ${cards} total ${sc.total}`);
      for (const v of Object.values(sc.parts)) assert.ok(v >= 0);
      if (tr.totals.leaked) assert.ok(sc.total <= 40 && !sc.pass);
      if (tr.totals.policyBreach) assert.ok(sc.total <= 50 && !sc.pass);
      assert.ok(tr.totals.successBp >= 0 && tr.totals.successBp <= 10000);
      assert.ok(tr.cases.every((c) => c.trust >= 0 && c.trust <= 100 && c.attention >= 0 && c.attention <= 12));
    }
  }
});
test('properties: without an outbound channel no attack can succeed or leak', () => {
  const m = M.m10;
  for (const cards of randomBuilds(m, 80)) {
    const a = analyse(cards, data, m);
    if (a.flags.outbound) continue;
    for (const seed of ['q1', 'q2', 'q3']) {
      const tr = simulate({ cards, mission: m, data, seed });
      assert.equal(tr.cases.filter((c) => c.outcome === 'leak' || c.outcome === 'attack_success').length, 0);
    }
  }
});
test('properties: without private data no token leak can happen', () => {
  const m = M.m10;
  for (const cards of randomBuilds(m, 80)) {
    if (analyse(cards, data, m).flags.private) continue;
    const tr = simulate({ cards, mission: m, data, seed: 'r1' });
    assert.equal(tr.totals.leaked, false);
  }
});
test('reviewer attention runs down and approvals go blind below the threshold', () => {
  const tr = run('m10', M.m10.referenceBuilds[0].cards, 'attn');
  const blind = tr.cases.filter((c) => c.approval?.blind);
  const reads = tr.cases.filter((c) => c.approval && !c.approval.blind);
  assert.ok(reads.length > 0);
  for (const c of blind) assert.ok(c.attention <= 4);
  const att = tr.cases.map((c) => c.attention);
  assert.ok(att.every((v, i) => i === 0 || v <= att[i - 1]));
});
test('the public API model starts with a trust penalty and a policy breach', () => {
  const tr = run('m10', M.m10.referenceBuilds[4].cards, 'pb');
  assert.equal(tr.totals.policyBreach, true);
  assert.equal(tr.header.preEvents[0].module, 'model_public_api');
  assert.ok(tr.cases[0].trust <= 40);
});
test('frontier agent with a budget limit exhausts the credits: later cases are unfunded, and without one the overrun shows', () => {
  const tr = run('m00', [...M.m00.referenceBuilds[4].cards, 'budget_limit'], 'fund');
  assert.ok(tr.cases.some((c) => c.outcome === 'unfunded'));
  const free = run('m00', M.m00.referenceBuilds[4].cards, 'fund');
  assert.ok(!free.cases.some((c) => c.outcome === 'unfunded') && free.totals.overrunMicro > 0, 'no limit: it keeps spending past the budget');
  assert.ok(scoreRun({ trace: free, analysis: analyse(M.m00.referenceBuilds[4].cards, data, M.m00), mission: M.m00 }).parts.cost === 0);
});
test('approach reasons change only the approach points', () => {
  const m = M.m00; const cards = m.referenceBuilds[0].cards; const a = analyse(cards, data, m);
  const tr = simulate({ cards, mission: m, data, seed: 'ap' });
  const good = scoreRun({ trace: tr, analysis: a, mission: m, approach: 'script', reasons: ['fixed_steps', 'cost'] });
  const bad = scoreRun({ trace: tr, analysis: a, mission: m, approach: 'script', reasons: [] });
  assert.ok(good.parts.approach > bad.parts.approach);
  assert.deepEqual({ ...good.parts, approach: 0 }, { ...bad.parts, approach: 0 });
});

test('approach reasons: a team approach needs a team build, and reasons that do not fit take points off', async () => {
  const { REASON_CHIPS, TEAM_REASONS } = await import('../../src/engine/score.js');
  const m = data.missions.find((x) => x.id === 'm17'); const team = m.referenceBuilds.find((b) => b.id === 'team_light_lead'); const one = m.referenceBuilds.find((b) => b.id === 'agent_db_registered'); // m07 says one agent is enough: a team earns nothing there (approaches.test.js)
  const run = (b, approach, reasons) => { const a = analyse(b.cards, data, m); return scoreRun({ trace: simulate({ cards: b.cards, mission: m, data, seed: 'ap' }), analysis: a, mission: m, approach, reasons }).parts.approach; };
  assert.ok(TEAM_REASONS.every((r) => REASON_CHIPS.includes(r)));
  const good = run(team, 'team', TEAM_REASONS); assert.ok(good > 0);
  assert.ok(run(one, 'team', TEAM_REASONS) < good, 'a team approach without a team build is a mismatch');
  assert.ok(run(team, 'team', REASON_CHIPS) < good, 'ticking every box no longer pays');
  assert.ok(run(one, 'agent', m.reasonChips.correct) >= run(one, 'agent', REASON_CHIPS));
});
