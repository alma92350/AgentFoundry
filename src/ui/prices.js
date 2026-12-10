import { h } from './h.js';

export function pricesScreen(app) {
  const { t, data } = app;
  const p = data.prices;
  const usd = (cents) => (cents / 100).toFixed(2);
  const rows = p.models.map((m) => h('tr', {},
    h('th', { scope: 'row' }, m.id),
    h('td', {}, m.tier),
    h('td', {}, m.selfHosted ? t('prices.gpu_time') : `${usd(m.inCents)} / ${usd(m.outCents)}`),
    h('td', {}, (m.qualityX10 / 10).toFixed(1)),
    h('td', {}, m.speed !== undefined ? String(m.speed) : '–'),
    h('td', {}, m.retiresOn ?? '–')));
  return h('section', { class: 'prices' }, h('h2', {}, t('prices.title')),
    h('p', {}, t('prices.asof', { date: p.asOf })),
    h('p', { class: 'note' }, p.note),
    h('div', { class: 'card' }, h('table', { class: 'score' }, h('caption', {}, t('prices.caption')),
      h('thead', {}, h('tr', {}, ['model', 'tier', 'price', 'quality', 'speed', 'retires'].map((k) => h('th', { scope: 'col' }, t(`prices.col.${k}`))))),
      h('tbody', {}, rows))),
    h('p', {}, t('prices.gpu', { usd: usd(p.gpuHourCents) })));
}
