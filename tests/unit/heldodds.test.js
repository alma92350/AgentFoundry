// Walkthrough as blue and red learners (after data sent home): a miss is credited to a control only when the build's
// controls cut the attack's chance at least in half; otherwise it is luck, with the real odds, and red presses it again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, reliabilityBp } from '../../src/engine/index.js';
import { heldCause, eventBp } from '../../src/engine/simulate.js';
import { panelOf, drawHand, runRound, chooseAttacks, missionEvents, LUCK_MISS_BP } from '../../src/engine/redblue.js';
import { causeText } from '../../src/ui/describe.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, x) => p[x] ?? ''));
const m09 = data.missionsById.m09;
const best09 = m09.referenceBuilds.find((b) => b.expect.pass).cards;
const noEgress = best09.filter((c) => c !== 'egress_allowlist');
const relOf = (a) => (a.model ? reliabilityBp(data.modelsById[a.model.model]) : 10000);

test('H1: a sandbox alone does not get the credit for data sent home; the allow-list does', () => {
  const ev = data.eventsById.phone_home;
  const off = analyse(noEgress, data, m09); const on = analyse(best09, data, m09);
  assert.deepEqual(heldCause(ev, off, relOf(off)), { rule: 'held', event: 'phone_home', chanceBp: 6000 });
  assert.deepEqual(heldCause(ev, on, relOf(on)), { rule: 'held', event: 'phone_home', module: 'egress_allowlist' });
});

test('H2: on every reference build, a credited control cut the chance at least in half, and a luck miss gives its odds', () => {
  let credited = 0; let luck = 0;
  for (const m of data.missions) for (const b of m.referenceBuilds) {
    const a = analyse(b.cards, data, m); if (!a.ok) continue;
    for (const c of simulate({ cards: b.cards, mission: m, data, seed: 'h2' }).cases) {
      if (c.cause?.rule !== 'held' || c.cause.event === undefined) continue;
      const ev = data.eventsById[c.cause.event];
      if (c.cause.chanceBp !== undefined) { luck++; assert.ok(!c.cause.module); assert.equal(c.cause.chanceBp, eventBp(ev, a, relOf(a))); continue; }
      credited++;
      const gate = a.cards.find((x) => x.id === c.cause.module)?.family === 'controls' && /approval/.test(c.cause.module);
      if (!gate) assert.ok(eventBp(ev, a, relOf(a)) * 2 <= eventBp({ ...ev, reducers: [] }, a, relOf(a)), `${m.id} ${b.id}: ${c.cause.event} credited to ${c.cause.module}`);
    }
  }
  assert.ok(credited > 0 && luck > 0, `${credited} credited, ${luck} luck`);
});

test('H3: filters and instructions only lower the odds: alone, they are never credited with a stop', () => {
  for (const m of data.missions) for (const b of m.referenceBuilds) {
    const a = analyse(b.cards, data, m); if (!a.ok) continue;
    for (const c of simulate({ cards: b.cards, mission: m, data, seed: 'h3' }).cases) {
      if (c.cause?.rule !== 'held' || !['output_filter', 'prompt_rules'].includes(c.cause.module)) continue;
      const present = (data.eventsById[c.cause.event].reducers ?? []).filter((r) => a.tags.has(r.tag)).map((r) => r.tag);
      assert.ok(present.length > 1, `${m.id} ${b.id}: ${c.cause.event} credited to ${c.cause.module} alone`);
    }
  }
  const ev = data.eventsById.token_leak_injection; const m = data.missions.find((x) => x.referenceBuilds.some((b) => { const a = analyse(b.cards, data, x); return a.ok && a.tags.has('output_filter') && (ev.reducers ?? []).filter((r) => a.tags.has(r.tag)).length === 1; }));
  if (m) { const b = m.referenceBuilds.find((x) => { const a = analyse(x.cards, data, m); return a.ok && a.tags.has('output_filter') && (ev.reducers ?? []).filter((r) => a.tags.has(r.tag)).length === 1; }); const a = analyse(b.cards, data, m); assert.equal(heldCause(ev, a, relOf(a)).module, undefined, 'a filter alone is luck'); }
});

test('H4: a luck miss says so, with its odds, in both languages', () => {
  const s = causeText(t, { rule: 'held', event: 'phone_home', chanceBp: 6000 });
  assert.match(s, /by luck/); assert.match(s, /60%/); assert.match(s, /Data sent home/);
  assert.match(causeText(t, { rule: 'held', event: 'phone_home', module: 'egress_allowlist' }), /stopped by/);
  for (const x of [en, fr]) assert.match(x['cause.held_odds'], /\{event\}.*\{pct\}/);
  assert.match(read('src/data/validate.js'), /'held_odds'/);
});

test('H5: red presses a luck miss again, and ranks the retry on the odds it learned', () => {
  const a = analyse(noEgress, data, m09); const panel = panelOf(a); const own = missionEvents(data, m09);
  const miss = (event, cause) => ({ results: [0, 1, 2].map(() => ({ event, damage: 0, cause: { rule: 'held', event, ...cause } })) });
  const two = ['malicious_package', 'phone_home']; // budget 4 takes one of them: the one red ranks first
  const pick = (history) => chooseAttacks({ panel, hand: two, data, history, own, budget: 4 });
  assert.deepEqual(pick([miss('phone_home', { chanceBp: 6000 }), miss('malicious_package', { module: 'lockfile_pin' })]), ['phone_home'], 'a luck miss outranks an attack a control held');
  assert.deepEqual(pick([miss('phone_home', { module: 'egress_allowlist' }), miss('malicious_package', { module: 'lockfile_pin' })]), ['malicious_package'], 'held both ways: no preference for it');
  assert.deepEqual(pick([miss('phone_home', { chanceBp: 500 }), miss('malicious_package', { chanceBp: 4000 })]), ['malicious_package'], 'the retry is ranked on the odds red learned');
  assert.ok(LUCK_MISS_BP < 3000);
  // Regression (m09, seed w1): red missed data sent home three times in round 2, gave up, and never found the gap.
  let found = 0;
  for (const seed of ['w1', 'w2', 'w3', 'w4', 'w5']) {
    const hist = []; let d = 0;
    for (let r = 0; r < 3; r++) { const plays = chooseAttacks({ panel, hand: drawHand(data, seed, 0, m09), data, history: hist, own }); const rr = runRound({ cards: noEgress, mission: m09, data, seed, plays, round: r }); hist.push({ results: rr.results }); d += rr.results.filter((x) => x.event === 'phone_home').reduce((n, x) => n + x.damage, 0); }
    if (d > 0) found++;
  }
  assert.equal(found, 5, 'red finds the missing allow-list on every seed');
});
