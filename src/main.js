import { parseHash } from './router.js';
import { screens } from './ui/screens.js';
import { createStore } from './state/store.js';
import { load, save } from './state/persist.js';

const store = createStore({ save: load(window.localStorage), route: parseHash(location.hash) });
store.subscribe((s) => save(window.localStorage, s.save));

const main = document.getElementById('main');

function render() {
  const route = store.get().route;
  main.replaceChildren(screens[route.name](route));
  document.title = `Agent Foundry – ${route.name}`;
  for (const a of document.querySelectorAll('[data-route]')) {
    if (a.dataset.route === route.name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  main.focus({ preventScroll: true }); // move focus after navigation
}

window.addEventListener('hashchange', () => {
  store.set({ route: parseHash(location.hash) });
  render();
});
render();
