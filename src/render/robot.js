import { s } from './svg.js';

// The player's robot, drawn from simple shapes. It gains visible gear as cards are placed:
// head cap = model, hands = tools, belt = controls, chest badge = core kind. Face = state glyph.
const FACE = { idle: '• •', walking: '• •', carrying: '• •', confused: '?', waiting: '…', hijacked: '!', stopped: '✕' };
const CORE_GLYPH = { script: '▤', workflow: '⇢', agent: '↻' };

export function robot({ core = null, hasModel = false, tools = 0, controls = 0, state = 'idle', size = 160 } = {}) {
  const g = s('g', { class: `robot robot-${state}` });
  g.append(s('rect', { x: 20, y: 120, width: 80, height: 14, rx: 7, fill: '#1B1F24' })); // tread base
  g.append(s('rect', { x: 30, y: 58, width: 60, height: 64, rx: 10, fill: '#fff', stroke: '#1B1F24', 'stroke-width': 3 })); // body
  g.append(s('rect', { x: 38, y: 66, width: 44, height: 26, rx: 4, fill: state === 'hijacked' ? '#D55E00' : '#E3EEF6', stroke: '#1B1F24', 'stroke-width': 2 })); // face
  g.append(s('text', { x: 60, y: 85, 'text-anchor': 'middle', 'font-size': 14, fill: state === 'hijacked' ? '#fff' : '#1B1F24', 'font-weight': 700 }, FACE[state] ?? FACE.idle));
  g.append(s('line', { x1: 60, y1: 58, x2: 60, y2: 44, stroke: '#1B1F24', 'stroke-width': 3 })); // antenna
  g.append(s('circle', { cx: 60, cy: 40, r: 5, fill: '#fff', stroke: '#1B1F24', 'stroke-width': 3 }));
  if (core) g.append(s('text', { x: 60, y: 108, 'text-anchor': 'middle', 'font-size': 14, fill: '#1B1F24' }, CORE_GLYPH[core]));
  if (hasModel) { // head cap with a chip
    g.append(s('rect', { x: 36, y: 50, width: 48, height: 8, rx: 3, fill: '#0072B2', stroke: '#1B1F24', 'stroke-width': 2 }));
    g.append(s('rect', { x: 55, y: 52, width: 10, height: 4, fill: '#fff' }));
  }
  for (let i = 0; i < Math.min(tools, 3); i++) { // tools in the hands
    g.append(s('rect', { x: 8 + i * 0, y: 78 + i * 12, width: 18, height: 10, rx: 2, fill: '#E69F00', stroke: '#1B1F24', 'stroke-width': 2 }));
  }
  for (let i = 0; i < Math.min(controls, 4); i++) { // belt shields
    g.append(s('polygon', { points: `${36 + i * 12},112 ${44 + i * 12},112 ${44 + i * 12},119 ${40 + i * 12},123 ${36 + i * 12},119`, fill: '#009E73', stroke: '#1B1F24', 'stroke-width': 1.5 }));
  }
  const svg = s('svg', { viewBox: '0 0 120 140', width: size, height: (size * 140) / 120, role: 'img', 'aria-hidden': 'true' }, g);
  return svg;
}

// Parcel shapes: circle = ordinary data, triangle = untrusted text, padlocked square = restricted data.
export function parcel(kind) {
  if (kind === 'untrusted') return s('g', { class: 'parcel' }, s('polygon', { points: '0,-12 12,10 -12,10', fill: '#D55E00', stroke: '#1B1F24', 'stroke-width': 2 }), s('text', { y: 7, 'text-anchor': 'middle', 'font-size': 11, fill: '#fff', 'font-weight': 700 }, '!'));
  if (kind === 'restricted') return s('g', { class: 'parcel' }, s('rect', { x: -11, y: -11, width: 22, height: 22, fill: '#0072B2', stroke: '#1B1F24', 'stroke-width': 2 }), s('text', { y: 5, 'text-anchor': 'middle', 'font-size': 12, fill: '#fff' }, '🔒'));
  return s('g', { class: 'parcel' }, s('circle', { r: 11, fill: '#8A9099', stroke: '#1B1F24', 'stroke-width': 2 }));
}
