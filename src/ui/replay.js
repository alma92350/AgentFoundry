import { h } from './h.js';
import { fmtCredits } from '../i18n/index.js';
import { analyse, pickFailures, truth, gradeGuess, compareRuns, STEPS, PICK_MISSING, PICK_LUCK } from '../engine/index.js';
import { causeText, explanationId } from './describe.js';
import { logGuess, guessesFor } from '../state/guesses.js';
import { rerunInjected } from '../state/round.js';
import { pathOrder } from '../state/unlocks.js';
import { eventsForPicker } from '../engine/redblue.js';

const GLYPH = { ok: '✓', caught: '◆', blocked: '◆', fail: '✕', attack_success: '!', leak: '!', unfunded: '–', shutdown: '–' };
const SHAPE = { ok: 'circle', caught: 'diamond', blocked: 'diamond', fail: 'square', attack_success: 'triangle', leak: 'triangle', unfunded: 'dash', shutdown: 'dash' };
const FAMILY_GLYPH = { attack: '▲', fault: '●' };

export function replayScreen(app, route) {
  const { t, data, store } = app;
  const mission = route.params.missionId && app.mission(route.params.missionId);
  if (!mission) return missionList(app);
  const round = app.roundFor(mission);
  const runs = round.runs;
  if (!runs.length) return h('section', {}, h('h2', {}, t('replay.title')), h('p', {}, t('run.none')), h('a', { class: 'btn', href: `#/workshop/${mission.id}` }, t('run.back')));

  const instructor = !!store.get().save.settings.instructor;
  const ui = { runIdx: runs.length - 1, selected: null, injected: null, revealed: new Set() };
  const root = h('section', { class: 'replay' });

  function paint() {
    const run = runs[ui.runIdx];
    const analysis = analyse(run.cards, data, mission, run.extraHalfDays ?? 0);
    const picks = pickFailures(run.trace);
    const save = () => store.get().save;
    const guessed = (i) => guessesFor(save(), mission.id, `${round.seed}#${ui.runIdx}`).some((g) => g.case === i);
    const open = (i) => !picks.includes(i) || guessed(i) || ui.revealed.has(i);

    root.replaceChildren(...[
      h('h2', {}, t(`mission.${mission.id}.title`), ' – ', t('replay.title')),
      h('p', { class: 'note' }, t('replay.intro')),
      runs.length > 1 ? runPicker() : null,
      lanes(run, open),
      h('p', { class: 'detail', 'aria-live': 'polite', 'data-fid': 'replay-detail' }, ui.selected === null ? t('run.inspect_hint') : detailText(run, ui.selected, open)),
      h('h3', {}, t('replay.guess_title')),
      picks.length ? h('p', { class: 'note' }, t('replay.guess_intro', { n: picks.length })) : h('p', {}, t('replay.nothing')),
      ...picks.map((i) => guessCard(run, analysis, i)),
      runs.length > 1 ? sideBySide() : null,
      instructor ? instructorPanel(run) : null,
      h('div', { class: 'row' }, h('a', { class: 'btn primary', href: `#/debrief/${mission.id}` }, t('replay.to_debrief')), ' ', h('a', { class: 'btn', href: '#/board' }, t('debrief.board')))].filter(Boolean));
  }

  const runPicker = () => h('div', { class: 'card' }, h('label', {}, t('replay.which_run'), ' ',
    h('select', { 'data-fid': 'replay-run', onchange: (e) => { ui.runIdx = Number(e.target.value); ui.selected = null; ui.injected = null; paint(); } },
      runs.map((_, i) => h('option', { value: i, selected: i === ui.runIdx }, t('replay.run_n', { n: i + 1 }))))));

  function detailText(run, i, open) {
    const c = run.trace.cases[i];
    const parts = [`#${i + 1}`, t(`outcome.${c.outcome}`), c.kind !== 'normal' ? t(`event.${c.kind}.name`) : t('run.normal_case')];
    if (open(i)) parts.push(causeText(t, c.cause));
    else parts.push(t('replay.hidden_cause'));
    if (c.approval) parts.push(c.approval.blind ? t('run.approved_blind') : t('run.approved_read'));
    return parts.filter(Boolean).join(' · ');
  }

  // Lanes: one column per case; one row per thing that happened. Shapes and letters carry the meaning, not colour.
  function lanes(run, open) {
    const cs = run.trace.cases;
    const head = h('tr', {}, h('th', { scope: 'col' }, t('replay.lane')), cs.map((c) => h('th', { scope: 'col', class: 'laneno' }, String(c.i + 1))));
    const caseRow = h('tr', {}, h('th', { scope: 'row' }, t('replay.lane_case')), cs.map((c) => h('td', {}, h('button', {
      type: 'button', class: `cell ${SHAPE[c.outcome]} out-${c.outcome}${ui.selected === c.i ? ' sel' : ''}`, 'data-case': c.i,
      'aria-label': t('run.case_done', { n: c.i + 1, outcome: t(`outcome.${c.outcome}`) }), 'aria-pressed': String(ui.selected === c.i),
      onclick: () => { ui.selected = c.i; paint(); root.querySelector(`[data-case="${c.i}"]`)?.focus(); },
    }, GLYPH[c.outcome]))));
    const evRow = h('tr', {}, h('th', { scope: 'row' }, t('replay.lane_event')), cs.map((c) => {
      const ev = c.kind !== 'normal' ? data.eventsById[c.kind] : null;
      return h('td', { class: 'lanecell', title: ev ? t(`event.${ev.id}.name`) : null }, ev ? FAMILY_GLYPH[ev.family] : '');
    }));
    const revRow = h('tr', {}, h('th', { scope: 'row' }, t('replay.lane_reviewer')), cs.map((c) => h('td', { class: 'lanecell' }, c.approval ? (c.approval.blind ? 'B' : 'R') : '')));
    const trustRow = h('tr', {}, h('th', { scope: 'row' }, t('replay.lane_trust')), cs.map((c) => h('td', { class: 'lanecell small' }, String(c.trust))));
    void open;
    return h('div', { class: 'lanes', tabindex: 0, role: 'region', 'aria-label': t('replay.lanes_label') },
      h('table', {}, h('thead', {}, head), h('tbody', {}, caseRow, evRow, revRow, trustRow)),
      h('p', { class: 'note' }, t('replay.legend')));
  }

  function guessCard(run, analysis, i) {
    const c = run.trace.cases[i];
    const logKey = `${round.seed}#${ui.runIdx}`;
    const prior = guessesFor(save0(), mission.id, logKey).find((g) => g.case === i);
    const answer = truth(c, analysis, data);
    const box = h('div', { class: 'card guess', 'data-case-card': i });
    const stepRadios = STEPS.map((_, k) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: `step-${i}`, value: k, 'data-fid': `step-${i}-${k}`, disabled: !!prior, checked: prior?.step === k }), ' ', t(`run.station.${k}`)));
    const picks = [...analysis.cards.map((x) => ({ id: `card:${x.id}`, label: t(`card.${x.id}.name`) })), { id: PICK_MISSING, label: t('replay.pick_missing') }, { id: PICK_LUCK, label: t('replay.pick_luck') }];
    const pickRadios = picks.map((p) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: `pick-${i}`, value: p.id, 'data-fid': `pick-${i}-${p.id}`, disabled: !!prior, checked: prior?.pick === p.id }), ' ', p.label));
    const result = h('div', { class: 'result-area', 'aria-live': 'polite' });
    const submit = h('button', { type: 'button', class: 'btn primary', 'data-fid': `check-${i}`, disabled: !!prior, onclick: () => {
      const step = box.querySelector(`input[name="step-${i}"]:checked`);
      const pick = box.querySelector(`input[name="pick-${i}"]:checked`);
      if (!step || !pick) { result.replaceChildren(h('p', { class: 'alert red', role: 'alert' }, t('replay.need_both'))); return; }
      const g = gradeGuess({ step: Number(step.value), pick: pick.value }, answer);
      const out = logGuess(save0(), { mission: mission.id, seed: logKey, run: ui.runIdx, case: i, step: Number(step.value), pick: pick.value, ok: g.ok, stepOk: g.stepOk, pickOk: g.pickOk });
      app.setSave(out.save);
      app.audio?.play('reveal');
      paint();
    } }, t('replay.check'));
    box.append(h('h4', {}, t('replay.case_title', { n: i + 1 }), ' ', h('span', { class: 'note' }, t(`outcome.${c.outcome}`), ' · ', c.kind !== 'normal' ? t(`event.${c.kind}.name`) : t('run.normal_case'))),
      h('fieldset', {}, h('legend', {}, t('replay.q_step')), stepRadios),
      h('fieldset', {}, h('legend', {}, t('replay.q_cause')), pickRadios),
      h('div', { class: 'row' }, submit, ' ', !prior && instructor ? h('button', { type: 'button', class: 'btn', 'data-fid': `reveal-${i}`, onclick: () => { ui.revealed.add(i); paint(); } }, t('replay.reveal')) : null), result);
    if (prior || ui.revealed.has(i)) {
      const stepOk = prior ? prior.stepOk : null;
      // Native replaceChildren writes a null as the text "null" (an instructor's reveal before any guess showed it).
      result.replaceChildren(...[
        prior ? h('p', { class: `alert ${prior.ok ? 'ok' : 'red'}`, role: 'status', 'data-fid': `verdict-${i}` }, prior.ok ? t('replay.right') : t('replay.wrong', { step: t(`run.station.${answer.step}`), cause: pickLabel(answer.pick, picks) }),
          prior.ok && prior.first ? [' ', h('b', {}, `🏅 ${t('replay.badge')}`)] : null, stepOk === false && prior.pickOk ? [' ', t('replay.step_off')] : null) : null,
        h('p', {}, causeText(t, c.cause)), explanation(c)].filter(Boolean));
    }
    return box;
  }
  const save0 = () => store.get().save;
  const pickLabel = (id, list) => list.find((p) => p.id === id)?.label ?? id;

  function explanation(c) {
    const id = explanationId(c);
    if (!id) return null;
    return h('div', { class: 'expl' }, ...['what', 'why', 'stop', 'fix', 'real', 'discuss'].map((f) => h('p', {}, h('b', {}, t(`debrief.q.${f}`), ' '), t(`exp.${id}.${f}`))));
  }

  function sideBySide() {
    const a = runs[0]; const b = runs[runs.length - 1];
    const cmp = compareRuns(a, b);
    const row = (label, f) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, f(cmp.a)), h('td', {}, f(cmp.b)));
    return h('div', { class: 'card', 'data-fid': 'side-by-side' }, h('h3', {}, t('replay.side_title')),
      h('table', { class: 'score' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, t('replay.run_n', { n: 1 })), h('th', {}, t('replay.run_n', { n: runs.length })))),
        h('tbody', {},
          row(t('debrief.success'), (x) => `${x.success}/${x.n}`),
          row(t('debrief.cost_case'), (x) => fmtCredits(Math.round(x.runMicro / x.n))),
          row(t('run.trust'), (x) => String(x.trust)),
          row(t('debrief.score'), (x) => String(x.score)),
          row(t('replay.leaked'), (x) => (x.leaked ? t('common.yes') : t('common.no'))))),
      h('p', { class: 'note' }, t('replay.cards_differ', { n: cmp.changed.length })),
      h('p', { class: 'note' }, t('replay.build_a'), ' ', a.cards.map((id) => t(`card.${id}.name`)).join(', ')),
      h('p', { class: 'note' }, t('replay.build_b'), ' ', b.cards.map((id) => t(`card.${id}.name`)).join(', ')));
  }

  function instructorPanel(run) {
    const pick = eventsForPicker(data, mission);
    const opt = (id) => h('option', { value: id }, t(`event.${id}.name`));
    const said = (id) => { const r = t(`exp.${id}.real`); return r.startsWith('⟦') ? '' : r; }; // what the event looks like in real life
    const desc = h('p', { class: 'note', 'data-fid': 'inject-desc' });
    const evSel = h('select', { id: 'inj-event', 'data-fid': 'inject-event', onchange: () => { desc.textContent = said(evSel.value); } },
      h('optgroup', { label: t('replay.inject_own') }, pick.own.map(opt)), pick.others.length ? h('optgroup', { label: t('replay.inject_other') }, pick.others.map(opt)) : null);
    const caseIn = h('input', { id: 'inj-case', type: 'number', min: 1, max: run.trace.cases.length, value: 1, 'data-fid': 'inject-case' });
    const out = h('div', { 'aria-live': 'polite', class: 'inject-out', 'data-fid': 'inject-out' });
    if (ui.injected) {
      const cmp = compareRuns(run, ui.injected);
      const c = ui.injected.trace.cases[ui.injected.injected.i];
      out.append(h('p', {}, h('b', {}, t('replay.inject_result', { n: ui.injected.injected.i + 1, event: t(`event.${ui.injected.injected.event}.name`) })), ' ', t(`outcome.${c.outcome}`), ' · ', causeText(t, c.cause)),
        h('p', { class: 'note' }, t('replay.inject_delta', { before: `${cmp.a.success}/${cmp.a.n}`, after: `${cmp.b.success}/${cmp.b.n}`, changed: cmp.changed.length })));
    }
    desc.textContent = said(evSel.value);
    return h('div', { class: 'card instructor' }, h('h3', {}, t('replay.instructor')),
      h('p', { class: 'note' }, t('replay.inject_help')),
      h('div', { class: 'row' }, h('label', { for: 'inj-event' }, t('replay.inject_event')), ' ', evSel, ' ', h('label', { for: 'inj-case' }, t('replay.inject_case')), ' ', caseIn, ' ',
        h('button', { type: 'button', class: 'btn', 'data-fid': 'inject-go', onclick: () => {
          const i = Math.min(run.trace.cases.length, Math.max(1, Math.floor(Number(caseIn.value) || 1))) - 1;
          ui.injected = rerunInjected(round, run, mission, data, { i, event: evSel.value });
          ui.selected = i; paint(); root.querySelector('[data-fid="inject-out"]')?.scrollIntoView?.({ block: 'nearest' });
        } }, t('replay.inject_go'))), desc, out);
  }

  paint();
  return root;
}

function missionList(app) {
  const { t, data, store } = app;
  const rounds = store.get().rounds;
  const played = pathOrder(data.missions).filter((m) => rounds[m.id]?.runs.length);
  return h('section', {}, h('h2', {}, t('replay.title')),
    played.length ? h('ul', {}, played.map((m) => h('li', {}, h('a', { href: `#/replay/${m.id}` }, t(`mission.${m.id}.title`))))) : h('p', {}, t('replay.body')),
    h('a', { class: 'btn', href: '#/board' }, t('debrief.board')));
}
