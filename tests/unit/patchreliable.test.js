// Regression (walkthrough 3 as blue and red learners): "patch and replay" called a swap a reliable fix when the patched
// build passed only about half its runs. In m09 without its egress allow-list, swapping the allow-list in for the lockfile
// pin cuts red's damage, but the build without the pin passes about one run in two, and 5 of 7 marked it as passing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate } from '../../src/engine/index.js';
import { scoreRun } from '../../src/engine/score.js';
import { patchOptions, PASS_RUNS, PASS_NEEDED } from '../../src/engine/redlab.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const m09 = data.missions.find((x) => x.id === 'm09');
const best = m09.referenceBuilds.find((b) => b.expect.pass).cards;
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const choose = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
const passChance = (p) => { let s = 0; for (let k = PASS_NEEDED; k <= PASS_RUNS; k++) s += choose(PASS_RUNS, k) * p ** k * (1 - p) ** (PASS_RUNS - k); return s; };

test('the pass check is 12 of 15: a coin-flip build almost never passes, a 90% build almost always does', () => {
  assert.equal(PASS_RUNS, 15);
  assert.equal(PASS_NEEDED, 12);
  assert.ok(passChance(0.5) < 0.02, `a build that passes half its runs gets through ${passChance(0.5)}`);
  assert.ok(passChance(0.9) > 0.9, `a build that passes 90% of its runs gets through ${passChance(0.9)}`);
});

test('m09 without its lockfile pin really is a coin flip (so it must not be sold as a fix)', () => {
  const cards = best.filter((c) => c !== 'lockfile_pin');
  const a = analyse(cards, data, m09);
  let ok = 0;
  for (let i = 0; i < 21; i++) if (scoreRun({ trace: simulate({ cards, mission: m09, data, seed: `ref-${i}` }), analysis: a, mission: m09, approach: a.core, reasons: m09.reasonChips.correct }).pass) ok++;
  assert.ok(ok < 18, `passes ${ok} of 21`);
});

test('m09 without the allow-list: adding it passes; swapping it in for the lockfile pin is not called a fix', () => {
  const cards = best.filter((c) => c !== 'egress_allowlist');
  const a = analyse(cards, data, m09);
  const p = patchOptions({ cards, mission: m09, data, seed: 'p1|red2', plays: ['phone_home', 'phone_home', 'phone_home'], approach: a.core, reasons: m09.reasonChips.correct, limit: 10 });
  assert.ok(p.before > 0, 'red does damage through the open egress');
  const add = p.options.find((o) => o.steps.length === 1 && o.add === 'egress_allowlist' && !o.remove);
  assert.ok(add, 'adding the allow-list is offered');
  assert.equal(add.passes, true);
  const swap = p.options.find((o) => o.add === 'egress_allowlist' && o.remove === 'lockfile_pin');
  assert.ok(swap, 'the swap is offered (it does cut the damage)');
  assert.equal(swap.passes, false, 'dropping the lockfile pin leaves a build that passes about half its runs');
});

test('the learner is told the bar: 12 of 15 runs, in both languages and in the PRD', () => {
  for (const l of ['en', 'fr']) assert.match(JSON.parse(read(`data/strings/${l}.json`))['red.patch.passes'], /12/);
  assert.ok(read('docs/PRD.md').includes(`at least ${PASS_NEEDED} of ${PASS_RUNS} runs`));
});
