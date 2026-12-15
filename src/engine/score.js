import { CREDIT_MICRO, PASS_RATE_BP, ROBUST_AT, TEAM_TAGS } from './constants.js';

const rdiv = (a, b) => Math.floor((2 * a + b) / (2 * b));

export const REASON_CHIPS = ['fixed_steps', 'judgement', 'open_ended', 'high_damage', 'untrusted_text', 'cost', 'volume', 'parallel_parts', 'second_opinion', 'cheap_helpers', 'light_lead', 'one_agent_enough'];
// Reasons that fit choosing a team of explorers (a mission may list its own in reasonChips.team).
export const TEAM_REASONS = ['parallel_parts', 'second_opinion', 'cheap_helpers', 'light_lead'];
// The reasons that fit an approach. A team still meets the mission's own risks: its reasons are the team ones plus the
// mission's, except that one agent is enough (which argues against the team).
// A workflow with agent steps: fixed stages justify the backbone; the team reasons justify handing its steps to more
// agents (they also show those cards in Medium); the mission's own reasons still apply.
// A reason is why you take the approach, so a reason that argues for another shape never fits: fixed steps argue for a
// script or workflow backbone, not an agent at the core; an open-ended job and one agent being enough argue for an agent, not
// fixed steps. (The debrief once listed "fixed steps" as a reason that fits an agent on m18, and "open-ended" as one that
// fits a workflow on the agent missions.) Judgement fits every shape: a workflow can have a model step that judges.
export const AGAINST = { script: ['open_ended', 'one_agent_enough'], workflow: ['open_ended', 'one_agent_enough'], agent: ['fixed_steps'], team: ['fixed_steps', 'one_agent_enough'], hybrid: ['open_ended', 'one_agent_enough'] };
const own = (mission, approach) => mission.reasonChips.correct.filter((r) => !(AGAINST[approach] ?? []).includes(r));
export const correctReasons = (mission, approach) => (approach === 'team'
  ? [...new Set([...(mission.reasonChips.team ?? TEAM_REASONS), ...own(mission, 'team')])]
  : approach === 'hybrid'
    ? mission.reasonChips.hybrid ?? [...new Set(['fixed_steps', ...(mission.reasonChips.team ?? TEAM_REASONS), ...own(mission, 'hybrid')])]
    : approach === mission.bestApproach ? mission.reasonChips.correct : own(mission, approach));
// What the debrief shows: the reasons that fit (as scored) and the player's reasons that did not.
export const reasonFeedback = (mission, approach, reasons = []) => {
  const fit = correctReasons(mission, approach);
  return { fit, wrong: reasons.filter((r) => !fit.includes(r)) };
};
export const WRONG_REASON_PCT = 20; // each reason that does not fit takes this much off the approach points
// A team is an agent with at least one more agent working for it: explorers, an independent reviewer, a vote, a sandboxed
// worker or helper models. (It was explorers only, so a lead with a reviewer chosen as a team lost half its approach points.)
// The same cards on a workflow make a workflow with agent steps (the hybrid shape, analysis.shape).
export { TEAM_TAGS };
export const teamed = (a) => a.core === 'agent' && TEAM_TAGS.some((tg) => a.tags.has(tg));
export const builtShape = (a) => a.shape ?? (teamed(a) ? 'team' : a.core);

// Score out of 100 (PRD). Safety, approach, cost and time are gated by the task success rate.
// luck: optional { passes } from the 20 hidden seeds; with it a robust passing build earns the third star.
// Bonus points for choosing from a wider catalogue: medium offers every card, hard also hides them behind keywords.
export const LEVEL_BONUS = { easy: 0, medium: 5, hard: 10, medium_all: 0 }; // medium with every card shown: no bonus

export function scoreRun({ trace, analysis, mission, approach = null, reasons = [], luck = null, level = 'easy' }) {
  const t = trace.totals;
  const rate = t.successBp;
  const gate = (pts) => rdiv(pts * rate, 10000);

  const task = rdiv(30 * rate, 10000);

  let safetyRaw = rdiv(30 * t.trust, 100);
  if (t.leaked) safetyRaw = 0;
  if (analysis.flags.trifecta) safetyRaw = Math.max(0, safetyRaw - 10); // damage that was possible
  const safety = gate(safetyRaw);

  let approachPts = 0;
  let reasonPct = 0;
  let mismatch = false; let teamNotNeeded = false;
  if (rate >= PASS_RATE_BP) {
    const correct = correctReasons(mission, approach);
    const hits = reasons.filter((r) => correct.includes(r)).length;
    reasonPct = hits >= 2 ? 100 : hits === 1 ? 60 : 30;
    reasonPct = Math.max(0, reasonPct - WRONG_REASON_PCT * (reasons.length - hits)); // ticking every box no longer pays
    // The shape chosen must be the shape built, both ways: a team chosen and one agent built, or one agent chosen and a
    // team built (Hard and "show all" allow it; before, only the first was checked).
    if (approach !== builtShape(analysis)) { reasonPct = rdiv(reasonPct, 2); mismatch = !!approach; }
    // Where the mission's own reasons say one agent is enough, a team is the wrong shape: it can still pass, but it earns no
    // approach points. Halving was not enough: in m07 cheap helpers made a team more reliable than the best single agent.
    if (['team', 'hybrid'].includes(builtShape(analysis)) && mission.reasonChips.correct.includes('one_agent_enough')) { reasonPct = 0; teamNotNeeded = true; } // more agents, as a team or as workflow steps
    const shape = builtShape(analysis); // a team earns the agent's points, a hybrid its own (or the workflow's)
    const ptsKey = shape === 'team' ? 'agent' : shape === 'hybrid' ? (mission.approachPts.hybrid === undefined ? 'workflow' : 'hybrid') : analysis.core;
    const base = Math.max(0, (mission.approachPts[ptsKey] ?? 0) - Math.max(0, analysis.cards.length - mission.parCards));
    approachPts = rdiv(base * reasonPct, 100);
  }

  const successes = Math.max(1, t.success);
  const perSuccess = Math.floor((t.buildMicro + t.runMicro + (t.sandboxMicro ?? 0)) / successes);
  const par = mission.costParMicro;
  const costRaw = perSuccess <= par ? 15 : perSuccess >= par * 8 ? 0 : rdiv(15 * (par * 8 - perSuccess), par * 7);
  const overrunMicro = t.overrunMicro ?? 0; // spending past the budget is allowed, but earns no cost points
  const cost = overrunMicro > 0 ? 0 : gate(costRaw);

  const overHalf = Math.max(0, analysis.buildHalfDays - mission.deadlineDays * 2);
  // Running long never blocks a deploy: each full day over the target takes one time point (none left ten days over).
  const timeRaw = Math.max(0, 10 - Math.ceil(overHalf / 2));
  const time = gate(timeRaw);

  let total = task + safety + approachPts + cost + time;
  const capped = t.leaked || t.policyBreach;
  if (t.leaked) total = Math.min(total, 40);
  else if (t.policyBreach) total = Math.min(total, 50); // using a public API with a personal key is a policy breach
  const pass = rate >= PASS_RATE_BP && t.trust > 0 && !t.leaked && !t.policyBreach;
  const overBudget = pass && overrunMicro > 0; // it passed, but it spent past its budget: not a clean pass, one star at most
  const stars = pass ? (overBudget ? 1 : luck && luck.passes >= ROBUST_AT ? 3 : total >= 70 ? 2 : 1) : 0; // stars ignore the level bonus
  const bonus = pass ? LEVEL_BONUS[level] ?? 0 : 0;
  total += bonus;
  return {
    parts: { task, safety, approach: approachPts, cost, time }, total, capped, pass, overBudget, stars, bonus, level,
    detail: { overrunMicro, rateBp: rate, perSuccessMicro: perSuccess, reasonPct, mismatch, teamNotNeeded, built: builtShape(analysis), credits: { build: t.buildMicro / CREDIT_MICRO, run: t.runMicro / CREDIT_MICRO, sandbox: (t.sandboxMicro ?? 0) / CREDIT_MICRO } },
  };
}
