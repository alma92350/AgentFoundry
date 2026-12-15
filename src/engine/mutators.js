// Session mutators and session codes. Pure; a mutator changes a mission, never the engine rules.
import { fnv1a } from './hash.js';
import { addDays } from './calendar.js';

export const MUTATORS = ['budget_cut', 'early_retire', 'data_raise', 'extra_attack'];
const BIT = Object.fromEntries(MUTATORS.map((m, i) => [m, 1 << i]));

// budget_cut: 30% less budget. early_retire: the earliest-retiring model leaves in the middle of the run.
// data_raise: the data class goes up one level, so leaks and breaches hurt more (the leak cap is unchanged,
//   but the approval queue is busier: more cases need a human look). extra_attack: red gets one more card (red-vs-blue).
export function applyMutators(mission, mutators = [], data = null) {
  const on = new Set(mutators);
  if (!on.size) return mission;
  const m = { ...mission };
  if (on.has('budget_cut')) m.budgetCredits = Math.max(1, Math.floor((mission.budgetCredits * 70) / 100));
  if (on.has('early_retire') && data) {
    const dates = data.prices.models.map((x) => x.retiresOn).filter(Boolean).sort();
    if (dates.length) { m.runDays = mission.runDays ?? 10; m.startDate = addDays(dates[0], -Math.floor(m.runDays / 2)); }
  }
  if (on.has('data_raise')) {
    m.dataClass = 'restricted';
    m.approvalRateBp = Math.min(10000, Math.floor((mission.approvalRateBp * 3) / 2));
  }
  return m;
}

export const extraAttackCards = (mutators = []) => (mutators.includes('extra_attack') ? 1 : 0);

const check = (body) => fnv1a(`af-session|${body}`).slice(0, 4);

// AF1.<seed>.<mutator bits in hex>.<check>   (seed: lowercase letters, digits, - and _)
export function encodeSession({ seed, mutators = [] }) {
  const bits = mutators.reduce((n, m) => n | (BIT[m] ?? 0), 0);
  const body = `${seed}.${bits.toString(16)}`;
  return `AF1.${body}.${check(body)}`;
}

export function decodeSession(code) {
  const m = /^AF1\.([a-z0-9_-]{1,24})\.([0-9a-f])\.([0-9a-f]{4})$/.exec(String(code ?? '').trim().toLowerCase().replace(/^af1/, 'AF1'));
  if (!m) return { ok: false, reason: 'format' };
  const [, seed, hex, sum] = m;
  if (check(`${seed}.${hex}`) !== sum) return { ok: false, reason: 'checksum' };
  const bits = parseInt(hex, 16);
  return { ok: true, seed, mutators: MUTATORS.filter((x) => bits & BIT[x]) };
}
