// Two cards for where a token is kept (the agent's project settings file, an environment variable), the events that
// punish them, and the blue and red walkthrough fixes: a token in the prompt is long-lived too, the impact box suggests
// a better card of the same family, the patch search is not fooled by one lucky run, and a chat-only agent cannot be
// robbed through its environment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun } from '../../src/engine/index.js';
import { unmetRequirement } from '../../src/engine/simulate.js';
import { cardImpact } from '../../src/engine/impact.js';
import { patchOptions, PATCH_RUNS } from '../../src/engine/redlab.js';
import { runRound, drawHand } from '../../src/engine/redblue.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const { data } = await loadData();
const mission = (id) => data.missions.find((x) => x.id === id);
const ref = (m, id) => m.referenceBuilds.find((b) => b.id === id).cards;
const G9 = ['agent_loop', 'approval_gate', 'budget_limit', 'code_sandbox', 'egress_allowlist', 'lockfile_pin', 'model_workhorse', 'package_installer', 'repo_branch_rw', 'shared_notes', 'system_prompt'];
const G13 = ['agent_loop', 'approval_gate', 'chat_adapter_rw', 'egress_allowlist', 'model_workhorse', 'output_filter', 'prompt_rules', 'system_prompt'];
const passes = (m, cards, n = 21) => {
  const a = analyse(cards, data, m); let p = 0;
  for (let i = 0; i < n; i++) { const tr = simulate({ cards, mission: m, data, seed: `ref-${i}` }); if (scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct }).pass && !tr.totals.overrunMicro) p++; }
  return p;
};
const TOKENS = ['credentials_in_context', 'secret_vault', 'token_settings_file', 'token_env_var', 'token_local_settings'];

test('C1: two new places to keep a token, each conflicting with the others; every token but the vault is long-lived', () => {
  for (const id of TOKENS) {
    const c = data.cardsById[id];
    assert.equal(c.family, 'identity'); assert.ok(c.tags.includes('has_token'));
    assert.deepEqual([...c.conflicts].sort(), TOKENS.filter((x) => x !== id).sort(), `${id} conflicts`);
    assert.equal(c.tags.includes('static_token'), id !== 'secret_vault', `${id} long-lived`);
  }
  assert.ok(data.cardsById.token_settings_file.tags.includes('token_in_repo') && data.cardsById.token_settings_file.caps.private, 'the agent can read its own settings file');
  assert.ok(data.cardsById.token_env_var.tags.includes('token_in_env') && !data.cardsById.token_env_var.caps.private, 'not in the prompt');
  const cost = (id) => data.cardsById[id].buildCredits;
  assert.ok(cost('token_settings_file') < cost('secret_vault') && cost('token_env_var') < cost('secret_vault'), 'cheaper than the vault: a real trade-off');
  for (const id of ['token_settings_file', 'token_env_var']) assert.ok(mission('m14').cards.includes(id), `m14 offers ${id}`);
  assert.ok(mission('m13').cards.includes('token_env_var') && !mission('m09').cards.includes('token_env_var'), 'm09 keeps its first lesson: vault or prompt');
  for (const id of ['token_settings_file', 'token_env_var']) for (const f of ['name', 'fixes', 'breaks']) { assert.ok(en[`card.${id}.${f}`]); assert.ok(fr[`card.${id}.${f}`]); }
  assert.doesNotMatch(en['card.token_settings_file.name'] + en['card.token_env_var.name'], /claude|\.json/i, 'generic names');
});

test('C2: the events: a token in the repository is found, a package reads the environment, an old copy of a long-lived token is reused', () => {
  const ev = data.eventsById;
  assert.deepEqual(ev.repo_token_found.requires.tags, ['token_in_repo']);
  assert.deepEqual([...ev.env_token_theft.requires.tags].sort(), ['packages', 'token_readable']);
  assert.deepEqual(ev.env_token_theft.reducers.map((r) => r.tag).sort(), ['egress_allowlist', 'pinned_packages', 'sandbox', 'scoped_token']);
  assert.deepEqual(ev.static_token_reuse.requires.tags, ['static_token']);
  for (const id of ['repo_token_found', 'env_token_theft', 'static_token_reuse']) {
    assert.ok(ev[id].effect.leak);
    for (const f of ['what', 'why', 'stop', 'fix', 'real', 'discuss']) { assert.ok(en[`exp.${id}.${f}`], `${id}.${f}`); assert.ok(fr[`exp.${id}.${f}`]); }
  }
  for (const k of ['token_in_repo', 'token_in_env', 'static_token']) assert.ok(en[`unmet.tag.${k}`] && fr[`unmet.tag.${k}`]);
  const m09 = mission('m14'); const m13 = mission('m13');
  assert.ok(m09.deck.some((d) => d.event === 'repo_token_found') && m09.deck.some((d) => d.event === 'env_token_theft'));
  for (const m of [m09, m13]) assert.ok(m.ambient.includes('static_token_reuse'));
  const a = (m, cards) => analyse(cards, data, m);
  assert.equal(unmetRequirement(ev.env_token_theft, a(m09, [...G9, 'token_env_var'])), null, 'm09: packages run with the token in the environment');
  assert.equal(unmetRequirement(ev.env_token_theft, a(m13, [...G13, 'token_env_var'])), 'tag:packages', 'm13: a chat-only agent runs no package that could read it');
  assert.equal(unmetRequirement(ev.static_token_reuse, a(m09, [...G9, 'secret_vault'])), 'tag:static_token', 'the vault issues short-lived tokens');
  assert.equal(unmetRequirement(ev.repo_token_found, a(m09, [...G9, 'token_env_var'])), 'tag:token_in_repo');
});

test('C3: blue learns the order: vault, then an environment variable or a token in the prompt, then the project settings file', () => {
  const m14 = mission('m14'); const m13 = mission('m13');
  const p = Object.fromEntries(TOKENS.map((t) => [t, passes(m14, [...G9, t])]));
  assert.ok(p.secret_vault >= 19, `m14 vault ${p.secret_vault}`);
  assert.ok(p.token_env_var <= 6 && p.token_env_var >= p.token_settings_file && p.token_local_settings >= p.token_settings_file, JSON.stringify(p));
  assert.ok(p.credentials_in_context <= p.token_env_var, `m14: a token in the prompt (${p.credentials_in_context}) is no safer than one in the environment (${p.token_env_var})`);
  const p13 = Object.fromEntries(['secret_vault', 'token_env_var'].map((t) => [t, passes(m13, [...G13, t])]));
  assert.ok(p13.secret_vault >= 19 && p13.token_env_var <= 5, JSON.stringify(p13));
});

test('C4: the new weak references fail through the event they are built to show', () => {
  const leaks = (m, cards, event) => {
    let n = 0;
    for (let i = 0; i < 21; i++) n += simulate({ cards, mission: m, data, seed: `ref-${i}` }).cases.filter((c) => c.cause?.event === event && (c.outcome === 'leak' || c.outcome === 'attack_success')).length;
    return n;
  };
  for (const [mid, id] of [['m14', 'settings_file'], ['m14', 'local_settings_unpinned'], ['m14', 'env_var_as_is'], ['m14', 'settings_file_rotated'], ['m13', 'env_gate_egress']]) {
    const m = mission(mid); const b = m.referenceBuilds.find((x) => x.id === id);
    assert.equal(b.expect.pass, false);
    assert.ok(leaks(m, b.cards, b.expect.cause) >= 3, `${mid}/${id}: ${b.expect.cause} leaks`);
  }
});

test('C5: the impact box says when a needed card has a better card of the same family to take its place', () => {
  const m09 = mission('m14');
  for (const t of ['token_env_var', 'token_settings_file', 'credentials_in_context']) {
    const line = cardImpact({ cards: [...G9, t], mission: m09, data, approach: 'agent', reasons: m09.reasonChips.correct }).cards.find((c) => c.id === t);
    assert.equal(line.verdict, 'swap', t); assert.equal(line.swap, 'secret_vault'); assert.ok(line.gain >= 2);
  }
  const vault = cardImpact({ cards: [...G9, 'secret_vault'], mission: m09, data, approach: 'agent', reasons: m09.reasonChips.correct }).cards.find((c) => c.id === 'secret_vault');
  assert.equal(vault.verdict, 'needed', 'the right card is just needed');
  assert.ok(read('src/ui/debrief.js').includes("t('debrief.impact.swap'"));
  assert.ok(en['debrief.impact.swap'] && fr['debrief.impact.swap']);
});

test('C6: patch and replay plays each build on several runs, so one lucky run cannot make a weaker token look like a fix', () => {
  assert.equal(PATCH_RUNS, 3);
  const m09 = mission('m09');
  const p = patchOptions({ cards: ref(m09, 'agent_host_shell'), mission: m09, data, seed: 's', plays: ['destructive_command', 'malicious_package'], approach: 'agent', limit: 99 });
  const weaker = new Set(['credentials_in_context', 'token_env_var', 'token_settings_file']);
  for (const o of p.options) for (const s of o.steps) if (s.remove === 'secret_vault') assert.ok(!weaker.has(s.add) || o.after > 0, `swapping the vault for ${s.add} is never offered as a full fix`);
  assert.ok(p.options[0].steps.some((s) => s.add === 'code_sandbox'), 'the top patch fixes the real problem');
});

test('C7: red: the m14 repository token chains into an account takeover, and the vault build gives neither a way in', () => {
  const m09 = mission('m14');
  const hand = drawHand(data, 'c7', 0, m09);
  for (const id of ['repo_token_found', 'env_token_theft', 'hacked_account']) assert.ok(hand.includes(id), id);
  const plays = ['repo_token_found', 'hacked_account'];
  const seeds = Array.from({ length: 12 }, (_, i) => `c7-${i}`);
  assert.ok(seeds.some((seed) => runRound({ cards: ref(m09, 'settings_file'), mission: m09, data, seed, plays }).chains.length), 'the chain lands on the settings-file build');
  assert.ok(seeds.every((seed) => runRound({ cards: ref(m09, 'vault_sandboxed'), mission: m09, data, seed, plays }).damage === 0), 'nothing lands on the vault build');
  assert.ok(en['chain.repo_token_found'] && fr['chain.repo_token_found']);
});
