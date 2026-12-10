// One play-through of a mission: approach, blueprint, runs. Pure functions; the UI holds the value.
import { analyse, simulate, scoreRun, DEFAULT_CASES } from '../engine/index.js';

export const MAX_DEPLOYS = 2;

export function newRound(mission, seed) {
  return {
    missionId: mission.id, seed, approach: null, reasons: [], cards: [], runs: [], deploys: 0,
    tutorial: mission.tutorial ? { step: 'demo' } : null, demo: null, lastRun: null,
  };
}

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

export function deploy(round, mission, data, instructor = false) {
  if (round.tutorial?.step === 'demo') {
    const cards = mission.tutorial.suggestedCards;
    const trace = simulate({ cards, mission, data, seed: round.seed, caseCount: mission.tutorial.demoCases });
    const score = scoreRun({ trace, analysis: analyse(cards, data, mission), mission, approach: 'agent', reasons: [] });
    const run = { kind: 'demo', trace, score, cards };
    return { ...round, tutorial: { step: 'ran' }, demo: run, lastRun: run };
  }
  const chk = canDeploy(round, mission, data, instructor);
  if (!chk.ok) throw new Error(`cannot deploy: ${chk.reason}`);
  const analysis = analyse(round.cards, data, mission);
  const trace = simulate({ cards: round.cards, mission, data, seed: round.seed, caseCount: DEFAULT_CASES });
  const score = scoreRun({ trace, analysis, mission, approach: round.approach, reasons: round.reasons });
  const run = { kind: 'main', trace, score, cards: [...round.cards], approach: round.approach, reasons: [...round.reasons] };
  return { ...round, runs: [...round.runs, run], deploys: round.deploys + 1, lastRun: run };
}
