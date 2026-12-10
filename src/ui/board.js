import { h } from './h.js';

export function boardScreen(app) {
  const { t, data, store } = app;
  const progress = store.get().save.progress;
  const posters = data.missions.map((m) => {
    const stars = progress[m.id]?.stars ?? 0;
    return h('article', { class: 'card poster', 'aria-labelledby': `mt-${m.id}` },
      h('h3', { id: `mt-${m.id}` }, t(`mission.${m.id}.title`)),
      h('p', { class: 'meta' }, t('board.level', { level: m.level }), ' · ', t('board.budget', { credits: m.budgetCredits }), ' · ', t('board.deadline', { days: m.deadlineDays })),
      h('p', {}, t(`mission.${m.id}.brief`)),
      h('p', { class: 'stars', 'aria-label': t('board.stars', { n: stars }) }, '★'.repeat(stars) + '☆'.repeat(2 - stars)),
      h('a', { class: 'btn', href: `#/workshop/${m.id}`, 'data-fid': `open-${m.id}` }, t('board.open')));
  });
  return h('section', {}, h('h2', {}, t('board.title')), h('p', {}, t('board.intro')), h('div', { class: 'posters' }, posters));
}
