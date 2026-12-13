import { h } from './h.js';
import { LOCALES } from '../i18n/index.js';

// Display and sound settings. Everything is stored on this device only.
export function applySettings(settings) {
  const root = document.documentElement;
  root.dataset.contrast = settings.contrast ? 'high' : 'normal';
  const dark = settings.theme === 'dark' || ((settings.theme ?? 'auto') === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.projector = settings.projector ? 'on' : 'off';
  const auto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.dataset.motion = (settings.reducedMotion ?? auto) ? 'reduced' : 'full';
  root.lang = settings.locale === 'fr' ? 'fr' : 'en';
}

let isOpen = false; // the panel is rebuilt on every change; keep it open
export function settingsPanel(app) {
  const { t, store } = app;
  const s = store.get().save.settings;
  const set = (patch) => { const sv = store.get().save; app.setSave({ ...sv, settings: { ...sv.settings, ...patch } }); app.settingsChanged(); };
  const check = (fid, label, checked, patch) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', 'data-fid': fid, checked, onchange: (e) => set(patch(e.target.checked)) }), ' ', label);
  const cats = s.cats ?? { alert: true, trust: true, reveal: true };
  const lang = h('select', { id: 'lang-sel', 'data-fid': 'lang', onchange: (e) => set({ locale: e.target.value }) }, LOCALES.map((l) => h('option', { value: l, selected: (s.locale ?? 'en') === l }, t(`settings.lang.${l}`))));
  const audioOn = s.audio === null || s.audio === undefined ? !!s.instructor : !!s.audio;
  return h('details', { class: 'settings', open: isOpen, ontoggle: (e) => { isOpen = e.target.open; } }, h('summary', {}, t('settings.title')),
    h('div', { class: 'settings-body' },
      h('p', {}, h('label', { for: 'lang-sel' }, t('settings.language'), ' '), lang),
      h('p', {}, h('label', { for: 'theme-sel' }, t('settings.theme'), ' '), h('select', { id: 'theme-sel', 'data-fid': 'theme', onchange: (e) => set({ theme: e.target.value }) }, ['auto', 'light', 'dark'].map((v) => h('option', { value: v, selected: (s.theme ?? 'auto') === v }, t(`settings.theme.${v}`))))),
      check('set-showall', t('settings.showall'), !!s.showAll, (v) => ({ showAll: v })),
      check('set-contrast', t('settings.contrast'), !!s.contrast, (v) => ({ contrast: v })),
      check('set-projector', t('settings.projector'), !!s.projector, (v) => ({ projector: v })),
      check('set-motion', t('settings.motion'), s.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches, (v) => ({ reducedMotion: v })),
      h('fieldset', {}, h('legend', {}, t('settings.sound')),
        check('set-audio', t('settings.audio'), audioOn, (v) => ({ audio: v })),
        h('label', {}, t('settings.volume'), ' ', h('input', { type: 'range', min: 0, max: 100, value: s.volume ?? 60, 'data-fid': 'set-volume', 'aria-label': t('settings.volume'), onchange: (e) => set({ volume: Number(e.target.value) }) })),
        check('set-calm', t('settings.calm'), !!s.calm, (v) => ({ calm: v })),
        ['alert', 'trust', 'reveal'].map((c) => check(`set-cat-${c}`, t(`settings.cat.${c}`), cats[c] !== false, (v) => ({ cats: { ...cats, [c]: v } }))),
        h('button', { type: 'button', class: 'btn', 'data-fid': 'set-test', onclick: () => { app.audio.unlock(); app.audio.play('reveal'); } }, t('settings.test')))));
}
