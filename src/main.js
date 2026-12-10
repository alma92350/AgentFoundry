import { parseHash } from './router.js';
import { screens } from './ui/screens.js';
import { createStore } from './state/store.js';
import { load, save } from './state/persist.js';
import { loadAll } from './data/load.js';
import { createT } from './i18n/index.js';
import { newRound } from './state/round.js';
import { h } from './ui/h.js';

const main = document.getElementById('main');
const query = new URLSearchParams(location.search);

function randomSeed() {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return `${a[0].toString(16)}${a[1].toString(16)}`;
}

async function boot() {
  let loaded;
  try {
    loaded = await loadAll(async (p) => {
      const r = await fetch(new URL(`./${p}`, document.baseURI));
      if (!r.ok) throw new Error(`${p}: ${r.status}`);
      return r.text();
    });
  } catch (e) {
    main.replaceChildren(h('p', { role: 'alert' }, `Could not load game data: ${e.message}`));
    return;
  }
  const { data, strings, raw } = loaded;
  const t = createT(strings);
  const persisted = load(window.localStorage);
  if (query.get('instructor') === '1') persisted.settings.instructor = true;
  const store = createStore({ save: persisted, route: parseHash(location.hash), seed: query.get('seed') || randomSeed(), rounds: {} });
  store.subscribe((s) => save(window.localStorage, s.save));
  let dispose = null;

  const app = {
    t, data, store, raw,
    roundFor(mission) {
      const rounds = store.get().rounds;
      if (!rounds[mission.id]) store.set({ rounds: { ...rounds, [mission.id]: newRound(mission, store.get().seed) } });
      return store.get().rounds[mission.id];
    },
    setRound(r) { store.set({ rounds: { ...store.get().rounds, [r.missionId]: r } }); },
    saveProgress(id, p) { const s = store.get().save; store.set({ save: { ...s, progress: { ...s.progress, [id]: { ...s.progress[id], ...p } } } }); },
    setSave(save) { store.set({ save }); },
    rerender: () => render(),
  };

  function render() {
    const focusId = document.activeElement?.dataset?.fid;
    const route = store.get().route;
    dispose?.();
    const node = screens[route.name](app, route);
    dispose = node.__dispose ?? null;
    main.replaceChildren(node);
    document.title = `Agent Foundry – ${t(`nav.${route.name}`)}`;
    for (const a of document.querySelectorAll('[data-route]')) {
      if (a.dataset.route === route.name || (route.name !== 'about' && a.dataset.route === 'board')) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const keep = focusId && main.querySelector(`[data-fid="${CSS.escape(focusId)}"]`);
    if (keep) keep.focus({ preventScroll: true });
    else main.focus({ preventScroll: true }); // move focus after navigation
  }

  window.addEventListener('hashchange', () => { store.set({ route: parseHash(location.hash) }); window.scrollTo(0, 0); render(); });

  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  const toggle = document.getElementById('instructor');
  toggle.checked = !!persisted.settings.instructor;
  toggle.addEventListener('change', () => {
    const s = store.get().save;
    store.set({ save: { ...s, settings: { ...s.settings, instructor: toggle.checked } } });
    render();
  });
  document.getElementById('seed').textContent = store.get().seed;
  render();
}
boot();
