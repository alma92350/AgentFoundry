import { h } from './h.js';
import { resultsRows, resultsCsv } from '../state/results.js';
import { downloadText } from '../export/usecase.js';

export function resultsScreen(app) {
  const { t, data, store } = app;
  const save = store.get().save;
  if (!save.settings.instructor) return h('section', {}, h('h2', {}, t('results.title')), h('p', {}, t('results.instructor_only')));
  const rows = resultsRows(save, data.missions);
  const played = rows.filter((r) => r.stars || r.guesses || r.best);
  return h('section', { class: 'results' }, h('h2', {}, t('results.title')), h('p', { class: 'note' }, t('results.help')),
    played.length ? h('div', { class: 'card' }, h('table', { class: 'score' }, h('caption', {}, t('results.caption')),
      h('thead', {}, h('tr', {}, ['mission', 'stars', 'best', 'badges', 'first', 'all'].map((k) => h('th', { scope: 'col' }, t(`results.col.${k}`))))),
      h('tbody', {}, played.map((r) => h('tr', {}, h('th', { scope: 'row' }, t(`mission.${r.mission}.title`)), h('td', {}, String(r.stars)), h('td', {}, String(r.best)), h('td', {}, r.badges || '–'),
        h('td', {}, `${r.firstCorrect}/${r.firstGuesses}`), h('td', {}, `${r.correct}/${r.guesses}`)))))) : h('p', {}, t('results.none')),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', 'data-fid': 'results-csv', disabled: !played.length, onclick: () => downloadText('results.csv', resultsCsv(played)) }, t('results.csv')),
      h('button', { class: 'btn', 'data-fid': 'results-clear', onclick: () => { app.setSave({ ...save, guesses: [] }); app.rerender(); } }, t('results.clear'))));
}
