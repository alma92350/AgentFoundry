// Regression (walkthrough 3 as a blue learner): the debrief listed the reasons that fit a team with the old rule (team
// reasons only), while scoring also counts the mission's own reasons. A player who picked "untrusted text" for a team was
// scored right but told it was not on the list. The debrief now uses the scoring list, and names the player's reasons that
// did not fit, with what each cost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reasonFeedback, correctReasons, WRONG_REASON_PCT, TEAM_REASONS } from '../../src/engine/score.js';
import { loadData } from '../helpers/load-data.mjs';

const { data } = await loadData();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('the debrief list is the scoring list, for every mission and approach', () => {
  for (const m of data.missions) for (const ap of ['agent', 'team', 'workflow', 'tool']) {
    assert.deepEqual(reasonFeedback(m, ap, []).fit, correctReasons(m, ap), `${m.id} ${ap}`);
  }
});

test('for a team, the mission\'s own reasons fit too (not only the team ones)', () => {
  const m = data.missions.find((x) => x.reasonChips.correct.some((r) => r !== 'one_agent_enough' && !(x.reasonChips.team ?? TEAM_REASONS).includes(r)));
  assert.ok(m, 'a mission with its own reasons');
  const own = m.reasonChips.correct.find((r) => r !== 'one_agent_enough' && !(m.reasonChips.team ?? TEAM_REASONS).includes(r));
  const f = reasonFeedback(m, 'team', [own]);
  assert.ok(f.fit.includes(own));
  assert.deepEqual(f.wrong, []);
});

test('the player\'s reasons that do not fit are named, and only those', () => {
  const m = data.missions.find((x) => x.reasonChips.correct.includes('one_agent_enough'));
  assert.ok(m);
  const good = m.reasonChips.correct.find((r) => r !== 'one_agent_enough');
  const f = reasonFeedback(m, 'team', [good, 'one_agent_enough']);
  assert.deepEqual(f.wrong, ['one_agent_enough'], 'one agent is enough argues against a team');
  assert.deepEqual(reasonFeedback(m, 'agent', m.reasonChips.correct).wrong, []);
});

test('the debrief shows both lines, with the cost of a wrong reason, in both languages', () => {
  const src = read('src/ui/debrief.js');
  assert.ok(src.includes('reasonFeedback(mission, run.approach'));
  assert.ok(src.includes("'data-fid': 'reasons-wrong'"));
  assert.ok(src.includes("'data-fid': 'reasons-fit'"));
  assert.ok(!src.includes('TEAM_REASONS'), 'no second copy of the rule');
  for (const l of ['en', 'fr']) {
    const S = JSON.parse(read(`data/strings/${l}.json`));
    assert.match(S['debrief.reasons_wrong'], /\{pct\}/);
    assert.match(S['debrief.reasons_wrong'], /\{list\}/);
  }
  assert.equal(WRONG_REASON_PCT, 20);
});
