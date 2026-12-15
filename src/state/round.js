// One play-through of a mission: approach, blueprint, runs. Pure functions; the UI holds the value.
import { analyse, simulate, scoreRun, sandboxRun, DEFAULT_CASES, MAX_SANDBOX } from '../engine/index.js';

export const MAX_DEPLOYS = 5;
export { MAX_SANDBOX };

export function newRound(mission, seed) {
  return {
    missionId: mission.id, seed, approach: null, reasons: [], cards: [...(mission.startBuild ?? [])], runs: [], deploys: 0, // a repair mission starts from the live build
    tutorial: mission.tutorial ? { step: 'demo' } : null, demo: null, lastRun: null,
    sandboxes: [], sandboxMicro: 0, sandboxHalfDays: 0, sandboxError: null,
  };
}

// Starting a mission over: a fresh round on the same seed (a repair mission gets its live build back). Stars and best scores
// live in the save, not in the round, so they stay. Nothing to start over when the round is still as it began.
export const restartRound = (round, mission) => {
  const r = newRound(mission, round.seed);
  return round.tutorial && round.tutorial.step !== 'demo' ? { ...r, tutorial: round.tutorial, demo: round.demo } : r; // the tutorial demo is not replayed
};
export const untouched = (round, mission) => !round.approach && !round.reasons.length && !round.runs.length && !round.deploys
  && !(round.sandboxes ?? []).length && !round.timer && round.cards.length === (mission.startBuild ?? []).length && round.cards.every((c) => (mission.startBuild ?? []).includes(c));

// The rounds kept in this browser come back on every start. One that does not fit this version of the game (a mission
// that is gone, a broken shape) would break its screen again after every reload, so it is dropped; a fresh round is made
// when the mission is opened.
const strs = (x) => Array.isArray(x) && x.every((v) => typeof v === 'string');
// The approaches a round can hold (src/ui/workshop.js APPROACHES).
export const APPROACH_IDS = ['script', 'workflow', 'agent', 'team', 'hybrid'];
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const goodRun = (x) => isObj(x) && isObj(x.trace) && Array.isArray(x.trace.cases) && x.trace.cases.every(isObj) && isObj(x.trace.totals) && isObj(x.score) && strs(x.cards) && (x.reasons === undefined || strs(x.reasons));
const goodSandbox = (x) => isObj(x) && Number.isInteger(x.k) && Number.isFinite(x.ok) && Number.isFinite(x.n) && Number.isFinite(x.costMicro) && Array.isArray(x.causes) && x.causes.every((c) => Array.isArray(c) && typeof c[0] === 'string' && Number.isFinite(c[1]));
export function cleanRounds(rounds, missionIds, cards = null) {
  const ok = new Set(missionIds); const out = {}; const cardIds = cards && new Set(cards);
  for (const [id, r] of Object.entries(rounds && typeof rounds === 'object' ? rounds : {})) {
    if (!ok.has(id) || !r || typeof r !== 'object' || r.missionId !== id || typeof r.seed !== 'string') continue;
    if (!strs(r.cards) || !strs(r.reasons) || !Array.isArray(r.runs) || !Number.isInteger(r.deploys) || !Array.isArray(r.sandboxes ?? [])) continue;
    if (!r.runs.every(goodRun)) continue;
    if (r.lastRun != null && !goodRun(r.lastRun)) continue; // the run screen, the debrief and red team read the last run
    if (r.demo != null && !goodRun(r.demo)) continue;
    if (r.approach !== null && !APPROACH_IDS.includes(r.approach)) continue; // a name such as constructor once read off an object's prototype
    if (!(r.sandboxes ?? []).every(goodSandbox)) continue;
    if (r.tutorial != null && (typeof r.tutorial !== 'object' || typeof r.tutorial.step !== 'string')) continue;
    // The limits hold for a kept round too: deploys stay within 0..MAX_DEPLOYS (a negative count gave extra deploys),
    // and the build keeps each known card once.
    if (r.deploys < 0 || r.deploys > MAX_DEPLOYS || (r.sandboxes ?? []).length > MAX_SANDBOX) continue;
    const cards = [...new Set(r.cards)].filter((c) => !cardIds || cardIds.has(c));
    const timer = r.timer && Number.isFinite(r.timer.minutes) && Number.isFinite(r.timer.endsAt) ? r.timer : null; // a broken timer is dropped
    const count = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    out[id] = { ...r, cards, reasons: [...new Set(r.reasons)], timer, sandboxMicro: count(r.sandboxMicro), sandboxHalfDays: count(r.sandboxHalfDays) };
  }
  return out;
}
export const withoutRound = (rounds, id) => Object.fromEntries(Object.entries(rounds).filter(([k]) => k !== id));

export const toggleCard = (round, id) => ({ ...round, cards: round.cards.includes(id) ? round.cards.filter((c) => c !== id) : [...round.cards, id] });
export const setApproach = (round, approach) => ({ ...round, approach });
export const toggleReason = (round, id) => ({ ...round, reasons: round.reasons.includes(id) ? round.reasons.filter((r) => r !== id) : [...round.reasons, id] });

export function canDeploy(round, mission, data, instructor = false) {
  if (round.tutorial?.step === 'demo') return { ok: true };
  if (!round.approach) return { ok: false, reason: 'no_approach' };
  if (!analyse(round.cards, data, mission).ok) return { ok: false, reason: 'invalid' };
  if (round.deploys >= MAX_DEPLOYS && !instructor) return { ok: false, reason: 'limit' };
  return { ok: true };
}

// Sandbox tests use their own seeds, cost credits and a build day, and show weaknesses early.
export function canSandbox(round, mission, data) {
  if (round.tutorial?.step === 'demo') return { ok: false, reason: 'tutorial' };
  if (!analyse(round.cards, data, mission).ok) return { ok: false, reason: 'invalid' };
  if (round.sandboxes.length >= MAX_SANDBOX) return { ok: false, reason: 'limit' };
  return { ok: true };
}

export function sandbox(round, mission, data) {
  const chk = canSandbox(round, mission, data);
  if (!chk.ok) throw new Error(`cannot run sandbox: ${chk.reason}`);
  const result = sandboxRun({ cards: round.cards, mission, data, seed: round.seed, k: round.sandboxes.length, spentMicro: round.sandboxMicro });
  return {
    ...round, sandboxError: null, sandboxes: [...round.sandboxes, result],
    sandboxMicro: round.sandboxMicro + result.costMicro, sandboxHalfDays: round.sandboxHalfDays + result.halfDays,
  };
}

export function deploy(round, mission, data, instructor = false, level = 'easy') {
  if (round.tutorial?.step === 'demo') {
    const cards = mission.tutorial.suggestedCards;
    const trace = simulate({ cards, mission, data, seed: round.seed, caseCount: mission.tutorial.demoCases });
    const score = scoreRun({ trace, analysis: analyse(cards, data, mission), mission, approach: 'agent', reasons: [] });
    const run = { kind: 'demo', trace, score, cards };
    return { ...round, tutorial: { step: 'ran' }, demo: run, lastRun: run };
  }
  const chk = canDeploy(round, mission, data, instructor);
  if (!chk.ok) throw new Error(`cannot deploy: ${chk.reason}`);
  const analysis = analyse(round.cards, data, mission, round.sandboxHalfDays);
  const trace = simulate({ cards: round.cards, mission, data, seed: round.seed, caseCount: DEFAULT_CASES, spentMicro: round.sandboxMicro });
  const score = scoreRun({ trace, analysis, mission, approach: round.approach, reasons: round.reasons, level });
  const run = {
    kind: 'main', level, trace, score, cards: [...round.cards], approach: round.approach, reasons: [...round.reasons],
    spentMicro: round.sandboxMicro, extraHalfDays: round.sandboxHalfDays,
  };
  return { ...round, runs: [...round.runs, run], deploys: round.deploys + 1, lastRun: run };
}

// Rerun a finished run on the same seed with one event forced onto one case (instructor control).
// The result is for display only; it is never added to the round.
export function rerunInjected(round, run, mission, data, inject) {
  const analysis = analyse(run.cards, data, mission, run.extraHalfDays ?? 0);
  const trace = simulate({ cards: run.cards, mission, data, seed: round.seed, caseCount: DEFAULT_CASES, spentMicro: run.spentMicro ?? 0, inject });
  const score = scoreRun({ trace, analysis, mission, approach: run.approach, reasons: run.reasons, level: run.level ?? 'easy' });
  return { ...run, trace, score, injected: inject };
}
