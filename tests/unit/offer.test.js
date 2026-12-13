// Medium difficulty: the approach gives a base kit and each reason ticked adds the cards that answer it, out of the
// mission's own cards. Checked against every mission, with the walkthrough's findings as regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, simulate, scoreRun, REASON_CHIPS, correctReasons } from '../../src/engine/index.js';
import { LEVEL_BONUS, TEAM_REASONS } from '../../src/engine/score.js';
import { referenceCompare, referencePair } from '../../src/engine/redlab.js';
import { mediumOffer, APPROACH_FAMILIES, REASON_CARDS, reasonsFor } from '../../src/data/offer.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('data/strings/en.json'));
const fr = JSON.parse(read('data/strings/fr.json'));
const isTeam = (cards) => cards.some((id) => data.cardsById[id].family === 'multiagent');
const approachOf = (m, cards) => (isTeam(cards) ? 'team' : analyse(cards, data, m).core);
const passing = (m) => m.referenceBuilds.filter((b) => b.expect.pass);
const passes = (cards, m, approach, reasons) => { const a = analyse(cards, data, m); if (!a.ok) return 0; let n = 0; for (let i = 0; i < 21; i++) { const tr = simulate({ cards, mission: m, data, seed: `ref-${i}` }); if (scoreRun({ trace: tr, analysis: a, mission: m, approach, reasons }).pass && !tr.totals.overrunMicro) n++; } return n; };

test('O1: the kit map names real cards, chips, approaches and families', () => {
  assert.deepEqual(Object.keys(APPROACH_FAMILIES).sort(), ['agent', 'script', 'team', 'workflow']);
  const fams = new Set(data.cards.map((c) => (c.family === 'core' ? `core:${c.core}` : c.family)));
  for (const list of Object.values(APPROACH_FAMILIES)) for (const f of list) assert.ok(fams.has(f), f);
  for (const [chip, ids] of Object.entries(REASON_CARDS)) { assert.ok(REASON_CHIPS.includes(chip), chip); for (const id of ids) assert.ok(data.cardsById[id], id); }
  assert.deepEqual(reasonsFor('repo_branch_rw'), ['high_damage']);
  assert.deepEqual(reasonsFor('agent_loop'), []);
});

test('O2: on every mission, the right approach and reasons show every card of each passing reference build', () => {
  for (const m of data.missions) for (const b of passing(m)) {
    const ap = approachOf(m, b.cards);
    const kit = mediumOffer(data, ap, correctReasons(m, ap), m.cards);
    assert.deepEqual(b.cards.filter((id) => !kit.has(id)), [], `${m.id} ${b.id} (${ap})`);
  }
});

test('O3: past the tutorial, the approach alone hides cards every passing build needs: the reasons matter', () => {
  for (const m of data.missions.filter((x) => x.level >= 1)) for (const b of passing(m)) {
    const bare = mediumOffer(data, approachOf(m, b.cards), [], m.cards);
    assert.ok(b.cards.some((id) => !bare.has(id)), `${m.id} ${b.id}`);
  }
});

test('O4: a wrong approach hides cards the right build needs; an agent never sees the team cards', () => {
  for (const m of data.missions) for (const b of passing(m)) {
    const own = approachOf(m, b.cards);
    for (const ap of Object.keys(APPROACH_FAMILIES).filter((x) => x !== own && !(own === 'agent' && x === 'team'))) {
      const kit = mediumOffer(data, ap, correctReasons(m, ap), m.cards);
      assert.ok(b.cards.some((id) => !kit.has(id)), `${m.id} ${b.id} under ${ap}`);
    }
  }
  for (const id of ['m11', 'm15']) { const m = data.missionsById[id]; const kit = mediumOffer(data, 'agent', [...REASON_CHIPS], m.cards); assert.ok(![...kit].some((c) => data.cardsById[c].family === 'multiagent'), id); }
});

test('O5: no approach shows nothing; the kit comes from the mission, unless the whole catalogue is asked for', () => {
  const m = data.missionsById.m00;
  assert.equal(mediumOffer(data, null, ['cost'], m.cards).size, 0);
  const kit = mediumOffer(data, 'script', m.reasonChips.correct, m.cards);
  assert.ok([...kit].every((id) => m.cards.includes(id)));
  assert.deepEqual([...kit].sort(), ['budget_limit', 'file_reader', 'file_writer', 'script_app']);
  assert.ok(mediumOffer(data, 'script', m.reasonChips.correct).size > kit.size);
});

test('O6: walkthrough regression: forgetting "it reads text from strangers" on mission 8 hides the protections, and the build fails', () => {
  const m = data.missionsById.m08; const b = passing(m)[0];
  const rs = correctReasons(m, 'agent').filter((x) => x !== 'untrusted_text');
  const kit = mediumOffer(data, 'agent', rs, m.cards);
  const left = b.cards.filter((id) => kit.has(id));
  assert.ok(left.length < b.cards.length);
  assert.ok(passes(left, m, 'agent', rs) <= 5);
  assert.ok(passes(b.cards, m, 'agent', correctReasons(m, 'agent')) >= 19);
});

test('O7: a team keeps the mission\'s own risks among its right reasons (not "one agent is enough")', () => {
  const m = data.missionsById.m11;
  const team = correctReasons(m, 'team');
  for (const r of [...TEAM_REASONS, 'untrusted_text', 'high_damage', 'open_ended']) assert.ok(team.includes(r), r);
  assert.ok(!correctReasons(data.missionsById.m15, 'team').includes('one_agent_enough'));
  assert.deepEqual(correctReasons(m, 'agent'), m.reasonChips.correct);
  const b = passing(m)[0]; const a = analyse(b.cards, data, m);
  const tr = simulate({ cards: b.cards, mission: m, data, seed: 'ref-0' });
  const pts = (reasons) => scoreRun({ trace: tr, analysis: a, mission: m, approach: 'team', reasons }).parts.approach;
  assert.equal(pts(['parallel_parts', 'untrusted_text', 'high_damage']), pts(['parallel_parts', 'second_opinion']), 'ticking the risk reasons a team needs costs nothing');
});

test('O8: medium is the default and comes before the approach; a build from outside the kit earns no medium bonus', () => {
  assert.equal(LEVEL_BONUS.medium_all, 0);
  assert.ok(LEVEL_BONUS.medium > 0);
  const w = read('src/ui/workshop.js');
  assert.match(w, /export const DEFAULT_LEVEL = 'medium'/);
  assert.match(read('src/state/persist.js'), /choiceLevel: 'medium'/);
  assert.ok(w.indexOf('root.append(levelBox);') < w.indexOf('root.append(approachCard('), 'the difficulty is above the approach');
  assert.equal((w.match(/root\.append\(approachCard\(/g) ?? []).length, 1);
  assert.match(w, /mediumOffer\(data, round\.approach, round\.reasons, mission\.cards\)/);
  assert.match(w, /const offKit = !!kit && round\.cards\.some\(\(id\) => !kit\.has\(id\)\)/);
  assert.match(w, /const runLevel = level === 'medium' && \(showAll \|\| offKit\) \? 'medium_all' : level/);
  assert.match(w, /deploy\(round, mission, data, instructor, runLevel\)/);
  // Regression (deploy smoke test): medium folded every category, as it did when it listed the whole catalogue, so
  // the kit's cards were hidden. The kit starts open; only "show all" starts folded.
  assert.match(w, /const isOpen = openFam\.has\(key\) \? openFam\.get\(key\) : !showAll;/);
  assert.doesNotMatch(w, /: level !== 'medium';/);
  assert.match(w, /c\.family === fam && \(offered\.has\(c\.id\) \|\| round\.cards\.includes\(c\.id\)\)/, 'a placed card stays listed so it can be removed');
  for (const s of [en, fr]) for (const k of ['workshop.show_all', 'workshop.kit_note', 'workshop.kit_none', 'workshop.off_kit', 'workshop.no_bonus_all', 'workshop.no_bonus_off', 'workshop.level.medium_all']) assert.ok(s[k], k);
  assert.match(en['approach.title'], /^2\./); assert.match(en['workshop.level.title'], /^1\./);
});

test('O9: red lab: the weak reference says why it fails the mission anyway, so less damage does not read as a better build', () => {
  const m = data.missionsById.m00; const { best } = referencePair(m, data);
  const rows = referenceCompare({ cards: best.cards, mission: m, data, seed: 'w1', plays: ['format_change'] });
  const weak = rows.find((x) => x.role === 'weak'); const bestRow = rows.find((x) => x.role === 'best');
  assert.ok(bestRow.damage > weak.damage, 'the brittle script meets its fault; the weak build gives red little to hit');
  assert.equal(weak.fails, 'wrong_folder'); assert.equal(bestRow.fails, null);
  for (const mm of data.missions) { const { weak: w } = referencePair(mm, data); if (!w) continue; const c = w.expect.cause ?? 'fails';
    if (!data.eventsById[c]) for (const s of [en, fr]) assert.ok(s[`red.ref.cause.${c}`], `${mm.id}: ${c}`); }
  assert.match(read('src/ui/redteam.js'), /x\.fails \? \[' ', h\('span', \{ class: 'note', 'data-fid': 'red-ref-fails' \}, t\('red\.ref\.fails'/);
});
