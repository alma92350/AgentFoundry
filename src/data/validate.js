// Shared validator (runs in Node for CI, and in the browser for the future mission editor).
// Implements the subset of JSON Schema 2020-12 that data/schemas/ uses:
// type, enum, required, properties, additionalProperties:false, items, minItems, minimum, maximum, pattern.
import { STATUSES, PAYLOADS, SAYS, ROLES, STAGE_IDS, FACTS, ENDS, IO_IDS } from '../engine/flow.js';
export function validateSchema(schema, value, path = '$') {
  const errs = [];
  const err = (m) => errs.push(`${path}: ${m}`);
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (schema.type) {
    const ok = schema.type === 'integer' ? Number.isInteger(value) : schema.type === 'number' ? typeof value === 'number' : schema.type === type;
    if (!ok) { err(`expected ${schema.type}, got ${type}`); return errs; }
  }
  if (schema.enum && !schema.enum.includes(value)) err(`must be one of ${JSON.stringify(schema.enum)}`);
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) err(`must be >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) err(`must be <= ${schema.maximum}`);
  }
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) err(`must match ${schema.pattern}`);
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) err(`needs at least ${schema.minItems} item(s)`);
    if (schema.items) value.forEach((v, i) => errs.push(...validateSchema(schema.items, v, `${path}[${i}]`)));
  }
  if (type === 'object') {
    for (const k of schema.required ?? []) if (!(k in value)) err(`missing "${k}"`);
    for (const [k, sub] of Object.entries(schema.properties ?? {})) if (k in value) errs.push(...validateSchema(sub, value[k], `${path}.${k}`));
    if (schema.additionalProperties === false) for (const k of Object.keys(value)) if (!(k in (schema.properties ?? {}))) err(`unknown property "${k}"`);
  }
  return errs;
}

export const GENERIC_EXPLANATIONS = ['missing_tool', 'base_miss', 'unfunded', 'shutdown', 'policy_breach', 'model_retired'];
export const EXPLANATION_FIELDS = ['what', 'why', 'stop', 'fix', 'real', 'discuss'];

// String families built at run time (t(`outcome.${x}`)): each member must exist.
export const DYNAMIC_KEYS = {
  family: ['core', 'model', 'context', 'memory', 'tools', 'multiagent', 'identity', 'controls', 'operations'],
  approach: ['script', 'workflow', 'agent', 'team', 'hybrid'],
  chip: ['fixed_steps', 'judgement', 'open_ended', 'high_damage', 'untrusted_text', 'cost', 'volume'],
  outcome: ['ok', 'caught', 'blocked', 'fail', 'attack_success', 'leak', 'unfunded', 'shutdown'],
  err: ['unknown_card', 'not_offered', 'no_core', 'many_core', 'script_model', 'agent_no_model', 'steps_no_model', 'many_model', 'many_identity', 'conflict', 'card_limit'],
  warn: ['missing_need', 'nothing_to_approve', 'over_deadline', 'over_budget', 'helper_without_team'],
  cause: ['event', 'held', 'held_luck', 'held_odds', 'no_path', 'missing_tool', 'base_miss', 'unfunded', 'shutdown', 'policy_breach', 'model_retired'],
  luck: ['computing', 'result', 'robust', 'mixed', 'fragile', 'lucky'],
  'sandbox.block': ['tutorial', 'invalid', 'limit'],
  'unmet.cap': ['private', 'untrusted', 'outbound', 'mixed'],
  'unmet.tag': ['output_filter', 'has_token', 'self_hosted', 'writes_remote', 'reads_portal', 'alerts_out', 'scanner', 'writes_repo', 'shared_account', 'host_shell', 'packages', 'token_in_context', 'fanout', 'delegated', 'consensus', 'runs_as', 'posts_public', 'token_in_repo', 'token_in_env', 'static_token', 'token_readable'],
  'deploy.block': ['no_approach', 'invalid', 'limit'],
  'run.station': ['0', '1', '2', '3'],
  nav: ['board', 'workshop', 'run', 'debrief', 'replay', 'prices', 'results', 'redteam', 'team', 'editor', 'live', 'learn', 'about', 'notfound'],
  mutator: ['budget_cut', 'early_retire', 'data_raise', 'extra_attack'],
  'settings.theme': ['auto', 'light', 'dark'],
  'session.err': ['format', 'checksum'],
  'live.err': ['token', 'origin', 'rate', 'cap', 'prompt', 'too_large', 'format', 'upstream', 'timeout', 'network'],
  'team.err': ['size', 'format', 'checksum', 'mission', 'card'],
  score: ['task', 'safety', 'approach', 'cost', 'time'],
  class: ['internal', 'restricted'],
  'workshop.level': ['title', 'easy', 'medium', 'hard', 'easy_help', 'medium_help', 'hard_help'],
  'flow.status': STATUSES,
  'flow.pk': PAYLOADS,
  'flow.say': SAYS,
  pipeline: ['title', 'intro', 'here', 'missing'],
  'flow.does': ROLES,
  'flow.role': [...ROLES.filter((r) => r !== 'ghost'), 'src_out', 'dst_out', 'ghost'],
  'flow.in': IO_IDS,
  'flow.out': IO_IDS,
  'flow.why': IO_IDS,
  'flow.stage': STAGE_IDS,
  'flow.fact': FACTS,
  'flow.end': ENDS,
  'flow.mem': ['title', 'task', 'obs', 'plan', 'act', 'verdict'],
  'flow.coretype': ['script', 'workflow', 'agent'],
  'red.seen': ['visible', 'gamble', 'none'],
  'drill.action': ['revoke', 'rotate_all', 'check_logs', 'purge_history', 'delete_only', 'wait', 'same_place'],
  'debrief.tool': ['impact', 'models', 'risk', 'drill'],
  'class.tokens.col': ['mission', 'token', 'players', 'passed', 'causes'],
  'debrief.impact': ['needed', 'helps', 'hurts', 'none', 'limit', 'swap'],
  'flow.node': ['task', 'src_in', 'src_ext', 'dst', 'ext_out', 'ghost_missing', 'ghost_attack', 'src_search'],
};

// French strings: every English key, only known keys, same placeholders (a learner must never meet English text in the French game).
export function checkLocale(en, fr, name = 'fr') {
  const errs = [];
  const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const k of Object.keys(en)) if (!(k in fr)) errs.push(`${name}: missing key ${k}`);
  for (const [k, v] of Object.entries(fr)) {
    if (!(k in en)) errs.push(`${name}: unknown key ${k}`);
    else if (ph(v) !== ph(en[k])) errs.push(`${name}: placeholders of ${k} differ from English`);
  }
  return errs;
}

// Cross-reference checks between data files and the English strings.
export function crossCheck({ cards, events, prices, missions }, strings) {
  const errs = [];
  const cardIds = new Set(cards.cards.map((c) => c.id));
  const eventIds = new Set(events.events.map((e) => e.id));
  const modelIds = new Set(prices.models.map((m) => m.id));
  const dup = (arr, what) => { const s = new Set(); for (const x of arr) { if (s.has(x)) errs.push(`duplicate ${what} "${x}"`); s.add(x); } };
  dup(cards.cards.map((c) => c.id), 'card'); dup(events.events.map((e) => e.id), 'event'); dup(missions.map((m) => m.id), 'mission');

  const tagsInUse = new Set(cards.cards.flatMap((c) => c.tags));
  for (const c of cards.cards) {
    if (c.family === 'model' && !modelIds.has(c.model)) errs.push(`card ${c.id}: unknown model "${c.model}"`);
    if (c.family === 'core' && !c.core) errs.push(`card ${c.id}: core card needs "core"`);
    for (const x of c.conflicts ?? []) if (!cardIds.has(x)) errs.push(`card ${c.id}: unknown conflict "${x}"`);
    for (const f of ['name', 'fixes', 'breaks']) if (!(`card.${c.id}.${f}` in strings)) errs.push(`strings: missing card.${c.id}.${f}`);
  }
  for (const e of events.events) {
    if (!(`event.${e.id}.name` in strings)) errs.push(`strings: missing event.${e.id}.name`);
    for (const r of e.reducers ?? []) if (!tagsInUse.has(r.tag)) errs.push(`event ${e.id}: reducer tag "${r.tag}" is on no card`);
    for (const t of e.requires.tags ?? []) if (!tagsInUse.has(t)) errs.push(`event ${e.id}: required tag "${t}" is on no card`);
    if (e.chain) { // a two-card attack chain: the first card opens the way for the second
      const then = events.events.find((x) => x.id === e.chain.then);
      if (e.family !== 'attack' || then?.family !== 'attack' || then.id === e.id) errs.push(`event ${e.id}: a chain links two different attacks`);
      if (!(`chain.${e.id}` in strings)) errs.push(`strings: missing chain.${e.id}`);
    }
  }
  for (const id of [...eventIds, ...GENERIC_EXPLANATIONS]) for (const f of EXPLANATION_FIELDS) {
    if (!(`exp.${id}.${f}` in strings)) errs.push(`strings: missing exp.${id}.${f}`);
  }
  for (const m of missions) {
    for (const f of ['title', 'brief', 'hint']) if (!(`mission.${m.id}.${f}` in strings)) errs.push(`strings: missing mission.${m.id}.${f}`);
    for (const c of m.cards) if (!cardIds.has(c)) errs.push(`mission ${m.id}: unknown card "${c}"`);
    for (const d of m.deck) if (!eventIds.has(d.event)) errs.push(`mission ${m.id}: unknown deck event "${d.event}"`);
    for (const e of m.ambient) if (!eventIds.has(e)) errs.push(`mission ${m.id}: unknown ambient event "${e}"`);
    for (const c of m.reasonChips.correct) if (!(`chip.${c}` in strings)) errs.push(`strings: missing chip.${c}`);
    for (const c of m.tutorial?.suggestedCards ?? []) if (!m.cards.includes(c)) errs.push(`mission ${m.id}: suggested card "${c}" not offered`);
    if (m.level === 0 && m.cardLimit === undefined) errs.push(`mission ${m.id}: level 0 needs cardLimit`);
    if (m.startBuild) {
      if (m.changeLimit === undefined) errs.push(`mission ${m.id}: a startBuild needs a changeLimit`);
      for (const c of m.startBuild) if (!m.cards.includes(c)) errs.push(`mission ${m.id}: startBuild card "${c}" is not offered`);
    } else if (m.changeLimit !== undefined) errs.push(`mission ${m.id}: changeLimit without a startBuild`);
    const wins = m.referenceBuilds.filter((b) => b.expect.pass).length;
    if (wins < 2 || m.referenceBuilds.length - wins < 2) errs.push(`mission ${m.id}: needs >= 2 winning and >= 2 failing reference builds`);
    for (const st of m.pipeline ?? []) {
      if (!(`pipeline.${m.id}.${st.id}` in strings)) errs.push(`strings: missing pipeline.${m.id}.${st.id}`);
      for (const c of st.cards) if (!cardIds.has(c)) errs.push(`mission ${m.id} pipeline ${st.id}: unknown card "${c}"`);
    }
    for (const b of m.referenceBuilds) for (const c of b.cards) if (!cardIds.has(c)) errs.push(`mission ${m.id} build ${b.id}: unknown card "${c}"`);
  }
  for (const [prefix, names] of Object.entries(DYNAMIC_KEYS)) for (const n of names) if (!(`${prefix}.${n}` in strings)) errs.push(`strings: missing ${prefix}.${n}`);
  for (const m of prices.models) if (m.selfHosted && (m.inCents !== undefined || m.outCents !== undefined)) errs.push(`price ${m.id}: self-hosted models are priced by GPU time, not per token`);
  for (const m of prices.models) if (!m.selfHosted && (m.inCents === undefined || m.outCents === undefined)) errs.push(`price ${m.id}: needs inCents and outCents`);
  for (const m of missions) for (const need of m.needs) if (!(`need.${need}` in strings)) errs.push(`strings: missing need.${need}`);
  for (const c of cards.cards) for (const k of ['reads', 'changes', 'sends']) for (const v of c.caps[k] ?? []) if (!(`res.${v}` in strings)) errs.push(`strings: missing res.${v}`);
  return errs;
}
