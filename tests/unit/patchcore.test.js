// Regression (walkthrough of every approach, red side): "patch and replay" swapped the core card. On m15 its first patch
// for an uncapped team was to swap the agent for a workflow, ranked ahead of the fan-out cap the build lacks; for a single
// agent it was to add five explorers and swap the agent for a workflow. A patch is a defence for the build the player
// chose, so it keeps the core.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../../src/engine/index.js';
import { panelOf, drawHand, runRound, chooseAttacks, missionEvents } from '../../src/engine/redblue.js';
import { patchOptions } from '../../src/engine/redlab.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const lastDamaging = (m, cards, seed = 'p1') => {
  const a = analyse(cards, data, m); const panel = panelOf(a); const hand = drawHand(data, seed, 0, m); const hist = []; let last = null;
  for (let r = 0; r < 3; r++) { const plays = chooseAttacks({ panel, hand, data, history: hist, own: missionEvents(data, m) }); const rr = runRound({ cards, mission: m, data, seed, plays, round: r }); hist.push({ results: rr.results }); if (rr.damage) last = { plays, r }; }
  return last;
};
const coreOf = (cards) => cards.find((c) => data.cardsById[c].family === 'core');

test('no patch changes the core card, for any weak reference build red damages', () => {
  let checked = 0;
  for (const m of data.missions) for (const b of m.referenceBuilds.filter((x) => !x.expect.pass && analyse(x.cards, data, m).ok)) {
    const last = lastDamaging(m, b.cards); if (!last) continue;
    const p = patchOptions({ cards: b.cards, mission: m, data, seed: `p1|red${last.r}`, plays: last.plays, approach: analyse(b.cards, data, m).core, reasons: m.reasonChips.correct });
    for (const o of p.options) assert.equal(coreOf(o.cards), coreOf(b.cards), `${m.id}/${b.id}: ${o.steps.map((s) => `${s.kind}:${s.add}`).join('+')}`);
    checked++;
  }
  assert.ok(checked >= 30, `checked ${checked} builds`);
});

test('m15, uncapped team: the fan-out cap is offered and passes', () => {
  const m = data.missionsById.m15; const cards = m.referenceBuilds.find((x) => x.id === 'team_uncapped').cards;
  const last = lastDamaging(m, cards); assert.ok(last, 'red damages the uncapped team');
  const p = patchOptions({ cards, mission: m, data, seed: `p1|red${last.r}`, plays: last.plays, approach: 'agent', reasons: m.reasonChips.correct });
  const cap = p.options.find((o) => o.steps.length === 1 && o.add === 'fanout_cap');
  assert.ok(cap && cap.passes, 'adding the fan-out cap passes');
  assert.ok(!p.options.some((o) => o.cards.includes('workflow_engine')));
});
