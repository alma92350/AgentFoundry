// Red-team lab: what a blue team learns from red. Pure and deterministic, like the rest of the engine.
// - residualRisk: even the best build has risk; the red cards that still land on it, and how often.
// - referenceCompare: the same red cards against the mission's best and weakest reference builds.
// - patchOptions: one- and two-card patches blue could make, each replayed against the same red cards.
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

// Patches: add one offered card, or swap one card for another of the same family; replay the same red plays on the
// same seed and keep the ones that cut red's damage without leaving a need unmet. When no single change makes the build
// pass, pairs of changes are tried too (some fixes take two cards, such as splitting one adapter into a reader and a
// poster) and a pair is kept only if it does better than every single change. Patches that also pass the mission come
// first, then the lowest damage, then the smaller change.
export const PAIR_TRIES = 2500; // a bound on the pair search, so the button stays quick on missions with many cards

const changesFor = (cards, mission, data) => {
  const out = [];
  for (const c of mission.cards) {
    if (cards.includes(c)) continue;
    out.push({ kind: 'add', add: c });
    const fam = data.cardsById[c].family;
    for (const old of cards) if (data.cardsById[old].family === fam) out.push({ kind: 'swap', add: c, remove: old });
  }
  return out;
};
const applyChange = (cards, ch) => (ch.kind === 'add' ? [...cards, ch.add] : cards.map((x) => (x === ch.remove ? ch.add : x)));
const buildKey = (cards) => [...cards].sort().join('|');
const stepKey = (ch) => `${ch.kind}:${ch.add}:${ch.remove ?? ''}`;

export function patchOptions({ cards, mission, data, seed, plays, approach = null, reasons = [], limit = 3 }) {
  const before = runRound({ cards, mission, data, seed, plays }).damage;
  if (!before) return { before, options: [] };
  const missing = (a) => a.warnings.filter((w) => w.code === 'missing_need').length;
  const start = missing(analyse(cards, data, mission));
  const memo = new Map();
  const evaluate = (next) => {
    const k = buildKey(next);
    if (memo.has(k)) return memo.get(k);
    let res = null;
    const a = analyse(next, data, mission);
    if (a.ok && missing(a) <= start) { // a patch may not drop something the mission needs (that only hides the damage)
      const after = runRound({ cards: next, mission, data, seed, plays }).damage;
      // Does the patched build also pass the mission on a normal run? A patch that cuts damage but fails the job is half a lesson.
      if (after < before) res = { after, passes: scoreRun({ trace: simulate({ cards: next, mission, data, seed }), analysis: a, mission, approach, reasons }).pass };
    }
    memo.set(k, res);
    return res;
  };
  const options = [];
  for (const ch of changesFor(cards, mission, data)) {
    const next = applyChange(cards, ch); const r = evaluate(next);
    if (r) options.push({ ...ch, steps: [ch], cards: next, ...r });
  }
  if (!options.some((o) => o.passes)) {
    const bestSingle = Math.min(before, ...options.map((o) => o.after));
    const seen = new Set(); let tries = 0;
    outer: for (const ch1 of changesFor(cards, mission, data)) {
      const mid = applyChange(cards, ch1);
      for (const ch2 of changesFor(mid, mission, data)) {
        if (ch2.remove === ch1.add) continue; // undoing or replacing the first change is a single change
        const next = applyChange(mid, ch2); const k = buildKey(next);
        if (seen.has(k) || memo.has(k)) continue;
        seen.add(k);
        if (++tries > PAIR_TRIES) break outer;
        const r = evaluate(next);
        if (r && (r.passes || r.after < bestSingle)) options.push({ kind: 'two', steps: [ch1, ch2], cards: next, ...r });
      }
    }
  }
  const order = (o) => o.steps.map(stepKey).join(' ');
  options.sort((a, b) => Number(b.passes) - Number(a.passes) || a.after - b.after || a.steps.length - b.steps.length
    || (a.kind === b.kind ? 0 : a.kind === 'add' ? -1 : 1) || (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
  return { before, options: options.slice(0, limit) };
}

// An instructor's hand as a short link part, and back. Unknown ids and repeats are dropped.
export const handCode = (ids) => [...new Set(ids)].join(',');
export function parseHand(code, data) {
  if (!code) return null;
  const ids = [...new Set(String(code).split(','))].filter((id) => data.eventsById[id]).slice(0, SHARED_HAND_MAX);
  return ids.length ? ids : null;
}
