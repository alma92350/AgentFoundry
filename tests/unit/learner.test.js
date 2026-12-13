// The learner walkthrough of m00-m12: lessons that could be skipped, misleading results, and the extensions it led to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun } from '../../src/engine/index.js';
import { loadData } from '../helpers/load-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const en = read('data/strings/en.json');
const fr = read('data/strings/fr.json');
const { data } = await loadData();
const mission = (id) => data.missions.find((x) => x.id === id);
const ref = (mid, bid) => mission(mid).referenceBuilds.find((b) => b.id === bid).cards;
const passes = (mid, cards, n = 21) => { const m = mission(mid); const a = analyse(cards, data, m); let p = 0; for (let s = 0; s < n; s++) { const tr = simulate({ cards, mission: m, data, seed: `lw${s}` }); if (scoreRun({ trace: tr, analysis: a, mission: m, approach: a.core, reasons: m.reasonChips.correct.slice(0, 2) }).pass) p++; } return p; };

// ---- I1. m06: the agent must read with someone's rights
test('I1: in m06 leaving out the identity is a missing need, not a free pass', () => {
  const m = mission('m06'); assert.ok(m.needs.includes('tag:runs_as'));
  const cards = ref('m06', 'agent_delegated_manifest').filter((c) => c !== 'delegated_rights');
  const a = analyse(cards, data, m);
  assert.deepEqual(a.missing, ['tag:runs_as']);
  assert.equal(passes('m06', cards, 5), 0);
  for (const id of ['delegated_rights', 'shared_account']) assert.ok(data.cardsById[id].tags.includes('runs_as'), id);
  for (const s of [en, fr]) { assert.ok(s['need.tag:runs_as']); assert.ok(s['unmet.tag.runs_as']); }
});

// ---- I2. m09: the deploy key and the package installer are part of the job
test('I2: in m09 a build without a key or without the package installer misses a need, and pinning matters again', () => {
  const m = mission('m09'); const best = ref('m09', 'agent_sandbox_vault_pinned');
  for (const [drop, need] of [['secret_vault', 'tag:has_token'], ['package_installer', 'reads:packages']]) {
    assert.deepEqual(analyse(best.filter((c) => c !== drop), data, m).missing, [need], drop);
  }
  assert.ok(passes('m09', best.filter((c) => c !== 'lockfile_pin')) <= 15, 'without the pin the malicious packages get in');
  assert.ok(analyse(ref('m09', 'agent_secret_in_context'), data, m).missing.length === 0, 'a key in the context still meets the need (and leaks)');
  for (const s of [en, fr]) assert.ok(s['need.reads:packages']);
});
