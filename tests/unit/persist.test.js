import test from 'node:test';
import assert from 'node:assert/strict';
import { load, save, freshSave, migrate, exportSave, importSave, NAMESPACE, MAX_IMPORT_BYTES } from '../../src/state/persist.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };

test('round trip uses the namespaced key', () => {
  const st = mem(); const s = freshSave(); s.progress.m00 = { stars: 2 };
  assert.ok(save(st, s));
  assert.ok([...st.m.keys()].every((k) => k.startsWith(NAMESPACE)));
  assert.deepEqual(load(st), s);
});
test('corrupt JSON falls back to a fresh save', () => {
  const st = mem(); st.setItem(NAMESPACE + 'save', '{nope');
  assert.deepEqual(load(st), freshSave());
});
test('wrong shape falls back to a fresh save', () => {
  const st = mem(); st.setItem(NAMESPACE + 'save', JSON.stringify({ saveVersion: 1, settings: 3 }));
  assert.deepEqual(load(st), freshSave());
});
test('save from a newer version falls back rather than loading', () => {
  const st = mem(); st.setItem(NAMESPACE + 'save', JSON.stringify({ ...freshSave(), saveVersion: 99 }));
  assert.deepEqual(load(st), freshSave());
});
test('migrations run in order', () => {
  const migs = { 1: (s) => ({ ...s, a: 1 }), 2: (s) => ({ ...s, b: s.a + 1 }) };
  const out = migrate({ saveVersion: 1 }, migs, 3);
  assert.deepEqual(out, { saveVersion: 3, a: 1, b: 2 });
});
test('storage that throws does not crash', () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.deepEqual(load(bad), freshSave());
  assert.equal(save(bad, freshSave()), false);
});
test('export then import round trips', () => {
  const s = freshSave(); s.progress.m03 = { stars: 3 };
  assert.deepEqual(importSave(exportSave(s)), s);
});
test('import rejects foreign, oversized and invalid files', () => {
  assert.throws(() => importSave('{"saveVersion":1}'), /not an Agent Foundry save/);
  assert.throws(() => importSave('x'.repeat(MAX_IMPORT_BYTES + 1)), /too large/);
  assert.throws(() => importSave('not json'));
});
