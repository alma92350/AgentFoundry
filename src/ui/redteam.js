import { h } from './h.js';
import { analyse, scoreRun } from '../engine/index.js';
import { panelOf, drawHand, playable, playability, attackPoints, runRound, roundSeed, chooseAttacks, ATTACK_BUDGET, missionEvents, redMode, scout, SCOUT_COST } from '../engine/redblue.js';
import { shows } from '../state/disclose.js';
import { pathOrder } from '../state/unlocks.js';
import { causeText, unmetText } from './describe.js';
import { extraAttackCards } from '../engine/mutators.js';
import { referenceCompare, patchOptions, handCode, parseHand } from '../engine/redlab.js';
import { attackReport } from '../export/redreport.js';
import { downloadText } from '../export/usecase.js';

// Red-versus-blue state: who is red, the log, the adaptive attacker's history. The store keeps it (and the
// session cache saves it), so a reload does not lose a match.
const fresh = () => ({ missionId: null, redIsA: true, log: [], history: [], picked: [], scouted: {}, scoutSpent: 0 });
const match = fresh();

export function redteamScreen(app, route) {
  const { t, data, store } = app;
  Object.assign(match, fresh(), store.get().match ?? {});
  const commit = () => store.set({ match: JSON.parse(JSON.stringify(match)) });
  const mission = route.params.missionId && app.mission(route.params.missionId);
  const rounds = store.get().rounds;
  const playedIds = pathOrder(data.missions).map((m) => m.id).filter((id) => rounds[id]?.lastRun?.kind === 'main');
  if (!mission) {
    return h('section', {}, h('h2', {}, t('red.title')), h('p', {}, t('red.intro')),
      playedIds.length ? h('ul', {}, playedIds.map((id) => h('li', {}, h('a', { href: `#/redteam/${id}`, 'data-fid': `red-${id}` }, t(`mission.${id}.title`)))))
        : h('p', { class: 'alert', 'data-fid': 'red-none' }, t('red.none')));
  }
  const round = rounds[mission.id];
  const run = round?.lastRun?.kind === 'main' ? round.lastRun : null;
  if (!run) return h('section', {}, h('h2', {}, t('red.title')), h('p', { class: 'alert', 'data-fid': 'red-none' }, t('red.none')), h('a', { class: 'btn', href: `#/workshop/${mission.id}` }, t('red.build')));
  if (match.missionId !== mission.id) { Object.assign(match, fresh(), { missionId: mission.id }); commit(); }

  const analysis = analyse(run.cards, data, mission);
  const panel = panelOf(analysis);
  const shared = parseHand(route.query?.hand, data); // an instructor's hand, from a class link: every table plays the same cards
  const hand = shared ?? drawHand(data, round.seed, extraAttackCards(app.mutators()), mission);
  const instructor = !!store.get().save.settings.instructor;
  const hideFix = instructor && !!store.get().save.settings.hideExpl; // the instructor hides the answers until the group has guessed
  const mode = redMode(data, mission); // a mission with no attacker: red plays its everyday faults
  const settings = store.get().save.settings;
  const lab = shows('redLab', mission.level, settings);
  const canScout = shows('scout', mission.level, settings);
  match.scouted ??= {}; match.scoutSpent ??= 0;
  if (match.buildKey !== run.cards.join(',')) { match.buildKey = run.cards.join(','); match.scouted = {}; match.scoutSpent = 0; } // blue changed the build: old intel is stale
  const used = match.picked.reduce((n, id) => n + attackPoints(data.eventsById[id]), 0) + match.scoutSpent; // scouting costs this round's points
  const redName = match.redIsA ? 'A' : 'B';
  const blueName = match.redIsA ? 'B' : 'A';

  const launch = (plays, adaptive) => {
    const n = match.log.length; // this match's round number: each round draws its own cases
    const r = runRound({ cards: run.cards, mission, data, seed: round.seed, plays, round: n });
    const sc = scoreRun({ trace: r.trace, analysis: r.analysis, mission, approach: run.approach, reasons: run.reasons });
    const entry = { round: n, build: match.buildKey, red: redName, blue: blueName, adaptive, plays, results: r.results, chains: r.chains, damage: r.damage, blueScore: sc.total, pass: sc.pass };
    match.log.push(entry);
    if (adaptive) match.history.push(entry);
    match.picked = []; match.scoutSpent = 0;
    commit(); app.rerender();
  };

  const card = (id) => {
    const ev = data.eventsById[id];
    const ok = playable(ev, panel);
    const sc = match.scouted[id]; // what red learned by scouting this card
    const seen = sc ? (sc.result === 'open' ? 'visible' : 'none') : playability(ev, panel); // visible, a gamble on a hidden part, or no path
    const chosen = match.picked.includes(id);
    const pts = attackPoints(ev);
    const cannot = !ok || (!chosen && used + pts > ATTACK_BUDGET);
    return h('label', { class: `acard${ok ? '' : ' off'}` },
      h('input', { type: 'checkbox', 'data-fid': `atk-${id}`, checked: chosen, disabled: cannot && !chosen, onchange: (e) => { match.picked = e.target.checked ? [...match.picked, id] : match.picked.filter((x) => x !== id); commit(); app.rerender(); } }),
      ' ', h('strong', {}, t(`event.${id}.name`)), ' ', h('span', { class: 'pts' }, t('red.pts', { n: pts })),
      h('br'), h('span', { class: 'note', 'data-fid': `atk-seen-${id}` }, sc ? (sc.result === 'open' ? t('red.scout.open') : t('red.scout.closed', { what: unmetText(t, sc.missing) })) : t(`red.seen.${seen}`)),
      canScout && !sc && seen === 'gamble' ? [' ', h('button', { type: 'button', class: 'btn small', 'data-fid': `scout-${id}`, disabled: used + SCOUT_COST > ATTACK_BUDGET, onclick: (e) => { e.preventDefault(); match.scouted[id] = scout(ev, analysis); match.scoutSpent += SCOUT_COST; commit(); app.rerender(); } }, t('red.scout.button', { n: SCOUT_COST }))] : null, ev.family !== 'attack' ? [' ', h('span', { class: 'tag' }, t('red.fault_tag'))] : null);
  };

  const last = match.log[match.log.length - 1];
  // The lab replays the last round's own cases (each round draws its own); an older saved log has no round number, so its place stands in.
  const lastSeed = last ? roundSeed(round.seed, last.round ?? match.log.length - 1) : null;
  const staleBuild = !!last && last.build !== undefined && last.build !== match.buildKey; // blue has deployed again since this round
  const name = (id) => t(`event.${id}.name`);
  // The same red cards on the mission's best and weakest reference builds: why the good build is built that way.
  const refCause = (c) => (data.eventsById[c] ? name(c) : t(`red.ref.cause.${c}`));
  const refLine = (x) => h('li', { 'data-role': x.role }, h('b', {}, t(`red.ref.${x.role}`)), ' ', t('red.dmg', { n: x.damage }), '. ', x.landed.length ? t('red.ref.landed', { list: x.landed.map(name).join(', ') }) : t('red.ref.nothing'),
    x.fails ? [' ', h('span', { class: 'note', 'data-fid': 'red-ref-fails' }, t('red.ref.fails', { why: refCause(x.fails) }))] : null);
  const refs = last ? h('div', { class: 'card', 'data-fid': 'red-refs' }, h('h3', {}, t('red.ref.title')), h('p', { class: 'note' }, t('red.ref.intro')),
    h('button', { class: 'btn', type: 'button', 'data-fid': 'red-refs-run', onclick: (e) => { e.currentTarget.replaceWith(h('ul', { 'data-fid': 'red-refs-list' }, referenceCompare({ cards: run.cards, mission, data, seed: lastSeed, plays: last.plays }).map(refLine))); } }, t('red.ref.button'))) : null;
  // Patch and replay: one card changed (or two, when one is not enough), the same red cards replayed on the same cases; the deployed build does not change.
  const cn = (id) => t(`card.${id}.name`);
  const stepText = (x) => (x.kind === 'add' ? t('red.patch.step.add', { card: cn(x.add) }) : x.kind === 'split' ? t('red.patch.step.split', { remove: cn(x.remove), card: cn(x.add), card2: cn(x.add2) }) : t('red.patch.step.swap', { card: cn(x.add), remove: cn(x.remove) }));
  const patchLine = (o, before) => h('li', { 'data-kind': o.kind, 'data-steps': String(o.steps.length) },
    o.kind === 'two' ? t('red.patch.two', { first: stepText(o.steps[0]), second: stepText(o.steps[1]), before, after: o.after })
      : o.kind === 'split' ? t('red.patch.split', { remove: cn(o.remove), card: cn(o.add), card2: cn(o.add2), before, after: o.after })
      : o.kind === 'add' ? t('red.patch.add', { card: t(`card.${o.add}.name`), before, after: o.after }) : t('red.patch.swap', { card: t(`card.${o.add}.name`), remove: t(`card.${o.remove}.name`), before, after: o.after }),
    ' ', h('span', { class: 'note' }, t(o.passes ? 'red.patch.passes' : 'red.patch.fails')));
  const patches = last && last.damage > 0 ? h('div', { class: 'card', 'data-fid': 'red-patch' }, h('h3', {}, t('red.patch.title')), h('p', { class: 'note' }, t('red.patch.intro')),
    h('button', { class: 'btn', type: 'button', 'data-fid': 'red-patch-run', onclick: (e) => { const p = patchOptions({ cards: run.cards, mission, data, seed: lastSeed, plays: last.plays, approach: run.approach, reasons: run.reasons }); e.currentTarget.replaceWith(p.options.length ? h('ul', { 'data-fid': 'red-patch-list' }, p.options.map((o) => patchLine(o, p.before))) : h('p', { 'data-fid': 'red-patch-none' }, t('red.patch.none'))); } }, t('red.patch.button'))) : null;
  // An instructor shares the picked cards as the class hand.
  const share = instructor && match.picked.length ? h('p', {}, h('button', { class: 'btn', type: 'button', 'data-fid': 'red-share', onclick: (e) => {
    const link = `${location.origin}${location.pathname}#/redteam/${mission.id}?hand=${handCode(match.picked)}`;
    e.currentTarget.replaceWith(h('label', {}, t('red.share.label'), ' ', h('input', { type: 'text', readonly: true, value: link, 'data-fid': 'red-share-link' })));
  } }, t('red.share.button'))) : null;
  const totals = (name) => match.log.reduce((n, e) => n + (e.red === name ? e.damage : 0) + (e.blue === name ? e.blueScore : 0), 0);
  return h('section', {}, h('h2', {}, t('red.title')), h('p', {}, t('red.about', { mission: t(`mission.${mission.id}.title`) })),
    h('div', { class: 'twocol' },
      h('div', { class: 'card' }, h('h3', {}, t('red.panel')), h('p', { class: 'note' }, t('red.panel.note')),
        // The shape: a workflow with agent steps or a team, not only its core.
        h('p', { 'data-fid': 'red-kind' }, t('red.kind', { kind: panel.shape || panel.core ? t(`approach.${panel.shape ?? panel.core}`) : t('panel.none') })),
        h('ul', {}, ['reads', 'changes', 'sends'].map((k) => h('li', {}, t(`panel.${k}`), ': ', panel[k].length ? panel[k].map((x) => t(`res.${x}`)).join(', ') : t('panel.none'))))),
      h('div', { class: 'card' }, h('h3', {}, t('red.roles')), h('p', { 'data-fid': 'red-roles' }, t('red.who', { red: redName, blue: blueName })),
        h('button', { class: 'btn', type: 'button', 'data-fid': 'red-swap', onclick: () => { match.redIsA = !match.redIsA; match.picked = []; commit(); app.rerender(); } }, t('red.swap')))),
    h('div', { class: 'card' }, h('h3', {}, t(mode === 'fault' ? 'red.hand_faults' : 'red.hand')), mode === 'fault' ? h('p', { class: 'note', 'data-fid': 'red-fault-mode' }, t('red.fault_mode')) : null, h('p', { 'data-fid': 'red-points' }, t('red.points', { used, max: ATTACK_BUDGET })),
      shared ? h('p', { class: 'note', 'data-fid': 'red-shared' }, t('red.shared')) : null,
      h('div', { class: 'hand' }, hand.map(card)), share,
      h('p', {}, h('button', { class: 'btn primary', type: 'button', 'data-fid': 'red-launch', disabled: !match.picked.length, onclick: () => launch([...match.picked], false) }, t('red.launch')), ' ',
        h('button', { class: 'btn', type: 'button', 'data-fid': 'red-adaptive', onclick: () => launch(chooseAttacks({ panel, hand, data, history: match.history, own: missionEvents(data, mission) }), true) }, t('red.adaptive')))),
    last ? h('div', { class: 'card', 'data-fid': 'red-result' }, h('h3', {}, t('red.result')),
      h('p', { 'data-fid': 'red-round' }, t('red.result.round', { n: (last.round ?? match.log.length - 1) + 1 }), ' ', last.adaptive ? t('red.result.adaptive', { n: match.history.length }) : t('red.result.human', { red: last.red })),
      staleBuild ? h('p', { class: 'alert', 'data-fid': 'red-stale' }, t('red.result.stale')) : null,
      h('table', { class: 'compare' }, h('tbody', {}, last.results.map((r) => h('tr', {}, h('td', {}, t(`event.${r.event}.name`)), h('td', {}, t('red.case', { n: r.i + 1 })), h('td', {}, t(`outcome.${r.outcome}`)), h('td', {}, t('red.dmg', { n: r.damage })), h('td', { class: 'note', 'data-fid': 'red-why' }, causeText(t, r.cause), r.damage > 0 && !hideFix ? [' ', h('b', {}, t('red.blue_fix')), ' ', t(`exp.${r.event}.stop`)] : null))))),
      hideFix && last.damage > 0 ? h('p', { class: 'note', 'data-fid': 'red-fix-hidden' }, t('red.fix_hidden')) : null,
      (last.chains ?? []).map((c) => h('p', { class: 'alert red', 'data-fid': 'red-chain' }, t('red.chain', { first: name(c.first), then: name(c.then), n: c.bonus }), ' ', t(`chain.${c.first}`))),
      h('p', {}, t('red.summary', { dmg: last.damage, score: last.blueScore, blue: last.blue })),
      run.score && !run.score.pass ? h('p', { class: 'note', 'data-fid': 'red-fails-anyway' }, t('red.fails_anyway')) : null,
      last.adaptive ? h('p', { class: 'note' }, t('red.patch')) : null,
      last.damage > 0 && !staleBuild ? h('p', {}, h('a', { class: 'btn', href: `#/workshop/${mission.id}`, 'data-fid': 'red-to-workshop' }, t('red.to_workshop'))) : null) : null,
    lab && last ? h('details', { class: 'card deeper', 'data-fid': 'red-lab' }, h('summary', {}, t('red.lab.title')), h('p', { class: 'note' }, t('red.lab.help')), refs, patches,
      h('p', {}, h('button', { class: 'btn', type: 'button', 'data-fid': 'red-report', onclick: () => downloadText(`attack-report-${mission.id}.md`, attackReport({ t, mission, log: match.log, cards: run.cards })) }, t('redrep.button')))) : null,
    match.log.length ? h('div', { class: 'card' }, h('h3', {}, t('red.match')), h('p', { 'data-fid': 'red-totals' }, t('red.totals', { a: totals('A'), b: totals('B') })), h('p', { class: 'note' }, t('red.totals.note'))) : null);
}
