import { h } from './h.js';

// Live mode (R10): only reachable when the page is served by the live gateway (?live=1). Off until the user
// switches it on; the token stays in memory; nothing is sent while the switch is off.
const st = { on: false, token: '', log: [], busy: false, error: null };

export function liveScreen(app) {
  const { t } = app;
  const status = app.live;
  if (!status) return h('section', {}, h('h2', {}, t('live.title')), h('p', { class: 'alert', 'data-fid': 'live-unavailable' }, t('live.unavailable')));
  const prompt = h('textarea', { class: 'code', 'data-fid': 'live-prompt', 'aria-label': t('live.prompt'), rows: 4, maxlength: 2000 });
  const money = (micro) => `$${(micro / 1e6).toFixed(4)}`;
  const ask = async () => {
    st.busy = true; st.error = null; app.rerender();
    try {
      const r = await fetch('api/live/ask', { method: 'POST', headers: { 'content-type': 'application/json', 'x-live-token': st.token }, body: JSON.stringify({ prompt: prompt.value }) });
      const j = await r.json();
      if (!r.ok) st.error = j.error;
      else { st.log.push({ q: prompt.value, a: j.text, cost: j.costMicro }); app.live = { ...app.live, spentMicro: j.spentMicro }; }
    } catch { st.error = 'network'; }
    st.busy = false; app.rerender();
  };
  return h('section', {}, h('h2', {}, t('live.title')), h('p', {}, t('live.intro')),
    h('p', { class: 'banner' }, t('live.warning')),
    h('label', { class: 'opt' }, h('input', { type: 'checkbox', 'data-fid': 'live-switch', checked: st.on, onchange: (e) => { st.on = e.target.checked; app.rerender(); } }), ' ', t('live.switch')),
    st.on ? h('div', { class: 'card' },
      h('p', {}, h('label', {}, t('live.token'), ' ', h('input', { type: 'password', 'data-fid': 'live-token', autocomplete: 'off', value: st.token, oninput: (e) => { st.token = e.target.value; } }))),
      h('p', {}, h('label', {}, t('live.prompt'), prompt)),
      h('p', { 'data-fid': 'live-spend' }, t('live.spend', { spent: money(app.live.spentMicro), cap: money(app.live.capMicro) })),
      h('button', { class: 'btn primary', type: 'button', 'data-fid': 'live-ask', disabled: st.busy, onclick: ask }, t('live.ask')),
      st.error ? h('p', { class: 'alert', role: 'alert', 'data-fid': 'live-error' }, t(`live.err.${st.error}`)) : null,
      h('ol', { 'data-fid': 'live-log' }, st.log.map((e) => h('li', {}, h('strong', {}, e.q), h('br'), e.a, h('br'), h('span', { class: 'note' }, money(e.cost)))))) : null);
}
