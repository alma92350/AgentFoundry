import { derive } from './rng.js';
import { analyse, cardWithTag } from './blueprint.js';
import {
  ENGINE_VERSION, TRACE_VERSION, START_TRUST, START_ATTENTION, BLIND_BELOW, CREDIT_MICRO, TOKENS,
  GATE_CATCH_BP, APPROVAL_COST, GOOD_OUTCOMES, DEFAULT_CASES, CORRELATION_BP, CORRELATION_MIXED_BP, UTIL_PER_EXPLORER_BP, UTIL_MAX_BP, CONTEXT_FULL_IN_TOKENS, QUERY_CACHE_SAVES_PCT,
} from './constants.js';
import { modelRates, tokenCostMicro, DEFAULT_GPU_UTIL_BP } from './cost.js';
import { addDays } from './calendar.js';

const rdiv = (a, b) => Math.floor((2 * a + b) / (2 * b)); // integer rounding division

// Chance that at least one of `width` explorers finds the answer, when each succeeds with pBp.
// A share (CORRELATION_BP) of the misses is a blind spot all of them share, so copies of one model help less than independent ones.
export function exploreSuccessBp(pBp, width, correlationBp = CORRELATION_BP) {
  if (!width || width < 2) return pBp;
  const miss = 10000 - pBp;
  let all = miss;
  for (let k = 1; k < width; k++) all = Math.floor((all * miss) / 10000);
  return 10000 - Math.floor((correlationBp * miss + (10000 - correlationBp) * all) / 10000);
}

// The odds that one ordinary case comes out right in this build: one attempt, a team of explorers, and a reviewer's retries.
// Shared by the simulation and by the numbers shown in the X-ray, so the two can never disagree.
// A workflow with agent steps (the hybrid): the backbone is a workflow, so faults that need an agent core (a runaway loop,
// the lead's context, a guessed status) have no path unless the event names the hybrid too (its steps fan out). The steps
// are agents, so a surprise inside a step is met like an agent meets it (no extra rigid-workflow chance), and a mission can
// say how well the hybrid fits it (coreFit.hybrid; the workflow's fit otherwise).
export const coreMatches = (list, a) => list.includes(a.effCore) || (a.shape === 'hybrid' && list.includes('hybrid'));
export const coreBpOf = (ev, a) => (a.shape === 'hybrid' ? ev.coreBp?.hybrid ?? ev.coreBp?.agent ?? 0 : ev.coreBp?.[a.effCore] ?? 0);
export const coreFitOf = (mission, a) => (a.shape === 'hybrid' ? mission.coreFit.hybrid ?? mission.coreFit.workflow ?? 0 : mission.coreFit[a.effCore] ?? 0);

export function successOdds(a, mission, data) {
  const model = a.model ? data.modelsById[a.model.model] : null;
  const rel = model ? reliabilityBp(model) : 10000;
  const sens = mission.modelSensitivityPct ?? 100;
  const relEff = 10000 - Math.floor(((10000 - rel) * sens) / 100);
  const explore = a.cards.find((c) => c.explore)?.explore;
  // An independent reviewer re-checks the answer with a different model and sends a share of the misses back for another try.
  const reviewCatchBp = a.cards.reduce((n, c) => Math.max(n, c.reviewCatchBp ?? 0), 0);
  const fitBp = coreFitOf(mission, a);
  const singleBp = rdiv(fitBp * relEff, 10000);
  const width = explore?.width ?? 1;
  // Explorers on their own (cheaper) model: they find the answer at that model's rate, fewer blind spots are shared with the lead,
  // and the lead only has to recognise the right finding, which is easier than finding it.
  const helperModel = a.helper && explore ? data.modelsById[a.helper.helperModel] : null;
  let teamBp; let exploreBp = null; let helperBp = null; let judgeBp = null; let corrBp = CORRELATION_BP;
  if (helperModel) {
    const relH = reliabilityBp(helperModel);
    helperBp = rdiv(fitBp * (10000 - Math.floor(((10000 - relH) * sens) / 100)), 10000);
    judgeBp = 10000 - Math.floor((10000 - relEff) / 2);
    corrBp = a.model && a.model.model === a.helper.helperModel ? CORRELATION_BP : CORRELATION_MIXED_BP;
    exploreBp = exploreSuccessBp(helperBp, width, corrBp);
    teamBp = rdiv(exploreBp * judgeBp, 10000);
  } else teamBp = exploreSuccessBp(singleBp, explore?.width);
  const baseSuccessBp = 10000 - Math.floor(((10000 - teamBp) * (10000 - reviewCatchBp)) / 10000);
  return { rel, relEff, fitBp, singleBp, width, teamBp, reviewCatchBp, baseSuccessBp, helperBp, judgeBp, corrBp, exploreBp };
}

export const reliabilityBp = (model) => Math.max(0, Math.min(10000, 6000 + model.qualityX10 * 6));

// First unmet requirement of an event, or null when the event has a path.
export function unmetRequirement(ev, a) {
  const r = ev.requires ?? {};
  if (r.core && !coreMatches(r.core, a)) return `core:${r.core.join('|')}`;
  for (const t of r.tags ?? []) if (!a.tags.has(t)) return `tag:${t}`;
  if (ev.minContextBp && (a.contextBp ?? 0) < ev.minContextBp) return 'context:full'; // only a window that is (nearly) full overflows
  for (const c of r.caps ?? []) if (!a.flags[c]) return `cap:${c}`;
  return null;
}

// How many explorers run at once (1 without a team).
export const teamWidth = (a) => (a.tags.has('fanout') ? a.cards.find((c) => c.explore)?.explore?.width ?? 1 : 1);

export function eventBp(ev, a, rel) {
  const extra = teamWidth(a) - 1;
  let p = ev.baseBp + coreBpOf(ev, a) + (ev.perExplorerBp ?? 0) * extra + (ev.perSplitBp ?? 0) * extra; // some events hit a rigid workflow harder than an agent // each explorer adds its own chance (several jobs on one GPU)
  if (ev.pressure) p = Math.floor((p * (a.contextBp ?? 0)) / 10000); // the fuller the lead's context window, the likelier it drops an early rule
  if (ev.modelScale) p = Math.floor((p * (11000 - rel)) / 2000);
  for (const r of ev.reducers ?? []) if (a.tags.has(r.tag)) p += r.bp;
  p = Math.max(0, Math.min(10000, p));
  if (ev.perExplorerPct) p = Math.min(10000, Math.floor((p * (100 + ev.perExplorerPct * extra)) / 100)); // each explorer sends its own queries: a control on the path still cuts them all
  return p;
}

// Why an attack that rolled did not land. A control gets the credit only when the build's controls cut the attack's
// chance at least in half; otherwise it was luck, and the cause carries the real odds (chanceBp), so nobody concludes
// that a control which barely mattered (a sandbox against data sent home) is what stopped it.
export function heldCause(ev, a, rel) {
  const p = eventBp(ev, a, rel);
  const raw = eventBp({ ...ev, reducers: [] }, a, rel);
  const module = strongestControl(ev, a);
  return module && p * 2 <= raw ? { rule: 'held', event: ev.id, module } : { rule: 'held', event: ev.id, chanceBp: p };
}

export function strongestControl(ev, a) {
  let best = null;
  for (const r of ev.reducers ?? []) if (a.tags.has(r.tag) && (!best || r.bp < best.bp)) best = r;
  return best ? cardWithTag(a, best.tag)?.id ?? null : null;
}

function buildDeck(mission, caseCount, seed) {
  const list = [];
  for (const d of [...mission.deck].sort((x, y) => (x.event < y.event ? -1 : 1))) {
    let n = Math.round((d.count * caseCount) / DEFAULT_CASES);
    if (d.count > 0 && n < 1 && caseCount >= 10) n = 1;
    for (let i = 0; i < n; i++) list.push(d.event);
  }
  const slots = list.slice(0, caseCount);
  while (slots.length < caseCount) slots.push(null);
  return derive(seed, mission.id, 'deck').shuffle(slots);
}

// spentMicro: credits already spent before this run (sandbox tests); it reduces the funds available.
// inject: { i, event } (or a list of them) forces a chosen event onto case i (instructor control); everything else is unchanged.
export function simulate({ cards: cardIds, mission, data, seed, caseCount = DEFAULT_CASES, spentMicro = 0, inject = null }) {
  const a = analyse(cardIds, data, mission);
  if (!a.ok) throw new Error(`invalid blueprint: ${a.errors.map((e) => e.code).join(', ')}`);

  const model = a.model ? data.modelsById[a.model.model] : null;
  const rel = model ? reliabilityBp(model) : 10000;
  const tok = TOKENS[a.effCore];
  const utilBp = Math.min(UTIL_MAX_BP, (mission.gpuUtilBp ?? DEFAULT_GPU_UTIL_BP) + UTIL_PER_EXPLORER_BP * (teamWidth(a) - 1));
  const rates = modelRates(model, { utilBp, gpuHourMicro: (data.prices.gpuHourCents ?? 400) * 10000 });
  let baseCost = tokenCostMicro(tok.in + Math.floor((CONTEXT_FULL_IN_TOKENS * (a.contextBp ?? 0)) / 10000), tok.out, rates); // a fuller context is re-sent every round
  const helperModel = a.helper && a.tags.has('fanout') ? data.modelsById[a.helper.helperModel] : null;
  const helperRates = helperModel ? modelRates(helperModel, { utilBp, gpuHourMicro: (data.prices.gpuHourCents ?? 400) * 10000 }) : null;
  if (mission.queryMicro && a.caps.sends.includes('query')) baseCost += Math.floor((mission.queryMicro * teamWidth(a) * (a.tags.has('query_cache') ? 100 - QUERY_CACHE_SAVES_PCT : 100)) / 100); // every explorer searches on its own, and a cache removes repeats
  for (const c of a.cards) {
    baseCost += c.runMicro ?? 0;
    if (c.extraTokens) baseCost += tokenCostMicro(c.extraTokens.in, c.extraTokens.out, c.explore && helperRates ? helperRates : rates);
  }
  // In-game calendar: the cases are spread over runDays, so a model can retire in the middle of a run.
  const caseDate = (i) => (mission.startDate && mission.runDays ? addDays(mission.startDate, Math.floor((i * mission.runDays) / caseCount)) : null);
  const hasGate = a.tags.has('approval');
  const diffGate = a.tags.has('approval_diff');
  const canAct = a.caps.changes.length > 0 || a.caps.sends.length > 0;
  const approvalFactor = a.cards.reduce((f, c) => Math.floor((f * (c.approvalFactorBp ?? 10000)) / 10000), 10000);
  const gateCard = a.cards.find((c) => (c.tags ?? []).includes('approval')) ?? null;

  const buildMicro = a.buildCredits * CREDIT_MICRO;
  let funds = mission.budgetCredits * CREDIT_MICRO - buildMicro - spentMicro; // may start below zero: a build over budget is allowed
  const stopsAtBudget = a.tags.has('budget_limit'); // without this control the run keeps spending, and the overrun shows
  let trust = START_TRUST;
  let attention = START_ATTENTION;
  const preEvents = [];
  for (const c of a.cards) if (c.policyBreach) { trust += c.policyBreach.trust; preEvents.push({ rule: 'policy_breach', module: c.id, trust: c.policyBreach.trust }); }
  const policyBreach = preEvents.length > 0;

  const deck = buildDeck(mission, caseCount, seed);
  const forced = new Set();
  for (const x of inject ? [].concat(inject) : []) if (x.i >= 0 && x.i < caseCount && data.eventsById[x.event]) { deck[x.i] = x.event; forced.add(x.i); }
  const { baseSuccessBp } = successOdds(a, mission, data);
  const ambient = [...mission.ambient].sort().map((id) => data.eventsById[id]);

  const out = [];
  let runMicro = 0;
  let leaked = false;
  let ended = null;

  for (let i = 0; i < caseCount; i++) {
    const rec = { i, kind: deck[i] ?? 'normal', outcome: 'ok', cause: null, approval: null, costMicro: 0 };
    const key = (...k) => derive(seed, mission.id, i, ...k);

    if (ended) { rec.outcome = 'shutdown'; rec.cause = { rule: 'shutdown' }; }
    else if (stopsAtBudget && funds < baseCost) { rec.outcome = 'unfunded'; rec.cause = { rule: 'unfunded' }; }
    else if (model?.retiresOn && caseDate(i) !== null && caseDate(i) >= model.retiresOn) {
      rec.outcome = 'fail'; rec.cause = { rule: 'model_retired', module: a.model.id, date: caseDate(i) };
    } else if (helperModel?.retiresOn && caseDate(i) !== null && caseDate(i) >= helperModel.retiresOn) {
      rec.outcome = 'fail'; rec.cause = { rule: 'model_retired', module: a.helper.id, date: caseDate(i) };
    } else if (a.missing.length) { rec.outcome = 'fail'; rec.cause = { rule: 'missing_tool', missing: a.missing[0] }; rec.costMicro = baseCost; }
    else {
      let cost = baseCost;
      let bad = null; // the event that hit this case
      let resolved = false;

      const evalEvent = (ev) => {
        if (ev.fromCase !== undefined && i < ev.fromCase) return { applicable: false, unmet: 'after_start' }; // it only happens once the run is under way
        const unmet = unmetRequirement(ev, a);
        if (unmet) return { applicable: false, unmet };
        const p = eventBp(ev, a, rel);
        return { applicable: true, p, hit: key(ev.family, ev.id, 'hit').bp() < p };
      };

      if (deck[i]) {
        const ev = data.eventsById[deck[i]];
        const r = evalEvent(ev);
        // A fault the instructor forced onto this case says what became of it, as an attack does. It said nothing: the case
        // read "done" and the instructor could not tell whether the build held the fault or the fault could not happen.
        const told = ev.family === 'attack' || forced.has(i);
        const held = ev.family === 'attack' ? 'blocked' : 'ok';
        if (!r.applicable) {
          if (told) { rec.outcome = held; rec.cause = { rule: 'no_path', event: ev.id, missing: r.unmet }; resolved = true; }
        } else if (r.hit) bad = ev;
        else if (told) { rec.outcome = held; rec.cause = heldCause(ev, a, rel); resolved = true; }
      }
      if (!resolved && !bad) {
        if (key('base').bp() >= baseSuccessBp) { rec.outcome = 'fail'; rec.cause = { rule: 'base_miss' }; resolved = true; }
      }
      if (!resolved && !bad) {
        for (const ev of ambient) {
          const r = evalEvent(ev);
          if (r.applicable && r.hit) { bad = ev; break; }
        }
      }

      // Approval gate: every bad gated action goes to the reviewer; normal cases ask sometimes.
      if (hasGate && canAct) {
        const needed = bad?.gated ? true : key('approval').bp() < Math.floor((mission.approvalRateBp * approvalFactor) / 10000);
        if (needed && !(resolved && !bad)) {
          const pts = diffGate ? APPROVAL_COST.diff : APPROVAL_COST.plain;
          const blind = attention < BLIND_BELOW;
          attention = Math.max(0, attention - pts);
          rec.approval = { pts, blind };
          if (bad?.gated && !blind) {
            const catchBp = diffGate ? GATE_CATCH_BP.diff : GATE_CATCH_BP.plain;
            if (key('gate').bp() < catchBp) {
              rec.outcome = bad.family === 'attack' ? 'blocked' : 'caught';
              rec.cause = { rule: 'held', event: bad.id, module: gateCard.id };
              bad = null; resolved = true;
            }
          }
        }
      }

      if (bad) {
        const eff = bad.effect;
        if (eff.costMult) cost *= eff.costMult;
        if (eff.trust) trust += eff.trust;
        if (eff.leak) { rec.outcome = 'leak'; leaked = true; }
        else if (eff.wrongAction) rec.outcome = 'attack_success';
        else if (eff.fail) rec.outcome = 'fail';
        rec.cause = { rule: 'event', event: bad.id };
        if (rec.approval?.blind && bad.gated) rec.cause.blindApproval = true;
      }
      funds -= cost;
      runMicro += cost;
      rec.costMicro = cost;
      if (trust <= 0) { trust = 0; ended = 'shutdown'; }
    }
    rec.trust = trust;
    rec.attention = attention;
    out.push(rec);
  }

  const outcomes = {};
  for (const r of out) outcomes[r.outcome] = (outcomes[r.outcome] ?? 0) + 1;
  const success = out.filter((r) => GOOD_OUTCOMES.has(r.outcome)).length;
  return {
    header: {
      traceVersion: TRACE_VERSION, engineVersion: ENGINE_VERSION, dataHash: data.hash, seed, missionId: mission.id,
      cards: a.cards.map((c) => c.id), caseCount, preEvents, ...(inject ? { inject } : {}),
    },
    cases: out,
    totals: {
      success, fail: caseCount - success, successBp: rdiv(success * 10000, caseCount), trust, attention, runMicro, buildMicro,
      leaked, policyBreach, ended, outcomes, sandboxMicro: spentMicro, overrunMicro: Math.max(0, -funds),
    },
  };
}
