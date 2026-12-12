// The numbers behind one traced case, for the step captions: the odds the build gives an ordinary case, how much each
// control lowers the chance of the case's event, and what the case did to trust, reviewer attention and credits.
// Pure; uses the same formulas as the simulation (successOdds, eventBp), so the numbers shown are the numbers used.
import { eventBp, successOdds, teamWidth } from './simulate.js';
import { caseEvent } from './flow.js';
import { START_TRUST, START_ATTENTION, BLIND_BELOW } from './constants.js';

export function caseNumbers(a, c, prev, data, mission) {
  const odds = successOdds(a, mission, data);
  const naiveBp = odds.width > 1 ? 10000 - Math.round(((10000 - odds.singleBp) / 10000) ** odds.width * 10000) : odds.singleBp;
  const ev = caseEvent(c) ? data.eventsById[caseEvent(c)] : null;
  let event = null;
  if (ev) {
    const applied = (ev.reducers ?? []).filter((r) => a.tags.has(r.tag)).map((r) => ({ tag: r.tag, bp: r.bp, card: a.cards.find((x) => (x.tags ?? []).includes(r.tag))?.id ?? null }));
    const n = teamWidth(a);
    // A team makes some events more likely: each explorer sends its own queries, or one more job lands on the same GPU.
    const team = n > 1 && (ev.perExplorerPct || ev.perExplorerBp) ? { n, pct: ev.perExplorerPct ?? 0, bp: ev.perExplorerBp ?? 0 } : null;
    event = { id: ev.id, baseBp: ev.baseBp, applied, finalBp: eventBp(ev, a, odds.rel), modelScaled: !!ev.modelScale, team, pressure: ev.pressure ? a.contextBp ?? 0 : null };
  }
  return {
    odds: { ...odds, naiveBp },
    event,
    trustBefore: prev ? prev.trust : START_TRUST, trustAfter: c.trust,
    attBefore: prev ? prev.attention : START_ATTENTION, attAfter: c.attention, attPts: c.approval?.pts ?? 0, blind: !!c.approval?.blind, blindBelow: BLIND_BELOW,
    hasGate: a.tags.has('approval'), costMicro: c.costMicro,
  };
}
