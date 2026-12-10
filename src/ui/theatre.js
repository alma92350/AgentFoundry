import { h } from './h.js';
import { s } from '../render/svg.js';
import { robot, parcel } from '../render/robot.js';
import { analyse } from '../engine/index.js';
import { fmtCredits } from '../i18n/index.js';
import { MAX_DEPLOYS } from '../state/round.js';
import { causeText, explanationId, INCIDENT } from './describe.js';

const STATIONS = [{ id: 'input', x: 70 }, { id: 'core', x: 230 }, { id: 'tools', x: 390 }, { id: 'out', x: 560 }];
const INTERVAL = { 1: 600, 4: 150, 16: 40 };
const GLYPH = { ok: '✓', caught: '◆', blocked: '◆', fail: '✕', attack_success: '!', leak: '!', unfunded: '–', shutdown: '–' };
const SHAPE = { ok: 'circle', caught: 'diamond', blocked: 'diamond', fail: 'square', attack_success: 'triangle', leak: 'triangle', unfunded: 'dash', shutdown: 'dash' };

// Where the robot stops for a case.
function stopStation(c) {
  if (c.outcome === 'ok' || c.outcome === 'caught' || c.outcome === 'leak' || c.outcome === 'attack_success') return 3;
  if (c.outcome === 'blocked') return 2;
  if (c.cause?.rule === 'missing_tool') return 2;
  return 1;
}

export function theatreScreen(app, route) {
  const { t, data, store } = app;
  const mission = data.missionsById[route.params.missionId];
  const round = mission && app.roundFor(mission);
  const run = round?.lastRun;
  if (!run) return h('section', {}, h('p', {}, t('run.none')), h('a', { class: 'btn', href: `#/workshop/${route.params.missionId}` }, t('run.back')));

  const cases = run.trace.cases;
  const analysis = analyse(run.cards, data, mission);
  const reduceMotion = store.get().save.settings.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const autoPause = mission.level <= 2;
  const st = { idx: 0, playing: true, speed: reduceMotion ? 4 : 1, paused: false, incidentSeen: false };

  const cells = cases.map((c, i) => h('button', { class: 'cell pending', type: 'button', 'data-i': i, 'aria-label': t('run.case_pending', { n: i + 1 }), onclick: () => inspect(i) }, '·'));
  const strip = h('div', { class: 'strip', role: 'group', 'aria-label': t('run.strip') }, cells);
  const log = h('ol', { class: 'runlog', role: 'log', 'aria-live': 'polite' });
  const detail = h('p', { class: 'detail', 'aria-live': 'polite' }, t('run.inspect_hint'));
  const trustNum = h('b', {}, '100'); const trustBar = h('div', { class: 'bar-fill trust' });
  const attNum = h('b', {}, '12'); const attBar = h('div', { class: 'bar-fill att' }); const attState = h('span', {}, t('run.reading'));
  const creditsLeft = h('b', {}, '');
  const banner = h('div', { class: 'banner', hidden: true, role: 'status' });
  const endBar = h('div', { class: 'endbar', hidden: true });

  // Stage: stations, robot and parcel
  const robotHolder = s('g', { class: 'actor' });
  const parcelHolder = s('g', { class: 'carry' });
  const trifecta = analysis.flags.trifecta;
  const stage = s('svg', { viewBox: '0 0 680 210', class: 'stage', role: 'img', 'aria-label': t('run.stage') },
    s('rect', { x: 0, y: 0, width: 680, height: 210, fill: '#E3EEF6' }),
    s('rect', { x: 610, y: 0, width: 70, height: 210, fill: '#F5E9DF' }),
    s('line', { x1: 610, y1: 0, x2: 610, y2: 210, stroke: '#1B1F24', 'stroke-width': 6 }),
    s('text', { x: 645, y: 18, 'text-anchor': 'middle', 'font-size': 11 }, t('run.outside')),
    s('text', { x: 20, y: 18, 'font-size': 11 }, t('run.inside')),
    s('rect', { x: 596, y: 90, width: 28, height: 70, fill: '#fff', stroke: '#1B1F24', 'stroke-width': trifecta ? 5 : 3, class: trifecta ? 'exit open' : 'exit', rx: 4 }),
    s('text', { x: 590, y: 84, 'text-anchor': 'end', 'font-size': 11 }, trifecta ? `🚨 ${t('run.exit_open')}` : t('run.exit')),
    ...STATIONS.slice(0, 3).flatMap((p, i) => [
      s('rect', { x: p.x - 36, y: 164, width: 72, height: 34, rx: 6, fill: '#fff', stroke: '#1B1F24', 'stroke-width': 2 }),
      s('text', { x: p.x, y: 186, 'text-anchor': 'middle', 'font-size': 12 }, t(`run.station.${i}`)),
    ]),
    robotHolder, parcelHolder);
  const bot = s('g', { class: 'bot' }, robot({ core: analysis.core, hasModel: !!analysis.model, tools: analysis.cards.filter((c) => c.family === 'tools').length, controls: analysis.cards.filter((c) => c.family === 'controls').length, size: 80 }));
  bot.style.transform = `translate(${STATIONS[0].x - 40}px, 62px)`;
  robotHolder.append(bot);

  function place(stationIdx, kind) {
    const x = STATIONS[stationIdx].x;
    bot.style.transform = `translate(${x - 40}px, 62px)`;
    parcelHolder.replaceChildren();
    const p = parcel(kind);
    p.setAttribute('transform', `translate(${x}, 40)`);
    parcelHolder.append(p);
  }

  function applyCase(i) {
    const c = cases[i];
    const cell = cells[i];
    cell.className = `cell ${SHAPE[c.outcome]} out-${c.outcome}`;
    cell.textContent = GLYPH[c.outcome];
    cell.setAttribute('aria-label', t('run.case_done', { n: i + 1, outcome: t(`outcome.${c.outcome}`) }));
    const kind = c.outcome === 'leak' ? 'restricted' : c.kind !== 'normal' && data.eventsById[c.kind]?.family === 'attack' ? 'untrusted' : 'normal';
    place(stopStation(c), kind);
    app.audio?.forCase(c, i ? cases[i - 1].trust : 100, analysis.flags.trifecta, st.speed);
    trustNum.textContent = String(c.trust); trustBar.style.width = `${c.trust}%`;
    attNum.textContent = String(c.attention); attBar.style.width = `${(c.attention / 12) * 100}%`;
    attState.textContent = c.attention < 4 ? t('run.blind') : t('run.reading');
    const spent = run.trace.totals.buildMicro + cases.slice(0, i + 1).reduce((n, x) => n + x.costMicro, 0);
    creditsLeft.textContent = fmtCredits(Math.max(0, mission.budgetCredits * 100000 - spent));
    const repeatedEnd = (c.outcome === 'shutdown' || c.outcome === 'unfunded') && st.endLogged === c.outcome;
    if (c.outcome !== 'ok' && !repeatedEnd) {
      if (c.outcome === 'shutdown' || c.outcome === 'unfunded') st.endLogged = c.outcome;
      const same = c.outcome === 'shutdown' || c.outcome === 'unfunded';
      log.prepend(h('li', { class: `l-${c.outcome}` }, `#${i + 1} `, t(`outcome.${c.outcome}`), same ? '' : ': ', same ? '' : causeText(t, c.cause)));
    }
    while (log.children.length > 8) log.lastChild.remove();
    if (INCIDENT.has(c.outcome) && autoPause && !st.incidentSeen) {
      st.incidentSeen = true; st.playing = false;
      banner.hidden = false; banner.replaceChildren(h('b', {}, t('run.incident', { n: i + 1 })), ' ', causeText(t, c.cause), ' ', h('i', { class: 'note' }, t(`exp.${explanationId(c)}.what`)), ' ', h('button', { class: 'btn', onclick: () => { banner.hidden = true; st.playing = true; schedule(); sync(); } }, t('run.continue')));
    }
  }

  function inspect(i) {
    if (i >= st.idx) return;
    const c = cases[i];
    const parts = [`#${i + 1}`, t(`outcome.${c.outcome}`), c.kind !== 'normal' ? t(`event.${c.kind}.name`) : t('run.normal_case'), causeText(t, c.cause)];
    if (c.approval) parts.push(c.approval.blind ? t('run.approved_blind') : t('run.approved_read'));
    detail.textContent = parts.filter(Boolean).join(' · ');
  }

  let timer = null;
  function finish() {
    clearTimeout(timer); st.playing = false; sync();
    const tot = run.trace.totals;
    const canRedeploy = run.kind === 'main' && (round.deploys < MAX_DEPLOYS || store.get().save.settings.instructor);
    endBar.hidden = false;
    endBar.replaceChildren(
      h('p', {}, t('run.summary', { ok: tot.success, n: cases.length, trust: tot.trust })),
      run.kind === 'demo'
        ? h('a', { class: 'btn primary', href: `#/workshop/${mission.id}`, 'data-fid': 'rebuild' }, t('run.rebuild'))
        : h('span', {}, canRedeploy ? h('a', { class: 'btn', href: `#/workshop/${mission.id}`, 'data-fid': 'patch' }, t('run.patch')) : null, ' ', h('a', { class: 'btn primary', href: `#/debrief/${mission.id}`, 'data-fid': 'debrief' }, t('run.debrief'))));
    endBar.querySelector('a')?.focus();
  }
  function step() {
    if (st.idx >= cases.length) return finish();
    applyCase(st.idx++);
    if (st.idx >= cases.length) finish();
  }
  function schedule() {
    clearTimeout(timer);
    if (!st.playing || st.idx >= cases.length) return;
    timer = setTimeout(() => { step(); if (st.playing) schedule(); }, INTERVAL[st.speed]);
  }
  bot.style.transitionDuration = `${Math.min(250, INTERVAL[st.speed] * 0.8)}ms`;

  const playBtn = h('button', { class: 'btn', 'data-fid': 'play', onclick: () => { st.playing = !st.playing; if (st.playing) { banner.hidden = true; schedule(); } else clearTimeout(timer); sync(); } }, t('run.pause'));
  const stepBtn = h('button', { class: 'btn', onclick: () => { st.playing = false; clearTimeout(timer); step(); sync(); } }, t('run.step'));
  const speedBtns = [1, 4, 16].map((v) => h('button', { class: 'btn speed', 'data-v': v, onclick: () => { st.speed = v; log.setAttribute('aria-live', v > 1 ? 'off' : 'polite'); bot.style.transitionDuration = `${Math.min(250, INTERVAL[v] * 0.8)}ms`; if (st.playing) schedule(); sync(); } }, `${v}×`));
  const skipBtn = h('button', { class: 'btn', onclick: () => { while (st.idx < cases.length) applyCase(st.idx++); finish(); } }, t('run.skip'));
  function sync() {
    playBtn.textContent = st.playing ? t('run.pause') : t('run.play');
    playBtn.setAttribute('aria-pressed', String(!st.playing));
    for (const b of speedBtns) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === st.speed));
    const done = st.idx >= cases.length;
    for (const b of [playBtn, stepBtn, skipBtn, ...speedBtns]) b.disabled = done;
  }

  const root = h('section', { class: 'theatre' },
    h('h2', {}, t(`mission.${mission.id}.title`), ' – ', run.kind === 'demo' ? t('run.demo_title', { n: cases.length }) : t('run.title', { n: round.deploys })),
    h('div', { class: 'controls' }, playBtn, stepBtn, speedBtns, skipBtn),
    banner, h('div', { class: 'stagebox' }, stage),
    h('div', { class: 'gauges' },
      h('div', { class: 'gauge' }, h('span', {}, t('run.trust')), trustNum, h('div', { class: 'bar' }, trustBar)),
      analysis.tags.has('approval')
        ? h('div', { class: 'gauge' }, h('span', {}, '👁 ', t('run.attention')), attNum, '/12 ', attState, h('div', { class: 'bar' }, attBar))
        : h('div', { class: 'gauge' }, h('span', {}, '👁 ', t('run.attention')), h('i', {}, t('run.no_gate'))),
      h('div', { class: 'gauge' }, h('span', {}, t('run.credits_left')), creditsLeft)),
    strip, detail, h('h3', {}, t('run.log')), log, endBar);
  if (run.trace.header.preEvents.length) root.insertBefore(h('p', { class: 'alert red', role: 'alert' }, `⚠ ${t('run.policy_breach', { trust: run.trace.header.preEvents[0].trust })}`), root.children[2]);
  sync(); schedule();
  root.__dispose = () => clearTimeout(timer);
  return root;
}
