import { parseHash } from './router.js';
import { screens } from './ui/screens.js';
import { createStore } from './state/store.js';
import { load, save, loadSession, saveSession } from './state/persist.js';
import { loadAll } from './data/load.js';
import { translator } from './i18n/index.js';
import { createAudio } from './audio/audio.js';
import { applySettings, settingsPanel } from './ui/settings.js';
import { newRound, cleanRounds } from './state/round.js';
import { recoverScreen } from './ui/recover.js';
import { h } from './ui/h.js';
import { prepareData } from './engine/data.js';
import { applyMutators, encodeSession, decodeSession } from './engine/mutators.js';
import { checkMission, stringsOf } from './state/custom.js';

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
  let { data, strings, raw } = loaded;
  const { frStrings, learning } = loaded;
  const persisted = load(window.localStorage);
  // Instructor-made missions are re-checked on every start; a file that fails is ignored, never run.
  const custom = [];
  for (const w of Array.isArray(persisted.custom) ? persisted.custom.slice(0, 10) : []) {
    const r = checkMission(JSON.stringify(w), data, strings, raw.missionSchema, [...data.missions.map((m) => m.id), ...custom.map((c) => c.mission.id)]);
    if (r.ok) custom.push(r.wrapper);
  }
  if (custom.length) {
    raw = { ...raw, missions: [...raw.missions, ...custom.map((w) => w.mission)] };
    data = prepareData(raw);
    strings = { ...strings, ...Object.assign({}, ...custom.map(stringsOf)) };
  }
  persisted.custom = custom;
  if (query.get('instructor') === '1') persisted.settings.instructor = true;
  if (['en', 'fr', 'pseudo'].includes(query.get('lang'))) persisted.settings.locale = query.get('lang');
  const t = translator(persisted.settings.locale ?? 'en', strings, frStrings);
  // Pick up the round in progress, unless the link names a different seed.
  const kept = loadSession(window.localStorage);
  const resume = kept && (!query.get('seed') || query.get('seed') === kept.seed) ? kept : null;
  const store = createStore({ save: persisted, route: parseHash(location.hash), seed: resume?.seed ?? (query.get('seed') || randomSeed()), rounds: cleanRounds(resume?.rounds ?? {}, data.missions.map((m) => m.id), Object.keys(data.cardsById)), match: resume?.match ?? null, session: { mutators: resume?.mutators ?? [] } });
  store.subscribe((s) => { save(window.localStorage, s.save); saveSession(window.localStorage, s); });
  let dispose = null;

  const app = {
    t, data, store, raw, strings, learning,
    audio: null, live: null,
    // The mission as played now: the session's mutators applied to the base mission.
    mission(id) {
      const m = data.missionsById[id];
      // openCatalog: the choice level (workshop) decides which cards are shown; the engine accepts any real card.
      return m && { ...applyMutators(m, store.get().session.mutators, data), openCatalog: true };
    },
    mutators: () => store.get().session.mutators,
    sessionCode: () => encodeSession({ seed: store.get().seed, mutators: store.get().session.mutators }),
    applySession({ seed, mutators }) {
      store.set({ seed, rounds: {}, match: null, session: { mutators } });
      document.getElementById('seed').textContent = seed;
      render();
    },
    decodeSession,
    roundFor(mission) {
      const rounds = store.get().rounds;
      if (!rounds[mission.id]) store.set({ rounds: { ...rounds, [mission.id]: newRound(mission, store.get().seed) } });
      return store.get().rounds[mission.id];
    },
    setRound(r) { store.set({ rounds: { ...store.get().rounds, [r.missionId]: r } }); },
    saveProgress(id, p) { const s = store.get().save; store.set({ save: { ...s, progress: { ...s.progress, [id]: { ...s.progress[id], ...p } } } }); },
    setSave(save) { store.set({ save }); },
    rerender: () => render(),
    settingsChanged() {
      const st = store.get().save.settings;
      app.t = translator(st.locale ?? 'en', strings, frStrings);
      applyChrome();
      render();
    },
  };
  // Live mode exists only behind the gateway, and is probed only when asked for with ?live=1.
  if (query.get('live') === '1') {
    try { const r = await fetch('api/live/status'); if (r.ok) app.live = await r.json(); } catch { /* no gateway */ }
  }
  app.audio = createAudio(() => store.get().save.settings, () => store.get().save.settings.instructor);
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => app.audio.unlock(), { once: true });

  // Static labels, the settings panel and the instructor-only links follow the settings.
  function applyChrome() {
    const st = store.get().save.settings;
    applySettings(st);
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = app.t(el.dataset.i18n);
    document.getElementById('nav-results').hidden = !st.instructor;
    document.getElementById('nav-editor').hidden = !st.instructor;
    document.getElementById('nav-live').hidden = !app.live;
    document.getElementById('settings').replaceChildren(settingsPanel(app));
  }

  function render() {
    const focusId = document.activeElement?.dataset?.fid;
    const route = store.get().route;
    try { dispose?.(); } catch (e) { console.error(e); }
    let node;
    // A screen that throws shows a way back instead of a blank page (and the round that broke it can be started over).
    try { node = screens[route.name](app, route); } catch (e) { console.error(e); node = recoverScreen(app, route); }
    dispose = node.__dispose ?? null;
    main.replaceChildren(node);
    document.title = `Agent Foundry – ${app.t(`nav.${route.name}`)}`;
    for (const a of document.querySelectorAll('[data-route]')) {
      if (a.dataset.route === route.name || (route.name !== 'about' && a.dataset.route === 'board')) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const keep = focusId && main.querySelector(`[data-fid="${CSS.escape(focusId)}"]`);
    if (keep) keep.focus({ preventScroll: true });
    else main.focus({ preventScroll: true }); // move focus after navigation
  }

  window.addEventListener('hashchange', () => { store.set({ route: parseHash(location.hash) }); window.scrollTo(0, 0); render(); });

  // An error in a button's handler or a late callback (not while a screen is drawn) would leave a half-updated screen:
  // show the same way back. Only this game's own errors count; a browser extension's are not ours to handle.
  const crashed = (err) => {
    if (!(err instanceof Error)) return;
    console.error(err);
    try { dispose?.(); } catch { /* already broken */ }
    dispose = null;
    main.replaceChildren(recoverScreen(app, store.get().route));
  };
  window.addEventListener('error', (e) => { if (!e.filename || e.filename.startsWith(location.origin)) crashed(e.error); });
  window.addEventListener('unhandledrejection', (e) => crashed(e.reason));

  const toggle = document.getElementById('instructor');
  toggle.checked = !!persisted.settings.instructor;
  toggle.addEventListener('change', () => {
    const s = store.get().save;
    store.set({ save: { ...s, settings: { ...s.settings, instructor: toggle.checked } } });
    applyChrome();
    render();
  });
  document.getElementById('seed').textContent = store.get().seed;
  applyChrome();
  render();
}
boot();
