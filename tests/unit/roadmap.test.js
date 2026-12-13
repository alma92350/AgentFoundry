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

// What each extension adds. An extension's heading says "(built)" exactly when what it adds exists.
const ADDS = {
  1: () => !!data.eventsById.template_changed,
  2: () => !!data.eventsById.claim_to_wrong_company,
  3: () => !!data.cardsById.confidential_lane,
  4: () => !!data.cardsById.query_cache,
  5: () => (JSON.parse(readFileSync(new URL('../../data/strings/en.json', import.meta.url), 'utf8'))['redteam.m12.hacked_account'] ?? '') !== '',
  6: () => (JSON.parse(readFileSync(new URL('../../data/strings/en.json', import.meta.url), 'utf8'))['pipeline.title'] ?? '') !== '',
};
test('roadmap: what it builds on exists today, and each heading says "(built)" exactly when its extension exists', () => {
  for (const c of ['verifier', 'shared_notes', 'eval_set', 'patent_search']) assert.ok(data.cardsById[c], c);
  assert.ok(data.eventsById.false_attribution);
  const parts = doc.split(/^## E(\d)\. /m).slice(1);
  for (let i = 0; i < parts.length; i += 2) {
    const n = Number(parts[i]); const heading = parts[i + 1].split('\n')[0];
    assert.equal(/\(built\)/.test(heading), ADDS[n](), `E${n} is ${ADDS[n]() ? '' : 'not '}built and its heading must say so`);
  }
});

test('roadmap: public and generic (no internal names, no keys)', () => {
  assert.ok(!/synapse|\bA4I\b|\bCDI\b/i.test(doc));
  assert.ok(!/(api[_-]?key|secret|token)\s*[:=]/i.test(doc));
});
