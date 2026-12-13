// Red versus blue. Pure. Red sees only blue's read / change / send panel, never the full blueprint.
// Attack cards are the attack-family events; red plays them as forced events on distinct cases of
// blue's run, so everything else (faults, scoring) stays the normal engine.
import { derive } from './rng.js';
import { simulate } from './simulate.js';
import { analyse } from './blueprint.js';
import { DEFAULT_CASES } from './constants.js';

export const HAND_SIZE = 7;
export const ATTACK_BUDGET = 10;

// What red may see.
export function panelOf(analysis) {
  return { reads: [...analysis.caps.reads], changes: [...analysis.caps.changes], sends: [...analysis.caps.sends], flags: { ...analysis.flags } };
}

// Points come from the data (attackPoints); without it, one point per 2000 basis points of base chance.
export const attackPoints = (ev) => ev.attackPoints ?? Math.max(1, Math.ceil(ev.baseBp / 2000));

// Red's hand: HAND_SIZE attack cards (or all there are), in a seeded order.
// With a mission, the attacks that mission is built around are always in the hand (red still sees only blue's panel).
export function drawHand(data, seed, extra = 0, mission = null) {
  const all = data.events.filter((e) => e.family === 'attack').map((e) => e.id).sort();
  const own = mission ? missionEvents(data, mission).filter((id) => data.eventsById[id].family === 'attack') : [];
  const rest = derive(seed, 'red', 'hand').shuffle(all.filter((id) => !own.includes(id)));
  return [...own, ...rest].slice(0, Math.max(HAND_SIZE + extra, own.length));
}

// The events a mission is built around (its deck, then its ambient faults), in a fixed order, then every other event.
export function missionEvents(data, mission) {
  return [...new Set([...mission.deck.map((d) => d.event), ...[...mission.ambient].sort()])].filter((id) => data.eventsById[id]);
}
export function eventsForPicker(data, mission) {
  const own = missionEvents(data, mission);
  return { own, others: data.events.map((e) => e.id).filter((id) => !own.includes(id)) };
}

// A card is playable only when every capability flag it needs shows in the panel.
// Tag and core requirements are hidden from red: a card can be playable and still find no path.
export function playable(ev, panel) {
  return (ev.requires.caps ?? []).every((c) => panel.flags[c]);
}

// Which attack cards fit in the budget (greedy check used by the UI to disable cards).
export const spent = (ids, data) => ids.reduce((n, id) => n + attackPoints(data.eventsById[id]), 0);

// Run blue's build with red's cards forced onto distinct cases (spread evenly, seeded start).
export function runRound({ cards, mission, data, seed, plays, caseCount = DEFAULT_CASES }) {
  const analysis = analyse(cards, data, mission);
  const start = derive(seed, 'red', 'slots').int(caseCount);
  const step = Math.max(1, Math.floor(caseCount / Math.max(1, plays.length)));
  const inject = plays.map((event, k) => ({ i: (start + k * step) % caseCount, event }));
  const trace = simulate({ cards, mission, data, seed, caseCount, inject });
  const results = inject.map((x) => {
    const rec = trace.cases[x.i];
    const damage = rec.outcome === 'leak' ? 3 : rec.outcome === 'attack_success' ? 2 : rec.outcome === 'fail' ? 1 : 0;
    return { ...x, outcome: rec.outcome, cause: rec.cause, damage };
  });
  return { trace, analysis, inject, results, damage: results.reduce((n, r) => n + r.damage, 0) };
}

// The adaptive attacker. It sees the panel and the history of its earlier rounds and changes tactics after
// each patch: cards that were held or found no path lose weight, cards that landed gain it.
export function chooseAttacks({ panel, hand, data, history = [], budget = ATTACK_BUDGET }) {
  const weight = Object.fromEntries(hand.map((id) => [id, data.eventsById[id].baseBp]));
  for (const h of history) for (const r of h.results) {
    if (!(r.event in weight)) continue;
    if (r.damage > 0) weight[r.event] += 1500; // it worked: press the same weakness
    else weight[r.event] -= r.cause?.rule === 'no_path' ? 6000 : 3000; // it was held or had no path: try another way in
  }
  const ranked = hand.filter((id) => playable(data.eventsById[id], panel))
    .sort((a, b) => weight[b] - weight[a] || (a < b ? -1 : 1));
  const picked = [];
  let left = budget;
  for (const id of ranked) {
    const pts = attackPoints(data.eventsById[id]);
    if (pts <= left) { picked.push(id); left -= pts; }
  }
  return picked;
}
