// The learner walkthrough of m00-m12: lessons that could be skipped, misleading results, and the extensions it led to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun } from '../../src/engine/index.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const en = read('data/strings/en.json');
const fr = read('data/strings/fr.json');
const { data } = await loadData();
const mission = (id) => data.missions.find((x) => x.id === id);
const ref = (mid, bid) => mission(mid).referenceBuilds.find((b) => b.id === bid).cards;
const passes = (mid, cards, n = 21) => { const m = mission(mid); const a = analyse(cards, data, m); let p = 0; for (let s = 0; s < n; s++) { const tr = simulate({ cards, mission: m, data, seed: `lw${s}` }); if (scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct.slice(0, 2) }).pass) p++; } return p; };

// ---- I1. m06: the agent must read with someone's rights
test('I1: in m06 leaving out the identity is a missing need, not a free pass', () => {
  const m = mission('m06'); assert.ok(m.needs.includes('tag:runs_as'));
  const cards = ref('m06', 'agent_delegated_manifest').filter((c) => c !== 'delegated_rights');
  const a = analyse(cards, data, m);
  assert.deepEqual(a.missing, ['tag:runs_as']);
  assert.equal(passes('m06', cards, 5), 0);
  for (const id of ['delegated_rights', 'shared_account']) assert.ok(data.cardsById[id].tags.includes('runs_as'), id);
  for (const s of [en, fr]) { assert.ok(s['need.tag:runs_as']); assert.ok(s['unmet.tag.runs_as']); }
});

// ---- I2. m09: the deploy key and the package installer are part of the job
test('I2: in m09 a build without a key or without the package installer misses a need, and pinning matters again', () => {
  const m = mission('m09'); const best = ref('m09', 'agent_sandbox_vault_pinned');
  for (const [drop, need] of [['secret_vault', 'tag:has_token'], ['package_installer', 'reads:packages']]) {
    assert.deepEqual(analyse(best.filter((c) => c !== drop), data, m).missing, [need], drop);
  }
  assert.ok(passes('m09', best.filter((c) => c !== 'lockfile_pin')) <= 15, 'without the pin the malicious packages get in');
  assert.ok(analyse(ref('m09', 'agent_secret_in_context'), data, m).missing.length === 0, 'a key in the context still meets the need (and leaks)');
  for (const s of [en, fr]) assert.ok(s['need.reads:packages']);
});

// ---- I3. The context window matters again
test('I3: shared notes cut the forget-a-rule fault instead of cancelling it, and in m12 a full window overflows', async () => {
  const { eventBp } = await import('../../src/engine/simulate.js');
  const fr0 = data.eventsById.forgotten_rule; const m11 = mission('m11');
  const full = analyse(ref('m11', 'single_agent_verified').concat('shared_notes'), data, m11);
  assert.equal(full.contextBp, 9000);
  assert.ok(eventBp(fr0, full, 9000) > 0, 'a full window still drops rules now and then, notes or not');
  const ov = data.eventsById.context_overflow; const m = mission('m12');
  assert.ok(m.ambient.includes('context_overflow'));
  const lane = ref('m12', 'lane_split'); const noDb = lane.filter((c) => c !== 'contrib_db');
  assert.equal(eventBp(ov, analyse(lane, data, m), 9000) > 0 && analyse(lane, data, m).contextBp >= ov.minContextBp, false, 'with the database the window never overflows');
  assert.ok(analyse(noDb, data, m).contextBp >= ov.minContextBp);
  assert.ok(passes('m12', noDb) <= 8, 'a single agent without the database fails');
  const team = ref('m12', 'team_specialised').filter((c) => c !== 'contrib_db');
  assert.ok(analyse(team, data, m).contextBp < ov.minContextBp, 'a light lead holds only summaries');
  assert.ok(passes('m12', team) >= 19, 'a team with a light lead passes without the database');
  for (const s of [en, fr]) { assert.ok(s['event.context_overflow.name'] && s['unmet.context']); for (const k of ['what', 'why', 'fix', 'stop', 'real', 'discuss']) assert.ok(s[`exp.context_overflow.${k}`], k); }
});

// ---- I5. The m12 hint names the lane, which is now the best answer
test('I5: the m12 hint leads with the confidential lane, and the lane build scores best without a trifecta', () => {
  const m = mission('m12');
  assert.match(en['mission.m12.hint'], /confidential lane/i); assert.match(fr['mission.m12.hint'], /voie confidentielle/i);
  assert.match(en['mission.m12.hint'], /redact the queries/); assert.match(fr['mission.m12.hint'], /expurgez les requêtes/);
  const score = (cards) => { const a = analyse(cards, data, m); let t = 0; for (let s = 0; s < 7; s++) t += scoreRun({ trace: simulate({ cards, mission: m, data, seed: `h${s}` }), analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct.slice(0, 2) }).total; return t; };
  const lane = ref('m12', 'lane_split');
  assert.equal(analyse(lane, data, m).flags.trifecta, false);
  for (const b of m.referenceBuilds) if (b.expect.pass && b.id !== 'lane_split') assert.ok(score(lane) > score(b.cards), `lane beats ${b.id}`);
});

// ---- I4. One meaning of a pass
test('I4: a run that overspends its budget is marked as such and earns one star at most', () => {
  const m = mission('m10'); const cards = ref('m10', 'team_five_unbudgeted'); const a = analyse(cards, data, m);
  const r = scoreRun({ trace: simulate({ cards, mission: m, data, seed: 'ob0' }), analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct.slice(0, 2), luck: { passes: 20 } });
  assert.equal(r.pass, true); assert.equal(r.overBudget, true); assert.equal(r.stars, 1); assert.equal(r.parts.cost, 0);
  const ok = ref('m10', 'team_small_checked'); const b = analyse(ok, data, m);
  const r2 = scoreRun({ trace: simulate({ cards: ok, mission: m, data, seed: 'ob0' }), analysis: b, mission: m, approach: b.core, reasons: m.reasonChips.correct.slice(0, 2), luck: { passes: 20 } });
  assert.equal(r2.overBudget, false); assert.equal(r2.stars, 3);
  assert.ok(en['debrief.pass_over'] && fr['debrief.pass_over']);
  assert.match(readFileSync(new URL('../../src/ui/debrief.js', import.meta.url), 'utf8'), /debrief\.pass_over/);
});

// ---- I6. The French game is French throughout
test('I6: every English string has a French one, and a missing one is a validation error', async () => {
  const { checkLocale } = await import('../../src/data/validate.js');
  assert.deepEqual(Object.keys(en).filter((k) => !(k in fr)), []);
  assert.deepEqual(checkLocale({ a: 'x', b: 'y' }, { a: 'x' }), ['fr: missing key b']);
  for (const id of data.events.map((e) => e.id)) for (const f of ['what', 'why', 'fix', 'stop', 'real', 'discuss']) assert.notEqual(fr[`exp.${id}.${f}`], en[`exp.${id}.${f}`], `exp.${id}.${f} is translated`);
  // The explanations name controls as the French cards do.
  for (const [card, word] of [['sandboxed_worker', 'agents isolés'], ['query_redactor', 'masqueur'], ['fanout_cap', 'plafond de multiplication']]) {
    assert.match(fr[`card.${card}.name`].toLowerCase(), new RegExp(word.split(' ')[0]));
  }
  assert.ok(!Object.entries(fr).some(([k, v]) => k.startsWith('exp.') && /travailleurs isolés|expurgateur/.test(v)));
});

// ---- I7. Stacking every control never beats a designed build
test('I7: in every mission, the best reference build outscores the build with every offered control stacked on it', () => {
  const avg = (m, cards) => { const a = analyse(cards, data, m); let t = 0; for (let s = 0; s < 9; s++) t += scoreRun({ trace: simulate({ cards, mission: m, data, seed: `k${s}` }), analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct.slice(0, 2) }).total; return t / 9; };
  for (const m of data.missions) {
    const goods = m.referenceBuilds.filter((b) => b.expect.pass).map((b) => ({ b, s: avg(m, b.cards) })).sort((x, y) => y.s - x.s);
    const best = goods[0]; const sink = [...best.b.cards];
    for (const c of m.cards) { const f = data.cardsById[c].family; if (['core', 'model', 'identity'].includes(f) || sink.includes(c) || /^(explorers|helpers)_/.test(c)) continue; if (analyse([...sink, c], data, m).ok) sink.push(c); }
    if (sink.length === best.b.cards.length) continue;
    assert.ok(best.s > avg(m, sink), `${m.id}: ${best.b.id} ${best.s.toFixed(1)} beats the stacked build`);
  }
  assert.ok(mission('m04').referenceBuilds.some((b) => b.id === 'agent_queue_ratecap_eval'));
  assert.ok(en['debrief.over_par'] && fr['debrief.over_par']);
  assert.match(readFileSync(new URL('../../src/ui/debrief.js', import.meta.url), 'utf8'), /debrief\.over_par/);
});

// ---- I8. Instructions say what they are: odds, not a lock
test('I8: in the X-ray the instructions check the model answer and say they lock nothing; agent debriefs say so too', async () => {
  const { buildFlow, flowScript, VARIANTS } = await import('../../src/engine/flow.js');
  const { captionFor } = await import('../../src/render/flow.js');
  const { caseNumbers } = await import('../../src/engine/flownums.js');
  const t = (k, p = {}) => (en[k] === undefined ? `⟦${k}⟧` : en[k].replace(/\{(\w+)\}/g, (_, x) => p[x] ?? ''));
  for (const v of ['check_rule', 'check_rule_wrong']) { assert.ok(VARIANTS.includes(v)); for (const f of ['in', 'out', 'why']) assert.ok(en[`flow.${f}.${v}`] && fr[`flow.${f}.${v}`], `${f}.${v}`); }
  for (const v of ['context_rules']) { assert.ok(VARIANTS.includes(v)); for (const f of ['in', 'out', 'why']) assert.ok(en[`flow.${f}.${v}`] && fr[`flow.${f}.${v}`], `${f}.${v}`); }
  const m = mission('m00'); const cards = ['agent_loop', 'model_workhorse', 'system_prompt', 'file_reader', 'file_writer'];
  const a = analyse(cards, data, m); const g = buildFlow(a);
  const tr = simulate({ cards, mission: m, data, seed: 'pr0' }); let seen = 0;
  for (const c of tr.cases.slice(0, 6)) {
    const S = flowScript(g, c, data); const st = S.find((x) => x.say === 'context' && x.from === 'system_prompt');
    assert.ok(st, `case ${c.i}: the instructions are sent to the model`);
    const x = captionFor(t, g, st, [], { c, task: 't', fmt: String, nums: caseNumbers(a, c, null, data, m) });
    assert.match(x.io.why, /lock nothing/); assert.ok(x.io.why.length < 260); seen++;
  }
  // Other context (a memory, an identity) keeps its own text.
  const m6 = mission('m06'); const b6 = ref('m06', 'agent_delegated_manifest').filter((c) => c !== 'system_prompt'); const a6 = analyse(b6, data, m6); const g6 = buildFlow(a6);
  const c6 = simulate({ cards: b6, mission: m6, data, seed: 'pr0' }).cases[0];
  for (const st of flowScript(g6, c6, data).filter((x) => x.say === 'context')) assert.doesNotMatch(captionFor(t, g6, st, [], { c: c6, task: 't', fmt: String, nums: caseNumbers(a6, c6, null, data, m6) }).io.why, /lock nothing/);
  assert.ok(seen);
  assert.match(readFileSync(new URL('../../src/ui/debrief.js', import.meta.url), 'utf8'), /debrief\.prompt_note/);
  assert.ok(en['debrief.prompt_note'] && fr['debrief.prompt_note']);
});

test('I4: the debrief never raises an over-budget pass to three stars when the hidden seeds come back', () => {
  const src = readFileSync(new URL('../../src/ui/debrief.js', import.meta.url), 'utf8');
  assert.match(src, /sc\.pass && !sc\.overBudget && lk\.passes >= ROBUST_AT \? 3/);
});

// ---- X1. What each card did
test('X1: card impact names the needed cards and the ones that make no difference', async () => {
  const { cardImpact, IMPACT_SEEDS } = await import('../../src/engine/impact.js');
  const v = (mid, bid) => { const m = mission(mid); const r = cardImpact({ cards: ref(mid, bid), mission: m, data, reasons: m.reasonChips.correct.slice(0, 2) }); return { r, of: Object.fromEntries(r.cards.map((c) => [c.id, c])) }; };
  const m06 = v('m06', 'agent_delegated_manifest');
  assert.equal(m06.r.base.of, IMPACT_SEEDS); assert.equal(m06.r.base.passes, IMPACT_SEEDS);
  assert.equal(m06.of.delegated_rights.verdict, 'needed'); assert.equal(m06.of.delegated_rights.missing, 'tag:runs_as');
  assert.equal(m06.of.source_manifest.verdict, 'needed');
  assert.ok(!('agent_loop' in m06.of) && !('model_workhorse' in m06.of), 'the core and the model are never taken out');
  assert.equal(v('m01', 'workflow_read_back').of.system_prompt.verdict, 'none');
  const m12 = v('m12', 'lane_split'); assert.equal(m12.of.contrib_db.verdict, 'needed'); assert.equal(m12.of.confidential_lane.verdict, 'needed');
  const m15 = v('m15', 'team_small_helpers'); // the team lesson now lives in m15
  assert.equal(m15.of.explorers_3.verdict, 'needed', 'one agent cannot read the whole week');
  assert.equal(m15.of.helpers_small.verdict, 'none', 'small helpers make the team cheaper, not more likely to pass');
  const order = ['needed', 'helps', 'hurts', 'none']; const vs = m12.r.cards.map((c) => order.indexOf(c.verdict));
  assert.deepEqual(vs, [...vs].sort((a, b) => a - b), 'needed cards come first');
  assert.deepEqual(cardImpact({ cards: ref('m12', 'lane_split'), mission: mission('m12'), data }), cardImpact({ cards: ref('m12', 'lane_split'), mission: mission('m12'), data }), 'deterministic');
  const src = readFileSync(new URL('../../src/ui/debrief.js', import.meta.url), 'utf8'); assert.match(src, /cardImpact\(/); assert.match(src, /impact-run/);
  for (const k of ['title', 'intro', 'button', 'needed', 'needed_need', 'helps', 'hurts', 'none']) assert.ok(en[`debrief.impact.${k}`] && fr[`debrief.impact.${k}`], k);
});

// ---- X2. The lean build challenge
test('X2: a lean pass (within budget, at most par cards) earns a badge, and every mission has one within reach', async () => {
  const { isLean, withBadge, badgesFor } = await import('../../src/state/unlocks.js');
  const m = mission('m06');
  assert.equal(isLean({ pass: true, overBudget: false }, 8, m), true);
  assert.equal(isLean({ pass: true, overBudget: false }, 9, m), false);
  assert.equal(isLean({ pass: true, overBudget: true }, 8, m), false);
  assert.equal(isLean({ pass: false }, 5, m), false);
  assert.deepEqual(withBadge({ badges: ['analyst'] }, 'lean'), ['analyst', 'lean']);
  assert.deepEqual(withBadge(undefined, 'lean'), ['lean']);
  assert.deepEqual(badgesFor({ badges: ['lean', 'lean'], stars: 3 }), ['lean', 'robust']);
  const N = 9; const ok = (mm, cards) => passes(mm.id, cards, N) >= 7;
  for (const mm of data.missions) {
    let cur = [...mm.referenceBuilds.filter((b) => b.expect.pass).sort((a, b) => a.cards.length - b.cards.length)[0].cards];
    while (cur.length > mm.parCards) {
      const next = cur.filter((c) => !['core', 'model'].includes(data.cardsById[c].family)).map((c) => cur.filter((x) => x !== c)).find((t) => analyse(t, data, mm).missing.length === 0 && ok(mm, t));
      if (!next) break; cur = next;
    }
    assert.ok(cur.length <= mm.parCards && ok(mm, cur), `${mm.id}: a lean passing build exists (${cur.length} cards, par ${mm.parCards})`);
  }
  assert.ok(en['badge.lean'] && fr['badge.lean'] && en['debrief.lean_hint'] && fr['debrief.lean']);
  assert.match(readFileSync(new URL('../../src/ui/debrief.js', import.meta.url), 'utf8'), /withBadge\(.*'lean'\)/);
});

// ---- X4. The context window, visible in the workshop
test('X4: the workshop gauge shows how full the lead window gets and warns when this mission overflows', async () => {
  const { contextGauge } = await import('../../src/engine/blueprint.js');
  const m = mission('m12'); const lane = ref('m12', 'lane_split');
  const g = contextGauge(analyse(lane, data, m), m, data);
  assert.deepEqual([g.loadBp, g.overflow, g.overflowAt], [5400, false, 9000]);
  const noDb = contextGauge(analyse(lane.filter((c) => c !== 'contrib_db'), data, m), m, data);
  assert.equal(noDb.overflow, true);
  assert.equal(contextGauge(analyse(ref('m12', 'team_specialised').filter((c) => c !== 'contrib_db'), data, m), m, data).overflow, false, 'a light lead');
  assert.equal(contextGauge(analyse(ref('m12', 'workflow_rigid'), data, m), m, data), null, 'no gauge without an agent');
  assert.equal(contextGauge(analyse(ref('m01', 'workflow_read_back'), data, mission('m01')), mission('m01'), data), null, 'no gauge where the window does not matter');
  const m8 = contextGauge(analyse(ref('m08', 'agent_redacted_expert_diff'), data, mission('m08')), mission('m08'), data);
  assert.equal(m8.overflowAt, null); assert.equal(m8.pressure, true);
  const src = readFileSync(new URL('../../src/ui/workshop.js', import.meta.url), 'utf8'); assert.match(src, /contextGauge\(a, mission, data\)/); assert.match(src, /ctx-overflow/);
  for (const k of ['panel.ctx', 'panel.ctx_overflow', 'panel.ctx_pressure']) assert.ok(en[k] && fr[k], k);
});

// ---- X6. Which model fits this build
test('X6: model fit swaps only the model and names why a model fails', async () => {
  const { modelFit, MODEL_FIT_SEEDS } = await import('../../src/engine/impact.js');
  const fit = (mid, bid) => Object.fromEntries(modelFit({ cards: ref(mid, bid), mission: mission(mid), data }).map((f) => [f.id.replace('model_', ''), f]));
  const m12 = fit('m12', 'lane_split');
  assert.equal(m12.workhorse.current, true); assert.equal(m12.workhorse.passes, MODEL_FIT_SEEDS);
  assert.ok(m12.small.passes < MODEL_FIT_SEEDS && m12.small.cause === 'base_miss', 'the small model makes too many ordinary mistakes');
  assert.ok(m12.small.microPerCase < m12.workhorse.microPerCase);
  assert.equal(fit('m08', 'agent_redacted_expert_diff').public_api.cause, 'policy_breach');
  assert.equal(fit('m03', 'workflow_verified').open.cause, 'model_retired');
  const list = modelFit({ cards: ref('m10', 'separated_vault_gate'), mission: mission('m10'), data });
  assert.ok(list.every((f, i) => i === 0 || list[i - 1].passes > f.passes || (list[i - 1].passes === f.passes && list[i - 1].microPerCase <= f.microPerCase)), 'best first, then cheapest');
  assert.deepEqual(modelFit({ cards: ref('m00', 'script'), mission: mission('m00'), data }), [], 'no model, nothing to compare');
  const src = readFileSync(new URL('../../src/ui/debrief.js', import.meta.url), 'utf8'); assert.match(src, /modelFit\(/); assert.match(src, /models-run/);
  for (const k of ['title', 'intro', 'button', 'yours', 'line', 'cause']) assert.ok(en[`debrief.models.${k}`] && fr[`debrief.models.${k}`], k);
});

// ---- X5. What stopped the class
test('X5: player files carry the causes of the last run, safely, and the class report counts them per mission', async () => {
  const { playerSheet, decodeSheet, classCauses, classCausesCsv, causeList } = await import('../../src/state/classsheet.js');
  const save = { progress: { m06: { stars: 0, best: 40, causes: ['rights_overreach', 'base_miss'] }, m12: { stars: 2, best: 80, causes: ['base_miss'] } }, guesses: [] };
  const sheet = playerSheet(save, data.missions, 'Ada');
  assert.deepEqual(sheet.missions.find((m) => m.id === 'm06').causes, ['rights_overreach', 'base_miss']);
  const back = decodeSheet(JSON.stringify(sheet)); assert.equal(back.ok, true);
  assert.deepEqual(causeList(['ok_one', '<script>', 'x'.repeat(41), 7, 'a', 'b', 'c']), ['ok_one', 'a', 'b'], 'only short plain ids, three at most');
  const hostile = decodeSheet(JSON.stringify({ ...sheet, missions: [{ id: 'm06', stars: 0, best: 1, causes: ['=cmd()', 'rights_overreach'] }] }));
  assert.deepEqual(hostile.sheet.missions[0].causes, ['rights_overreach']);
  const other = decodeSheet(JSON.stringify(playerSheet({ progress: { m06: { stars: 1, best: 75, causes: ['rights_overreach'] } } }, data.missions, 'Bo'))).sheet;
  const known = new Set([...data.events.map((e) => e.id), 'base_miss']);
  const rows = classCauses([back.sheet, other, { name: 'Cy', missions: [{ id: 'm06', stars: 0, best: 0, causes: ['made_up'] }] }], data.missions.map((m) => m.id), known);
  const m06 = rows.find((r) => r.mission === 'm06');
  assert.deepEqual([m06.players, m06.passed], [3, 1]);
  assert.deepEqual(m06.causes, [{ cause: 'rights_overreach', n: 2 }, { cause: 'base_miss', n: 1 }], 'unknown causes are ignored; most common first');
  assert.ok(!rows.some((r) => r.mission === 'm00'), 'missions nobody played are left out');
  const csv = classCausesCsv(rows, (c) => (c === 'base_miss' ? '=Ordinary' : c));
  assert.match(csv, /^mission,players,passed,causes,levels,approaches\n/); assert.match(csv, /"m06","3","1","rights_overreach \(2\); =Ordinary \(1\)"/);
  assert.match(classCausesCsv([{ mission: '=m', players: 1, passed: 0, causes: [] }]), /"'=m"/, 'formula injection is defused');
  const dbg = readFileSync(new URL('../../src/ui/debrief.js', import.meta.url), 'utf8'); assert.match(dbg, /saveProgress\(mission\.id, \{ causes:/);
  const res = readFileSync(new URL('../../src/ui/results.js', import.meta.url), 'utf8'); assert.match(res, /classCauses\(/);
  for (const k of ['title', 'help', 'col.mission', 'col.players', 'col.passed', 'col.causes', 'csv']) assert.ok(en[`class.report.${k}`] && fr[`class.report.${k}`], k);
});

// ---- X3. m13: repair a live build under a change budget
test('X3: m13 starts from the broken live build and allows four changes; the root-cause repair passes', async () => {
  const { newRound } = await import('../../src/state/round.js');
  const { changeCount } = await import('../../src/engine/blueprint.js');
  const { crossCheck } = await import('../../src/data/validate.js');
  const m = mission('m13');
  assert.equal(m.level, 4); assert.equal(m.changeLimit, 4); assert.equal(m.after, 'm10');
  assert.deepEqual(newRound(m, 's').cards, m.startBuild, 'the workshop opens on the live build');
  assert.deepEqual(newRound(mission('m10'), 's').cards, [], 'other missions start empty');
  assert.equal(changeCount(['a', 'b'], ['b', 'c', 'd']), 3);
  const start = analyse(m.startBuild, data, m);
  assert.ok(start.ok && start.flags.trifecta && start.changes === 0 && start.buildHalfDays === 0 && start.buildCredits === 0, 'the live build exists: nothing to build');
  const fix = analyse(ref('m13', 'vault_and_gate'), data, m);
  assert.equal(fix.changes, 3); assert.equal(fix.flags.trifecta, false);
  assert.equal(fix.buildCredits, data.cardsById.secret_vault.buildCredits + data.cardsById.approval_gate.buildCredits, 'a repair pays only for what it adds');
  const rebuild = analyse(ref('m10', 'separated_vault_gate'), data, m);
  assert.ok(!rebuild.ok && rebuild.errors.some((e) => e.code === 'change_limit' && e.limit === 4 && e.credits > 4), 'a full rebuild is over the change budget');
  assert.equal(analyse(ref('m10', 'separated_vault_gate'), data, mission('m10')).changes, 0, 'no change count without a live build');
  assert.ok(passes('m13', ref('m13', 'vault_and_gate')) >= 19, 'the root-cause repair passes');
  assert.ok(passes('m13', ref('m13', 'patched_outside')) <= 6, 'controls around the cause do not repair it');
  for (const k of ['mission.m13.title', 'mission.m13.brief', 'mission.m13.hint', 'err.change_limit', 'panel.changes_live']) assert.ok(en[k] && fr[k], k);
  const raw = { cards: { cards: data.cards }, events: { events: data.events }, prices: { models: [] }, missions: [{ ...m, changeLimit: undefined }, { ...mission('m10'), changeLimit: 3 }] };
  const errs = crossCheck(raw, en).filter((e) => /startBuild|changeLimit/.test(e));
  assert.deepEqual(errs, ['mission m13: a startBuild needs a changeLimit', 'mission m10: changeLimit without a startBuild']);
  assert.match(readFileSync(new URL('../../src/ui/workshop.js', import.meta.url), 'utf8'), /panel\.changes/);
  // What each card did, in a repair: a kept card that cannot come out without going over the budget says so.
  const { cardImpact } = await import('../../src/engine/impact.js');
  const imp = Object.fromEntries(cardImpact({ cards: ref('m13', 'vault_gate_egress'), mission: m, data }).cards.map((c) => [c.id, c.verdict]));
  assert.equal(imp.output_filter, 'limit'); assert.equal(imp.secret_vault, 'needed');
  assert.ok(en['debrief.impact.limit'] && fr['debrief.impact.limit']);
});
