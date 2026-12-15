import { h } from './h.js';
import { sessionPanel } from './session.js';
import { isUnlocked, badgesFor, pathOrder } from '../state/unlocks.js';

export function boardScreen(app) {
  const { t, data, store } = app;
  const progress = store.get().save.progress;
  const instructor = !!store.get().save.settings.instructor;
  const posters = pathOrder(data.missions).map((m) => { // the learning path, not file order
    const stars = progress[m.id]?.stars ?? 0;
    const open = isUnlocked(m, progress, instructor);
    const badges = badgesFor(progress[m.id]);
    const expert = m.level >= 4; // level 4 reads like a real project: shown with a text tag and a heavier border, not colour alone
    return h('article', { class: `card poster${open ? '' : ' locked'}${expert ? ' expert' : ''}`, 'aria-labelledby': `mt-${m.id}` },
      h('h3', { id: `mt-${m.id}` }, t(`mission.${m.id}.title`)),
      expert ? h('p', { class: 'tag-expert', 'data-fid': `expert-${m.id}` }, t('board.expert')) : null,
      h('p', { class: 'meta' }, t('board.level', { level: m.level }), ' · ', t('board.budget', { credits: m.budgetCredits }), ' · ', t('board.deadline', { days: m.deadlineDays })),
      h('p', {}, t(`mission.${m.id}.brief`)),
      m.unlocks?.length ? h('p', { class: 'note' }, t('board.unlocks', { families: m.unlocks.map((f) => t(`family.${f}`)).join(', ') })) : null,
      h('p', { class: 'stars', 'aria-label': t('board.stars', { n: stars }) }, '★'.repeat(stars) + '☆'.repeat(3 - stars)),
      badges.length ? h('p', { class: 'badges', 'data-fid': `badges-${m.id}` }, t('board.badges', { list: badges.map((b) => t(`badge.${b}`)).join(', ') })) : null,
      open ? h('a', { class: 'btn', href: `#/workshop/${m.id}`, 'data-fid': `open-${m.id}` }, t('board.open'))
        : h('p', { class: 'alert', 'data-fid': `locked-${m.id}` }, '🔒 ', t('board.locked', { mission: t(`mission.${m.after}.title`) })));
  });
  return h('section', {}, h('h2', {}, t('board.title')), h('p', {}, t('board.intro')), sessionPanel(app), h('div', { class: 'posters' }, posters));
}
