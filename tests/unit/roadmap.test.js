// The roadmap for m12 is a plan: keep it complete so that each extension can be picked up as one pull request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../helpers/load-data.mjs';

const doc = readFileSync(new URL('../../docs/ROADMAP_M12.md', import.meta.url), 'utf8');
const { data } = await loadData();

test('roadmap: six extensions, each with story, engine change, data, tests, risk and size', () => {
  const parts = doc.split(/^## E(\d)\. /m).slice(1);
  assert.equal(parts.length / 2, 6);
  for (let i = 0; i < parts.length; i += 2) {
    const body = parts[i + 1];
    for (const label of ['Learner story', 'Engine change', 'Data and strings', 'Tests', 'Risk', 'Size']) assert.ok(body.includes(`**${label}:**`), `E${parts[i]} has "${label}"`);
  }
  assert.deepEqual([...doc.matchAll(/^## E(\d)\./gm)].map((x) => x[1]), ['1', '2', '3', '4', '5', '6']);
  assert.match(doc, /## Order and dependencies/);
});

test('roadmap: what it builds on exists today, and what it adds does not yet', () => {
  for (const c of ['verifier', 'shared_notes', 'eval_set', 'patent_search']) assert.ok(data.cardsById[c], c);
  for (const e of ['false_attribution']) assert.ok(data.eventsById[e], e);
  for (const c of ['confidential_lane', 'query_cache']) assert.ok(!data.cardsById[c], `${c} is planned, not built`);
  for (const e of ['claim_to_wrong_company']) assert.ok(!data.eventsById[e], `${e} is planned, not built`);
  assert.ok(data.eventsById.template_changed && /\(built\)/.test(doc.split('## E2')[0]), 'E1 is built and marked so');
});

test('roadmap: public and generic (no internal names, no keys)', () => {
  assert.ok(!/synapse|\bA4I\b|\bCDI\b/i.test(doc));
  assert.ok(!/(api[_-]?key|secret|token)\s*[:=]/i.test(doc));
});
