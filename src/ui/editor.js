import { h } from './h.js';
import { checkMission, templateMission, MAX_CUSTOM } from '../state/custom.js';
import { downloadText } from '../export/usecase.js';

let refPick = { name: '', win: true, cards: [] };
let jsonOpen = false;
let areaEl = null; // the JSON box, kept in step when the form edits quietly
let draft = null; // the text being edited; kept across rebuilds
let report = null;


// A form over the mission file: every control edits the JSON below it, so the two always agree.
function missionForm(app, t) {
  const { data } = app;
  let w;
  try { w = JSON.parse(draft); if (!w?.mission || typeof w.mission !== 'object') throw new Error('shape'); w.text ??= {}; } catch { return h('p', { class: 'alert red', 'data-fid': 'form-broken' }, t('editor.f.broken')); }
  const m = w.mission;
  // quiet: typing in a field must not rebuild the page, or the next click would land on a removed button.
  const edit = (fn, quiet = false) => { fn(w, m); draft = JSON.stringify(w, null, 2); report = null; if (quiet) { if (areaEl) areaEl.value = draft; } else app.rerender(); };
  const text = (fid, label, get, set, area = false) => h('p', {}, h('label', {}, label, ' ', h(area ? 'textarea' : 'input', { 'data-fid': fid, ...(area ? { rows: 2, cols: 48 } : { type: 'text', size: 40 }), maxlength: 400, onchange: (e) => edit((a, b) => set(a, b, e.target.value), true) }, area ? get(w, m) ?? '' : null)));
  const field = (fid, label, value, set, extra = {}) => h('label', { class: 'opt' }, label, ' ', h('input', { 'data-fid': fid, type: 'number', value, ...extra, onchange: (e) => edit((a, b) => set(a, b, Number(e.target.value)), true) }));
  const titleIn = text('f-title', t('editor.f.title'), () => '', (a, b, v) => { a.text.title = v; });
  const withVal = (el, v) => { const i = el.querySelector('input,textarea'); if (i.tagName === 'TEXTAREA') i.value = v ?? ''; else i.value = v ?? ''; return el; };
  const offered = new Set(m.cards ?? []);
  const cardBox = (c, picked, onToggle, fid) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', 'data-fid': fid, checked: picked, onchange: (e) => onToggle(e.target.checked) }), ' ', t(`card.${c.id}.name`));
  const faults = data.events.filter((e) => e.family === 'fault');
  const eventOpts = (sel) => data.events.map((e) => h('option', { value: e.id, selected: e.id === sel }, t(`event.${e.id}.name`)));
  const refCards = data.cards.filter((c) => offered.has(c.id));
  return h('div', { class: 'card', 'data-fid': 'mission-form' }, h('h3', {}, t('editor.f.form')),
    withVal(titleIn, w.text.title),
    withVal(text('f-brief', t('editor.f.brief'), () => '', (a, b, v) => { a.text.brief = v; }, true), w.text.brief),
    withVal(text('f-hint', t('editor.f.hint'), () => '', (a, b, v) => { a.text.hint = v; }, true), w.text.hint),
    h('p', {}, withVal(text('f-id', t('editor.f.id'), () => '', (a, b, v) => { b.id = v.trim(); }), m.id)),
    h('p', {}, field('f-level', t('editor.f.level'), m.level, (a, b, v) => { b.level = v; }, { min: 0, max: 4 }), ' ',
      h('label', { class: 'opt' }, t('editor.f.class'), ' ', h('select', { 'data-fid': 'f-class', onchange: (e) => edit((a, b) => { b.dataClass = e.target.value; }, true) }, ['internal', 'restricted'].map((c) => h('option', { value: c, selected: m.dataClass === c }, t(`class.${c}`))))), ' ',
      field('f-budget', t('editor.f.budget'), m.budgetCredits, (a, b, v) => { b.budgetCredits = v; }, { min: 1 }), ' ',
      field('f-deadline', t('editor.f.deadline'), m.deadlineDays, (a, b, v) => { b.deadlineDays = v; }, { min: 1 })),
    h('fieldset', {}, h('legend', {}, t('editor.f.fit')), ['script', 'workflow', 'agent'].map((k) => field(`f-fit-${k}`, t(`approach.${k}`), Math.round((m.coreFit?.[k] ?? 0) / 100), (a, b, v) => { b.coreFit = { ...b.coreFit, [k]: Math.max(0, Math.min(100, v)) * 100 }; }, { min: 0, max: 100 }))),
    h('fieldset', {}, h('legend', {}, t('editor.f.cards')), data.cards.map((c) => cardBox(c, offered.has(c.id), (on) => edit((a, b) => { b.cards = data.cards.map((x) => x.id).filter((id) => (id === c.id ? on : offered.has(id))); }), `f-card-${c.id}`))),
    h('fieldset', {}, h('legend', {}, t('editor.f.deck')),
      (m.deck ?? []).map((d, i) => h('p', {}, h('select', { 'data-fid': `f-deck-ev-${i}`, 'aria-label': t('editor.f.deck'), onchange: (e) => edit((a, b) => { b.deck[i].event = e.target.value; }, true) }, eventOpts(d.event)), ' ',
        field(`f-deck-n-${i}`, t('editor.f.count'), d.count, (a, b, v) => { b.deck[i].count = Math.max(0, Math.min(50, v)); }, { min: 0, max: 50 }), ' ',
        h('button', { class: 'btn', type: 'button', 'data-fid': `f-deck-rm-${i}`, onclick: () => edit((a, b) => { b.deck.splice(i, 1); }) }, t('editor.f.remove')))),
      h('button', { class: 'btn', type: 'button', 'data-fid': 'f-deck-add', onclick: () => edit((a, b) => { (b.deck ??= []).push({ event: data.events[0].id, count: 5 }); }) }, t('editor.f.addevent'))),
    h('fieldset', {}, h('legend', {}, t('editor.f.ambient')), faults.map((e) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', 'data-fid': `f-amb-${e.id}`, checked: (m.ambient ?? []).includes(e.id), onchange: (ev) => edit((a, b) => { b.ambient = faults.map((x) => x.id).filter((id) => (id === e.id ? ev.target.checked : (b.ambient ?? []).includes(id))); }) }), ' ', t(`event.${e.id}.name`)))),
    h('fieldset', {}, h('legend', {}, t('editor.f.refs')),
      h('ul', {}, (m.referenceBuilds ?? []).map((b, i) => h('li', {}, `${b.id} (${b.expect?.pass ? t('editor.win') : t('editor.lose')}): ${b.cards.map((c) => t(`card.${c}.name`)).join(', ')} `, h('button', { class: 'btn', type: 'button', 'data-fid': `f-ref-rm-${i}`, onclick: () => edit((a, b2) => { b2.referenceBuilds.splice(i, 1); }) }, t('editor.f.remove'))))),
      h('p', {}, h('label', {}, t('editor.f.refname'), ' ', h('input', { type: 'text', 'data-fid': 'f-ref-name', value: refPick.name, maxlength: 40, onchange: (e) => { refPick.name = e.target.value; } })), ' ',
        h('label', { class: 'opt' }, t('editor.f.result'), ' ', h('select', { 'data-fid': 'f-ref-win', onchange: (e) => { refPick.win = e.target.value === 'win'; } }, h('option', { value: 'win', selected: refPick.win }, t('editor.win')), h('option', { value: 'lose', selected: !refPick.win }, t('editor.lose'))))),
      h('div', {}, refCards.map((c) => cardBox(c, refPick.cards.includes(c.id), (on) => { refPick.cards = on ? [...refPick.cards, c.id] : refPick.cards.filter((x) => x !== c.id); }, `f-ref-card-${c.id}`))),
      h('p', {}, h('button', { class: 'btn', type: 'button', 'data-fid': 'f-ref-add', onclick: () => {
        if (!refPick.cards.length) return;
        edit((a, b) => { (b.referenceBuilds ??= []).push({ id: (refPick.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `build_${b.referenceBuilds.length + 1}`).slice(0, 40), cards: [...refPick.cards], expect: { pass: refPick.win } }); });
        refPick = { name: '', win: true, cards: [] };
      } }, t('editor.f.addref')))));
}

export function editorScreen(app) {
  const { t, data, store, raw } = app;
  const save = store.get().save;
  const custom = save.custom ?? [];
  if (draft === null) draft = JSON.stringify(templateMission(), null, 2);
  const area = h('textarea', { class: 'code', 'data-fid': 'editor-text', 'aria-label': t('editor.text'), spellcheck: 'false', oninput: (e) => { draft = e.target.value; report = null; } }, draft);
  areaEl = area;
  const strings = { ...app.strings };
  const run = () => checkMission(draft, data, strings, raw.missionSchema, data.missions.map((m) => m.id));
  const out = h('div', { role: 'status', 'data-fid': 'editor-report' });
  const show = (r) => {
    report = r;
    // Native replaceChildren writes a null as the text "null" ("not valid JSONnull" with no reference builds to show).
    out.replaceChildren(...[r.ok ? h('p', { class: 'alert ok' }, t('editor.ok')) : h('div', { class: 'alert red' }, h('p', {}, t('editor.problems', { n: r.problems.length })), h('ul', {}, r.problems.map((p) => h('li', {}, p)))),
      r.refs.length ? h('table', { class: 'compare' }, h('thead', {}, h('tr', {}, h('th', {}, t('editor.ref')), h('th', {}, t('editor.expect')), h('th', {}, t('editor.rate')))),
        h('tbody', {}, r.refs.map((x) => h('tr', {}, h('td', {}, x.id), h('td', {}, x.expect ? t('editor.win') : t('editor.lose')), h('td', {}, `${x.passRate}% ${x.ok ? '✓' : '✗'}`))))) : null].filter(Boolean));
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
    missionForm(app, t),
    h('details', { class: 'card', open: jsonOpen || undefined, ontoggle: (e) => { jsonOpen = e.target.open; } }, h('summary', {}, t('editor.f.json')), h('p', {}, area)),
    h('p', {}, h('button', { class: 'btn', type: 'button', 'data-fid': 'editor-template', onclick: () => { draft = JSON.stringify(templateMission(), null, 2); report = null; app.rerender(); } }, t('editor.template')), ' ',
      h('button', { class: 'btn', type: 'button', 'data-fid': 'editor-check', onclick: () => show(run()) }, t('editor.check')), ' ', addBtn, ' ',
      h('button', { class: 'btn', type: 'button', 'data-fid': 'editor-export', onclick: () => downloadText('mission.json', draft) }, t('editor.export')), ' ',
      h('label', {}, t('editor.import'), ' ', file)),
    out,
    h('div', { class: 'card' }, h('h3', {}, t('editor.mine')),
      custom.length ? h('ul', {}, custom.map((w, i) => h('li', {}, `${w.mission.id} – ${w.text.title} `, h('button', { class: 'btn', type: 'button', 'data-fid': `editor-del-${w.mission.id}`, onclick: () => { app.setSave({ ...store.get().save, custom: custom.filter((_, j) => j !== i) }); location.reload(); } }, t('editor.delete')))))
        : h('p', { class: 'note' }, t('editor.none'))));
}
