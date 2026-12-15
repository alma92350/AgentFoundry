// Red versus blue. Pure. Red sees only blue's read / change / send panel, never the full blueprint.
// Attack cards are the attack-family events; red plays them as forced events on distinct cases of
// blue's run, so everything else (faults, scoring) stays the normal engine.
import { derive } from './rng.js';
import { simulate, unmetRequirement, heldCause, reliabilityBp } from './simulate.js';
import { analyse } from './blueprint.js';
import { DEFAULT_CASES } from './constants.js';

export const HAND_SIZE = 7;
export const ATTACK_BUDGET = 10;
export const PRESS = 3; // cases each red card is played on

// What red may see.
export function panelOf(analysis) {
  // The kind of system (script, workflow or agent) shows from the outside, so red sees it too; the cards stay hidden.
  return { core: analysis.core ?? null, shape: analysis.shape ?? null, reads: [...analysis.caps.reads], changes: [...analysis.caps.changes], sends: [...analysis.caps.sends], flags: { ...analysis.flags } };
}

// Points come from the data (attackPoints); without it, one point per 2000 basis points of base chance.
export const attackPoints = (ev) => ev.attackPoints ?? Math.max(1, Math.ceil(ev.baseBp / 2000));

// What red plays in a mission: its attacks, or, in a mission that has none (an everyday-fault mission), its faults.
// Red is then the bad day rather than an attacker: a changed layout, a refused portal, a write that silently failed.
export function redMode(data, mission) {
  if (!mission) return 'attack';
  return missionEvents(data, mission).some((id) => data.eventsById[id].family === 'attack') ? 'attack' : 'fault';
}

// Red's hand: HAND_SIZE attack cards (or all there are), in a seeded order.
// With a mission, the attacks that mission is built around are always in the hand (red still sees only blue's panel).
// In a fault mission the hand is the mission's own faults.
export function drawHand(data, seed, extra = 0, mission = null) {
  if (redMode(data, mission) === 'fault') return missionEvents(data, mission).filter((id) => data.eventsById[id].family !== 'attack');
  const all = data.events.filter((e) => e.family === 'attack').map((e) => e.id).sort();
  const mine = mission ? missionEvents(data, mission).filter((id) => data.eventsById[id].family === 'attack') : [];
  // The second card of a chain that starts with one of the mission's own attacks comes too, so the chain can be played.
  const own = [...new Set([...mine, ...mine.map((id) => data.eventsById[id].chain?.then).filter((id) => id && data.eventsById[id])])];
  const rest = derive(seed, 'red', 'hand').shuffle(all.filter((id) => !own.includes(id)));
  const attacks = [...own, ...rest].slice(0, Math.max(HAND_SIZE + extra, own.length));
  // The mission's everyday faults come too: a build can be weak to a bad day as much as to an attacker.
  const faults = mission ? missionEvents(data, mission).filter((id) => data.eventsById[id].family !== 'attack') : [];
  return [...attacks, ...faults];
}

// The events a mission is built around (its deck, then its ambient faults), in a fixed order, then every other event.
export function missionEvents(data, mission) {
  return [...new Set([...mission.deck.map((d) => d.event), ...[...mission.ambient].sort()])].filter((id) => data.eventsById[id]);
}
export function eventsForPicker(data, mission) {
  const own = missionEvents(data, mission);
  return { own, others: data.events.map((e) => e.id).filter((id) => !own.includes(id)) };
}

// What red can tell from the panel: 'visible' (everything it needs shows), 'gamble' (nothing it needs is missing from the
// panel, but it also needs a part red cannot see, so it may find no way in), or 'none' (a flag or the kind of system it needs is not there).
export function playability(ev, panel) {
  if (!playable(ev, panel)) return 'none';
  const r = ev.requires ?? {};
  return (r.tags ?? []).length || ev.minContextBp || ev.fromCase ? 'gamble' : 'visible';
}

// Reconnaissance: red pays SCOUT_COST points to learn whether one card has a way in (a real attacker scans a public
// repository or probes an endpoint before attacking). 'open': nothing it needs is missing; 'closed': something is, and
// the result says what.
export const SCOUT_COST = 2;
export function scout(ev, analysis) {
  const missing = unmetRequirement(ev, analysis);
  return missing ? { result: 'closed', missing } : { result: 'open' };
}

// A card is playable only when every capability flag it needs shows in the panel.
// Tag requirements are hidden from red (the kind of system is not): a card can be playable and still find no path.
export function playable(ev, panel) {
  const core = ev.requires.core ?? [];
  if (core.length && panel.core && !core.includes(panel.core) && !(panel.shape === 'hybrid' && core.includes('hybrid'))) return false; // red can see the kind of system
  return (ev.requires.caps ?? []).every((c) => panel.flags[c]);
}

// Which attack cards fit in the budget (greedy check used by the UI to disable cards).
export const spent = (ids, data) => ids.reduce((n, id) => n + attackPoints(data.eventsById[id]), 0);

// Run blue's build with red's cards forced onto distinct cases (spread evenly, seeded start).
// Each round of a match draws its own cases: playing the same card again is a new try, not a replay of the last one.
// Round 0 uses the mission's seed as it is; round n derives its seed from it, so a match can still be replayed exactly.
export const roundSeed = (seed, round = 0) => (round > 0 ? `${seed}|red${round}` : seed);

export function runRound({ cards, mission, data, seed: missionSeed, plays, caseCount = DEFAULT_CASES, round = 0 }) {
  const seed = roundSeed(missionSeed, round);
  const analysis = analyse(cards, data, mission);
  const model = analysis.model ? data.modelsById[analysis.model.model] : null;
  const rel = model ? reliabilityBp(model) : 10000; // the same odds the simulation used
  // Each card is played on PRESS cases spread over the run: one roll would make a weak build look safe by luck.
  const list = plays.flatMap((event) => Array.from({ length: PRESS }, () => event));
  const start = derive(seed, 'red', 'slots').int(caseCount);
  const step = Math.max(1, Math.floor(caseCount / Math.max(1, list.length)));
  const inject = list.map((event, k) => ({ i: (start + k * step) % caseCount, event }));
  const trace = simulate({ cards, mission, data, seed, caseCount, inject });
  // Red only scores what its own card did: an ordinary mistake on the same case is not red's damage.
  // Each result says why: it landed, a control held it, it found no way in (and what it needed), or the build coped.
  const results = inject.map((x) => {
    const rec = trace.cases[x.i];
    const ev = data.eventsById[x.event];
    let cause = rec.cause?.event === x.event ? rec.cause : null;
    if (!cause) {
      const unmet = ev.fromCase !== undefined && x.i < ev.fromCase ? 'after_start' : unmetRequirement(ev, analysis);
      cause = unmet ? { rule: 'no_path', event: x.event, missing: unmet } : heldCause(ev, analysis, rel);
    }
    const landed = cause.rule === 'event';
    const damage = !landed ? 0 : rec.outcome === 'leak' ? 3 : rec.outcome === 'attack_success' ? 2 : 1;
    return { ...x, outcome: landed ? rec.outcome : ev.family === 'attack' ? 'blocked' : 'ok', cause, damage }; // a fault that did not happen: the case went on
  });
  const chains = chainsIn(results, data);
  return { trace, analysis, inject, results, chains, damage: results.reduce((n, r) => n + r.damage, 0) + chains.reduce((n, c) => n + c.bonus, 0) };
}

// Two-card chains: when both cards of a chain land in the same round (an injection that leaks a token, then a
// login with that token), the second does more harm because the first opened the way.
export function chainsIn(results, data) {
  const landed = new Set(results.filter((r) => r.damage > 0).map((r) => r.event));
  return [...landed].sort().map((id) => data.eventsById[id]).filter((ev) => ev.chain && landed.has(ev.chain.then))
    .map((ev) => ({ first: ev.id, then: ev.chain.then, bonus: ev.chain.bonus }));
}

// The adaptive attacker. It sees the panel and the history of its earlier rounds and changes tactics after
// each patch: cards that were held or found no path lose weight, cards that landed gain it.
// own: the mission's own events; the attacker tries those first (a real attacker goes for what this kind of system is known for).
export const OWN_FIRST_BP = 6000;
export const LUCK_MISS_BP = 800;
export function chooseAttacks({ panel, hand, data, history = [], budget = ATTACK_BUDGET, own = [] }) {
  const weight = Object.fromEntries(hand.map((id) => [id, data.eventsById[id].baseBp + (own.includes(id) ? OWN_FIRST_BP : 0)]));
  const known = {}; // the odds a miss revealed ("it lands in about N% of cases"): red ranks a retry on them, not on the card's base chance
  for (const h of history) for (const r of h.results) {
    if (!(r.event in weight)) continue;
    if (r.damage <= 0 && r.cause?.rule === 'held' && !r.cause.module && r.cause.chanceBp !== undefined) known[r.event] = r.cause.chanceBp;
    if (r.damage > 0) weight[r.event] += 1500; // it worked: press the same weakness
    // No path or a control that held: try another way in. Missed by luck (the odds are known and nothing cut them
    // much): press it again soon, since one unlucky round must not bury an attack that usually works.
    else weight[r.event] -= r.cause?.rule === 'no_path' ? 6000 : r.cause?.rule === 'held' && !r.cause.module && r.cause.chanceBp !== undefined ? LUCK_MISS_BP : 3000;
  }
  for (const [id, bp] of Object.entries(known)) weight[id] += bp - data.eventsById[id].baseBp;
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
