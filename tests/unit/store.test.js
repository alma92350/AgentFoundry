import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../src/state/store.js';

test('set merges and notifies; unsubscribe stops notifications', () => {
  const s = createStore({ a: 1, b: 2 });
  let calls = 0;
  const off = s.subscribe(() => { calls++; });
  s.set({ a: 5 });
  assert.deepEqual(s.get(), { a: 5, b: 2 });
  off(); s.set({ a: 6 });
  assert.equal(calls, 1);
});
