import { h } from './h.js';

const placeholder = (title, text) => () =>
  h('section', {}, h('h2', {}, title), h('div', { class: 'card' }, h('p', {}, text)));

export const screens = {
  board: placeholder('Mission board', 'Missions arrive in phase P1 (vertical slice).'),
  workshop: (route) => placeholder(`Workshop: ${route.params.missionId}`, 'The blueprint workshop arrives in phase P1.')(),
  replay: placeholder('Replay', 'The replay timeline arrives in phase P3.'),
  about: placeholder('About', 'Agent Foundry is a serious game about agentic AI. All content is synthetic.'),
  notfound: placeholder('Not found', 'This page does not exist.'),
};
