import { h } from './h.js';
import { withoutRound } from '../state/round.js';

// Shown when a screen cannot be drawn, instead of a blank page. Progress and stars are in the save and are not touched; the
// player can start the mission over (its round is dropped), clear every round in progress, or go back to the board.
export function recoverScreen(app, route) {
  const { t, store } = app;
  const id = route.params?.missionId;
  const known = id && app.data.missionsById[id];
  const go = (hash) => { if (location.hash === hash) app.rerender(); else location.hash = hash; };
  return h('section', { class: 'recover', 'data-fid': 'recover' },
    h('h2', {}, t('recover.title')),
    h('div', { class: 'card' }, h('p', { role: 'alert' }, t('recover.body')),
      h('div', { class: 'row' },
        known ? h('button', { type: 'button', class: 'btn primary', 'data-fid': 'recover-restart', onclick: () => { store.set({ rounds: withoutRound(store.get().rounds, id) }); go(`#/workshop/${id}`); } }, t('recover.restart')) : null,
        h('button', { type: 'button', class: 'btn', 'data-fid': 'recover-fresh', onclick: () => { store.set({ rounds: {}, match: null }); go('#/board'); } }, t('recover.fresh')),
        h('a', { class: 'btn', href: '#/board', 'data-fid': 'recover-board' }, t('recover.board')))));
}
