import { h } from './h.js';
import { MUTATORS } from '../engine/mutators.js';

let isOpen = false; // the board is rebuilt on every change; keep the panel as the user left it
// Session panel: the seed, the mutators and the share code that fixes both for a whole class.
export function sessionPanel(app) {
  const { t, store } = app;
  const on = app.mutators();
  const seed = store.get().seed;
  const codable = /^[a-z0-9_-]{1,24}$/.test(seed);
  const msg = h('p', { class: 'note', role: 'status', 'data-fid': 'session-msg' });
  const input = h('input', { type: 'text', 'data-fid': 'session-code', 'aria-label': t('session.enter'), size: 28, autocomplete: 'off' });
  const sure = () => !Object.keys(store.get().rounds).length || window.confirm(t('session.confirm'));
  const toggle = (m, v) => { if (!sure()) { app.rerender(); return; } app.applySession({ seed, mutators: MUTATORS.filter((x) => (x === m ? v : on.includes(x))) }); };
  return h('details', { class: 'card', open: isOpen, ontoggle: (e) => { isOpen = e.target.open; } }, h('summary', {}, t('session.title')),
    h('p', {}, t('session.intro')),
    h('fieldset', {}, h('legend', {}, t('session.mutators')),
      MUTATORS.map((m) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', 'data-fid': `mut-${m}`, checked: on.includes(m), onchange: (e) => toggle(m, e.target.checked) }), ' ', t(`mutator.${m}`)))),
    h('p', {}, t('session.code'), ': ', codable ? h('code', { class: 'codebox', 'data-fid': 'session-out' }, app.sessionCode()) : t('session.nocode')),
    h('p', {}, h('label', {}, t('session.enter'), ' ', input), ' ',
      h('button', { class: 'btn', type: 'button', 'data-fid': 'session-apply', onclick: () => {
        const r = app.decodeSession(input.value);
        if (!r.ok) { msg.textContent = t(`session.err.${r.reason}`); return; }
        if (sure()) app.applySession(r);
      } }, t('session.apply'))),
    msg);
}
