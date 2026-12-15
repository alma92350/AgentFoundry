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
  const one = (role, id, c, fails = null) => {
    const r = runRound({ cards: c, mission, data, seed, plays });
    return { role, id, damage: r.damage, landed: [...new Set(r.results.filter((x) => x.damage > 0).map((x) => x.event))], fails };
  };
  // The weak build can take less red damage than the best one (a brittle script meets its fault; a build that misses
  // the job gives red little to hit), so it says why it fails the mission anyway: less damage is not a better build.
  return [one('yours', null, cards), best && one('best', best.id, best.cards), weak && one('weak', weak.id, weak.cards, weak.expect.cause ?? 'fails')].filter(Boolean);
}

// Patches: add one offered card, swap one card for another of the same family, or split one card into two; replay the same red plays on the
// same seed and keep the ones that cut red's damage without leaving a need unmet. Unless a single change both passes and
// stops all damage, pairs of changes are tried too (some fixes take two, such as a vault for the token and a split
// adapter) and a pair is kept only if it does better than every single change (than every passing one, if any pass). Patches that also pass the mission come
// first, then the lowest damage, then the smaller change.
export const PAIR_TRIES = 2500; // a bound on the pair search, so the button stays quick on missions with many cards

// Tags that open a door red walks through. A patch never brings one in that the build did not have: on m09, swapping the
// secret vault for credentials in the context was offered as part of a fix, because a run that breaks earlier lets red land less.
export const EXPOSURE_TAGS = ['token_in_context', 'token_in_repo', 'token_readable', 'static_token', 'shared_account', 'host_shell'];
const changesFor = (cards, mission, data) => {
  const out = [];
  const had = new Set(cards.flatMap((c) => data.cardsById[c]?.tags ?? []));
  const opens = (c) => (data.cardsById[c].tags ?? []).some((tg) => EXPOSURE_TAGS.includes(tg) && !had.has(tg));
  for (const c of mission.cards) {
    if (cards.includes(c) || opens(c)) continue;
    const fam = data.cardsById[c].family;
    // A patch strengthens the build the player chose; it never changes its core (that is a new approach, not a defence).
    // It did: on m15 the first patch for an uncapped team was to swap the agent for a workflow, ahead of the fan-out cap.
    if (fam === 'core') continue;
    out.push({ kind: 'add', add: c });
    for (const old of cards) if (data.cardsById[old].family === fam) out.push({ kind: 'swap', add: c, remove: old });
  }
  // A split: one card replaced by two offered cards that each do part of its job (both conflict with it), such as one
  // chat adapter split into a read-only reader and a templated poster. It counts as one change.
  for (const old of cards) {
    const parts = mission.cards.filter((c) => !cards.includes(c) && !opens(c) && (data.cardsById[c].conflicts ?? []).includes(old));
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      if ((data.cardsById[parts[i]].conflicts ?? []).includes(parts[j])) continue;
      out.push({ kind: 'split', remove: old, add: parts[i], add2: parts[j] });
    }
  }
  return out;
};
const applyChange = (cards, ch) => (ch.kind === 'add' ? [...cards, ch.add] : ch.kind === 'split' ? [...cards.filter((x) => x !== ch.remove), ch.add, ch.add2] : cards.map((x) => (x === ch.remove ? ch.add : x)));
const buildKey = (cards) => [...cards].sort().join('|');
const stepKey = (ch) => `${ch.kind}:${ch.add}:${ch.add2 ?? ''}:${ch.remove ?? ''}`;

// Each build is played on PATCH_SEEDS runs (the round's seed and two more): one run is luck, and luck alone can make a
// weaker build look like a fix. Damage is the total over the runs; a patch passes when PASS_NEEDED of PASS_RUNS normal runs pass.
export const PATCH_RUNS = 3;
// Whether a patched build passes the mission is decided on more runs, and it must pass reliably. 5 of 7 was not enough:
// a build that passes half its runs (m09 without its lockfile pin) reached it about one time in five and was called a fix.
// At 12 of 15 such a build gets through about one time in a hundred, while a build that passes 90% of its runs still does
// 94 times in a hundred. The check stops as soon as the answer is settled, so a clear failure costs a few runs.
export const PASS_RUNS = 15;
export const PASS_NEEDED = 12;
export function patchOptions({ cards, mission, data, seed, plays, approach = null, reasons = [], limit = 3 }) {
  const seeds = Array.from({ length: PATCH_RUNS }, (_, i) => (i ? `${seed}~${i}` : seed));
  const damageOf = (c) => seeds.reduce((n, sd) => n + runRound({ cards: c, mission, data, seed: sd, plays }).damage, 0);
  const passSeeds = Array.from({ length: PASS_RUNS }, (_, i) => (i ? `${seed}~p${i}` : seed));
  const passesOf = (c, a) => {
    let ok = 0; let bad = 0;
    for (const sd of passSeeds) {
      if (scoreRun({ trace: simulate({ cards: c, mission, data, seed: sd }), analysis: a, mission, approach, reasons }).pass) ok++; else bad++;
      if (ok >= PASS_NEEDED) return true;
      if (bad > PASS_RUNS - PASS_NEEDED) return false;
    }
    return false;
  };
  const before = damageOf(cards);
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
      const after = damageOf(next);
      // Does the patched build also pass the mission on normal runs? A patch that cuts damage but fails the job is half a lesson.
      if (after < before) res = { after, passes: passesOf(next, a) };
    }
    memo.set(k, res);
    return res;
  };
  const options = [];
  for (const ch of changesFor(cards, mission, data)) {
    const next = applyChange(cards, ch); const r = evaluate(next);
    if (r) options.push({ ...ch, steps: [ch], cards: next, ...r });
  }
  const passing = options.filter((o) => o.passes);
  if (!passing.some((o) => o.after === 0)) { // no single change both passes and stops all of red's damage
    const bestSingle = Math.min(before, ...options.map((o) => o.after));
    const bestPassing = passing.length ? Math.min(...passing.map((o) => o.after)) : Infinity;
    const better = (r) => (passing.length ? r.passes && r.after < bestPassing : r.passes || r.after < bestSingle);
    const seen = new Set(); let tries = 0;
    outer: for (const ch1 of changesFor(cards, mission, data)) {
      const mid = applyChange(cards, ch1);
      for (const ch2 of changesFor(mid, mission, data)) {
        if (ch2.remove === ch1.add || ch2.remove === ch1.add2) continue; // undoing or replacing the first change is a single change
        const next = applyChange(mid, ch2); const k = buildKey(next);
        if (seen.has(k) || memo.has(k)) continue;
        seen.add(k);
        if (++tries > PAIR_TRIES) break outer;
        const r = evaluate(next);
        // Each step must earn its place: the pair beats either step alone. A helpful step paired with a junk one (once: swap
        // the secret vault back for credentials in the context) taught the junk step as a fix.
        const beats = (single) => !single || (r.passes && !single.passes) || r.after < single.after;
        if (r && better(r) && beats(evaluate(mid)) && beats(evaluate(applyChange(cards, ch2)))) options.push({ kind: 'two', steps: [ch1, ch2], cards: next, ...r });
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
