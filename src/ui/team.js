import { h } from './h.js';
import { decodeBuild, encodeBuild, buildOf, evaluateBuild, diffCards } from '../export/share.js';
import { downloadText } from '../export/usecase.js';
import { pathOrder } from '../state/unlocks.js';

const MAX_TEAM = 12;

export function teamScreen(app) {
  const { t, data, store } = app;
  const save = store.get().save;
  // Only builds this game can still run: a kept build for a mission or card that is gone is left out, never simulated.
  const team = (save.team ?? []).filter((b) => decodeBuild(JSON.stringify(b), data).ok);
  const rounds = store.get().rounds;
  const setTeam = (list) => { app.setSave({ ...store.get().save, team: list.slice(-MAX_TEAM) }); app.rerender(); };
  const msg = h('p', { class: 'note', role: 'status', 'data-fid': 'team-msg' });
  const input = h('textarea', { class: 'code', 'data-fid': 'team-paste', 'aria-label': t('team.paste'), rows: 3 });

  const add = (text, label) => {
    const r = decodeBuild(text, data);
    if (!r.ok) { msg.textContent = t(`team.err.${r.reason}`); return; }
    setTeam([...team, { ...r.build, name: r.build.name || label || t('team.unnamed') }]);
  };
  const file = h('input', { type: 'file', accept: '.json,application/json', 'data-fid': 'team-file', 'aria-label': t('team.file'), onchange: (e) => {
    const f = e.target.files[0];
    if (!f || f.size > 16 * 1024) { msg.textContent = t('team.err.size'); return; }
    const rd = new FileReader();
    rd.onload = () => add(String(rd.result), f.name.replace(/\.json$/, ''));
    rd.readAsText(f);
  } });

  const mine = pathOrder(data.missions).map((m) => rounds[m.id]).filter((r) => r?.lastRun?.kind === 'main');
  const shareBox = h('div', {});
  const share = (round) => {
    const b = buildOf({ round, run: round.lastRun, name: t('team.mine', { mission: t(`mission.${round.missionId}.title`) }), mutators: app.mutators() });
    const code = encodeBuild(b);
    shareBox.replaceChildren(h('p', {}, t('team.code')), h('p', { class: 'codebox', 'data-fid': 'team-code' }, code),
      h('button', { class: 'btn', type: 'button', 'data-fid': 'team-download', onclick: () => downloadText(`build-${round.missionId}.json`, JSON.stringify(b, null, 2)) }, t('team.download')));
  };

  const evald = team.map((b) => ({ b, e: evaluateBuild(b, data) }));
  const first = team[0];
  const head = (b, i) => h('th', { scope: 'col' }, b.name, ' ', h('button', { class: 'btn', type: 'button', 'aria-label': t('team.remove', { name: b.name }), 'data-fid': `team-rm-${i}`, onclick: () => setTeam(team.filter((_, j) => j !== i)) }, '×'));
  const cell = (fn) => evald.map(({ b, e }) => h('td', {}, e.ok ? fn(e, b) : t('team.invalid')));
  const table = team.length ? h('table', { class: 'compare', 'data-fid': 'team-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, ''), team.map(head))),
    h('tbody', {},
      h('tr', {}, h('th', { scope: 'row' }, t('team.mission')), team.map((b) => h('td', {}, t(`mission.${b.missionId}.title`), b.mutators.length ? ` (${b.mutators.map((m) => t(`mutator.${m}`)).join(', ')})` : ''))),
      h('tr', {}, h('th', { scope: 'row' }, t('team.pass')), cell((e) => (e.score.pass ? t('team.yes') : t('team.no')))),
      h('tr', {}, h('th', { scope: 'row' }, t('team.score')), cell((e) => e.score.total)),
      h('tr', {}, h('th', { scope: 'row' }, t('team.rate')), cell((e) => `${(e.trace.totals.successBp / 100).toFixed(0)}%`)),
      h('tr', {}, h('th', { scope: 'row' }, t('team.trust')), cell((e) => e.trace.totals.trust)),
      h('tr', {}, h('th', { scope: 'row' }, t('team.cost')), cell((e) => t('team.credits', { n: ((e.trace.totals.buildMicro + e.trace.totals.runMicro) / 100000).toFixed(1) }))),
      h('tr', {}, h('th', { scope: 'row' }, t('team.approach')), team.map((b) => h('td', {}, b.approach ? t(`approach.${b.approach}`) : '–'))),
      h('tr', {}, h('th', { scope: 'row' }, t('team.cards')), team.map((b) => h('td', {}, b.cards.map((c) => t(`card.${c}.name`)).join(', ')))),
      first ? h('tr', {}, h('th', { scope: 'row' }, t('team.diff', { name: first.name })), team.map((b, i) => {
        if (i === 0 || b.missionId !== first.missionId) return h('td', {}, '–');
        const d = diffCards(first.cards, b.cards);
        return h('td', {}, d.onlyB.length ? `+ ${d.onlyB.map((c) => t(`card.${c}.name`)).join(', ')}` : '', d.onlyB.length && d.onlyA.length ? h('br') : null, d.onlyA.length ? `− ${d.onlyA.map((c) => t(`card.${c}.name`)).join(', ')}` : '');
      })) : null)) : h('p', { 'data-fid': 'team-empty' }, t('team.empty'));

  return h('section', {}, h('h2', {}, t('team.title')), h('p', {}, t('team.intro')),
    h('div', { class: 'card' }, h('h3', {}, t('team.share')),
      mine.length ? h('p', {}, mine.map((r) => h('button', { class: 'btn', type: 'button', 'data-fid': `team-share-${r.missionId}`, onclick: () => share(r) }, t(`mission.${r.missionId}.title`)))) : h('p', { class: 'note' }, t('team.nobuild')),
      shareBox),
    h('div', { class: 'card' }, h('h3', {}, t('team.add')), h('p', {}, h('label', {}, t('team.paste'), input)),
      h('p', {}, h('button', { class: 'btn primary', type: 'button', 'data-fid': 'team-add', onclick: () => add(input.value, '') }, t('team.addbtn')), ' ', h('label', {}, t('team.file'), ' ', file)), msg),
    h('div', { class: 'card' }, h('h3', {}, t('team.compare')), h('p', { class: 'note' }, t('team.recomputed')), table));
}
