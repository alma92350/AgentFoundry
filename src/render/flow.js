// Build X-ray renderer: draws the parts of the player's build, moves labelled packets between them and shows
// each part's status. CSS-only styling (classes plus CSSOM transforms), so the strict CSP holds.
import { s } from './svg.js';

const GLYPH = { idle: '', working: '…', waiting: '…', ok: '✓', blocked: '◆', failed: '✕', hijacked: '!', compromised: '!', offline: '–', off: '–' };
const SHORT = 20;

export function nodeName(t, n) { return n.card ? t(`card.${n.id}.name`) : t(n.key); }
export function roleName(t, n) {
  if (n.role === 'reader' || n.role === 'writer') return t(`flow.role.${n.role}`);
  return t(`flow.role.${n.role === 'src' && n.outside ? 'src_out' : n.role === 'dst' && n.outside ? 'dst_out' : n.role}`);
}
const cut = (str) => (str.length > SHORT ? `${str.slice(0, SHORT - 1)}…` : str);
const centre = (n) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });

function packetShape(pk, hostile) {
  if (pk === 'untrusted' || hostile) return s('path', { d: 'M0,-10 L10,8 L-10,8 Z', class: 'pshape' });
  if (pk === 'restricted') return s('rect', { x: -8, y: -8, width: 16, height: 16, class: 'pshape' });
  if (pk === 'stop') return s('path', { d: 'M0,-10 L10,0 L0,10 L-10,0 Z', class: 'pshape' });
  return s('circle', { r: 9, class: 'pshape' });
}

export function flowView({ t, graph, reduceMotion }) {
  const g = graph; const els = new Map(); const status = new Map();
  const svg = s('svg', { viewBox: `${g.viewX} 0 ${g.viewW} ${g.height}`, class: 'flow', role: 'img', 'aria-label': t('flow.stage') });
  const edgeLayer = s('g', { class: 'fedges' });
  const nodeLayer = s('g', { class: 'fnodes' });
  const packet = s('g', { class: 'pkt', visibility: 'hidden' });
  svg.append(edgeLayer, nodeLayer, packet);
  const nodeBy = g.by;

  for (const [a, b] of g.edges) {
    const A = centre(nodeBy[a]); const B = centre(nodeBy[b]);
    edgeLayer.append(s('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: 'fedge' }));
  }
  for (const n of g.nodes) {
    const name = nodeName(t, n);
    const rect = s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 8, class: 'fbox' });
    const role = s('text', { x: n.x + 8, y: n.y + 13, class: 'frole' }, roleName(t, n));
    const label = s('text', { x: n.x + 8, y: n.y + 29, class: 'fname' }, cut(name));
    const stat = s('text', { x: n.x + 8, y: n.y + 43, class: 'fstat' }, '');
    const glyph = s('text', { x: n.x + n.w - 8, y: n.y + 15, 'text-anchor': 'end', class: 'fglyph' }, '');
    const grp = s('g', { class: `fnode role-${n.role}${n.outside ? ' outside' : ''}${n.hidden ? ' hidden' : ''} st-idle`, 'data-node': n.id }, s('title', {}, name), rect, role, label, stat, glyph);
    nodeLayer.append(grp);
    els.set(n.id, { grp, stat, glyph, label });
    status.set(n.id, 'idle');
  }

  function setOne(id, st) {
    const e = els.get(id); if (!e) return;
    status.set(id, st);
    e.grp.setAttribute('class', e.grp.getAttribute('class').replace(/ st-\w+/, '') + ` st-${st}`);
    e.stat.textContent = st === 'idle' ? '' : t(`flow.status.${st}`);
    e.glyph.textContent = GLYPH[st] ?? '';
  }
  function apply(map) {
    const changes = [];
    for (const [k, v] of Object.entries(map)) {
      for (const id of (k === '*' ? [...els.keys()] : [k])) { const was = status.get(id); if (was !== v) { changes.push({ id, from: was, to: v }); setOne(id, v); } }
    }
    return changes;
  }
  function reset() {
    packet.setAttribute('visibility', 'hidden'); packet.replaceChildren();
    for (const id of els.keys()) setOne(id, 'idle');
    els.get('ghost')?.grp.classList.add('hidden');
  }
  function showGhost(step) {
    const e = els.get('ghost'); if (!e) return;
    e.label.textContent = cut(t(`flow.node.${step.ghost}`));
    e.grp.classList.remove('hidden');
  }
  function launch(step, ms) {
    if (step.ghost) showGhost(step);
    const from = nodeBy[step.from]; const to = nodeBy[step.to];
    // The sender starts working (unless it is already in a settled state this case).
    if (status.get(step.from) === 'idle') setOne(step.from, 'working');
    if (step.from === step.to) { packet.setAttribute('visibility', 'hidden'); return; }
    const A = centre(from); const B = centre(to);
    packet.replaceChildren();
    const shape = packetShape(step.pk, step.hostile);
    const cls = `pkt pk-${step.pk}${step.wrong ? ' wrong' : ''}${step.hostile ? ' hostile' : ''}`;
    packet.setAttribute('class', cls);
    packet.append(shape);
    if (step.wrong) packet.append(s('text', { y: 4, 'text-anchor': 'middle', class: 'pmark' }, '✕'));
    const toRight = B.x < g.width * 0.72;
    packet.append(s('text', { x: toRight ? 14 : -14, y: -12, 'text-anchor': toRight ? 'start' : 'end', class: 'plabel' }, t(`flow.pk.${step.pk}`) + (step.wrong ? ` (${t('flow.wrong')})` : '')));
    packet.style.transitionDuration = '0ms';
    packet.style.transform = `translate(${A.x}px, ${A.y}px)`;
    packet.setAttribute('visibility', 'visible');
    if (reduceMotion || ms <= 0) { packet.style.transform = `translate(${B.x}px, ${B.y}px)`; return; }
    void packet.getBoundingClientRect();
    packet.style.transitionDuration = `${Math.round(ms * 0.75)}ms`;
    packet.style.transform = `translate(${B.x}px, ${B.y}px)`;
  }
  // The step lands: statuses change. Returns the changes for the caption.
  function arrive(step) {
    if (step.ghost) showGhost(step);
    const changes = apply(step.set);
    if (step.from !== step.to && !step.set[step.to] && status.get(step.to) === 'idle') { setOne(step.to, 'working'); changes.push({ id: step.to, from: 'idle', to: 'working' }); }
    return changes;
  }
  function snap(script) { // fast playback: jump to the end state
    reset();
    for (const st of script) { if (st.ghost) showGhost(st); apply(st.set); }
  }
  function hidePacket() { packet.setAttribute('visibility', 'hidden'); }
  return { el: svg, reset, launch, arrive, snap, hidePacket, status };
}

// What the caption panel says about one step. Returns plain strings (the UI sets them as text).
export function captionFor(t, g, step, changes = []) {
  const n = (id) => { const x = g.by[id]; return x ? nodeName(t, x) : id; };
  const to = g.by[step.to];
  const line = t(`flow.say.${step.say}`, { a: n(step.from), b: n(step.to), info: t(`flow.pk.${step.pk}`), n: step.n ?? '' });
  const does = to ? `${n(step.to)}: ${t(`flow.does.${to.role}`)}` : '';
  const ch = changes.filter((c) => c.id !== '*').slice(0, 4).map((c) => t('flow.change', { node: n(c.id), from: t(`flow.status.${c.from}`), to: t(`flow.status.${c.to}`) }));
  return { line, does, changes: ch, exp: step.exp ? t(`exp.${step.exp}.what`) : '' };
}
