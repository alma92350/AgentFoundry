// Learner files: the results file a player exports for the class sheet, and the full save. Both are untrusted on import.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playerSheet, decodeSheet, classTokens, classRows, tokenRecord, sameSheet, stripBom, MAX_SHEET_BYTES } from '../../src/state/classsheet.js';
import { exportSave, importSave, freshSave } from '../../src/state/persist.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const { data } = await loadData();
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const TOKENS = new Set(data.cards.filter((c) => c.tags.includes('has_token')).map((c) => c.id));
const CAUSES = new Set(data.events.map((e) => e.id));
const ids = data.missions.map((m) => m.id);

function fullSave() {
  const s = freshSave();
  for (const id of ids) s.progress[id] = { stars: 3, best: 100, causes: ['repo_token_found', 'env_token_theft', 'static_token_reuse'], token: 'token_local_settings', tokenPass: false, badges: ['lean'], level: 'medium', approach: 'team', built: 'agent' };
  s.guesses = Array.from({ length: 500 }, (_, i) => ({ first: true, ok: i % 2 === 0 }));
  s.learning = { before: { score: 2 }, after: { score: 5 } };
  return s;
}

test('F1: a results file for every mission exports, stays far under the size cap and reads back the same', () => {
  const sheet = playerSheet(fullSave(), data.missions, 'Zoé');
  const text = JSON.stringify(sheet, null, 1); // as the export button writes it
  assert.equal(sheet.missions.length, ids.length);
  assert.ok(text.length < MAX_SHEET_BYTES / 4, `${text.length} bytes`);
  const d = decodeSheet(text);
  assert.ok(d.ok);
  const { app, kind, v, ...body } = sheet; // eslint-disable-line no-unused-vars
  assert.deepEqual(d.sheet, body);
  assert.deepEqual(d.sheet.missions.find((m) => m.id === 'm14'), { id: 'm14', stars: 3, best: 100, causes: ['repo_token_found', 'env_token_theft', 'static_token_reuse'], token: 'token_local_settings', tokenPass: false, level: 'medium', approach: 'team', built: 'agent' });
});

test('F2: a byte-order mark or Windows line ends (a file opened and saved again in an editor) do not break an import', () => {
  const text = JSON.stringify(playerSheet(fullSave(), data.missions, 'A'), null, 1);
  assert.equal(stripBom('﻿x'), 'x');
  assert.ok(decodeSheet('﻿' + text).ok);
  assert.ok(decodeSheet(text.replace(/\n/g, '\r\n')).ok);
  const s = fullSave();
  assert.deepEqual(importSave('﻿' + exportSave(s)), s);
  assert.deepEqual(importSave(exportSave(s).replace(/\n/g, '\r\n')), s);
});

test('F3: the full save keeps everything a learner earned, token records included', () => {
  const s = fullSave(); s.classSheet = [{ name: 'B', missions: [] }]; s.team = [{ name: 'x' }];
  assert.deepEqual(importSave(exportSave(s)), s);
});

test('F4: a results file from before tokens existed still imports; the token report falls back on its stars', () => {
  const old = JSON.stringify({ app: 'agent-foundry', kind: 'results', v: 1, name: 'Old', missions: [{ id: 'm09', stars: 1, best: 50, causes: ['secret_exposed'] }], firstGuesses: 2, firstCorrect: 1, before: null, after: null });
  const d = decodeSheet(old);
  assert.ok(d.ok);
  assert.deepEqual(d.sheet.missions[0], { id: 'm09', stars: 1, best: 50, causes: ['secret_exposed'], token: null, tokenPass: null, level: null, approach: null, built: null }); // a file from before difficulty was recorded
  const withToken = { ...d.sheet, missions: [{ ...d.sheet.missions[0], token: 'credentials_in_context' }] };
  assert.equal(classTokens([withToken], ['m09'], TOKENS, CAUSES)[0].choices[0].passed, 1, 'no tokenPass: stars decide');
});

test('F5: the token report counts how the run with that token went, not the player\'s best run with another token', () => {
  // Passed m14 with the vault, then tried the settings file and failed: the settings file did not pass.
  const s = freshSave();
  s.progress.m14 = { stars: 3, best: 90, token: 'token_settings_file', tokenPass: false, causes: ['repo_token_found'] };
  const d = decodeSheet(JSON.stringify(playerSheet(s, data.missions, 'C')));
  const row = classTokens([d.sheet], ['m14'], TOKENS, CAUSES)[0].choices[0];
  assert.deepEqual([row.token, row.players, row.passed], ['token_settings_file', 1, 0]);
  assert.equal(classRows([d.sheet])[0].passed, 1, 'the mission itself still counts as passed');
});

test('F6: every run that could hold a token records it, so a later run never leaves an earlier token behind', () => {
  const m14 = data.missions.find((m) => m.id === 'm14');
  const m00 = data.missions.find((m) => m.id === 'm00');
  const by = data.cardsById;
  assert.deepEqual(tokenRecord(['agent_loop', 'secret_vault'], m14.cards, by, true), { token: 'secret_vault', tokenPass: true });
  assert.deepEqual(tokenRecord(['agent_loop', 'token_env_var'], m14.cards, by, false), { token: 'token_env_var', tokenPass: false });
  assert.deepEqual(tokenRecord(['agent_loop'], m14.cards, by, false), { token: null, tokenPass: false }, 'a run without a token clears the old one');
  assert.equal(tokenRecord(['agent_loop'], m00.cards, by, true), null, 'no token offered, none used: nothing to record');
  assert.equal(tokenRecord(['secret_vault'], m00.cards, by, true).token, 'secret_vault', 'expert mode: a card the mission does not offer still counts');
  const deb = read('src/ui/debrief.js');
  assert.match(deb, /tokenRecord\(run\.cards, mission\.cards, data\.cardsById, sc\.pass\)/);
  assert.doesNotMatch(deb, /if \(token && /, 'the old write skipped runs without a token');
  // A results file never carries a pass flag for a missing token.
  const s = freshSave(); s.progress.m14 = { stars: 1, best: 40, token: null, tokenPass: false, causes: ['repo_token_found'] };
  assert.deepEqual(playerSheet(s, data.missions).missions[0], { id: 'm14', stars: 1, best: 40, causes: ['repo_token_found'], token: null, tokenPass: null, level: null, approach: null, built: null });
});

test('F7: the same file added twice is one player; two players who share a name stay two', () => {
  const a = decodeSheet(JSON.stringify(playerSheet(fullSave(), data.missions, 'Sam'))).sheet;
  const b = { ...a, firstCorrect: a.firstCorrect - 1 };
  assert.ok(sameSheet(a, decodeSheet(JSON.stringify(playerSheet(fullSave(), data.missions, 'Sam'))).sheet));
  assert.ok(!sameSheet(a, b));
  const ui = read('src/ui/results.js');
  assert.match(ui, /list\.some\(\(x\) => sameSheet\(x, sheet\)\)/);
  for (const s of [en, fr]) assert.match(s['class.dup'], /\{name\}/);
});

test('F8: hostile values in a results file are cut down, never trusted', () => {
  const bad = JSON.stringify({ app: 'agent-foundry', kind: 'results', v: 1, name: '=cmd|x\u0000'.repeat(20), missions: [{ id: 'm14<script>', stars: 99, best: -5, causes: ['<b>', 'repo_token_found'], token: 'Token Vault!', tokenPass: 'yes' }], firstGuesses: 5, firstCorrect: 50 });
  const d = decodeSheet(bad);
  assert.ok(d.ok);
  const m = d.sheet.missions[0];
  assert.deepEqual([m.id.length <= 8, m.stars, m.best, m.causes, m.token, m.tokenPass], [true, 3, 0, ['repo_token_found'], null, null]);
  assert.ok(d.sheet.name.length <= 40 && !/\u0000/.test(d.sheet.name));
  assert.equal(d.sheet.firstCorrect, 5);
  assert.equal(decodeSheet('﻿').ok, false);
  assert.equal(decodeSheet('x'.repeat(MAX_SHEET_BYTES + 1)).reason, 'size');
});
