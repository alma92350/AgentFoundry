import { s } from './svg.js';

// A small city map: the wall with its gate, the modules inside, and the ones outside.
// Shapes and words carry the meaning; colour is only a hint.
const BOX_W = 150, BOX_H = 26, GAP = 8, TOP = 44;
const GUARDS = ['approval', 'egress_allowlist', 'query_redaction'];

export function cityMap(t, analysis) {
  const inside = analysis.cards.filter((c) => c.zone === 'inside');
  const outside = analysis.cards.filter((c) => c.zone === 'outside');
  const rows = Math.max(inside.length, outside.length, 1);
  const height = TOP + rows * (BOX_H + GAP) + 16;
  const guarded = GUARDS.some((g) => analysis.tags.has(g));
  const trifecta = analysis.flags.trifecta;
  const box = (c, x, i) => s('g', {},
    s('rect', { x, y: TOP + i * (BOX_H + GAP), width: BOX_W, height: BOX_H, rx: 5, fill: '#fff', stroke: '#1B1F24', 'stroke-width': 2 }),
    s('text', { x: x + 8, y: TOP + i * (BOX_H + GAP) + 17, 'font-size': 11 }, t(`card.${c.id}.name`).slice(0, 24)));
  const gateY = Math.floor(height / 2) - 18;
  return s('svg', { viewBox: `0 0 520 ${height}`, class: 'citymap', role: 'img', 'aria-label': t('map.label', { inside: inside.length, outside: outside.length, gate: guarded ? t('map.gate_guarded') : t('map.gate_open') }) },
    s('rect', { x: 0, y: 0, width: 520, height, fill: '#E3EEF6' }),
    s('rect', { x: 350, y: 0, width: 170, height, fill: '#F5E9DF' }),
    s('line', { x1: 350, y1: 0, x2: 350, y2: height, stroke: '#1B1F24', 'stroke-width': 6 }),
    s('text', { x: 12, y: 24, 'font-size': 13, 'font-weight': 700 }, t('map.inside')),
    s('text', { x: 362, y: 24, 'font-size': 13, 'font-weight': 700 }, t('map.outside')),
    ...inside.map((c, i) => box(c, 12 + (i % 2) * 0, i)),
    ...outside.map((c, i) => box(c, 362, i)),
    s('rect', { x: 336, y: gateY, width: 28, height: 36, rx: 4, fill: guarded ? '#fff' : '#fbe3d4', stroke: '#1B1F24', 'stroke-width': trifecta ? 5 : 3 }),
    s('text', { x: 344, y: gateY + 23, 'font-size': 16 }, guarded ? '▣' : '⚠'),
    s('text', { x: 330, y: gateY + 52, 'text-anchor': 'end', 'font-size': 11 }, guarded ? t('map.gate_guarded') : t('map.gate_open')),
    ...(trifecta ? [s('text', { x: 12, y: height - 6, 'font-size': 11, 'font-weight': 700 }, `🚨 ${t('run.exit_open')}`)] : []));
}
