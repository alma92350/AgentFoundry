import { h } from './h.js';
import { analyse } from '../engine/index.js';
import { caseNumbers } from '../engine/flownums.js';
import { buildFlow, flowScript, stepStates, failStep } from '../engine/flow.js';
import { flowView, captionFor, nodeName, roleName } from '../render/flow.js';
import { fmtCredits } from '../i18n/index.js';
import { MAX_DEPLOYS } from '../state/round.js';
import { causeText, explanationId, unmetText, INCIDENT } from './describe.js';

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
  const st = { idx: 0, playing: true, speed: reduceMotion ? 4 : 1, incidentSeen: false };
  let shown = null; // the case on the stage: { i, script, states, k, live, replay, pending, fail }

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
  const mkIo = (k) => { const v = h('span'); return { p: h('p', { class: 'capio' }, h('b', {}, `${t(`flow.io_${k}`)}: `), v), v }; };
  const capIn = mkIo('in'); const capOut = mkIo('out'); const capWhy = mkIo('why'); const capNum = mkIo('num');
  const digBody = h('div', { class: 'digbody' });
  const dig = h('details', { class: 'capdig' }, h('summary', {}, t('flow.dig')), digBody);
  const digRow = (k, v) => h('p', { class: 'digrow' }, h('b', {}, `${t(`flow.dig_${k}`)}: `), v);
  const setDig = (d) => {
    dig.hidden = !d;
    if (!d) { digBody.replaceChildren(); return; }
    const rows = [];
    if (d.part) { rows.push(digRow('part', `${d.part.name} (${d.part.role})`), digRow('does', d.part.does), digRow('tradeoff', d.part.tradeoff)); if (d.part.touches) rows.push(digRow('touches', d.part.touches)); if (d.part.discuss) rows.push(digRow('talk', d.part.discuss)); }
    if (d.exp) {
      // The rows follow what the case did: damage done, stopped by a control, spared by luck, or never possible here.
      const ex = (key) => t(`exp.${d.exp}.${key}`);
      const m = d.mode ?? 'damage';
      if (m === 'damage') rows.push(digRow('wrong', ex('what')), digRow('why', ex('why')), digRow('stop', ex('stop')));
      else if (m === 'stopped') rows.push(digRow('would', ex('what')), digRow('by', d.by ? `${d.by.name}: ${d.by.does}` : t('flow.dig_by_text')), digRow('why_could', ex('why')), digRow('stop_ways', ex('stop')));
      else if (m === 'luck') rows.push(digRow('would', ex('what')), digRow('luck', t('flow.dig_luck_text')), digRow('why_could', ex('why')), digRow('stop_sure', ex('stop')));
      else rows.push(digRow('would', ex('what')), digRow('noway', t('flow.dig_noway_text')), digRow('why_could', ex('why')), digRow('stop_ways', ex('stop')));
      rows.push(digRow('cost', ex('fix')), digRow('real', ex('real')), digRow('talk', ex('discuss')));
    }
    digBody.replaceChildren(...rows);
  };
  const setNum = (n) => { capNum.v.textContent = n ?? ''; capNum.p.hidden = !n; };
  const setIo = (io) => { capIn.v.textContent = io?.in ?? ''; capOut.v.textContent = io?.out ?? ''; capWhy.v.textContent = io?.why ?? ''; for (const x of [capIn, capOut, capWhy]) x.p.hidden = !io?.in; };
  const capChg = h('p', { class: 'capchg' });
  const stepList = h('ol', { class: 'flowsteps', 'aria-label': t('flow.steps') });
  const caption = h('div', { class: 'flowcap', role: 'region', tabindex: 0, 'aria-label': t('flow.title') }, capTitle, capLine, capIn.p, capOut.p, capWhy.p, capNum.p, capChg, dig);
  const parts = h('details', { class: 'flowparts' }, h('summary', {}, t('flow.parts')),
    h('ul', {}, graph.nodes.filter((n) => n.id !== 'ghost').map((n) => h('li', {}, h('b', {}, nodeName(t, n)), ` (${roleName(t, n)}): ${t(`flow.does.${n.role}`)}`))));

  const timeline = h('div', { class: 'timeline', role: 'group', 'aria-label': t('flow.timeline') });
  function showScript(script, fail) {
    stepList.replaceChildren(...script.map((stp, k) => h('li', { 'data-k': k }, captionFor(t, graph, stp).line)));
    timeline.replaceChildren(...script.map((stp, k) => h('button', {
      type: 'button', class: `tick${k === fail ? ' bad' : ''}`, 'data-k': k,
      'aria-label': t(k === fail ? 'flow.tick_bad' : 'flow.tick', { n: k + 1, m: script.length }),
      onclick: () => { pause(); goto(k + 1); },
    }, k === fail ? '◆' : String(k + 1))));
  }
  function markStep(k) {
    for (const li of stepList.children) { if (Number(li.dataset.k) === k) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); }
    for (const b of timeline.children) {
      const j = Number(b.dataset.k);
      b.classList.toggle('done', j < (shown?.k ?? 0)); b.classList.toggle('cur', j === k);
      if (j === k) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    }
    stepList.children[k]?.scrollIntoView?.({ block: 'nearest' });
  }
  function showCaption(cap, n, m, i) {
    capTitle.textContent = `${t('flow.case_title', { n: i + 1 })} · ${t('flow.step_of', { n, m })}`;
    capLine.textContent = cap.line; setIo(cap.io); setNum(cap.num); setDig(cap.dig);
    capChg.textContent = cap.changes.join(' · ');
  }
  function showReady(sh) {
    capTitle.textContent = `${t('flow.case_title', { n: sh.i + 1 })} · ${t('flow.ready_title', { m: sh.script.length })}`;
    capLine.textContent = t('flow.ready'); setIo(null); setNum(''); setDig(null); capChg.textContent = '';
  }
  const kaseOf = (i) => {
    const c = cases[i]; const cause = c.cause;
    const missing = cause?.rule === 'missing_tool' ? t(`need.${cause.missing}`) : cause?.rule === 'no_path' ? unmetText(t, cause.missing) : '';
    return { c, task: t(`mission.${mission.id}.title`), missing, fmt: fmtCredits, nums: caseNumbers(analysis, c, i ? cases[i - 1] : null, data, mission) };
  };
  const diff = (a, b) => Object.keys(b).filter((id) => a[id] !== b[id]).map((id) => ({ id, from: a[id], to: b[id] }));
  // The caption for the step that has just landed (k is how many steps have landed).
  function captionLanded(sh) {
    if (!sh.k) { showReady(sh); markStep(-1); return; }
    const j = sh.k - 1;
    showCaption(captionFor(t, graph, sh.script[j], diff(sh.states[j].status, sh.states[sh.k].status), kaseOf(sh.i)), sh.k, sh.script.length, sh.i);
    markStep(j);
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

  let timer = null;
  const build = (i) => { const script = flowScript(graph, cases[i], data); return { i, script, states: stepStates(graph, script), k: 0, live: false, replay: false, pending: false, fail: failStep(script) }; };
  // Put a case on the stage at step 0 (nothing played yet).
  function setShown(sh) {
    clearTimeout(timer);
    shown = sh;
    showScript(sh.script, sh.fail);
    view.render(sh.states[0]);
    captionLanded(sh);
    cells.forEach((c, i) => { if (i === sh.i) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current'); });
    sync();
  }
  // Show the picture after k steps landed (step back, restart, jump).
  function goto(k) {
    if (!shown) return;
    clearTimeout(timer); shown.pending = false;
    shown.k = Math.max(0, Math.min(shown.script.length, k));
    view.render(shown.states[shown.k]);
    captionLanded(shown); sync();
  }

  function inspect(i) {
    if (i >= st.idx) return;
    const c = cases[i];
    const parts = [`#${i + 1}`, t(`outcome.${c.outcome}`), c.kind !== 'normal' ? t(`event.${c.kind}.name`) : t('run.normal_case'), causeText(t, c.cause)];
    if (c.approval) parts.push(c.approval.blind ? t('run.approved_blind') : t('run.approved_read'));
    detail.textContent = parts.filter(Boolean).join(' · ');
    // Replay this case: paused at its first step, ready to step through or play.
    pause();
    const sh = build(i); sh.replay = true; setShown(sh);
  }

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
  const msFor = (sh) => {
    if (sh.manualMs) return sh.manualMs;
    const c = cases[sh.i];
    const full = sh.replay || sh.i === 0 || c.outcome !== 'ok' || c.kind !== 'normal';
    return (full ? FULL : BRISK)[sh.replay && st.speed === 16 ? 4 : st.speed];
  };
  function beginLive(i, manualMs = 0) {
    const sh = build(i); sh.live = true; sh.manualMs = manualMs;
    setShown(sh);
    advance();
  }
  // Fly the next step's packet, then land it.
  function advance() {
    const sh = shown; if (!sh || sh.pending) return;
    clearTimeout(timer);
    if (sh.k >= sh.script.length) return caseDone();
    const ms = msFor(sh);
    if (ms === 0) { goto(sh.script.length); return caseDone(); } // fastest speed: jump to how this case ended
    const stp = sh.script[sh.k];
    sh.pending = true;
    view.launch(stp, ms); markStep(sh.k);
    showCaption(captionFor(t, graph, stp, [], kaseOf(sh.i)), sh.k + 1, sh.script.length, sh.i);
    sync();
    timer = setTimeout(() => land(ms), reduceMotion ? Math.min(ms, 120) : Math.round(ms * 0.75));
  }
  function land(ms) {
    const sh = shown; if (!sh?.pending) return;
    clearTimeout(timer); sh.pending = false; sh.k++;
    view.render(sh.states[sh.k]); view.hidePacket();
    captionLanded(sh);
    if (sh.k >= sh.script.length) return caseDone();
    sync();
    if (st.playing) timer = setTimeout(advance, Math.max(60, Math.round((ms || 200) * 0.25)));
  }
  function caseDone() {
    const sh = shown; clearTimeout(timer);
    if (sh.live) {
      sh.live = false; applyCase(sh.i); st.idx = sh.i + 1;
      if (st.idx >= cases.length) return finish();
      sync();
      if (st.playing) timer = setTimeout(nextCase, GAP[st.speed]);
    } else { if (sh.replay) st.playing = false; sync(); }
  }
  function nextCase() { if (st.playing && st.idx < cases.length && !(shown?.live)) beginLive(st.idx); }
  function pause() { st.playing = false; clearTimeout(timer); if (shown?.pending) { timer = setTimeout(() => land(0), 200); } sync(); }
  function resume() {
    banner.hidden = true; st.playing = true;
    if (st.idx >= cases.length && shown) shown.replay = true; // the run is over: Play replays the case on the stage
    if (shown?.replay) { if (shown.k >= shown.script.length) goto(0); shown.manualMs = 0; advance(); sync(); return; }
    if (shown?.live && !shown.pending && shown.k < shown.script.length) { shown.manualMs = 0; advance(); } else if (!shown?.live) nextCase();
    sync();
  }
  function toRun() { // leave a replay and carry on with the live run
    if (!shown?.replay) return;
    st.playing = false; clearTimeout(timer);
    shown = null; view.render(build(0).states[0]); showReadyRun(); cells.forEach((c) => c.removeAttribute('aria-current')); sync();
  }
  function showReadyRun() { capTitle.textContent = t('flow.title'); capLine.textContent = t('flow.run_ready'); setIo(null); setNum(''); setDig(null); capChg.textContent = ''; stepList.replaceChildren(); timeline.replaceChildren(); }
  function stepOnce() {
    st.playing = false; clearTimeout(timer);
    if (shown?.pending) { land(0); return; } // finish the step that is flying
    if (shown && shown.k < shown.script.length) { shown.manualMs = 450; advance(); return; }
    if (shown?.replay) return;
    if (st.idx < cases.length) beginLive(st.idx, 450);
  }
  function back() { pause(); if (shown?.pending) { clearTimeout(timer); shown.pending = false; } goto((shown?.k ?? 0) - 1); }
  function restart() { pause(); goto(0); }

  const playBtn = h('button', { class: 'btn', 'data-fid': 'play', onclick: () => { if (st.playing) pause(); else resume(); } }, t('run.pause'));
  const stepBtn = h('button', { class: 'btn', 'data-fid': 'step', onclick: stepOnce }, t('run.step'));
  const backBtn = h('button', { class: 'btn', 'data-fid': 'back', onclick: back }, t('flow.back'));
  const restartBtn = h('button', { class: 'btn', 'data-fid': 'restart', onclick: restart }, t('flow.restart'));
  const failBtn = h('button', { class: 'btn', 'data-fid': 'fail', onclick: () => { pause(); goto((shown?.fail ?? -1) + 1); } }, t('flow.fail'));
  const runBtn = h('button', { class: 'btn', 'data-fid': 'to-run', hidden: true, onclick: toRun }, t('flow.to_run'));
  const speedBtns = [1, 4, 16].map((v) => h('button', { class: 'btn speed', 'data-v': v, onclick: () => { st.speed = v; log.setAttribute('aria-live', v > 1 ? 'off' : 'polite'); sync(); } }, `${v}×`));
  const skipBtn = h('button', { class: 'btn', onclick: () => {
    clearTimeout(timer);
    while (st.idx < cases.length) applyCase(st.idx++);
    const sh = build(cases.length - 1); setShown(sh); goto(sh.script.length);
    finish();
  } }, t('run.skip'));
  function sync() {
    const sh = shown; const n = sh?.script.length ?? 0; const more = st.idx < cases.length;
    const atEnd = !!sh && sh.k >= n && !sh.pending;
    playBtn.textContent = st.playing ? t('run.pause') : (atEnd && (sh.replay || !more)) ? t('flow.replay') : t('run.play');
    playBtn.setAttribute('aria-pressed', String(!st.playing));
    for (const b of speedBtns) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === st.speed));
    playBtn.disabled = !sh && !more;
    stepBtn.disabled = sh ? (atEnd ? (!!sh.replay || !more) : false) : !more;
    backBtn.disabled = !sh || (sh.k === 0 && !sh.pending);
    restartBtn.disabled = !sh || (sh.k === 0 && !sh.pending);
    failBtn.disabled = !sh || sh.fail < 0;
    skipBtn.disabled = !more;
    runBtn.hidden = !(sh?.replay && more);
  }

  const root = h('section', { class: 'theatre' },
    h('h2', {}, t(`mission.${mission.id}.title`), ' – ', run.kind === 'demo' ? t('run.demo_title', { n: cases.length }) : t('run.title', { n: round.deploys })),
    h('div', { class: 'controls' }, backBtn, playBtn, stepBtn, restartBtn, failBtn, speedBtns, skipBtn, runBtn),
    banner,
    h('div', { class: 'runlayout' },
      h('div', { class: 'flowbox', role: 'region', tabindex: 0, 'aria-label': t('flow.title') }, view.el),
      h('div', { class: 'runside' }, caption, timeline,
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
