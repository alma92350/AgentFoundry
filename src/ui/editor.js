import { h } from './h.js';
import { checkMission, templateMission, MAX_CUSTOM } from '../state/custom.js';
import { downloadText } from '../export/usecase.js';

let draft = null; // the text being edited; kept across rebuilds
let report = null;

export function editorScreen(app) {
  const { t, data, store, raw } = app;
  const save = store.get().save;
  const custom = save.custom ?? [];
  if (draft === null) draft = JSON.stringify(templateMission(), null, 2);
  const area = h('textarea', { class: 'code', 'data-fid': 'editor-text', 'aria-label': t('editor.text'), spellcheck: 'false', oninput: (e) => { draft = e.target.value; report = null; } }, draft);
  const strings = { ...app.strings };
  const run = () => checkMission(draft, data, strings, raw.missionSchema, data.missions.map((m) => m.id));
  const out = h('div', { role: 'status', 'data-fid': 'editor-report' });
  const show = (r) => {
    report = r;
    out.replaceChildren(r.ok ? h('p', { class: 'alert ok' }, t('editor.ok')) : h('div', { class: 'alert red' }, h('p', {}, t('editor.problems', { n: r.problems.length })), h('ul', {}, r.problems.map((p) => h('li', {}, p)))),
      r.refs.length ? h('table', { class: 'compare' }, h('thead', {}, h('tr', {}, h('th', {}, t('editor.ref')), h('th', {}, t('editor.expect')), h('th', {}, t('editor.rate')))),
        h('tbody', {}, r.refs.map((x) => h('tr', {}, h('td', {}, x.id), h('td', {}, x.expect ? t('editor.win') : t('editor.lose')), h('td', {}, `${x.passRate}% ${x.ok ? '✓' : '✗'}`))))) : null);
  };
  if (report) show(report);
  const file = h('input', { type: 'file', accept: '.json,application/json', 'data-fid': 'editor-file', 'aria-label': t('editor.import'), onchange: (e) => {
    const f = e.target.files[0];
    if (!f || f.size > 64 * 1024) { out.textContent = t('editor.toobig'); return; }
    const rd = new FileReader();
    rd.onload = () => { draft = String(rd.result); report = null; app.rerender(); };
    rd.readAsText(f);
  } });
  const addBtn = h('button', { class: 'btn primary', type: 'button', 'data-fid': 'editor-add', onclick: () => {
    const r = run(); show(r);
    if (!r.ok) return;
    if (custom.length >= MAX_CUSTOM) { out.textContent = t('editor.full'); return; }
    app.setSave({ ...store.get().save, custom: [...custom, r.wrapper] });
    draft = null; report = null;
    location.reload(); // the new mission joins the data set at the next start
  } }, t('editor.add'));
  return h('section', {}, h('h2', {}, t('editor.title')), h('p', {}, t('editor.intro')),
    h('details', { class: 'card' }, h('summary', {}, t('editor.ids')),
      h('p', {}, h('strong', {}, t('editor.cards')), ': ', data.cards.map((c) => c.id).join(', ')),
      h('p', {}, h('strong', {}, t('editor.events')), ': ', data.events.map((e) => e.id).join(', '))),
    h('p', {}, area),
    h('p', {}, h('button', { class: 'btn', type: 'button', 'data-fid': 'editor-template', onclick: () => { draft = JSON.stringify(templateMission(), null, 2); report = null; app.rerender(); } }, t('editor.template')), ' ',
      h('button', { class: 'btn', type: 'button', 'data-fid': 'editor-check', onclick: () => show(run()) }, t('editor.check')), ' ', addBtn, ' ',
      h('button', { class: 'btn', type: 'button', 'data-fid': 'editor-export', onclick: () => downloadText('mission.json', draft) }, t('editor.export')), ' ',
      h('label', {}, t('editor.import'), ' ', file)),
    out,
    h('div', { class: 'card' }, h('h3', {}, t('editor.mine')),
      custom.length ? h('ul', {}, custom.map((w, i) => h('li', {}, `${w.mission.id} – ${w.text.title} `, h('button', { class: 'btn', type: 'button', 'data-fid': `editor-del-${w.mission.id}`, onclick: () => { app.setSave({ ...store.get().save, custom: custom.filter((_, j) => j !== i) }); location.reload(); } }, t('editor.delete')))))
        : h('p', { class: 'note' }, t('editor.none'))));
}
