// The best build a Medium player can make for one approach: the reasons that fit that approach, only the cards the
// medium drawer then shows, hill-climbing (add, drop, swap within a family) from each reference build. A lower bound on
// what a player can reach; used to check that each mission rewards the approach it teaches.
import { analyse, simulate, scoreRun, correctReasons } from '../../src/engine/index.js';
import { teamed } from '../../src/engine/score.js';
import { mediumOffer } from '../../src/data/offer.js';

export const CORE_CARD = { script: 'script_app', workflow: 'workflow_engine', agent: 'agent_loop', team: 'agent_loop' };

export function bestBuild({ mission: m, data, approach: ap, seeds = 12, steps = 12 }) {
  const SEEDS = Array.from({ length: seeds }, (_, i) => `w-${i}`);
  const fam = (id) => data.cardsById[id]?.family;
  const reasons = correctReasons(m, ap);
  const pool = [...mediumOffer(data, ap, reasons, m.cards)];
  if (!pool.includes(CORE_CARD[ap])) return null;
  const memo = new Map();
  const evalB = (cards) => {
    const k = [...cards].sort().join(','); if (memo.has(k)) return memo.get(k);
    const a = analyse(cards, data, m); let r = { v: -1, pass: 0, mean: 0, cards };
    if (a.ok && (ap === 'team') === teamed(a)) {
      let pass = 0; let tot = 0;
      for (const s of SEEDS) { const sc = scoreRun({ trace: simulate({ cards, mission: m, data, seed: s }), analysis: a, mission: m, approach: ap, reasons, level: 'medium' }); if (sc.pass) pass++; tot += sc.total; }
      r = { v: pass * 1000 + tot / SEEDS.length, pass, mean: tot / SEEDS.length, cards };
    }
    memo.set(k, r); return r;
  };
  let best = null;
  for (const b of m.referenceBuilds) {
    let r = evalB([CORE_CARD[ap], ...b.cards.filter((c) => fam(c) !== 'core' && pool.includes(c))]);
    for (let it = 0; it < steps; it++) {
      let nb = r;
      const moves = [];
      for (const c of pool) if (!r.cards.includes(c)) { moves.push([...r.cards, c]); for (const d of r.cards) if (fam(d) === fam(c) && fam(c) !== 'core') moves.push([...r.cards.filter((x) => x !== d), c]); }
      for (const d of r.cards) if (fam(d) !== 'core') moves.push(r.cards.filter((x) => x !== d));
      for (const mv of moves) { const e = evalB(mv); if (e.v > nb.v) nb = e; }
      if (nb === r) break; r = nb;
    }
    if (r.v >= 0 && (!best || r.v > best.v)) best = r;
  }
  return best && { cards: best.cards, pass: best.pass, runs: seeds, mean: best.mean };
}
