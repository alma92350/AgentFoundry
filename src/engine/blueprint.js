// Typed wiring rules and the live "read / change / send" analysis. Pure.
import { CONTEXT_LEAD_PCT, CONTEXT_DB_PCT, TEAM_TAGS } from './constants.js';
export const FAMILY_ORDER = ['core', 'model', 'context', 'memory', 'tools', 'multiagent', 'identity', 'controls', 'operations'];

// Cards added plus cards taken out, compared with a starting build.
export function changeCount(start, now) {
  const a = new Set(start); const b = new Set(now);
  return [...b].filter((x) => !a.has(x)).length + [...a].filter((x) => !b.has(x)).length;
}

// extraHalfDays: build days already spent on sandbox tests.
export function analyse(cardIds, data, mission = null, extraHalfDays = 0) {
  const errors = [];
  const warnings = [];
  const ids = [...new Set(cardIds)].sort();
  const cards = [];
  for (const id of ids) {
    const c = data.cardsById[id];
    if (!c) errors.push({ code: 'unknown_card', id });
    else cards.push(c);
  }
  if (mission && !mission.openCatalog) for (const c of cards) if (!mission.cards.includes(c.id)) errors.push({ code: 'not_offered', id: c.id });

  const cores = cards.filter((c) => c.family === 'core');
  const models = cards.filter((c) => c.family === 'model');
  const identities = cards.filter((c) => c.family === 'identity');
  const core = cores[0]?.core ?? null;
  if (cores.length === 0) errors.push({ code: 'no_core' });
  if (cores.length > 1) errors.push({ code: 'many_core' });
  if (core === 'script' && models.length) errors.push({ code: 'script_model' });
  if (core === 'agent' && !models.length) errors.push({ code: 'agent_no_model' });
  if (models.length > 1) errors.push({ code: 'many_model' });
  if (identities.length > 1) errors.push({ code: 'many_identity' });

  const seenPairs = new Set();
  for (const c of cards) for (const x of c.conflicts ?? []) {
    if (!ids.includes(x)) continue;
    const key = [c.id, x].sort().join('+');
    if (!seenPairs.has(key)) { seenPairs.add(key); errors.push({ code: 'conflict', a: c.id, b: x }); }
  }
  if (mission?.cardLimit && cards.length > mission.cardLimit) errors.push({ code: 'card_limit', limit: mission.cardLimit });
  // A repair mission starts from a live build and allows only so many changes: each card added or taken out counts as one.
  const changes = mission?.startBuild ? changeCount(mission.startBuild, ids) : 0;
  if (mission?.startBuild && mission.changeLimit !== undefined && changes > mission.changeLimit) errors.push({ code: 'change_limit', limit: mission.changeLimit, credits: changes });

  const tags = new Set();
  const capSet = new Set();
  let priv = false, untrusted = false, outbound = false;
  for (const c of cards) {
    for (const t of c.tags ?? []) tags.add(t);
    for (const k of ['reads', 'changes', 'sends']) for (const v of c.caps?.[k] ?? []) capSet.add(`${k}:${v}`);
    if (c.caps?.private) priv = true;
    if (c.caps?.untrusted) untrusted = true;
    if ((c.caps?.sends ?? []).length) outbound = true;
  }
  const caps = { reads: [], changes: [], sends: [] };
  for (const s of [...capSet].sort()) { const [k, v] = s.split(':'); caps[k].push(v); }
  // A confidential lane puts the private data in its own agent, away from the one that reads outside text: they no longer meet.
  const mixed = priv && !tags.has('lane');
  const flags = { private: priv, untrusted, outbound, mixed, trifecta: mixed && untrusted && outbound };

  const built = mission?.startBuild ? cards.filter((c) => !mission.startBuild.includes(c.id)) : cards; // a repair pays only for what it adds: the live build exists
  const buildHalfDays = built.reduce((n, c) => n + c.buildHalfDays, 0) + extraHalfDays;
  const buildCredits = built.reduce((n, c) => n + c.buildCredits, 0);
  if (mission && buildCredits > mission.budgetCredits) warnings.push({ code: 'over_budget', credits: buildCredits, budget: mission.budgetCredits });

  const missing = [];
  for (const need of mission?.needs ?? []) {
    const ok = need.startsWith('tag:') ? tags.has(need.slice(4)) : capSet.has(need);
    if (!ok) missing.push(need);
  }
  for (const need of missing) warnings.push({ code: 'missing_need', need });
  if (tags.has('approval') && !caps.changes.length && !caps.sends.length) warnings.push({ code: 'nothing_to_approve' });
  if (flags.trifecta) warnings.push({ code: 'trifecta' });
  if (mission && buildHalfDays > mission.deadlineDays * 2) warnings.push({ code: 'over_deadline' });

  const helper = cards.find((c) => c.helperModel) ?? null;
  if (helper && !tags.has('fanout')) warnings.push({ code: 'helper_without_team' });

  // How full the lead agent's context window gets: a single agent carries everything it reads, a lead with explorers only their summaries.
  const width = tags.has('fanout') ? cards.find((c) => c.explore)?.explore?.width ?? 1 : 1;
  const loadBp = core === 'agent' && mission?.contextBp ? (tags.has('local_db') ? Math.floor((mission.contextBp * CONTEXT_DB_PCT) / 100) : mission.contextBp) : 0;
  const contextBp = width > 1 ? Math.floor((loadBp * CONTEXT_LEAD_PCT) / 100) : loadBp;

  const effCore = core === 'workflow' && !models.length ? 'script' : core;
  // The shape the build turns out to be: a lead agent with more agents is a team, a workflow whose steps call agents is a hybrid.
  const multi = TEAM_TAGS.some((tg) => tags.has(tg));
  const shape = core === 'agent' && multi ? 'team' : core === 'workflow' && multi ? 'hybrid' : core;
  if (shape === 'hybrid' && !models.length) errors.push({ code: 'steps_no_model' }); // agent steps need a model (without one they never erred)
  return {
    ok: errors.length === 0, errors, warnings, cards, core, effCore, shape, model: models[0] ?? null, helper,
    tags, caps, capSet, flags, buildHalfDays, buildCredits, missing, contextBp, changes,
  };
}

export function cardWithTag(analysis, tag) {
  return analysis.cards.find((c) => (c.tags ?? []).includes(tag)) ?? null;
}

// What the workshop shows about the lead's context window: how full it gets, and whether a mission fault overflows at that load.
export function contextGauge(a, mission, data) {
  if (!mission?.contextBp || a.core !== 'agent') return null;
  const events = [...(mission.ambient ?? []), ...(mission.deck ?? []).map((d) => d.event)].map((id) => data.eventsById[id]).filter(Boolean);
  const overflowAt = Math.min(Infinity, ...events.filter((e) => e.minContextBp).map((e) => e.minContextBp));
  const pressure = events.some((e) => e.pressure);
  return { loadBp: a.contextBp, overflow: a.contextBp >= overflowAt, overflowAt: Number.isFinite(overflowAt) ? overflowAt : null, pressure, notes: a.tags.has('shared_notes') };
}
