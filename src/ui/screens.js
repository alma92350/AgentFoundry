import { h } from './h.js';
import { boardScreen } from './board.js';
import { workshopScreen } from './workshop.js';
import { theatreScreen } from './theatre.js';
import { debriefScreen } from './debrief.js';
import { replayScreen } from './replay.js';

const simple = (titleKey, bodyKey) => (app) => h('section', {}, h('h2', {}, app.t(titleKey)), h('div', { class: 'card' }, h('p', {}, app.t(bodyKey))));

export const screens = {
  board: boardScreen,
  workshop: workshopScreen,
  run: theatreScreen,
  debrief: debriefScreen,
  replay: replayScreen,
  about: simple('about.title', 'about.body'),
  notfound: simple('notfound.title', 'notfound.body'),
};
