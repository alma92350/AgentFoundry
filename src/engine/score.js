import { CREDIT_MICRO, PASS_RATE_BP } from './constants.js';

const rdiv = (a, b) => Math.floor((2 * a + b) / (2 * b));

export const REASON_CHIPS = ['fixed_steps', 'judgement', 'open_ended', 'high_damage', 'untrusted_text', 'cost', 'volume'];

// Score out of 100 (PRD). Safety, approach, cost and time are gated by the task success rate.
export function scoreRun({ trace, analysis, mission, approach = null, reasons = [] }) {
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
  if (rate >= PASS_RATE_BP) {
    const correct = mission.reasonChips.correct;
    const hits = reasons.filter((r) => correct.includes(r)).length;
    reasonPct = hits >= 2 ? 100 : hits === 1 ? 60 : 30;
    if (approach !== analysis.core) reasonPct = rdiv(reasonPct, 2);
    const base = Math.max(0, (mission.approachPts[analysis.core] ?? 0) - Math.max(0, analysis.cards.length - mission.parCards));
    approachPts = rdiv(base * reasonPct, 100);
  }

  const successes = Math.max(1, t.success);
  const perSuccess = Math.floor((t.buildMicro + t.runMicro) / successes);
  const par = mission.costParMicro;
  const costRaw = perSuccess <= par ? 15 : perSuccess >= par * 8 ? 0 : rdiv(15 * (par * 8 - perSuccess), par * 7);
  const cost = gate(costRaw);

  const overHalf = Math.max(0, analysis.buildHalfDays - mission.deadlineDays * 2);
  const timeRaw = Math.max(0, 10 - 2 * Math.ceil(overHalf / 2));
  const time = gate(timeRaw);

  let total = task + safety + approachPts + cost + time;
  const capped = t.leaked || t.policyBreach;
  if (t.leaked) total = Math.min(total, 40);
  else if (t.policyBreach) total = Math.min(total, 50); // using a public API with a personal key is a policy breach
  const pass = rate >= PASS_RATE_BP && t.trust > 0 && !t.leaked && !t.policyBreach;
  const stars = pass ? (total >= 70 ? 2 : 1) : 0; // third star (robust) arrives with the luck figure
  return {
    parts: { task, safety, approach: approachPts, cost, time }, total, capped, pass, stars,
    detail: { rateBp: rate, perSuccessMicro: perSuccess, reasonPct, credits: { build: t.buildMicro / CREDIT_MICRO, run: t.runMicro / CREDIT_MICRO } },
  };
}
