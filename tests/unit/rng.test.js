import test from 'node:test';
import assert from 'node:assert/strict';
import { derive, rngFromString } from '../../src/engine/rng.js';
import { fnv1a } from '../../src/engine/hash.js';

test('same key gives the same stream', () => {
  const a = derive('s', 'm00', 3, 'fault', 'x'); const b = derive('s', 'm00', 3, 'fault', 'x');
  assert.deepEqual([a.u32(), a.u32(), a.u32()], [b.u32(), b.u32(), b.u32()]);
});
test('different keys give different streams', () => {
  assert.notEqual(derive('s', 1).u32(), derive('s', 2).u32());
  assert.notEqual(derive('a', 1).u32(), derive('b', 1).u32());
});
test('streams are independent: drawing from one does not move another', () => {
  const x1 = derive('s', 'x'); const y1 = derive('s', 'y');
  const before = y1.u32();
  const x2 = derive('s', 'x'); for (let i = 0; i < 100; i++) x2.u32();
  assert.equal(derive('s', 'y').u32(), before);
  assert.ok(x1);
});
test('known first values are pinned (guards against accidental algorithm changes)', () => {
  const r = rngFromString('agent-foundry');
  assert.deepEqual([r.u32(), r.u32(), r.u32()], [1651826697, 4292975686, 1730204332]);
});
test('bp is in range and roughly uniform', () => {
  const r = derive('uniform');
  let below = 0;
  for (let i = 0; i < 10000; i++) { const v = r.bp(); assert.ok(v >= 0 && v < 10000); if (v < 3000) below++; }
  assert.ok(below > 2700 && below < 3300, `got ${below}`);
});
test('shuffle keeps the elements and is deterministic', () => {
  const arr = [1, 2, 3, 4, 5, 6, 7, 8];
  const a = derive('sh').shuffle(arr); const b = derive('sh').shuffle(arr);
  assert.deepEqual(a, b); assert.deepEqual([...a].sort(), arr);
});
test('fnv1a is stable', () => { assert.equal(fnv1a('abc'), '1a47e90b'); });
