// Regression: every red round of a match used the mission's seed, so pressing the same card again on the same
// build rolled the same dice and always gave the same result. Each round now draws its own cases, and a match
// can still be replayed exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runRound, roundSeed } from '../../src/engine/redblue.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const m17 = data.missions.find((x) => x.id === 'm17');
const weak = m17.referenceBuilds.find((r) => r.id === 'agent_no_db').cards;
const play = (round) => runRound({ cards: weak, mission: m17, data, seed: 'rt1', plays: ['context_overflow'], round });
const shape = (r) => r.results.map((x) => `${x.i}:${x.outcome}`).join(' ');

test('RS1: round 0 keeps the mission seed; later rounds each get their own', () => {
  assert.equal(roundSeed('s', 0), 's');
  assert.equal(roundSeed('s'), 's');
  const seeds = new Set([0, 1, 2, 3, 4].map((n) => roundSeed('s', n)));
  assert.equal(seeds.size, 5);
});

test('RS2: the same round on the same build replays exactly', () => {
  for (const n of [0, 1, 3]) assert.equal(shape(play(n)), shape(play(n)));
  assert.equal(shape(runRound({ cards: weak, mission: m17, data, seed: 'rt1', plays: ['context_overflow'] })), shape(play(0)));
});

test('RS3: pressing the same card again is a new try, not a replay of the last round', () => {
  const rounds = [0, 1, 2, 3, 4, 5].map(play);
  assert.ok(new Set(rounds.map(shape)).size > 1, 'all rounds gave the same cases and outcomes');
  assert.ok(new Set(rounds.map((r) => r.damage)).size > 1, 'all rounds did the same damage');
});

test('RS4: the red-team screen numbers its rounds and passes the number on', () => {
  const src = readFileSync(new URL('../../src/ui/redteam.js', import.meta.url), 'utf8');
  assert.match(src, /round: n\b/);
  assert.match(src, /const n = match\.log\.length/);
  assert.doesNotMatch(src, /runRound\(\{[^}]*seed: round\.seed, plays \}\)/);
});

// Walkthrough as red and blue learners, after the per-round seed.
const src = readFileSync(new URL('../../src/ui/redteam.js', import.meta.url), 'utf8');
const en = JSON.parse(readFileSync(new URL('../../data/strings/en.json', import.meta.url), 'utf8'));
const fr = JSON.parse(readFileSync(new URL('../../data/strings/fr.json', import.meta.url), 'utf8'));

test('RS5: the lab replays the cases of the round just shown, not those of round 0', async () => {
  const { referenceCompare } = await import('../../src/engine/redlab.js');
  for (const n of [1, 2, 3]) {
    const yours = referenceCompare({ cards: weak, mission: m17, data, seed: roundSeed('rt1', n), plays: ['context_overflow'] }).find((x) => x.role === 'yours');
    assert.equal(yours.damage, play(n).damage, `round ${n}`);
  }
  assert.match(src, /const lastSeed = last \? roundSeed\(round\.seed, last\.round \?\? match\.log\.length - 1\)/);
  assert.match(src, /referenceCompare\(\{[^}]*seed: lastSeed/);
  assert.match(src, /patchOptions\(\{[^}]*seed: lastSeed/);
  assert.doesNotMatch(src, /seed: round\.seed, plays: last\.plays/);
});

test('RS6: every result names its round, so a learner sees that pressing again is a new try', () => {
  assert.match(src, /'red-round'.*t\('red\.result\.round', \{ n: \(last\.round \?\? match\.log\.length - 1\) \+ 1 \}\)/);
  for (const s of [en, fr]) assert.match(s['red.result.round'], /\{n\}/);
});

test('RS7: a round played against an earlier build says so, and blue can go and patch', () => {
  assert.match(src, /build: match\.buildKey/);
  assert.match(src, /staleBuild = !!last && last\.build !== undefined && last\.build !== match\.buildKey/);
  assert.match(src, /'red-stale'/);
  assert.match(src, /last\.damage > 0 && !staleBuild \? .*#\/workshop\/\$\{mission\.id\}.*'red-to-workshop'/);
  for (const k of ['red.result.stale', 'red.to_workshop']) { assert.ok(en[k], k); assert.ok(fr[k], k); }
});

test('RS8: the patch button does not promise one-card patches only (two-card patches are offered too)', () => {
  assert.doesNotMatch(en['red.patch.button'], /one-card/i);
  assert.doesNotMatch(fr['red.patch.button'], /d'une carte/);
});
