// Save backup: the learner downloads everything this device holds and restores it, here or on another device.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportSave, restoreSave, backupSummary, freshSave, BACKUP_FILE, MAX_IMPORT_BYTES, SAVE_VERSION } from '../../src/state/persist.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));

function played() {
  const s = freshSave();
  s.progress = { m00: { stars: 3, best: 95 }, m01: { stars: 1, best: 60 }, m02: { stars: 0, best: 30 }, m14: { stars: 2, best: 80, token: 'secret_vault', tokenPass: true } };
  s.settings.locale = 'fr'; s.settings.showAll = true;
  s.custom = [{ mission: { id: 'c01' } }];
  s.classSheet = [{ name: 'A', missions: [], firstGuesses: 0, firstCorrect: 0, before: null, after: null }]; // a class sheet as imported (decodeSheet)
  s.guesses = [{ first: true, ok: true }];
  return s;
}

test('B1: a backup restores exactly what was downloaded', () => {
  const s = played();
  assert.deepEqual(restoreSave(exportSave(s)), s);
  assert.equal(BACKUP_FILE, 'agent-foundry-save.json');
});

test('B2: a partial or older backup is filled in from a fresh save, so the game never meets a missing list', () => {
  const thin = JSON.stringify({ app: 'agent-foundry', saveVersion: SAVE_VERSION, settings: { locale: 'fr' }, progress: { m00: { stars: 2 } } });
  const r = restoreSave(thin);
  const f = freshSave();
  assert.deepEqual(r.progress, { m00: { stars: 2 } });
  assert.equal(r.settings.locale, 'fr');
  assert.equal(r.settings.volume, f.settings.volume, 'missing settings take their defaults');
  for (const k of ['custom', 'team', 'classSheet']) assert.ok(Array.isArray(r[k]), k);
  assert.deepEqual(r.learning, {});
  const odd = restoreSave(JSON.stringify({ app: 'agent-foundry', saveVersion: 1, settings: {}, progress: {}, custom: 'x', team: 5, classSheet: null, learning: 'y' }));
  assert.deepEqual([odd.custom, odd.team, odd.classSheet, odd.learning], [[], [], [], {}]);
});

test('B3: a file that is not a save, a damaged one, a newer one or an oversized one is refused', () => {
  assert.throws(() => restoreSave('{"app":"agent-foundry","kind":"results","v":1,"missions":[]}'));
  assert.throws(() => restoreSave(exportSave(played()).slice(0, 50)));
  assert.throws(() => restoreSave(JSON.stringify({ app: 'agent-foundry', ...freshSave(), saveVersion: SAVE_VERSION + 1 })));
  assert.throws(() => restoreSave('x'.repeat(MAX_IMPORT_BYTES + 1)), /too large/);
  assert.throws(() => restoreSave('{"saveVersion":1,"settings":{},"progress":{}}'), /not an Agent Foundry save/);
  assert.ok(restoreSave('﻿' + exportSave(played())), 'a byte-order mark is fine');
});

test('B4: before a restore the learner sees what the backup holds; odd values cannot inflate it', () => {
  assert.deepEqual(backupSummary(played()), { passed: 3, stars: 6, custom: 1 });
  assert.deepEqual(backupSummary(freshSave()), { passed: 0, stars: 0, custom: 0 });
  assert.deepEqual(backupSummary({ progress: { a: { stars: 99 }, b: null, c: { stars: '3' } }, custom: 'x' }), { passed: 1, stars: 3, custom: 0 });
});

test('B5: settings has the backup box: download, restore file, then a confirm that replaces the progress and reloads', () => {
  const src = read('src/ui/settings.js');
  assert.match(src, /backupBox\(app\)\)\);/, 'the box is in the settings panel');
  assert.match(src, /downloadText\(BACKUP_FILE, exportSave\(store\.get\(\)\.save\)\)/);
  assert.match(src, /f\.size > MAX_IMPORT_BYTES/);
  assert.match(src, /next = restoreSave\(text\)/);
  // Nothing is replaced until the learner confirms.
  const confirmAt = src.indexOf("'data-fid': 'backup-confirm'");
  assert.ok(confirmAt > 0 && src.indexOf('app.setSave(next)') > confirmAt, 'setSave only inside the confirm button');
  assert.ok(src.indexOf('location.reload()', confirmAt) > confirmAt, 'reload after a restore so custom missions are checked again');
  assert.ok(!/innerHTML/.test(src));
  // Custom missions in a restored save go through the same check as any stored save at start.
  assert.match(read('src/main.js'), /checkMission\(JSON\.stringify\(w\)/);
});

test('B6: every backup string exists in both languages, and the confirm text shows the counts', () => {
  const keys = ['title', 'help', 'download', 'restore', 'found', 'confirm', 'cancel', 'cancelled', 'err.size', 'err.format'].map((k) => `backup.${k}`);
  for (const s of [en, fr]) for (const k of keys) assert.ok(s[k], k);
  for (const s of [en, fr]) for (const p of ['{passed}', '{stars}', '{custom}']) assert.ok(s['backup.found'].includes(p), p);
  assert.match(en['backup.help'], /no password or key/);
});
