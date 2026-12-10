import test from 'node:test';
import assert from 'node:assert/strict';
import { createT, fmtCredits, fmtDays } from '../../src/i18n/index.js';

test('interpolates and marks missing keys', () => {
  const t = createT({ a: 'Hello {name}, {n} left' });
  assert.equal(t('a', { name: 'you', n: 0 }), 'Hello you, 0 left');
  assert.equal(t('a'), 'Hello {name}, {n} left');
  assert.equal(t('nope'), '⟦nope⟧');
});
test('formats credits and days', () => {
  assert.equal(fmtCredits(300000), '3'); assert.equal(fmtCredits(150000), '1.50');
  assert.equal(fmtDays(4), '2'); assert.equal(fmtDays(3), '1.5');
});
