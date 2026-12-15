import { correctReasons } from '../engine/score.js';
import { analyse } from '../engine/blueprint.js';

// Medium choice level: which of the mission's cards the drawer shows. The approach gives the base kit (its core card
// and the families that approach uses); each reason the player ticks adds the cards that answer it. The pool is the
// mission's own cards, so the drawer stays small on early missions; "show all" opens the whole catalogue instead. A card listed under no reason is in
// the base kit. A card listed under several reasons appears when any of them is ticked. Pure; checked in CI against
// every mission (tests/unit/offer.test.js): the right approach and reasons show every card of each passing reference
// build, and leaving the mission's reasons out hides at least one card it needs.

export const APPROACH_FAMILIES = {
  script: ['core:script', 'tools', 'identity', 'controls', 'operations', 'memory'],
  workflow: ['core:workflow', 'model', 'context', 'tools', 'identity', 'controls', 'operations', 'memory'],
  agent: ['core:agent', 'model', 'context', 'tools', 'identity', 'controls', 'operations', 'memory'],
  team: ['core:agent', 'model', 'context', 'tools', 'identity', 'controls', 'operations', 'memory', 'multiagent'],
  hybrid: ['core:workflow', 'model', 'context', 'tools', 'identity', 'controls', 'operations', 'memory', 'multiagent'],
};

export const REASON_CARDS = {
  untrusted_text: ['chat_reader', 'chat_poster', 'quarantine_reader', 'sandboxed_worker', 'code_sandbox', 'sender_check', 'egress_allowlist', 'output_filter', 'confidential_lane', 'query_redactor'],
  high_damage: ['approval_gate_diff', 'verifier', 'read_back_check', 'review_queue', 'repo_branch_rw', 'secret_vault', 'token_scoped', 'token_rotation', 'commit_secret_scanner', 'lockfile_pin', 'sandboxed_worker', 'code_sandbox'],
  judgement: ['curated_corpus', 'business_context', 'eval_set', 'verifier', 'read_back_check', 'status_register'],
  open_ended: ['status_register', 'source_manifest', 'eval_set', 'contrib_db', 'business_context'],
  fixed_steps: ['status_register'],
  light_lead: ['contrib_db'],
  cost: ['rate_cap', 'query_cache'],
  volume: ['rate_cap', 'review_queue', 'contrib_db'], // far too much text: keep it in a local database
  parallel_parts: ['explorers_3', 'explorers_5', 'fanout_cap', 'query_cache'],
  second_opinion: ['reviewer_independent', 'consensus_vote'],
  cheap_helpers: ['helpers_small', 'helpers_local', 'helpers_open'],
};

const gated = () => {
  const by = new Map();
  for (const [chip, ids] of Object.entries(REASON_CARDS)) for (const id of ids) { if (!by.has(id)) by.set(id, []); by.get(id).push(chip); }
  return by;
};
const GATED = gated();
export const reasonsFor = (cardId) => GATED.get(cardId) ?? [];

// The card ids the medium drawer shows for this approach and these reasons, out of pool (the mission's cards; by
// default every card). Empty with no approach.
export function mediumOffer(data, approach, reasons = [], pool = null) {
  const fams = Object.hasOwn(APPROACH_FAMILIES, approach) ? APPROACH_FAMILIES[approach] : null; // own keys only: never a prototype name
  if (!fams) return new Set();
  const ticked = new Set(reasons);
  const from = pool ? new Set(pool) : null;
  return new Set(data.cards.filter((c) => !from || from.has(c.id)).filter((c) => fams.includes(c.family === 'core' ? `core:${c.core}` : c.family))
    .filter((c) => { const need = reasonsFor(c.id); return !need.length || need.some((r) => ticked.has(r)); }).map((c) => c.id));
}

// The instructor's answer key, folded so that a projected screen does not give it away: the approach and the reasons
// that fit (in Medium they decide which cards the class sees), and the other shape that also passes. The answer is the
// shape every winning build shares (a team, a workflow with agent steps), or a team where the mission says so (teamBest:
// a team clearly outscores the single agent), or the mission's best approach. Where one agent is enough, a team still
// passes but earns no approach points, and the key says so.
export function answerKey(mission, data) {
  const wins = mission.referenceBuilds.filter((b) => b.expect.pass);
  const shapes = wins.map((b) => analyse(b.cards, data, mission).shape);
  const approach = mission.teamBest ? 'team' : shapes.length && shapes.every((s) => s === shapes[0]) && ['team', 'hybrid'].includes(shapes[0]) ? shapes[0] : mission.bestApproach;
  const alsoTeam = approach !== 'team' && shapes.includes('team');
  const alsoAgent = approach !== 'agent' && ['team', 'hybrid'].includes(approach) && shapes.includes('agent');
  return {
    approach, reasons: correctReasons(mission, approach), alsoTeam, teamReasons: alsoTeam ? correctReasons(mission, 'team') : [],
    teamNoPoints: alsoTeam && mission.reasonChips.correct.includes('one_agent_enough'),
    alsoAgent, agentReasons: alsoAgent ? correctReasons(mission, 'agent') : [],
  };
}
