// Token extensions (secret scanner, red scouting, rotation, local settings file, narrow scope, incident drill, class
// token report) and progressive disclosure: tools unlock mission by mission, so early missions stay simple.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun } from '../../src/engine/index.js';
import { unmetRequirement } from '../../src/engine/simulate.js';
import { scout, SCOUT_COST, runRound, ATTACK_BUDGET } from '../../src/engine/redblue.js';
import { drillFor, gradeDrill, TOKEN_EVENTS, DRILL_ACTIONS } from '../../src/engine/drill.js';
import { playerSheet, decodeSheet, classTokens } from '../../src/state/classsheet.js';
import { shows, newAt, UNLOCK_AT, FEATURES, OPEN_CAUSES } from '../../src/state/disclose.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const { data } = await loadData();
const mission = (id) => data.missions.find((x) => x.id === id);
const G9 = ['agent_loop', 'approval_gate', 'budget_limit', 'code_sandbox', 'egress_allowlist', 'lockfile_pin', 'model_workhorse', 'package_installer', 'repo_branch_rw', 'shared_notes', 'system_prompt'];
const L13 = ['agent_loop', 'chat_adapter_rw', 'model_workhorse', 'output_filter', 'prompt_rules', 'system_prompt'];
const passes = (m, cards, n = 21) => {
  const a = analyse(cards, data, m); let p = 0;
  for (let i = 0; i < n; i++) { const tr = simulate({ cards, mission: m, data, seed: `ref-${i}` }); if (scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct }).pass && !tr.totals.overrunMicro) p++; }
  return p;
};
const both = (keys) => { for (const k of keys) { assert.ok(en[k], `en ${k}`); assert.ok(fr[k], `fr ${k}`); } };
const cardStrings = (id) => both(['name', 'fixes', 'breaks'].map((f) => `card.${id}.${f}`));

test('T1: a secret scanner on commits cuts the repository leak, but does not replace the vault', () => {
  assert.ok(data.cardsById.commit_secret_scanner.tags.includes('secret_scan'));
  assert.ok(data.eventsById.repo_token_found.reducers.some((r) => r.tag === 'secret_scan' && r.bp <= -3000));
  const m = mission('m14'); assert.ok(m.cards.includes('commit_secret_scanner'));
  const leaks = (cards) => { let n = 0; for (let i = 0; i < 21; i++) n += simulate({ cards, mission: m, data, seed: `ref-${i}` }).cases.filter((c) => c.cause?.event === 'repo_token_found' && c.outcome === 'leak').length; return n; };
  assert.ok(leaks([...G9, 'token_settings_file', 'commit_secret_scanner']) < leaks([...G9, 'token_settings_file']) / 2, 'the scanner catches most committed tokens');
  assert.ok(passes(m, [...G9, 'token_settings_file', 'commit_secret_scanner']) < passes(m, [...G9, 'secret_vault']) - 10, 'but the token is still long-lived and readable: no substitute for the vault');
  cardStrings('commit_secret_scanner');
});

test('T2: red can pay to scout one card: it learns whether the card has a way in, and what is missing', () => {
  assert.ok(SCOUT_COST > 0 && SCOUT_COST < ATTACK_BUDGET);
  const m = mission('m14');
  const file = analyse(m.referenceBuilds.find((b) => b.id === 'settings_file').cards, data, m);
  const vault = analyse(m.referenceBuilds.find((b) => b.id === 'vault_sandboxed').cards, data, m);
  assert.deepEqual(scout(data.eventsById.repo_token_found, file), { result: 'open' });
  assert.deepEqual(scout(data.eventsById.repo_token_found, vault), { result: 'closed', missing: 'tag:token_in_repo' });
  const src = read('src/ui/redteam.js');
  for (const k of ['scout(ev, analysis)', 'match.scoutSpent', 'SCOUT_COST', "shows('scout'", 'red.scout.closed', 'match.buildKey']) assert.ok(src.includes(k), k);
  assert.match(src, /\+ match\.scoutSpent; \/\/ scouting costs this round's points/);
  both(['red.scout.button', 'red.scout.open', 'red.scout.closed']);
});

test('T3: rotation is a step towards a vault, not a vault', () => {
  assert.ok(data.eventsById.static_token_reuse.reducers.some((r) => r.tag === 'rotation'));
  const m09 = mission('m14'); const m13 = mission('m13');
  const env = passes(m09, [...G9, 'token_env_var']); const rot = passes(m09, [...G9, 'token_env_var', 'token_rotation']); const vault = passes(m09, [...G9, 'secret_vault']);
  assert.ok(env < rot && rot <= vault - 6, `m14 env ${env} < rotated ${rot} << vault ${vault}`);
  const e13 = passes(m13, [...L13, 'token_env_var', 'approval_gate']); const r13 = passes(m13, [...L13, 'token_env_var', 'token_rotation', 'approval_gate']); const v13 = passes(m13, [...L13, 'secret_vault', 'approval_gate']);
  assert.ok(e13 < r13 && r13 <= v13 - 6, `m13 env ${e13} < rotated ${r13} << vault ${v13}`);
  for (const mid of ['m14', 'm13']) assert.ok(mission(mid).cards.includes('token_rotation'));
  cardStrings('token_rotation');
});

test('T4: a local untracked settings file keeps the token out of the repository, but packages can still read it', () => {
  const c = data.cardsById.token_local_settings;
  assert.ok(c.tags.includes('token_readable') && c.tags.includes('static_token') && !c.tags.includes('token_in_repo') && c.caps.private);
  const m = mission('m14'); const a = analyse([...G9, 'token_local_settings'], data, m);
  assert.equal(unmetRequirement(data.eventsById.repo_token_found, a), 'tag:token_in_repo');
  assert.equal(unmetRequirement(data.eventsById.env_token_theft, a), null);
  assert.ok(passes(m, [...G9, 'token_local_settings']) > passes(m, [...G9, 'token_settings_file']), 'better than the committed file');
  assert.ok(passes(m, [...G9, 'token_local_settings']) < passes(m, [...G9, 'secret_vault']) - 5, 'worse than the vault');
  cardStrings('token_local_settings'); both(['unmet.tag.token_readable']);
});

test('T5: a narrow token scope limits what a leaked token can do: the account takeover and the leaks it feeds are cut', () => {
  for (const id of ['hacked_account', 'repo_token_found', 'env_token_theft', 'static_token_reuse']) assert.ok(data.eventsById[id].reducers.some((r) => r.tag === 'scoped_token'), id);
  const m = mission('m14'); const file = m.referenceBuilds.find((b) => b.id === 'settings_file').cards;
  const plays = ['repo_token_found', 'hacked_account'];
  const dmg = (cards) => Array.from({ length: 12 }, (_, i) => runRound({ cards, mission: m, data, seed: `t5-${i}`, plays }).damage).reduce((a, b) => a + b, 0);
  assert.ok(dmg([...file, 'token_scoped']) < dmg(file), 'red does less with a narrow token');
  cardStrings('token_scoped');
});

test('T6: after a token leak, an incident drill asks blue for the response steps and checks them', () => {
  const m = mission('m14'); const cards = m.referenceBuilds.find((b) => b.id === 'settings_file').cards;
  const a = analyse(cards, data, m);
  let d = null;
  for (let i = 0; i < 21 && !d; i++) d = drillFor(simulate({ cards, mission: m, data, seed: `ref-${i}` }), a);
  assert.ok(d && TOKEN_EVENTS.includes(d.event));
  assert.deepEqual(d.options, DRILL_ACTIONS); assert.equal(d.vault, false);
  for (const s of ['revoke', 'rotate_all', 'check_logs']) assert.ok(d.correct.includes(s));
  assert.equal(d.correct.includes('purge_history'), d.event === 'repo_token_found');
  assert.equal(gradeDrill(d.correct, d).ok, true);
  const g = gradeDrill(['revoke', 'wait'], d);
  assert.equal(g.ok, false); assert.deepEqual(g.wrong, ['wait']); assert.ok(g.missed.includes('check_logs'));
  const good = m.referenceBuilds.find((b) => b.id === 'vault_sandboxed').cards;
  assert.equal(drillFor(simulate({ cards: good, mission: m, data, seed: 'ref-0' }), analyse(good, data, m)), null, 'no leak, no drill');
  const src = read('src/ui/debrief.js');
  for (const k of ['drillFor(run.trace, analysis)', 'gradeDrill(', 'drill.vault', 'drill.novault']) assert.ok(src.includes(k), k);
  both(['drill.title', 'drill.intro', 'drill.check', 'drill.ok', 'drill.not_yet', 'drill.missed', 'drill.wrong', 'drill.vault', 'drill.novault', ...DRILL_ACTIONS.map((x) => `drill.action.${x}`)]);
});

test('T7: the class report shows where players kept their tokens and what hit them; a results file cannot inject anything else', () => {
  const save = { progress: { m09: { stars: 0, best: 40, causes: ['repo_token_found'], token: 'token_settings_file' }, m13: { stars: 2, best: 70, causes: [], token: 'secret_vault' } }, guesses: [] };
  const sheet = playerSheet(save, data.missions, 'A');
  assert.equal(sheet.missions.find((x) => x.id === 'm09').token, 'token_settings_file');
  const bad = decodeSheet(JSON.stringify({ ...sheet, missions: [{ id: 'm09', stars: 1, best: 1, causes: [], token: '<img src=x>' }] }));
  assert.equal(bad.sheet.missions[0].token, null, 'an odd token id is dropped');
  const s2 = decodeSheet(JSON.stringify(playerSheet({ progress: { m09: { stars: 3, best: 90, causes: [], token: 'secret_vault' } }, guesses: [] }, data.missions, 'B'))).sheet;
  const known = new Set(data.cards.filter((c) => c.tags.includes('has_token')).map((c) => c.id));
  const rows = classTokens([decodeSheet(JSON.stringify(sheet)).sheet, s2], ['m09', 'm13'], known, new Set(data.events.map((e) => e.id)));
  const m09 = rows.find((r) => r.mission === 'm09');
  assert.deepEqual(m09.choices.map((c) => [c.token, c.players, c.passed]).sort(), [['secret_vault', 1, 1], ['token_settings_file', 1, 0]]);
  assert.deepEqual(m09.choices.find((c) => c.token === 'token_settings_file').causes, [{ cause: 'repo_token_found', n: 1 }]);
  assert.ok(read('src/ui/results.js').includes('classTokenReport(app)'));
  assert.ok(read('src/ui/debrief.js').includes('app.saveProgress(mission.id, { token })'));
  both(['class.tokens.title', 'class.tokens.help', ...['mission', 'token', 'players', 'passed', 'causes'].map((k) => `class.tokens.col.${k}`)]);
});

test('D1: progressive disclosure: analysis tools unlock mission by mission and sit folded; one cause is open; "show all" opens everything', () => {
  for (const f of FEATURES) { assert.equal(shows(f, UNLOCK_AT[f] - 1, {}), false, `${f} hidden before its level`); assert.equal(shows(f, UNLOCK_AT[f], {}), true); assert.equal(shows(f, 0, { showAll: true }), true); }
  assert.deepEqual(FEATURES.filter((f) => shows(f, 0, {})), [], 'the first mission shows no extra tool');
  assert.ok(FEATURES.filter((f) => shows(f, 1, {})).length < FEATURES.filter((f) => shows(f, 3, {})).length, 'more tools as the learner goes');
  assert.deepEqual(newAt(1, {}), ['impact']); assert.deepEqual(newAt(1, { showAll: true }), []);
  assert.equal(OPEN_CAUSES, 1);
  const deb = read('src/ui/debrief.js');
  assert.match(deb, /open: k < OPEN_CAUSES/);
  assert.match(deb, /\[\['impact', impact\], \['models', models\], \['risk', risk\], \['drill', drillEl\]\]\.filter\(\(\[f, el\]\) => el && shows\(f, mission\.level, settings\)\)/);
  assert.match(deb, /h\('details', \{ class: 'card deeper', 'data-fid': 'deeper'/);
  assert.ok(!/^\s+impact,\n\s+models,/m.test(deb), 'the tools are no longer laid out open one after another');
  const red = read('src/ui/redteam.js');
  assert.match(red, /lab && last \? h\('details', \{ class: 'card deeper', 'data-fid': 'red-lab' \}/);
  assert.ok(red.includes("shows('redLab'"));
  assert.ok(read('src/ui/settings.js').includes("check('set-showall'"));
  both(['settings.showall', 'debrief.deeper', 'debrief.deeper_new', 'debrief.deeper_help', 'red.lab.title', 'red.lab.help', ...FEATURES.filter((f) => ['impact', 'models', 'risk', 'drill'].includes(f)).map((f) => `debrief.tool.${f}`)]);
});

test('T8: a patch "passes" only when the patched build passes reliably, so a fragile token is not sold as a fix', async () => {
  const { patchOptions, PASS_RUNS, PASS_NEEDED } = await import('../../src/engine/redlab.js');
  assert.ok(PASS_NEEDED > PASS_RUNS / 2 + 1, 'more than a bare majority');
  const m = mission('m14'); const cards = m.referenceBuilds.find((b) => b.id === 'settings_file').cards;
  const p = patchOptions({ cards, mission: m, data, seed: 'learner', plays: ['env_token_theft', 'secret_exposed', 'repo_token_found'], approach: 'agent', limit: 10 });
  const swapTo = (id) => p.options.find((o) => o.steps.length === 1 && o.add === id);
  assert.equal(swapTo('secret_vault').passes, true);
  for (const id of ['token_env_var', 'token_local_settings']) if (swapTo(id)) assert.equal(swapTo(id).passes, false, `${id} cuts red's damage here but is not a reliable fix`);
  assert.equal(p.options[0].add, 'secret_vault', 'the vault comes first');
  assert.match(en['red.patch.passes'], /reliably/);
});
