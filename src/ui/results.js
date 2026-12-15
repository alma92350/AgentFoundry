import { h } from './h.js';
import { resultsRows, resultsCsv } from '../state/results.js';
import { downloadText } from '../export/usecase.js';
import { pathOrder } from '../state/unlocks.js';
import { decodeSheet, classRows, classAverage, classCsv, classCauses, classCausesCsv, approachCell, classTokens, sameSheet, MAX_SHEET_BYTES, MAX_PLAYERS } from '../state/classsheet.js';

// A button that wipes data asks once more on the first click: one stray click mid-class must not lose everyone's files.
export function twice(attrs, label, sure, act) {
  let armed = false;
  const b = h('button', { ...attrs, onclick: () => { if (!armed) { armed = true; b.textContent = sure; b.setAttribute('data-armed', 'true'); return; } act(); } }, label);
  return b;
}

export function resultsScreen(app) {
  const { t, data, store } = app;
  const save = store.get().save;
  if (!save.settings.instructor) return h('section', {}, h('h2', {}, t('results.title')), h('p', {}, t('results.instructor_only')));
  const rows = resultsRows(save, pathOrder(data.missions));
  const played = rows.filter((r) => r.stars || r.guesses || r.best);
  return h('section', { class: 'results' }, h('h2', {}, t('results.title')), h('p', { class: 'note' }, t('results.help')),
    played.length ? h('div', { class: 'card' }, h('table', { class: 'score' }, h('caption', {}, t('results.caption')),
      h('thead', {}, h('tr', {}, ['mission', 'stars', 'best', 'badges', 'first', 'all'].map((k) => h('th', { scope: 'col' }, t(`results.col.${k}`))))),
      h('tbody', {}, played.map((r) => h('tr', {}, h('th', { scope: 'row' }, t(`mission.${r.mission}.title`)), h('td', {}, String(r.stars)), h('td', {}, String(r.best)), h('td', {}, r.badges || '–'),
        h('td', {}, `${r.firstCorrect}/${r.firstGuesses}`), h('td', {}, `${r.correct}/${r.guesses}`)))))) : h('p', {}, t('results.none')),
    classSheet(app),
    classReport(app),
    classTokenReport(app),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', 'data-fid': 'results-csv', disabled: !played.length, onclick: () => downloadText('results.csv', resultsCsv(played)) }, t('results.csv')),
      twice({ class: 'btn', type: 'button', 'data-fid': 'results-clear', disabled: !(save.guesses ?? []).length }, t('results.clear'), t('results.clear.sure', { n: (save.guesses ?? []).length }), () => { app.setSave({ ...store.get().save, guesses: [] }); app.rerender(); })));
}

let classMsg = ''; // survives the rebuild that follows an import
function classSheet(app) {
  const { t, store } = app;
  const save = store.get().save;
  const sheets = save.classSheet ?? [];
  const set = (list) => { app.setSave({ ...store.get().save, classSheet: list }); app.rerender(); };
  const msg = h('p', { class: 'note', role: 'status', 'data-fid': 'class-msg' }, classMsg);
  const file = h('input', { type: 'file', accept: '.json,application/json', multiple: true, 'data-fid': 'class-file', 'aria-label': t('class.add'), onchange: (e) => {
    const files = [...e.target.files];
    Promise.all(files.map((f) => (f.size > MAX_SHEET_BYTES ? Promise.resolve({ ok: false, reason: 'size' }) : f.text().then(decodeSheet).catch(() => ({ ok: false, reason: 'format' }))))).then((rs) => { // a file that cannot be read is a bad file, not a crash
      let list = [...sheets];
      const notes = []; // every file gets its say: one bad file among thirty must not hide the others' fate
      rs.forEach((r, k) => {
        const file = files[k].name;
        if (!r.ok) { notes.push(t('class.err.file', { file, why: t(`class.err.${r.reason}`) })); return; }
        if (list.length >= MAX_PLAYERS) { notes.push(t('class.err.file', { file, why: t('class.full') })); return; }
        const sheet = { ...r.sheet, name: r.sheet.name || t('class.unnamed') };
        if (list.some((x) => sameSheet(x, sheet))) { notes.push(t('class.dup', { name: sheet.name })); return; }
        list = [...list, sheet];
      });
      classMsg = [t('class.added', { n: list.length - sheets.length, total: list.length }), ...notes].join(' ');
      set(list);
    });
  } });
  const rows = classRows(sheets);
  const avg = classAverage(rows);
  const cell = (v) => (v === null || v === undefined ? '–' : String(v));
  return h('div', { class: 'card', 'data-fid': 'class-sheet' }, h('h3', {}, t('class.title')), h('p', { class: 'note' }, t('class.help')),
    h('p', {}, h('label', {}, t('class.add'), ' ', file)), msg,
    rows.length ? h('table', { class: 'score' },
      h('thead', {}, h('tr', {}, ['player', 'stars', 'passed', 'first', 'before', 'after', 'gain'].map((k) => h('th', { scope: 'col' }, t(`class.col.${k}`))))),
      h('tbody', {}, rows.map((r, i) => h('tr', {}, h('th', { scope: 'row' }, r.name, ' ', h('button', { class: 'btn', type: 'button', 'aria-label': t('class.remove', { name: r.name }), 'data-fid': `class-rm-${i}`, onclick: () => set(sheets.filter((_, j) => j !== i)) }, '×')),
        h('td', {}, String(r.stars)), h('td', {}, String(r.passed)), h('td', {}, r.first), h('td', {}, cell(r.before)), h('td', {}, cell(r.after)), h('td', {}, cell(r.gain))))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, t('class.avg')), h('td', {}, cell(avg.stars)), h('td', {}, cell(avg.passed)), h('td', {}, '–'), h('td', {}, cell(avg.before)), h('td', {}, cell(avg.after)), h('td', {}, cell(avg.gain)))))
      : h('p', { 'data-fid': 'class-empty' }, t('class.empty')),
    h('p', {}, h('button', { class: 'btn', type: 'button', 'data-fid': 'class-csv', disabled: !rows.length, onclick: () => downloadText('class.csv', classCsv(rows)) }, t('class.csv')), ' ',
      twice({ class: 'btn', type: 'button', 'data-fid': 'class-clear', disabled: !rows.length }, t('class.clear'), t('class.clear.sure', { n: rows.length }), () => { classMsg = ''; set([]); })));
}

// Where the class kept its tokens: for each mission, each token card, how many used it, passed, and what hit them.
function classTokenReport(app) {
  const { t, data, store } = app;
  const sheets = store.get().save.classSheet ?? [];
  const known = new Set(data.cards.filter((c) => c.family === 'identity' && c.tags.includes('has_token')).map((c) => c.id));
  const knownCauses = new Set([...data.events.map((e) => e.id), 'base_miss', 'missing_tool', 'model_retired', 'policy_breach', 'shutdown', 'unfunded']);
  const rows = classTokens(sheets, pathOrder(data.missions).map((m) => m.id), known, knownCauses);
  if (!rows.length) return null;
  const name = (c) => (data.eventsById[c] ? t(`event.${c}.name`) : t(`cause.${c}`));
  return h('div', { class: 'card', 'data-fid': 'class-tokens' }, h('h3', {}, t('class.tokens.title')), h('p', { class: 'note' }, t('class.tokens.help')),
    h('table', { class: 'score' },
      h('thead', {}, h('tr', {}, ['mission', 'token', 'players', 'passed', 'causes'].map((k) => h('th', { scope: 'col' }, t(`class.tokens.col.${k}`))))),
      h('tbody', {}, rows.flatMap((r) => r.choices.map((c, i) => h('tr', {}, h('th', { scope: 'row' }, i ? '' : t(`mission.${r.mission}.title`)), h('td', {}, t(`card.${c.token}.name`)), h('td', {}, String(c.players)), h('td', {}, String(c.passed)),
        h('td', {}, c.causes.length ? c.causes.map((x) => `${name(x.cause)} (${x.n})`).join(' · ') : '–')))))));
}

// X5. What stopped the class: per mission, the causes most players met on their last run, to steer the discussion.
function classReport(app) {
  const { t, data, store } = app;
  const sheets = store.get().save.classSheet ?? [];
  const known = new Set([...data.events.map((e) => e.id), 'base_miss', 'missing_tool', 'model_retired', 'policy_breach', 'shutdown', 'unfunded']);
  const name = (c) => (data.eventsById[c] ? t(`event.${c}.name`) : t(`cause.${c}`));
  const rows = classCauses(sheets, pathOrder(data.missions).map((m) => m.id), known);
  if (!rows.length) return null;
  const levelName = (l) => t(`workshop.level.${l}`);
  const approachName = (a) => t(`approach.${a}`); const otherNote = (n) => t('class.report.built_other', { n });
  return h('div', { class: 'card', 'data-fid': 'class-report' }, h('h3', {}, t('class.report.title')), h('p', { class: 'note' }, t('class.report.help')),
    h('table', { class: 'score' },
      h('thead', {}, h('tr', {}, ['mission', 'players', 'passed', 'causes', 'levels', 'approaches'].map((k) => h('th', { scope: 'col' }, t(`class.report.col.${k}`))))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, t(`mission.${r.mission}.title`)), h('td', {}, String(r.players)), h('td', {}, String(r.passed)),
        h('td', {}, r.causes.length ? r.causes.map((x) => `${name(x.cause)} (${x.n})`).join(' · ') : '–'),
        h('td', { 'data-fid': `class-levels-${r.mission}` }, r.levels.length ? r.levels.map((x) => `${levelName(x.level)} (${x.n})`).join(' · ') : '–'),
        h('td', { 'data-fid': `class-approaches-${r.mission}` }, r.approaches.length ? approachCell(r, approachName, otherNote, ' · ') : '–'))))),
    h('p', { class: 'note' }, t('class.report.levels_note')),
    h('p', {}, h('button', { class: 'btn', type: 'button', 'data-fid': 'class-report-csv', onclick: () => downloadText('class-causes.csv', classCausesCsv(rows, name, levelName, approachName, otherNote)) }, t('class.report.csv'))));
}
