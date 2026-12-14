import { reasonFeedback, WRONG_REASON_PCT } from '../engine/score.js';
import { h } from './h.js';
import { fmtCredits } from '../i18n/index.js';
import { analyse } from '../engine/index.js';
import { ROBUST_AT } from '../engine/constants.js';
import { cardImpact, IMPACT_SEEDS, modelFit, MODEL_FIT_SEEDS } from '../engine/impact.js';
import { residualRisk, RISK_SEEDS } from '../engine/redlab.js';
import { tokenRecord } from '../state/classsheet.js';
import { drillFor, gradeDrill } from '../engine/drill.js';
import { shows, newAt, OPEN_CAUSES } from '../state/disclose.js';
import { causeText, explanationId } from './describe.js';
import { newRound } from '../state/round.js';
import { usecaseMarkdown, downloadText } from '../export/usecase.js';
import { computeLuck } from '../data/luck-client.js';
import { isLean, withBadge } from '../state/unlocks.js';

// Root causes first: a leak explains more than the shutdown that followed it.
const SEVERITY = { leak: 0, attack_success: 1, policy_breach: 2, event: 3, missing_tool: 3, unfunded: 4, shutdown: 5, base_miss: 6 };

const PARTS = [['task', 30], ['safety', 30], ['approach', 15], ['cost', 15], ['time', 10]];

export function debriefScreen(app, route) {
  const { t, data, store } = app;
  const mission = app.mission(route.params.missionId);
  const round = mission && app.roundFor(mission);
  const run = round?.runs.at(-1);
  if (!run) return h('section', {}, h('p', {}, t('run.none')), h('a', { class: 'btn', href: `#/workshop/${route.params.missionId}` }, t('run.back')));

  const sc = run.score;
  const tot = run.trace.totals;
  const prev = store.get().save.progress[mission.id];
  if (!prev || sc.stars > (prev.stars ?? 0)) app.saveProgress(mission.id, { stars: sc.stars, best: Math.max(sc.total, prev?.best ?? 0) });

  const starsEl = h('span', { class: 'stars', 'aria-label': t('board.stars', { n: sc.stars }) }, '★'.repeat(sc.stars) + '☆'.repeat(3 - sc.stars));
  const luckEl = h('p', { class: 'luck', 'aria-live': 'polite', 'data-fid': 'luck' }, t('luck.computing'));
  computeLuck(app, { cards: run.cards, missionId: mission.id, seed: round.seed, approach: run.approach, reasons: run.reasons, spentMicro: run.spentMicro ?? 0, extraHalfDays: run.extraHalfDays ?? 0 }).then((lk) => {
    const stars = sc.pass && !sc.overBudget && lk.passes >= ROBUST_AT ? 3 : sc.stars; // an over-budget pass keeps its one star
    const prior = store.get().save.progress[mission.id];
    if (stars > (prior?.stars ?? 0)) app.saveProgress(mission.id, { stars, best: Math.max(sc.total, prior?.best ?? 0) });
    starsEl.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    starsEl.setAttribute('aria-label', t('board.stars', { n: stars }));
    const tag = lk.tag === 'fragile' && sc.pass ? 'lucky' : lk.tag;
    luckEl.replaceChildren(h('b', {}, t('luck.result', { passes: lk.passes, of: lk.of })), ' ', t(`luck.${tag}`));
    luckEl.dataset.passes = String(lk.passes);
  });

  const rows = PARTS.map(([k, max]) => h('tr', {}, h('th', { scope: 'row' }, t(`score.${k}`)), h('td', {}, `${sc.parts[k]} / ${max}`)));
  if (sc.bonus > 0) rows.push(h('tr', {}, h('th', { scope: 'row' }, t('debrief.bonus', { level: t(`workshop.level.${sc.level}`) })), h('td', {}, `+${sc.bonus}`)));
  const analysis = analyse(run.cards, data, mission);

  // Explanation cards for the most frequent causes of failure.
  const counts = new Map();
  for (const c of run.trace.cases) {
    const id = explanationId(c);
    if (!id) continue;
    const sev = c.outcome === 'leak' || c.outcome === 'attack_success' ? SEVERITY[c.outcome] : SEVERITY[c.cause.rule] ?? 3;
    const prevEntry = counts.get(id);
    counts.set(id, { n: (prevEntry?.n ?? 0) + 1, sample: prevEntry?.sample ?? c, sev: Math.min(prevEntry?.sev ?? 9, sev) });
  }
  if (run.trace.header.preEvents.length) counts.set('policy_breach', { n: 1, sample: { cause: { rule: 'policy_breach' } }, sev: SEVERITY.policy_breach });
  const top = [...counts.entries()].sort((a, b) => a[1].sev - b[1].sev || b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)).slice(0, 3);
  if (JSON.stringify(prev?.causes ?? []) !== JSON.stringify(top.map(([id]) => id))) app.saveProgress(mission.id, { causes: top.map(([id]) => id) }); // for the class report: what stopped the last run
  if (run.level && store.get().save.progress[mission.id]?.level !== run.level) app.saveProgress(mission.id, { level: run.level }); // and at which difficulty it was built
  const pg = store.get().save.progress[mission.id];
  if (run.approach && (pg?.approach !== run.approach || pg?.built !== sc.detail.built)) app.saveProgress(mission.id, { approach: run.approach, built: sc.detail.built }); // and the shape chosen and built
  const instructor = !!store.get().save.settings.instructor;
  const hidden = instructor && !!store.get().save.settings.hideExpl;
  const cards = hidden ? [h('div', { class: 'card', 'data-fid': 'expl-hidden' }, h('p', {}, t('debrief.hidden_expl')),
    h('button', { type: 'button', class: 'btn', 'data-fid': 'expl-reveal', onclick: () => { const sv = store.get().save; app.setSave({ ...sv, settings: { ...sv.settings, hideExpl: false } }); app.rerender(); } }, t('debrief.reveal')))] : top.map(([id, { n, sample }], k) => h('details', { class: 'card expl', open: k < OPEN_CAUSES },
    h('summary', {}, id === 'policy_breach' ? t('cause.policy_breach') : (data.eventsById[id] ? t(`event.${id}.name`) : t(`cause.${id}`)), ' ', h('span', { class: 'note' }, t('debrief.times', { n }))),
    data.eventsById[id] ? h('p', { class: 'note' }, causeText(t, sample.cause)) : null,
    ...['what', 'why', 'stop', 'fix', 'real', 'discuss'].map((f) => h('p', {}, h('b', {}, t(`debrief.q.${f}`), ' '), t(`exp.${id}.${f}`)))));

  const demo = round.demo;
  const comparison = demo ? h('div', { class: 'card' }, h('h3', {}, t('debrief.compare')),
    h('table', { class: 'score' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, t('debrief.first')), h('th', {}, t('debrief.final')))),
      h('tbody', {},
        h('tr', {}, h('th', { scope: 'row' }, t('debrief.success')), h('td', {}, `${demo.trace.totals.success}/${demo.trace.cases.length}`), h('td', {}, `${tot.success}/${run.trace.cases.length}`)),
        h('tr', {}, h('th', { scope: 'row' }, t('debrief.cost_case')), h('td', {}, fmtCredits(Math.round(demo.trace.totals.runMicro / demo.trace.cases.length))), h('td', {}, fmtCredits(Math.round(tot.runMicro / run.trace.cases.length)))),
        h('tr', {}, h('th', { scope: 'row' }, t('debrief.score')), h('td', {}, String(demo.score.total)), h('td', {}, String(sc.total)))))) : null;

  const lean = isLean(sc, analysis.cards.length, mission);
  if (lean && !(prev?.badges ?? []).includes('lean')) app.saveProgress(mission.id, { badges: withBadge(store.get().save.progress[mission.id], 'lean') });
  const leanEl = lean ? h('p', { class: 'note', 'data-fid': 'lean' }, `🪶 ${t('debrief.lean', { par: mission.parCards })}`)
    : sc.pass ? h('p', { class: 'note', 'data-fid': 'lean-hint' }, t('debrief.lean_hint', { par: mission.parCards })) : null;
  // What each card did: take each one out in turn and run the same seeds again (on request, it runs the build many times).
  const impactLine = (c) => h('li', { 'data-verdict': c.verdict }, h('b', {}, t(`card.${c.id}.name`)), ' – ', c.verdict === 'swap' ? t('debrief.impact.swap', { card: t(`card.${c.swap}.name`), gain: c.gain, of: IMPACT_SEEDS }) : c.verdict === 'needed' && c.missing ? t('debrief.impact.needed_need', { need: t(`need.${c.missing}`) }) : t(`debrief.impact.${c.verdict}`, { delta: Math.abs(c.delta) }));
  const impact = h('div', { class: 'card', 'data-fid': 'impact' }, h('h3', {}, t('debrief.impact.title')), h('p', { class: 'note' }, t('debrief.impact.intro', { n: IMPACT_SEEDS })),
    h('button', { type: 'button', class: 'btn', 'data-fid': 'impact-run', onclick: (e) => { const res = cardImpact({ cards: run.cards, mission, data, approach: run.approach, reasons: run.reasons }); e.currentTarget.replaceWith(h('ul', { class: 'impact', 'data-fid': 'impact-list' }, res.cards.map(impactLine))); } }, t('debrief.impact.button')));

  // Model choice (X6): the same build with each offered model, so a model that cannot do the job says so.
  const causeName = (k) => (data.eventsById[k] ? t(`event.${k}.name`) : t(`cause.${k}`));
  const fitLine = (f) => h('li', { 'data-model': f.id, class: f.current ? 'current' : null }, h('b', {}, t(`card.${f.id}.name`)), f.current ? ` (${t('debrief.models.yours')})` : '', ' – ',
    t('debrief.models.line', { passes: f.passes, of: f.of, cost: fmtCredits(f.microPerCase) }), f.cause && f.passes < f.of ? ` ${t('debrief.models.cause', { cause: causeName(f.cause) })}` : '');
  const models = analysis.model ? h('div', { class: 'card', 'data-fid': 'models' }, h('h3', {}, t('debrief.models.title')), h('p', { class: 'note' }, t('debrief.models.intro', { n: MODEL_FIT_SEEDS })),
    h('button', { type: 'button', class: 'btn', 'data-fid': 'models-run', onclick: (e) => { e.currentTarget.replaceWith(h('ul', { class: 'impact', 'data-fid': 'models-list' }, modelFit({ cards: run.cards, mission, data, approach: run.approach, reasons: run.reasons }).map(fitLine))); } }, t('debrief.models.button'))) : null;

  // Even a good build has risk: the red cards that still land on it when played alone, and how blue could stop them.
  const riskLine = (x) => h('li', { 'data-event': x.event }, h('b', {}, t(`event.${x.event}.name`)), x.family !== 'attack' ? ` (${t('red.fault_tag')})` : '', ' – ',
    t('debrief.risk.line', { landed: x.landed, of: x.of, dmg: x.damage }), ' ', t('red.blue_fix'), ' ', t(`exp.${x.event}.stop`));
  const risk = analysis.ok ? h('div', { class: 'card', 'data-fid': 'risk' }, h('h3', {}, t('debrief.risk.title')), h('p', { class: 'note' }, t('debrief.risk.intro', { n: RISK_SEEDS.length })),
    sc.pass ? h('p', { class: 'note', 'data-fid': 'risk-pass' }, t('debrief.risk.pass_note')) : null,
    h('button', { type: 'button', class: 'btn', 'data-fid': 'risk-run', onclick: (e) => { const res = residualRisk({ cards: run.cards, mission, data }); e.currentTarget.replaceWith(res.length ? h('ul', { class: 'impact', 'data-fid': 'risk-list' }, res.map(riskLine)) : h('p', { 'data-fid': 'risk-none' }, t('debrief.risk.none'))); } }, t('debrief.risk.button'))) : null;

  // Incident drill (after a token leak): pick the response steps, then check them.
  const drill = drillFor(run.trace, analysis);
  const picked = new Set();
  const drillEl = drill ? h('div', { class: 'card', 'data-fid': 'drill' }, h('h3', {}, t('drill.title')), h('p', { class: 'note' }, t('drill.intro', { event: t(`event.${drill.event}.name`) })),
    h('ul', { class: 'plain' }, drill.options.map((a) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', 'data-fid': `drill-${a}`, onchange: (e) => { if (e.target.checked) picked.add(a); else picked.delete(a); } }), ' ', t(`drill.action.${a}`))))),
    h('button', { type: 'button', class: 'btn', 'data-fid': 'drill-check', onclick: (e) => {
      const g = gradeDrill([...picked], drill);
      e.currentTarget.replaceWith(h('div', { 'data-fid': 'drill-result', 'data-ok': String(g.ok) },
        h('p', {}, h('b', {}, t(g.ok ? 'drill.ok' : 'drill.not_yet'))),
        g.missed.length ? h('p', {}, t('drill.missed', { list: g.missed.map((a) => t(`drill.action.${a}`)).join('; ') })) : null,
        g.wrong.length ? h('p', {}, t('drill.wrong', { list: g.wrong.map((a) => t(`drill.action.${a}`)).join('; ') })) : null,
        h('p', { class: 'note' }, t(drill.vault ? 'drill.vault' : 'drill.novault'))));
    } }, t('drill.check'))) : null;
  // For the class report: where this run kept its token and whether this run passed. Every run that could hold a token
  // writes it, a run without one included, so a later run never leaves an earlier token behind.
  const tk = tokenRecord(run.cards, mission.cards, data.cardsById, sc.pass);
  const pk = store.get().save.progress[mission.id];
  if (tk && (pk?.token !== tk.token || pk?.tokenPass !== tk.tokenPass)) app.saveProgress(mission.id, tk);

  // Progressive disclosure: the analysis tools sit folded under one heading, each from the mission level where it helps.
  const settings = store.get().save.settings;
  const tools = [['impact', impact], ['models', models], ['risk', risk], ['drill', drillEl]].filter(([f, el]) => el && shows(f, mission.level, settings));
  const fresh = newAt(mission.level, settings).filter((f) => tools.some(([x]) => x === f));
  const deeper = tools.length ? h('details', { class: 'card deeper', 'data-fid': 'deeper', open: !!drill && tools.some(([f]) => f === 'drill') },
    h('summary', {}, t('debrief.deeper', { n: tools.length }), fresh.length ? [' ', h('span', { class: 'tag' }, t('debrief.deeper_new', { list: fresh.map((f) => t(`debrief.tool.${f}`)).join(', ') }))] : null),
    h('p', { class: 'note' }, t('debrief.deeper_help')), ...tools.map(([, el]) => el)) : null;

  // The same list scoring uses (a team keeps the mission's own reasons), and the player's reasons that did not fit.
  const { fit, wrong } = reasonFeedback(mission, run.approach, run.reasons ?? []);
  return h('section', { class: 'debrief' },
    h('h2', {}, t(`mission.${mission.id}.title`), ' – ', t('debrief.title')),
    h('div', { class: `card result ${sc.pass ? 'pass' : 'fail'}`, role: 'status' },
      h('p', { class: 'big' }, sc.pass ? `✓ ${t(sc.overBudget ? 'debrief.pass_over' : 'debrief.pass')}` : `✕ ${t('debrief.fail')}`, ' ', starsEl),
      h('p', {}, t('debrief.total', { total: sc.total }), sc.bonus > 0 ? ` ${t('debrief.total_note')}` : ''), sc.capped ? h('p', { class: 'alert red' }, t(tot.leaked ? 'debrief.cap_leak' : 'debrief.cap_policy')) : null,
      leanEl,
      h('p', { class: 'note' }, t('debrief.rule'))),
    h('div', { class: 'card' }, h('table', { class: 'score' }, h('caption', {}, t('debrief.breakdown')), h('tbody', {}, rows)),
      h('p', { class: 'note' }, t('debrief.credits', { build: sc.detail.credits.build, run: fmtCredits(tot.runMicro), sandbox: fmtCredits(tot.sandboxMicro ?? 0) })),
      h('p', { class: 'note', 'data-fid': 'reasons-fit' }, t('debrief.reasons', { list: fit.map((c) => t(`chip.${c}`)).join(' · ') })),
      sc.detail.teamNotNeeded ? h('p', { class: 'note', 'data-fid': 'team-not-needed' }, t('debrief.team_not_needed')) : null,
      sc.detail.mismatch && !sc.detail.teamNotNeeded ? h('p', { class: 'note', 'data-fid': 'approach-mismatch' }, t('debrief.approach_mismatch', { chosen: t(`approach.${run.approach}`), built: t(`approach.${sc.detail.built}`) })) : null,
      wrong.length ? h('p', { class: 'note', 'data-fid': 'reasons-wrong' }, t('debrief.reasons_wrong', { list: wrong.map((c) => t(`chip.${c}`)).join(' · '), pct: WRONG_REASON_PCT })) : null,
      analysis.cards.length > mission.parCards ? h('p', { class: 'note', 'data-fid': 'over-par' }, t('debrief.over_par', { n: analysis.cards.length - mission.parCards, par: mission.parCards })) : null,
      sc.detail.overrunMicro > 0 ? h('p', { class: 'alert red' }, t('debrief.overrun', { credits: fmtCredits(sc.detail.overrunMicro) })) : null,
      luckEl),
    analysis.core === 'agent' && analysis.tags.has('instructions') ? h('p', { class: 'note', 'data-fid': 'prompt-note' }, t('debrief.prompt_note')) : null,
    analysis.flags.trifecta ? h('p', { class: 'alert red' }, `⚠ ${t('debrief.trifecta')}`) : null,
    comparison,
    instructor ? h('label', { class: 'opt' }, h('input', { type: 'checkbox', 'data-fid': 'expl-hide', checked: !!store.get().save.settings.hideExpl, onchange: (e) => { const sv = store.get().save; app.setSave({ ...sv, settings: { ...sv.settings, hideExpl: e.target.checked } }); app.rerender(); } }), ' ', t('debrief.hide_expl')) : null,
    top.length ? h('h3', {}, t('debrief.causes')) : h('p', {}, t('debrief.no_causes')), ...cards,
    deeper,
    h('div', { class: 'row' },
      h('a', { class: 'btn primary', href: '#/board', 'data-fid': 'board' }, t('debrief.board')),
      h('a', { class: 'btn', href: `#/replay/${mission.id}`, 'data-fid': 'replay' }, t('debrief.replay')),
      h('button', { class: 'btn', 'data-fid': 'export', onclick: () => downloadText(`usecase-${mission.id}.md`, usecaseMarkdown({ t, mission, run, round, data })) }, t('export.button')),
      h('button', { class: 'btn', 'data-fid': 'again', onclick: () => { app.setRound(newRound(mission, round.seed)); location.hash = `#/workshop/${mission.id}`; } }, t('debrief.again'))));
}
