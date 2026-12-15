// Instructor-made missions. A mission file is data only: it is validated with the shared schema validator
// and checked by simulating its reference builds; nothing in it is ever executed.
import { validateSchema } from '../data/validate.js';
import { analyse, simulate, scoreRun, correctReasons } from '../engine/index.js';
import { mediumOffer } from '../data/offer.js';

export const MAX_MISSION_BYTES = 64 * 1024;
export const MAX_CUSTOM = 10;
export const ID_PATTERN = /^m[5-9]\d$/; // m50..m99 are reserved for custom missions
const TEXT_KEYS = ['title', 'brief', 'hint'];
const REF_SEEDS = 21;

export function templateMission() {
  return {
    app: 'agent-foundry', kind: 'mission',
    text: { title: 'My mission', brief: 'Describe the situation in one or two sentences.', hint: 'Signal: what should the player notice first?' },
    mission: {
      schemaVersion: 1, id: 'm50', level: 1, trap: false, dataClass: 'internal', budgetCredits: 120, deadlineDays: 8,
      cards: ['script_app', 'workflow_engine', 'agent_loop', 'model_small', 'model_workhorse', 'system_prompt', 'verifier', 'budget_limit'],
      needs: [], coreFit: { script: 3000, workflow: 8500, agent: 9000 }, modelSensitivityPct: 100, approvalRateBp: 2500,
      deck: [{ event: 'invented_reference', count: 6 }], ambient: ['runaway_loop'],
      bestApproach: 'workflow', approachPts: { script: 0, workflow: 15, agent: 10 }, parCards: 5, costParMicro: 300000,
      reasonChips: { correct: ['fixed_steps', 'cost'] }, referenceBuilds: [],
    },
  };
}

// Returns { ok, problems: [string], refs: [{id, expect, passRate, ok}] }.
// A file that breaks the check itself is a problem, never a crash: the editor and every start run this on untrusted files.
export function checkMission(text, data, strings, schema, existingIds = []) {
  try { return checkMissionUnsafe(text, data, strings, schema, existingIds); } catch (e) {
    return { ok: false, problems: [`the mission could not be checked (${String(e?.message ?? e).slice(0, 80)})`], refs: [], wrapper: null };
  }
}
function checkMissionUnsafe(text, data, strings, schema, existingIds) {
  const problems = [];
  const done = () => ({ ok: problems.length === 0, problems, refs, wrapper });
  const refs = [];
  let wrapper = null;
  if (String(text).length > MAX_MISSION_BYTES) { problems.push('file is larger than 64 KB'); return done(); }
  try { wrapper = JSON.parse(text); } catch { problems.push('not valid JSON'); return done(); }
  if (!wrapper || wrapper.app !== 'agent-foundry' || wrapper.kind !== 'mission' || typeof wrapper.mission !== 'object' || !wrapper.mission) { problems.push('not an Agent Foundry mission file'); return done(); }
  const m = wrapper.mission;
  if (schema) problems.push(...validateSchema(schema, m));
  if (!ID_PATTERN.test(m.id ?? '')) problems.push('id must look like m50 to m99');
  else if (existingIds.includes(m.id)) problems.push(`id ${m.id} is already used`);
  for (const k of TEXT_KEYS) if (typeof wrapper.text?.[k] !== 'string' || !wrapper.text[k].trim() || wrapper.text[k].length > 400) problems.push(`text.${k} is required (up to 400 characters)`);
  if (problems.length) return done();

  for (const c of m.cards) if (!data.cardsById[c]) problems.push(`unknown card "${c}"`);
  for (const d of m.deck) if (!data.eventsById[d.event]) problems.push(`unknown deck event "${d.event}"`);
  for (const e of m.ambient) if (!data.eventsById[e]) problems.push(`unknown ambient event "${e}"`);
  for (const c of m.reasonChips.correct) if (!(`chip.${c}` in strings)) problems.push(`unknown reason chip "${c}"`);
  for (const n of m.needs) if (!(`need.${n}` in strings)) problems.push(`unknown need "${n}"`);
  const wins = m.referenceBuilds.filter((b) => b.expect.pass).length;
  if (wins < 1 || m.referenceBuilds.length - wins < 1) problems.push('add at least one winning and one losing reference build');
  for (const b of m.referenceBuilds) for (const c of b.cards) if (!data.cardsById[c]) problems.push(`reference build ${b.id}: unknown card "${c}"`);
  if (problems.length) return done();
  // Easy and Medium show only the mission's own cards, so a winner must be built from them.
  for (const b of m.referenceBuilds.filter((x) => x.expect.pass)) {
    const off = b.cards.filter((c) => !m.cards.includes(c));
    if (off.length) problems.push(`winning build ${b.id} uses cards the mission does not offer (${off.join(', ')}): add them to "cards"`);
  }
  if (problems.length) return done();

  // The mission is playable only if its winners win and its losers lose.
  const mission = { ...m };
  const withIt = { ...data, missionsById: Object.assign(Object.create(null), data.missionsById, { [m.id]: mission }) };
  for (const b of m.referenceBuilds) {
    const a = analyse(b.cards, withIt, mission);
    if (!a.ok) { problems.push(`reference build ${b.id} is not a valid blueprint (${a.errors.map((e) => e.code).join(', ')})`); refs.push({ id: b.id, expect: b.expect.pass, passRate: 0, ok: false }); continue; }
    let pass = 0;
    for (let i = 0; i < REF_SEEDS; i++) {
      const trace = simulate({ cards: b.cards, mission, data: withIt, seed: `ref-${i}` });
      if (scoreRun({ trace, analysis: a, mission, approach: a.core, reasons: m.reasonChips.correct }).pass) pass++;
    }
    // Medium, the default level, shows the cards that fit the approach and the reasons: the right ones must show the winner.
    if (b.expect.pass) {
      const approach = a.shape; // the shape the build is: a team, a workflow with agent steps, or its core
      const kit = mediumOffer(data, approach, correctReasons(m, approach), m.cards);
      const hidden = b.cards.filter((c) => !kit.has(c));
      if (hidden.length) problems.push(`winning build ${b.id}: in Medium, the ${approach} approach with the right reasons does not show ${hidden.join(', ')}; add the reason that calls for it to reasonChips.correct (see src/data/offer.js)`);
    }
    const rate = Math.round((pass * 100) / REF_SEEDS);
    const ok = b.expect.pass ? rate >= 90 : rate <= 25;
    refs.push({ id: b.id, expect: b.expect.pass, passRate: rate, ok });
    if (!ok) problems.push(`reference build ${b.id} should ${b.expect.pass ? 'win' : 'lose'} but passes ${rate}% of seeds`);
  }
  return done();
}

// Strings a custom mission adds to the English table.
export const stringsOf = (w) => Object.fromEntries(TEXT_KEYS.map((k) => [`mission.${w.mission.id}.${k}`, w.text[k]]));
