import { h } from './h.js';
import { boardScreen } from './board.js';
import { workshopScreen } from './workshop.js';
import { theatreScreen } from './theatre.js';
import { debriefScreen } from './debrief.js';
import { replayScreen } from './replay.js';
import { pricesScreen } from './prices.js';
import { resultsScreen } from './results.js';
import { redteamScreen } from './redteam.js';
import { teamScreen } from './team.js';
import { editorScreen } from './editor.js';
import { liveScreen } from './live.js';
import { learnScreen } from './learn.js';

const simple = (titleKey, bodyKey) => (app) => h('section', {}, h('h2', {}, app.t(titleKey)), h('div', { class: 'card' }, h('p', {}, app.t(bodyKey))));

export const screens = {
  board: boardScreen,
  workshop: workshopScreen,
  run: theatreScreen,
  debrief: debriefScreen,
  replay: replayScreen,
  prices: pricesScreen,
  results: resultsScreen,
  redteam: redteamScreen,
  team: teamScreen,
  editor: editorScreen,
  live: liveScreen,
  learn: learnScreen,
  about: simple('about.title', 'about.body'),
  notfound: simple('notfound.title', 'notfound.body'),
};
