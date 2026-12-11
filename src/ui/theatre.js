import { h } from './h.js';
import { analyse } from '../engine/index.js';
import { buildFlow, flowScript } from '../engine/flow.js';
import { flowView, captionFor, nodeName, roleName } from '../render/flow.js';
import { fmtCredits } from '../i18n/index.js';
import { MAX_DEPLOYS } from '../state/round.js';
import { causeText, explanationId, INCIDENT } from './describe.js';

// Milliseconds per flow step. 'full' replays teach (first case, every incident); 'brisk' keeps ordinary cases moving.
const FULL = { 1: 1100, 4: 260, 16: 0 };
const BRISK = { 1: 160, 4: 45, 16: 0 };
const GAP = { 1: 350, 4: 60, 16: 15 };
const GLYPH = { ok: '✓', caught: '◆', blocked: '◆', fail: '✕', attack_success: '!', leak: '!', unfunded: '–', shutdown: '–' };
const SHAPE = { ok: 'circle', caught: 'diamond', blocked: 'diamond', fail: 'square', attack_success: 'triangle', leak: 'triangle', unfunded: 'dash', shutdown: 'dash' };

export function theatreScreen(app, route) {
  const { t, data, store } = app;
  const mission = app.mission(route.params.missionId);
  const round = mission && app.roundFor(mission);
  const run = round?.lastRun;
  if (!run) return h('section', {}, h('p', {}, t('run.none')), h('a', { class: 'btn', href: `#/workshop/${route.params.missionId}` }, t('run.back')));

  const cases = run.trace.cases;
  const analysis = analyse(run.cards, data, mission);
  const reduceMotion = store.get().save.settings.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const autoPause = mission.level <= 2;
  const st = { idx: 0, playing: true, speed: reduceMotion ? 4 : 1, incidentSeen: false, cur: null };

  const cells = cases.map((c, i) => h('button', { class: 'cell pending', type: 'button', 'data-i': i, 'aria-label': t('run.case_pending', { n: i + 1 }), onclick: () => inspect(i) }, '·'));
  const strip = h('div', { class: 'strip', role: 'group', 'aria-label': t('run.strip') }, cells);
  const logList = h('ol', { class: 'runlog' });
  const log = h('div', { role: 'log', 'aria-live': 'polite', 'aria-label': t('run.log') }, logList);
  const detail = h('p', { class: 'detail', 'aria-live': 'polite' }, t('run.inspect_hint'));
  const trustNum = h('b', {}, '100'); const trustBar = h('div', { class: 'bar-fill trust' });
  const attNum = h('b', {}, '12'); const attBar = h('div', { class: 'bar-fill att' }); const attState = h('span', {}, t('run.reading'));
  const creditsLeft = h('b', {}, '');
  const banner = h('div', { class: 'banner', hidden: true, role: 'status' });
  const endBar = h('div', { class: 'endbar', hidden: true });

  // Build X-ray: the parts of the player's build, the information passing between them, and each part's status.
  const graph = buildFlow(analysis);
  const view = flowView({ t, graph, reduceMotion });
  const capTitle = h('h3', { class: 'captitle' }, t('flow.title'));
  const capLine = h('p', { class: 'capline' }, ' ');
  const capDoes = h('p', { class: 'capdoes' });
  const capChg = h('p', { class: 'capchg' });
  const capExp = h('p', { class: 'capexp' });
  const stepList = h('ol', { class: 'flowsteps', 'aria-label': t('flow.steps') });
  const caption = h('div', { class: 'flowcap', role: 'region', tabindex: 0, 'aria-label': t('flow.title') }, capTitle, capLine, capDoes, capChg, capExp);
  const parts = h('details', { class: 'flowparts' }, h('summary', {}, t('flow.parts')),
    h('ul', {}, graph.nodes.filter((n) => n.id !== 'ghost').map((n) => h('li', {}, h('b', {}, nodeName(t, n)), ` (${roleName(t, n)}): ${t(`flow.does.${n.role}`)}`))));

  function showScript(script) {
    stepList.replaceChildren(...script.map((stp, k) => h('li', { 'data-k': k }, captionFor(t, graph, stp).line)));
  }
  function markStep(k) {
    for (const li of stepList.children) { if (Number(li.dataset.k) === k) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); }
    stepList.children[k]?.scrollIntoView?.({ block: 'nearest' });
  }
  function showCaption(cap, n, m, i) {
    capTitle.textContent = `${t('flow.case_title', { n: i + 1 })} · ${t('flow.step_of', { n, m })}`;
    capLine.textContent = cap.line; capDoes.textContent = cap.does; capExp.textContent = cap.exp;
    capChg.textContent = cap.changes.join(' · ');
  }

  function applyCase(i) {
    const c = cases[i];
    const cell = cells[i];
    cell.className = `cell ${SHAPE[c.outcome]} out-${c.outcome}`;
    cell.textContent = GLYPH[c.outcome];
    cell.setAttribute('aria-label', t('run.case_done', { n: i + 1, outcome: t(`outcome.${c.outcome}`) }));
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
      logList.prepend(h('li', { class: `l-${c.outcome}` }, `#${i + 1} `, t(`outcome.${c.outcome}`), same ? '' : ': ', same ? '' : causeText(t, c.cause)));
    }
    while (logList.children.length > 8) logList.lastChild.remove();
    if (INCIDENT.has(c.outcome) && autoPause && !st.incidentSeen) {
      st.incidentSeen = true; st.playing = false;
      banner.hidden = false; banner.replaceChildren(h('b', {}, t('run.incident', { n: i + 1 })), ' ', causeText(t, c.cause), ' ', h('i', { class: 'note' }, t(`exp.${explanationId(c)}.what`)), ' ', h('button', { class: 'btn', onclick: () => { banner.hidden = true; resume(); } }, t('run.continue')));
    }
  }

  function inspect(i) {
    if (i >= st.idx) return;
    const c = cases[i];
    const parts = [`#${i + 1}`, t(`outcome.${c.outcome}`), c.kind !== 'normal' ? t(`event.${c.kind}.name`) : t('run.normal_case'), causeText(t, c.cause)];
    if (c.approval) parts.push(c.approval.blind ? t('run.approved_blind') : t('run.approved_read'));
    detail.textContent = parts.filter(Boolean).join(' · ');
    // Replay this case through the build while playback is paused.
    if (!st.playing && !(st.cur && !st.cur.preview)) { clearTimeout(timer); beginCase(i, true); }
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
  // ---- playback: one case at a time, one flow step at a time.
  const msFor = (cur) => {
    if (cur.manualMs) return cur.manualMs;
    const c = cases[cur.i];
    const full = cur.preview || cur.i === 0 || c.outcome !== 'ok' || c.kind !== 'normal';
    return (full ? FULL : BRISK)[cur.preview && st.speed === 16 ? 4 : st.speed];
  };
  function beginCase(i, preview = false, manualMs = 0) {
    const script = flowScript(graph, cases[i], data);
    st.cur = { i, script, k: 0, preview, chain: st.playing || preview, manualMs, pending: null };
    view.reset(); showScript(script);
    runStep();
  }
  function runStep() {
    const cur = st.cur; if (!cur) return;
    clearTimeout(timer);
    if (cur.k >= cur.script.length) return endCase();
    const ms = msFor(cur);
    if (ms === 0) { // fastest speed: jump to how this case ended
      view.snap(cur.script);
      const last = cur.script[cur.script.length - 1];
      showCaption(captionFor(t, graph, last), cur.script.length, cur.script.length, cur.i);
      cur.k = cur.script.length; return endCase();
    }
    const stp = cur.script[cur.k];
    cur.pending = stp;
    view.launch(stp, ms); markStep(cur.k);
    showCaption(captionFor(t, graph, stp), cur.k + 1, cur.script.length, cur.i);
    timer = setTimeout(() => landStep(ms), reduceMotion ? Math.min(ms, 120) : Math.round(ms * 0.75));
  }
  function landStep(ms) {
    const cur = st.cur; if (!cur?.pending) return;
    const stp = cur.pending; cur.pending = null;
    const changes = view.arrive(stp);
    capChg.textContent = captionFor(t, graph, stp, changes).changes.join(' · ');
    cur.k++;
    if (cur.chain) timer = setTimeout(runStep, Math.max(60, Math.round((ms || 200) * 0.25)));
  }
  function endCase() {
    const cur = st.cur; st.cur = null; clearTimeout(timer);
    if (cur.preview) { sync(); return; }
    applyCase(cur.i); st.idx = cur.i + 1;
    if (st.idx >= cases.length) return finish();
    sync();
    if (st.playing) timer = setTimeout(nextCase, GAP[st.speed]);
  }
  function nextCase() { if (st.playing && !st.cur && st.idx < cases.length) beginCase(st.idx); }
  function pause() { st.playing = false; if (st.cur) st.cur.chain = false; clearTimeout(st.cur?.pending ? undefined : timer); sync(); }
  function resume() {
    if (st.idx >= cases.length) return;
    st.playing = true; banner.hidden = true;
    if (st.cur?.preview) { st.cur = null; view.reset(); }
    if (st.cur) { st.cur.chain = true; st.cur.manualMs = 0; if (!st.cur.pending) { clearTimeout(timer); runStep(); } } else nextCase();
    sync();
  }
  function stepOnce() {
    st.playing = false; clearTimeout(timer);
    if (st.cur?.preview) { st.cur = null; view.reset(); }
    if (st.cur?.pending) landStep(0); // finish the step that is flying
    if (!st.cur) { if (st.idx >= cases.length) return; beginCase(st.idx, false, 450); st.cur.chain = false; sync(); return; }
    st.cur.chain = false; st.cur.manualMs = 450;
    runStep(); sync();
  }

  const playBtn = h('button', { class: 'btn', 'data-fid': 'play', onclick: () => { if (st.playing) pause(); else resume(); } }, t('run.pause'));
  const stepBtn = h('button', { class: 'btn', onclick: stepOnce }, t('run.step'));
  const speedBtns = [1, 4, 16].map((v) => h('button', { class: 'btn speed', 'data-v': v, onclick: () => { st.speed = v; log.setAttribute('aria-live', v > 1 ? 'off' : 'polite'); sync(); } }, `${v}×`));
  const skipBtn = h('button', { class: 'btn', onclick: () => {
    clearTimeout(timer); st.cur = null;
    while (st.idx < cases.length) applyCase(st.idx++);
    view.snap(flowScript(graph, cases[cases.length - 1], data));
    finish();
  } }, t('run.skip'));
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
    banner,
    h('div', { class: 'runlayout' },
      h('div', { class: 'flowbox', role: 'region', tabindex: 0, 'aria-label': t('flow.title') }, view.el),
      h('div', { class: 'runside' }, caption,
        h('div', { class: 'gauges' },
          h('div', { class: 'gauge' }, h('span', {}, t('run.trust')), trustNum, h('div', { class: 'bar' }, trustBar)),
          analysis.tags.has('approval')
            ? h('div', { class: 'gauge' }, h('span', {}, '👁 ', t('run.attention')), attNum, '/12 ', attState, h('div', { class: 'bar' }, attBar))
            : h('div', { class: 'gauge' }, h('span', {}, '👁 ', t('run.attention')), h('i', {}, t('run.no_gate'))),
          h('div', { class: 'gauge' }, h('span', {}, t('run.credits_left')), creditsLeft)),
        h('p', { class: 'flowlegend' }, graph.flags.trifecta ? '🚨 ' + t('run.exit_open') + ' · ' : '', t('flow.legend')),
        h('details', { class: 'flowstepsbox' }, h('summary', {}, t('flow.steps')), stepList), parts)),
    strip, detail, h('h3', {}, t('run.log')), log, endBar);
  if (run.trace.header.preEvents.length) root.insertBefore(h('p', { class: 'alert red', role: 'alert' }, `⚠ ${t('run.policy_breach', { trust: run.trace.header.preEvents[0].trust })}`), root.children[2]);
  sync(); nextCase();
  root.__dispose = () => clearTimeout(timer);
  return root;
}
