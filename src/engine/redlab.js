// Red-team lab: what a blue team learns from red. Pure and deterministic, like the rest of the engine.
// - residualRisk: even the best build has risk; the red cards that still land on it, and how often.
// - referenceCompare: the same red cards against the mission's best and weakest reference builds.
// - patchOptions: one-card patches blue could make, each replayed against the same red cards.
// - handCode / parseHand: an instructor's fixed red hand, shared as a link so every table faces the same attacks.
import { analyse } from './blueprint.js';
import { panelOf, drawHand, playable, runRound } from './redblue.js';
import { simulate } from './simulate.js';
import { scoreRun } from './score.js';

export const RISK_SEEDS = ['risk-1', 'risk-2', 'risk-3'];
export const SHARED_HAND_MAX = 12;

// Each red card the mission offers, played alone on the build over RISK_SEEDS: the ones that land, worst first.
export function residualRisk({ cards, mission, data, seeds = RISK_SEEDS }) {
  const analysis = analyse(cards, data, mission);
  if (!analysis.ok) return [];
  const panel = panelOf(analysis);
  const hand = drawHand(data, seeds[0], 0, mission).filter((id) => playable(data.eventsById[id], panel));
  const out = [];
  for (const event of hand) {
    let landed = 0; let damage = 0; let tries = 0;
    for (const seed of seeds) {
      const r = runRound({ cards, mission, data, seed, plays: [event] });
      for (const x of r.results) { tries += 1; if (x.damage > 0) { landed += 1; damage += x.damage; } }
    }
    if (landed) out.push({ event, landed, of: tries, damage, family: data.eventsById[event].family });
  }
  return out.sort((a, b) => b.damage - a.damage || b.landed - a.landed || (a.event < b.event ? -1 : 1));
}

// The mission's best (first passing) and weakest (first failing) reference builds that are valid blueprints.
export function referencePair(mission, data) {
  const ok = (b) => analyse(b.cards, data, mission).ok;
  return { best: mission.referenceBuilds.find((b) => b.expect.pass && ok(b)) ?? null, weak: mission.referenceBuilds.find((b) => !b.expect.pass && ok(b)) ?? null };
}

// The same red plays, same seed, against blue's build and the two references: red damage and what landed on each.
export function referenceCompare({ cards, mission, data, seed, plays }) {
  const { best, weak } = referencePair(mission, data);
  const one = (role, id, c) => {
    const r = runRound({ cards: c, mission, data, seed, plays });
    return { role, id, damage: r.damage, landed: [...new Set(r.results.filter((x) => x.damage > 0).map((x) => x.event))] };
  };
  return [one('yours', null, cards), best && one('best', best.id, best.cards), weak && one('weak', weak.id, weak.cards)].filter(Boolean);
}

// One-card patches: add one offered card (or swap one card for another of the same family), replay the same red
// plays on the same seed, keep the ones that cut red's damage without leaving a need unmet. Patches that also pass the
// mission come first, then the lowest damage; ties go to the cheaper change (an add).
export function patchOptions({ cards, mission, data, seed, plays, approach = null, reasons = [], limit = 3 }) {
  const before = runRound({ cards, mission, data, seed, plays }).damage;
  if (!before) return { before, options: [] };
  const options = [];
  const missing = (a) => a.warnings.filter((w) => w.code === 'missing_need').length;
  const start = missing(analyse(cards, data, mission));
  const tryBuild = (next, change) => {
    const a = analyse(next, data, mission);
    if (!a.ok || missing(a) > start) return; // a patch may not drop something the mission needs (that only hides the damage)
    const after = runRound({ cards: next, mission, data, seed, plays }).damage;
    if (after >= before) return;
    // Does the patched build also pass the mission on a normal run? A patch that cuts damage but fails the job is half a lesson.
    const passes = scoreRun({ trace: simulate({ cards: next, mission, data, seed }), analysis: a, mission, approach, reasons }).pass;
    options.push({ ...change, cards: next, after, passes });
  };
  for (const c of mission.cards) {
    if (cards.includes(c)) continue;
    tryBuild([...cards, c], { kind: 'add', add: c });
    const fam = data.cardsById[c].family;
    for (const old of cards) if (data.cardsById[old].family === fam) tryBuild(cards.map((x) => (x === old ? c : x)), { kind: 'swap', add: c, remove: old });
  }
  options.sort((a, b) => Number(b.passes) - Number(a.passes) || a.after - b.after || (a.kind === b.kind ? 0 : a.kind === 'add' ? -1 : 1) || (a.add < b.add ? -1 : 1) || ((a.remove ?? '') < (b.remove ?? '') ? -1 : 1));
  return { before, options: options.slice(0, limit) };
}

// An instructor's hand as a short link part, and back. Unknown ids and repeats are dropped.
export const handCode = (ids) => [...new Set(ids)].join(',');
export function parseHand(code, data) {
  if (!code) return null;
  const ids = [...new Set(String(code).split(','))].filter((id) => data.eventsById[id]).slice(0, SHARED_HAND_MAX);
  return ids.length ? ids : null;
}
