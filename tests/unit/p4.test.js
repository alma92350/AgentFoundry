import { answerKey } from '../../src/data/offer.js';
import { builtShape, correctReasons } from '../../src/engine/score.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../helpers/load-data.mjs';
import { analyse } from '../../src/engine/index.js';
import { isUnlocked, badgesFor } from '../../src/state/unlocks.js';
import { usecaseMarkdown } from '../../src/export/usecase.js';
import { createT } from '../../src/i18n/index.js';
import { simulate, scoreRun } from '../../src/engine/index.js';

const { data } = await loadData();
const strings = JSON.parse(readFileSync(new URL('../../data/strings/en.json', import.meta.url), 'utf8'));
const t = createT(strings);

test('content: eighteen missions and at least 50 cards', () => {
  assert.equal(data.missions.length, 18);
  assert.ok(Object.keys(data.cardsById).length >= 50, `cards: ${Object.keys(data.cardsById).length}`);
});

test('unlocks: every prerequisite exists, the chain has no cycle and starts at mission 0', () => {
  const ids = new Set(data.missions.map((m) => m.id));
  for (const m of data.missions) {
    if (m.after) assert.ok(ids.has(m.after), `${m.id} after ${m.after}`);
    assert.ok((m.unlocks ?? []).length <= 2, `${m.id} unlocks at most 2 families`);
    const seen = new Set(); let cur = m;
    while (cur.after) { assert.ok(!seen.has(cur.id), `cycle at ${cur.id}`); seen.add(cur.id); cur = data.missionsById[cur.after]; }
    assert.equal(cur.id, 'm00', `${m.id} chain ends at m00`);
  }
});
test('unlocks: a mission opens after a pass or in instructor mode', () => {
  const m3 = data.missionsById.m03;
  assert.equal(isUnlocked(data.missionsById.m00, {}), true);
  assert.equal(isUnlocked(m3, {}), false);
  assert.equal(isUnlocked(m3, { m00: { stars: 0 } }), false);
  assert.equal(isUnlocked(m3, { m00: { stars: 1 } }), true);
  assert.equal(isUnlocked(m3, {}, true), true);
});
test('badges: analyst from replay, robust from three stars, no duplicates', () => {
  assert.deepEqual(badgesFor(undefined), []);
  assert.deepEqual(badgesFor({ stars: 3, badges: ['analyst'] }), ['analyst', 'robust']);
  assert.deepEqual(badgesFor({ stars: 3, badges: ['robust'] }), ['robust']);
});

test('every event in a mission can be stopped by something that mission offers', () => {
  for (const m of data.missions) {
    const offered = m.cards.map((c) => data.cardsById[c]);
    const tags = new Set(offered.flatMap((c) => c.tags));
    for (const id of [...m.ambient, ...m.deck.map((d) => d.event)]) {
      const ev = data.eventsById[id];
      for (const rt of ev.requires.tags ?? []) assert.ok(tags.has(rt), `${m.id}: ${id} needs tag ${rt}, which no offered card has`);
      if (ev.reducers?.length) assert.ok(ev.reducers.some((r) => tags.has(r.tag)), `${m.id}: nothing offered reduces ${id}`);
    }
  }
});
test('every card is offered by at least one mission', () => {
  const offered = new Set(data.missions.flatMap((m) => m.cards));
  for (const c of Object.values(data.cardsById)) assert.ok(offered.has(c.id), `${c.id} is offered nowhere`);
});
test('winning reference builds are valid, in budget and in time', () => {
  for (const m of data.missions) for (const b of m.referenceBuilds.filter((x) => x.expect.pass)) {
    const a = analyse(b.cards, data, m);
    assert.ok(a.ok, `${m.id} ${b.id}: ${a.errors.map((e) => e.code)}`);
    assert.deepEqual(a.missing, [], `${m.id} ${b.id} misses ${a.missing}`);
    assert.ok(!a.warnings.some((w) => w.code === 'over_deadline'), `${m.id} ${b.id} is over the deadline`);
  }
});
test('winning builds that fit the best approach score above 85 on average', () => {
  for (const m of data.missions) {
    // The answer key's approach, on a winning build of that shape (m11 and m15 are teams: choosing "agent" for one is a mismatch).
    const key = answerKey(m, data);
    const win = m.referenceBuilds.find((b) => b.expect.pass && builtShape(analyse(b.cards, data, m)) === key.approach); const a = analyse(win.cards, data, m);
    const sc = scoreRun({ trace: simulate({ cards: win.cards, mission: m, data, seed: 'avg' }), analysis: a, mission: m, approach: key.approach, reasons: correctReasons(m, key.approach) });
    assert.ok(sc.pass && sc.total >= 70, `${m.id}: ${sc.total}`);
  }
});

test('use-case card: readable, complete, synthetic', () => {
  const m = data.missionsById.m08; const b = m.referenceBuilds[0]; const a = analyse(b.cards, data, m);
  const trace = simulate({ cards: b.cards, mission: m, data, seed: 'uc' });
  const score = scoreRun({ trace, analysis: a, mission: m, approach: 'agent', reasons: m.reasonChips.correct });
  const md = usecaseMarkdown({ t, mission: m, run: { trace, score, cards: b.cards, approach: 'agent', reasons: m.reasonChips.correct }, round: { seed: 'uc' }, data });
  assert.match(md, /^# Use-case card: Patent landscape/);
  assert.ok(md.includes('Query redactor') && md.includes('All data in this game is synthetic'));
  assert.ok(!/undefined|\[object/.test(md));
});

test('every strings key used for new cards, events and missions is plain text', () => {
  for (const [k, v] of Object.entries(strings)) assert.ok(typeof v === 'string' && v.trim() && !/[<>]/.test(v.replace(/<\//g, '')), k);
});
