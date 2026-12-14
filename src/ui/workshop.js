import { h } from './h.js';
import { robot } from '../render/robot.js';
import { analyse, FAMILY_ORDER, REASON_CHIPS } from '../engine/index.js';
import { contextGauge } from '../engine/blueprint.js';
import { fmtDays, fmtCredits } from '../i18n/index.js';
import { cityMap } from '../render/map.js';
import { isUnlocked } from '../state/unlocks.js';
import { mediumOffer, answerKey } from '../data/offer.js';
import { canDeploy, canSandbox, deploy, sandbox, MAX_DEPLOYS, MAX_SANDBOX, setApproach, toggleCard, toggleReason, restartRound, untouched } from '../state/round.js';
import { twice } from './results.js';

const APPROACHES = ['script', 'workflow', 'agent', 'team', 'hybrid'];
// A workflow with agent steps is offered only where it can be built: the mission offers a workflow engine and an agent card
// for its steps (from the multi-agent missions on). Before that it would be a choice with no build behind it.
export const approachesFor = (mission, data) => APPROACHES.filter((a) => a !== 'hybrid' || (mission.cards.includes('workflow_engine') && mission.cards.some((c) => data.cardsById[c]?.family === 'multiagent')));
export const LEVELS = ['easy', 'medium', 'hard'];
export const DEFAULT_LEVEL = 'medium';
// Which parts of the drawer are open and what was typed, kept while the screen redraws.
const openFam = new Map(); const keywords = new Map();
const norm = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function workshopScreen(app, route) {
  const { t, data, store } = app;
  const mission = app.mission(route.params.missionId);
  if (!mission) return h('p', {}, t('common.notfound'));
  const instructor = store.get().save.settings.instructor;
  if (!isUnlocked(mission, store.get().save.progress, instructor)) return h('section', {}, h('p', { class: 'alert' }, t('board.locked', { mission: t(`mission.${mission.after}.title`) })), h('a', { class: 'btn', href: '#/board' }, t('debrief.board')));
  const round = app.roundFor(mission);
  const proView = !!store.get().save.settings.proView;
  const analysis = analyse(round.cards, data, mission, round.sandboxHalfDays);
  const update = (r) => { app.setRound(r); app.rerender(); };

  const root = h('section', { class: 'workshop' }, h('h2', {}, t(`mission.${mission.id}.title`)));
  root.append(briefCard(t, mission, instructor, data));

  // Scripted tutorial, step 1: run the agent the brief suggests, see it fail, then rebuild.
  if (round.tutorial?.step === 'demo') {
    const sug = mission.tutorial.suggestedCards;
    const a = analyse(sug, data, mission);
    root.append(h('div', { class: 'card tutorial' },
      h('h3', {}, t('tutorial.step1.title')),
      h('p', {}, t('tutorial.step1.body', { n: mission.tutorial.demoCases })),
      h('p', {}, t('tutorial.suggested'), ' ', sug.map((id) => t(`card.${id}.name`)).join(', ')),
      h('div', { class: 'robot-box' }, robot({ core: a.core, hasModel: !!a.model, tools: a.caps.reads.length + a.caps.changes.length, controls: 0, size: 140 })),
      h('button', { class: 'btn primary', 'data-fid': 'run-demo', onclick: () => { app.setRound(deploy(round, mission, data)); location.hash = `#/run/${mission.id}`; } }, t('tutorial.run', { n: mission.tutorial.demoCases }))));
    return root;
  }
  if (round.tutorial) root.append(h('p', { class: 'note' }, t('tutorial.step2')));

  const timerUi = roundTimer(app, round, instructor, update);
  root.append(timerUi.el);

  // Choice level, chosen before the approach because it decides what the approach does to the drawer:
  // easy = the cards this mission offers, whatever the approach; medium (the default) = the approach gives a base kit
  // and each reason ticked adds the cards that answer it (src/data/offer.js), or every card with "show all";
  // hard = every card, listed only once a keyword is typed in a category.
  const settings = store.get().save.settings;
  const level = LEVELS.includes(settings.choiceLevel) ? settings.choiceLevel : DEFAULT_LEVEL;
  const showAll = level === 'medium' && !!settings.showAll;
  const offered = level === 'easy' ? new Set(mission.cards)
    : level === 'hard' || showAll ? new Set(Object.keys(data.cardsById))
    : mediumOffer(data, round.approach, round.reasons, mission.cards);
  // Medium earns its bonus only for a build made from the kit: cards picked with "show all" (or under a reason since
  // unticked) make the run count as medium with all cards shown.
  const kit = level === 'medium' ? mediumOffer(data, round.approach, round.reasons, mission.cards) : null;
  const offKit = !!kit && round.cards.some((id) => !kit.has(id));
  const runLevel = level === 'medium' && (showAll || offKit) ? 'medium_all' : level;
  const setLevel = (v) => {
    const sv = store.get().save; app.setSave({ ...sv, settings: { ...sv.settings, choiceLevel: v } });
    if (v === 'easy') { const keep = round.cards.filter((id) => mission.cards.includes(id)); if (keep.length !== round.cards.length) { app.setRound({ ...round, cards: keep }); } }
    app.rerender();
  };
  const levelBox = h('fieldset', { class: 'card levelbox' }, h('legend', {}, t('workshop.level.title')),
    h('div', { class: 'row' }, LEVELS.map((v) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'level', value: v, checked: v === level, 'data-fid': `level-${v}`, onchange: () => setLevel(v) }), ' ', t(`workshop.level.${v}`)))),
    h('p', { class: 'note' }, t(`workshop.level.${level}_help`)),
    level === 'medium' ? h('label', { class: 'opt' }, h('input', { type: 'checkbox', 'data-fid': 'show-all', checked: showAll, onchange: (e) => { const sv = store.get().save; app.setSave({ ...sv, settings: { ...sv.settings, showAll: e.target.checked } }); app.rerender(); } }), ' ', t('workshop.show_all')) : null);
  const drawer = h('div', { class: 'drawer', 'aria-label': t('workshop.drawer') });
  if (level === 'medium' && !showAll) drawer.append(h('p', { class: 'note', 'data-fid': 'kit-note' }, round.approach ? t('workshop.kit_note') : t('workshop.kit_none')));
  for (const fam of FAMILY_ORDER) {
    // A card already in the build stays listed even when the approach or reasons no longer offer it, so it can be removed.
    const all = Object.values(data.cardsById).filter((c) => c.family === fam && (offered.has(c.id) || round.cards.includes(c.id)));
    if (!all.length) continue;
    const key = `${level}${showAll ? '-all' : ''}:${fam}`;
    const placedHere = all.filter((c) => round.cards.includes(c.id)).length;
    const isOpen = openFam.has(key) ? openFam.get(key) : !showAll; // the kit is small and starts open; the whole catalogue starts folded
    const list = h('div', { class: 'famlist' });
    const fill = () => {
      let shown = all;
      if (level === 'hard') {
        const q = norm((keywords.get(fam) ?? '').trim());
        shown = q.length < 2 ? [] : all.filter((c) => norm([t(`card.${c.id}.name`), t(`card.${c.id}.fixes`), t(`card.${c.id}.breaks`), c.id.replace(/_/g, ' '), ...c.tags].join(' ')).includes(q));
        // A card already in the build stays visible so it can be removed.
        shown = [...new Set([...all.filter((c) => round.cards.includes(c.id)), ...shown])];
        note.textContent = q.length < 2 ? t('workshop.search_hint', { family: t(`family.${fam}`) }) : t('workshop.search_found', { n: shown.length });
      }
      list.replaceChildren(...shown.map((c) => cardItem(t, c, round, update, !offered.has(c.id))));
    };
    const note = h('p', { class: 'note', 'aria-live': 'polite' });
    const search = level === 'hard'
      ? h('div', {}, h('label', {}, t('workshop.search_label', { family: t(`family.${fam}`) }), ' ', h('input', { type: 'search', 'data-fid': `search-${fam}`, value: keywords.get(fam) ?? '', oninput: (e) => { keywords.set(fam, e.target.value); fill(); } })), note)
      : null;
    fill();
    drawer.append(h('details', { class: 'fam', open: isOpen, ontoggle: (e) => openFam.set(key, e.target.open), 'data-fam': fam },
      h('summary', {}, t(`family.${fam}`), h('span', { class: 'famcount' }, ` (${level === 'hard' ? '?' : all.length}${placedHere ? ` · ${t('workshop.in_build', { n: placedHere })}` : ''})`)), search, list));
  }

  const blueprint = h('div', { class: 'blueprint', 'aria-label': t('workshop.blueprint') },
    h('h3', {}, t('workshop.blueprint')),
    h('div', { class: 'robot-box' }, robot({ core: analysis.core, hasModel: !!analysis.model, tools: analysis.cards.filter((c) => c.family === 'tools').length, controls: analysis.cards.filter((c) => c.family === 'controls').length, size: 160 })),
    round.cards.length ? h('ul', { class: 'placed-list' }, analysis.cards.map((c) => h('li', {}, t(`card.${c.id}.name`), ' ', h('button', { class: 'link', 'data-fid': `rm-${c.id}`, 'aria-label': t('workshop.remove', { name: t(`card.${c.id}.name`) }), onclick: () => update(toggleCard(round, c.id)) }, '✕'), proView ? proDetail(t, c) : null))) : h('p', { class: 'note' }, t('workshop.empty')));
  blueprint.addEventListener('dragover', (e) => e.preventDefault());
  blueprint.addEventListener('drop', (e) => {
    e.preventDefault();
    const id = e.dataTransfer?.getData('text/plain');
    if (id && offered.has(id) && !round.cards.includes(id)) update(toggleCard(round, id));
  });

  root.append(levelBox);
  root.append(approachCard(t, mission, round, update, data));
  root.append(h('div', { class: 'build' }, drawer, blueprint, livePanel(t, mission, analysis, round.cards.length, data)));

  root.append(h('div', { class: 'card mapcard' }, h('h3', {}, t('map.title')), h('p', { class: 'note' }, t('map.help')), cityMap(t, analysis)));
  root.append(h('label', { class: 'opt' }, h('input', { type: 'checkbox', 'data-fid': 'pro-view', checked: proView, onchange: (e) => { const sv = store.get().save; app.setSave({ ...sv, settings: { ...sv.settings, proView: e.target.checked } }); app.rerender(); } }), ' ', t('pro.label')));
  root.append(sandboxCard(app, mission, round, update));

  const chk = canDeploy(round, mission, data, instructor);
  const left = MAX_DEPLOYS - round.deploys;
  const bar = h('div', { class: 'deploybar card' },
    h('button', { class: 'btn primary', disabled: !chk.ok, 'data-fid': 'deploy', onclick: () => { app.setRound(deploy(round, mission, data, instructor, runLevel)); location.hash = `#/run/${mission.id}`; } },
      t('workshop.deploy', { n: Math.min(round.deploys + 1, MAX_DEPLOYS), max: MAX_DEPLOYS })),
    !chk.ok ? h('span', { class: 'note' }, t(`deploy.block.${chk.reason}`)) : h('span', { class: 'note' }, t('workshop.deploys_left', { n: Math.max(left, 0) })),
    runLevel === 'medium_all' && round.cards.length ? h('span', { class: 'note', 'data-fid': 'no-bonus' }, t(showAll ? 'workshop.no_bonus_all' : 'workshop.no_bonus_off')) : null,
    round.runs.length ? h('a', { class: 'btn', href: `#/debrief/${mission.id}` }, t('workshop.ship')) : null,
    // Starting over is always reachable here: out of deploys, out of sandbox tests, a wrecked repair or a timer that has run out
    // left the round stuck, and a reload brings the same round back (the only way out was the debrief's button).
    untouched(round, mission) ? null : twice({ type: 'button', class: chk.reason === 'limit' || timerUi.locked ? 'btn primary' : 'btn', 'data-fid': 'restart' },
      t('workshop.restart'), t(mission.startBuild ? 'workshop.restart_sure_repair' : 'workshop.restart_sure'), () => update(restartRound(round, mission))));
  root.append(bar);
  if (timerUi.locked) {
    // Time is up: the build is frozen, but deploying is still allowed.
    for (const el of root.querySelectorAll('.drawer button, .placed-list button, .opt input, [data-fid="sandbox"]')) el.disabled = true;
  }
  root.__dispose = timerUi.dispose;
  return root;
}

// Optional build timer, set by the instructor. It freezes the build when it ends; it never blocks deploying.
function roundTimer(app, round, instructor, update) {
  const { t } = app;
  const tm = round.timer;
  const now = Date.now();
  const locked = !!tm && now >= tm.endsAt;
  const el = h('div', { class: 'card timer' });
  let iv = null;
  if (instructor) {
    const sel = h('select', { id: 'timer-sel', 'data-fid': 'timer-select', onchange: (e) => { const m = Number(e.target.value); update({ ...round, timer: m ? { minutes: m, endsAt: Date.now() + m * 60000 } : null }); } },
      [0, 5, 10, 15, 20].map((m) => h('option', { value: m, selected: (tm?.minutes ?? 0) === m }, m ? t('timer.min', { n: m }) : t('timer.off'))));
    el.append(...[h('label', { for: 'timer-sel' }, t('timer.label'), ' '), sel, ' ',
      tm ? h('button', { type: 'button', class: 'btn', 'data-fid': 'timer-extend', onclick: () => update({ ...round, timer: { ...tm, endsAt: Math.max(Date.now(), tm.endsAt) + 120000 } }) }, t('timer.extend')) : null,
      h('p', { class: 'note' }, t('timer.help'))].filter(Boolean));
  }
  if (tm) {
    const clock = h('b', { 'data-fid': 'timer-left' }, '');
    const paint = () => {
      const ms = Math.max(0, tm.endsAt - Date.now());
      const sec = Math.ceil(ms / 1000);
      clock.textContent = t('timer.left', { m: Math.floor(sec / 60), s: String(sec % 60).padStart(2, '0') });
      if (ms === 0 && !locked) { clearInterval(iv); app.rerender(); }
    };
    if (locked) el.append(h('p', { class: 'alert red', role: 'alert', 'data-fid': 'timer-up' }, t('timer.up')));
    else { el.append(h('p', {}, clock)); paint(); iv = setInterval(paint, 1000); }
  }
  if (!instructor && !tm) el.hidden = true;
  return { el, locked, dispose: () => clearInterval(iv) };
}

function briefCard(t, mission, instructor, data) {
  const key = instructor ? answerKey(mission, data) : null;
  const chips = (rs) => rs.map((r) => t(`chip.${r}`)).join(' · ');
  return h('div', { class: 'card brief' },
    h('p', {}, t(`mission.${mission.id}.brief`)),
    h('ul', { class: 'facts' },
      h('li', {}, t('board.level', { level: mission.level })),
      h('li', {}, t('board.budget', { credits: mission.budgetCredits })),
      h('li', {}, t('board.deadline', { days: mission.deadlineDays })),
      h('li', {}, t('brief.class', { cls: t(`class.${mission.dataClass}`) })),
      h('li', {}, t('brief.tests'))),
    instructor ? h('p', { class: 'note' }, t('brief.instructor', { hint: t(`mission.${mission.id}.hint`), trap: mission.trap ? t('brief.trap_yes') : t('brief.trap_no') })) : null,
    key ? h('details', { class: 'note', 'data-fid': 'answer-key' }, h('summary', {}, t('brief.key.title')),
      h('p', {}, t('brief.key', { approach: t(`approach.${key.approach}`), reasons: chips(key.reasons) })),
      key.alsoTeam ? h('p', {}, t(key.teamNoPoints ? 'brief.key_team_nopts' : 'brief.key_team', { reasons: chips(key.teamReasons) })) : null,
      key.alsoAgent ? h('p', {}, t('brief.key_agent', { reasons: chips(key.agentReasons) })) : null) : null);
}

function approachCard(t, mission, round, update, data) {
  const radios = approachesFor(mission, data).map((a) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'approach', value: a, checked: round.approach === a, 'data-fid': `approach-${a}`, onchange: () => update(setApproach(round, a)) }), ' ', t(`approach.${a}`)));
  const chips = REASON_CHIPS.map((c) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', checked: round.reasons.includes(c), 'data-fid': `chip-${c}`, onchange: () => update(toggleReason(round, c)) }), ' ', t(`chip.${c}`)));
  return h('fieldset', { class: 'card approach' }, h('legend', {}, t('approach.title')), h('div', { class: 'row' }, radios), h('p', { class: 'note' }, t('approach.why')), h('div', { class: 'row' }, chips));
}

function cardItem(t, c, round, update, outside = false) {
  const placed = round.cards.includes(c.id);
  const name = t(`card.${c.id}.name`);
  const item = h('article', { class: `citem fam-${c.family}${placed ? ' placed' : ''}`, draggable: true },
    h('h4', {}, name, c.zone === 'outside' ? h('span', { class: 'tag out' }, ' ', t('zone.outside')) : null),
    outside ? h('p', { class: 'note', 'data-fid': `off-kit-${c.id}` }, t('workshop.off_kit')) : null,
    h('p', { class: 'costs' }, `${fmtDays(c.buildHalfDays)} ${t('unit.days')} · ${c.buildCredits} ${t('unit.credits')}`),
    h('p', { class: 'fixes' }, h('b', {}, '🛡 ', t('card.fixes')), ' ', t(`card.${c.id}.fixes`)),
    h('p', { class: 'breaks' }, h('b', {}, '⚠ ', t('card.breaks')), ' ', t(`card.${c.id}.breaks`)),
    t(`card.${c.id}.discuss`).startsWith('⟦') ? null : h('p', { class: 'discuss' }, h('b', {}, '💬 ', t('card.discuss')), ' ', t(`card.${c.id}.discuss`)),
    h('button', { class: 'btn', 'data-fid': `card-${c.id}`, 'aria-pressed': placed, 'aria-label': `${placed ? t('workshop.remove_short') : t('workshop.add')}: ${name}`, onclick: () => update(toggleCard(round, c.id)) }, placed ? t('workshop.remove_short') : t('workshop.add')));
  item.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/plain', c.id));
  return item;
}

// The lead's context window (X4): how full it gets, and what that means for this mission.
function ctxGauge(t, g) {
  if (!g) return null;
  const pct = Math.round(g.loadBp / 100);
  return h('div', { class: 'ctx-gauge', 'data-fid': 'ctx-gauge' },
    h('p', {}, h('label', {}, t('panel.ctx', { pct }), ' ', h('meter', { min: 0, max: 100, low: 40, high: 80, optimum: 0, value: pct, 'data-fid': 'ctx-meter' }))),
    g.overflow ? h('p', { class: 'alert red', 'data-fid': 'ctx-overflow' }, `⚠ ${t('panel.ctx_overflow', { at: Math.round(g.overflowAt / 100) })}`)
      : g.pressure && pct >= 50 && !g.notes ? h('p', { class: 'note', 'data-fid': 'ctx-pressure' }, t('panel.ctx_pressure')) : null);
}

function livePanel(t, mission, a, count, data) {
  const list = (arr) => (arr.length ? arr.map((x) => t(`res.${x}`)).join(', ') : t('panel.none'));
  const red = a.flags.trifecta;
  const days = fmtDays(a.buildHalfDays);
  return h('aside', { class: 'panel', 'aria-label': t('panel.title') },
    h('h3', {}, t('panel.title')),
    h('dl', { class: 'rcs' },
      h('dt', {}, '👁 ', t('panel.reads')), h('dd', {}, list(a.caps.reads)),
      h('dt', {}, '✎ ', t('panel.changes')), h('dd', {}, list(a.caps.changes)),
      h('dt', {}, '➤ ', t('panel.sends')), h('dd', {}, list(a.caps.sends))),
    h('p', { class: red ? 'alert red' : 'alert ok', role: 'status' }, red ? `⚠ ${t('panel.trifecta')}` : `✓ ${t('panel.no_trifecta')}`),
    h('ul', { class: 'flags' },
      h('li', {}, a.flags.private ? '◼ ' : '◻ ', t('panel.private')),
      h('li', {}, a.flags.untrusted ? '▲ ' : '△ ', t('panel.untrusted')),
      h('li', {}, a.flags.outbound ? '➤ ' : '▷ ', t('panel.outbound'))),
    ctxGauge(t, contextGauge(a, mission, data)),
    h('h3', {}, t('panel.wallet')),
    h('p', {}, t('panel.credits', { used: a.buildCredits, budget: mission.budgetCredits })),
    h('p', {}, t('panel.days', { used: days, deadline: mission.deadlineDays })),
    h('p', {}, mission.cardLimit ? t('panel.cards_limit', { n: count, limit: mission.cardLimit }) : t('panel.cards', { n: count })),
    mission.startBuild ? h('p', { 'data-fid': 'changes' }, t('panel.changes', { n: a.changes, limit: mission.changeLimit })) : null,
    a.errors.length ? h('ul', { class: 'msgs err' }, a.errors.map((e) => h('li', {}, '✕ ', t(`err.${e.code}`, { id: e.id ? t(`card.${e.id}.name`) : '', a: e.a ? t(`card.${e.a}.name`) : '', b: e.b ? t(`card.${e.b}.name`) : '', limit: e.limit ?? '', credits: e.credits ?? '', budget: e.budget ?? '' })))) : null,
    a.warnings.filter((w) => w.code !== 'trifecta').length ? h('ul', { class: 'msgs warn' }, a.warnings.filter((w) => w.code !== 'trifecta').map((w) => h('li', {}, '⚠ ', t(`warn.${w.code}`, { need: w.need ? t(`need.${w.need}`) : '' })))) : null);
}


function sandboxCard(app, mission, round, update) {
  const { t, data } = app;
  const chk = canSandbox(round, mission, data);
  const causeName = (id) => (data.eventsById[id] ? t(`event.${id}.name`) : t(`cause.${id}`));
  return h('div', { class: 'card sandbox' },
    h('h3', {}, t('sandbox.title')),
    h('p', { class: 'note' }, t('sandbox.body', { n: 10, max: MAX_SANDBOX })),
    h('button', { class: 'btn', disabled: !chk.ok, 'data-fid': 'sandbox', onclick: () => update(sandbox(round, mission, data)) }, t('sandbox.run', { k: round.sandboxes.length + 1, max: MAX_SANDBOX })),
    !chk.ok ? h('span', { class: 'note' }, ' ', t(`sandbox.block.${chk.reason}`)) : null,
    round.sandboxError ? h('p', { class: 'alert red', role: 'alert' }, t('sandbox.no_funds')) : null,
    round.sandboxes.length ? h('ul', { class: 'sbx' }, round.sandboxes.map((r) => h('li', {},
      h('b', {}, t('sandbox.result', { k: r.k + 1, ok: r.ok, n: r.n })), ' · ', t('sandbox.spent', { credits: fmtCredits(r.costMicro), days: 1 }),
      r.causes.length ? h('ul', {}, r.causes.map(([id, n]) => h('li', {}, `${causeName(id)} ×${n}`))) : h('span', { class: 'note' }, ' ', t('sandbox.clean'))))) : null);
}

// Pro view: the numbers and tags behind a card.
function proDetail(t, c) {
  const list = (a) => (a?.length ? a.map((x) => t(`res.${x}`)).join(', ') : t('pro.none'));
  return h('dl', { class: 'pro' },
    h('dt', {}, t('pro.tags')), h('dd', {}, c.tags?.length ? c.tags.join(', ') : t('pro.none')),
    h('dt', {}, t('pro.reads')), h('dd', {}, list(c.caps?.reads)),
    h('dt', {}, t('pro.changes')), h('dd', {}, list(c.caps?.changes)),
    h('dt', {}, t('pro.sends')), h('dd', {}, list(c.caps?.sends)),
    h('dt', {}, t('pro.zone')), h('dd', {}, t(`map.${c.zone}`)),
    h('dd', { class: 'note' }, t('pro.cost', { days: fmtDays(c.buildHalfDays), credits: c.buildCredits, run: fmtCredits(c.runMicro ?? 0) })));
}
