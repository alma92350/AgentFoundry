// Build X-ray renderer: draws the parts of the player's build, moves labelled packets between them and shows
// each part's status. The core is drawn large: its inner machine (a ring for an agent, a stage list for a script
// or workflow) and its working memory are inside it, and the other parts plug in around it.
// CSS-only styling (classes plus CSSOM transforms), so the strict CSP holds.
//
// The view is driven by states (see stepStates in the engine): render(state) draws one picture, so stepping back and
// jumping work exactly like playing forward. launch(step) only flies the packet.
import { s } from './svg.js';
import { STAGES, SUB_STAGES, SITE, caseEvent } from '../engine/flow.js';
import { TOKENS, CONTEXT_FULL_IN_TOKENS, QUERY_CACHE_SAVES_PCT } from '../engine/constants.js';

const GLYPH = { idle: '', working: '…', waiting: '…', ok: '✓', blocked: '◆', failed: '✕', hijacked: '!', compromised: '!', offline: '–', off: '–' };
const SHORT = 20;

export function nodeName(t, n) { return n.lead ? t('flow.node.lead') : n.card ? t(`card.${n.id}.name`) : t(n.key); }
export function roleName(t, n) {
  if (n.role === 'reader' || n.role === 'writer') return t(`flow.role.${n.role}`);
  return t(`flow.role.${n.role === 'src' && n.outside ? 'src_out' : n.role === 'dst' && n.outside ? 'dst_out' : n.role}`);
}
const cut = (str, n = SHORT) => (str.length > n ? `${str.slice(0, n - 1)}…` : str);
const centre = (n) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
// Where the line from a node's centre towards another point leaves the node's box.
function anchor(n, toward) {
  const c = centre(n); const dx = toward.x - c.x; const dy = toward.y - c.y;
  if (!dx && !dy) return c;
  const k = Math.min(dx ? (n.w / 2) / Math.abs(dx) : Infinity, dy ? (n.h / 2) / Math.abs(dy) : Infinity);
  return { x: c.x + dx * k, y: c.y + dy * k };
}

function packetShape(pk, hostile) {
  if (pk === 'untrusted' || hostile) return s('path', { d: 'M0,-10 L10,8 L-10,8 Z', class: 'pshape' });
  if (pk === 'restricted') return s('rect', { x: -8, y: -8, width: 16, height: 16, class: 'pshape' });
  if (pk === 'stop') return s('path', { d: 'M0,-10 L10,0 L0,10 L-10,0 Z', class: 'pshape' });
  return s('circle', { r: 9, class: 'pshape' });
}

const EVENT_SAYS = new Set(['query_leak', 'blocked_at', 'hijack', 'handoff', 'handoff_sandbox', 'inherit', 'wrong_in', 'refused', 'wrong_out', 'leak', 'runaway', 'held_luck', 'no_way']);
const pct = (bp) => String(Math.round(bp / 10) / 10);
const DAMAGE = new Set(['query_leak', 'wrong_in', 'refused', 'wrong_out', 'sub_result', 'handoff', 'inherit', 'apply', 'leak', 'runaway', 'fail_end']);
const MEM_Y = 64; const MEM_STEP = 14;

export function flowView({ t, graph, reduceMotion }) {
  const g = graph; const els = new Map(); const status = new Map();
  const svg = s('svg', { viewBox: `${g.viewX} 0 ${g.viewW} ${g.height}`, class: 'flow', role: 'img', 'aria-label': t('flow.stage') });
  const edgeLayer = s('g', { class: 'fedges' });
  const nodeLayer = s('g', { class: 'fnodes' });
  const packet = s('g', { class: 'pkt', visibility: 'hidden' });
  svg.append(edgeLayer, nodeLayer, packet);
  const nodeBy = g.by;
  let coreUi = null; const subUi = new Map();

  for (const [a, b] of g.edges) {
    const A = centre(nodeBy[a]); const B = centre(nodeBy[b]);
    edgeLayer.append(s('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: 'fedge' }));
  }

  // The core's inner machine and working memory.
  function drawCore(n, grp) {
    const type = n.card.core ?? 'script';
    const stages = STAGES[type] ?? STAGES.script;
    const stageName = (st) => t(`flow.stage.${type}_${st}`);
    const items = new Map();
    if (type === 'agent') {
      const cx = n.x + 80; const cy = n.y + 78;
      grp.append(s('ellipse', { cx, cy, rx: 58, ry: 29, class: 'fring' }));
      const pos = { observe: [cx - 29, n.y + 40, 58], think: [n.x + 94, cy - 9, 58], decide: [cx - 29, n.y + 98, 58], act: [n.x + 8, cy - 9, 58] };
      stages.forEach((st, i) => {
        const [x, y, w] = pos[st];
        const rect = s('rect', { x, y, width: w, height: 18, rx: 9, class: 'fpill' });
        const text = s('text', { x: x + w / 2, y: y + 13, 'text-anchor': 'middle', class: 'fstage' }, `${i + 1} ${cut(stageName(st), 9)}`);
        const g1 = s('g', { class: 'fst', 'data-stage': st }, rect, text);
        grp.append(g1); items.set(st, { g: g1, text, label: `${i + 1} ` });
      });
      items.lap = s('text', { x: cx, y: cy + 3, 'text-anchor': 'middle', class: 'flap' }, '');
      grp.append(items.lap);
    } else {
      stages.forEach((st, i) => {
        const y = n.y + 46 + i * 15;
        const bg = s('rect', { x: n.x + 6, y: y - 11, width: 146, height: 14, rx: 4, class: 'fstgbg' });
        const mark = s('text', { x: n.x + 10, y, class: 'fmark' }, '·');
        const text = s('text', { x: n.x + 24, y, class: 'fstage' }, cut(stageName(st), 22));
        const g1 = s('g', { class: 'fst', 'data-stage': st }, bg, mark, text);
        grp.append(g1); items.set(st, { g: g1, mark, text });
      });
    }
    const exit = s('text', { x: n.x + 8, y: n.y + 126, class: 'fexit' }, '');
    const memBox = s('rect', { x: n.x + 160, y: n.y + 38, width: 132, height: 86, rx: 6, class: 'fmem' });
    const memTitle = s('text', { x: n.x + 166, y: n.y + 50, class: 'fmemt' }, t('flow.mem.title'));
    const memLines = Array.from({ length: 5 }, (_, i) => s('text', { x: n.x + 166, y: n.y + MEM_Y + i * MEM_STEP, class: 'fmeml' }, ''));
    // The lead's context window, under the working memory: it fills as the lead reads, and turns red when a rule is lost.
    const ctxText = s('text', { x: n.x + 290, y: n.y + 50, 'text-anchor': 'end', class: 'fctxt' }, '');
    const ctxBack = s('rect', { x: n.x + 160, y: n.y + 127, width: 132, height: 5, rx: 2, class: 'fctxb' });
    const ctxFill = s('rect', { x: n.x + 160, y: n.y + 127, width: 0, height: 5, rx: 2, class: 'fctxf' });
    if (g.contextBp) grp.append(ctxBack, ctxFill, ctxText);
    grp.append(exit, memBox, memTitle, ...memLines);
    return { type, stages, items, exit, memLines, ctxText, ctxFill };
  }

  function updateCore(core, mem, ctx) {
    const { type, stages, items } = coreUi;
    const at = stages.indexOf(core.stage);
    const ended = !!core.end;
    stages.forEach((st, i) => {
      const it = items.get(st);
      const cur = i === at;
      const done = ended ? (core.end === 'done' || i < at) : i < at;
      const bad = cur && (core.end === 'failed' || core.end === 'blocked');
      it.g.setAttribute('class', `fst${cur ? ' cur' : ''}${done && !cur ? ' done' : ''}${cur && core.end === 'done' ? ' done' : ''}${bad ? ' bad' : ''}${at < 0 && !ended ? '' : ''}`);
      if (it.mark) it.mark.textContent = bad ? '✕' : (done && !cur) || (cur && core.end === 'done') ? '✓' : cur ? '▶' : '·';
    });
    if (items.lap) items.lap.textContent = core.lap ? t('flow.lap', { n: core.lap }) : '';
    coreUi.exit.textContent = core.end ? `${t('flow.exit')}: ${t(`flow.end.${core.end}`)}` : core.stage ? t('flow.running') : '';
    coreUi.exit.setAttribute('class', `fexit${core.end === 'failed' || core.end === 'blocked' ? ' bad' : ''}`);
    coreUi.memLines.forEach((el, i) => {
      const m = mem[i];
      if (!m) { el.textContent = ''; el.setAttribute('class', 'fmeml'); return; }
      const marks = `${m.pk === 'untrusted' || m.hostile ? ' ▲' : ''}${m.restricted ? ' ■' : ''}${m.wrong ? ' ✕' : ''}`;
      el.textContent = cut(`${t(`flow.mem.${m.key}`)}: ${t(`flow.pk.${m.pk}`)}${marks}`, 25);
      el.setAttribute('class', `fmeml${m.wrong ? ' bad' : ''}`);
    });
    if (g.contextBp) {
      const bp = ctx?.bp ?? 0;
      coreUi.ctxFill.setAttribute('width', String(Math.round((132 * bp) / 10000)));
      coreUi.ctxFill.setAttribute('class', `fctxf${ctx?.lost ? ' bad' : bp >= 7000 ? ' full' : ''}`);
      coreUi.ctxText.textContent = ctx?.lost ? t('flow.ctx.lost') : t('flow.ctx.bar', { n: Math.round(bp / 100) });
      coreUi.ctxText.setAttribute('class', `fctxt${ctx?.lost ? ' bad' : ''}`);
    }
    void type;
  }

  for (const n of g.nodes) {
    const name = nodeName(t, n);
    const isCore = n === g.core;
    const rect = s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 8, class: 'fbox' });
    const roleText = isCore ? `${roleName(t, n)} · ${t(`flow.coretype.${n.card.core ?? 'script'}`)}` : roleName(t, n);
    const role = s('text', { x: n.x + 8, y: n.y + 13, class: 'frole' }, roleText);
    const label = s('text', { x: n.x + 8, y: n.y + 29, class: 'fname' }, cut(name, n.role === 'sub' ? 14 : SHORT));
    const stat = isCore
      ? s('text', { x: n.x + n.w - 8, y: n.y + 29, 'text-anchor': 'end', class: 'fstat' }, '')
      : s('text', { x: n.x + 8, y: n.y + 43, class: 'fstat' }, '');
    const fact = isCore ? null : s('text', { x: n.x + 8, y: n.y + 54, class: 'ffact' }, '');
    const glyph = s('text', { x: n.x + n.w - 8, y: n.y + 15, 'text-anchor': 'end', class: 'fglyph' }, '');
    const title = s('title', {}, name);
    const grp = s('g', { class: `fnode role-${n.role}${n.outside ? ' outside' : ''}${n.hidden ? ' hidden' : ''} st-idle`, 'data-node': n.id }, title, rect, role, label, stat, glyph);
    if (fact) grp.append(fact);
    if (n.role === 'sub') { // the helper's own small loop: observe (top), think (right), decide (bottom), act (left)
      const cx = n.x + n.w - 24; const cy = n.y + 28; const dots = {};
      grp.append(s('circle', { cx, cy, r: 10, class: 'fring' }));
      SUB_STAGES.forEach((st, i) => {
        const d = s('circle', { cx: cx + [0, 10, 0, -10][i], cy: cy + [-10, 0, 10, 0][i], r: 4, class: 'fdot' }, s('title', {}, t(`flow.stage.agent_${st}`)));
        grp.append(d); dots[st] = d;
      });
      subUi.set(n.id, dots);
    }
    nodeLayer.append(grp);
    if (isCore) coreUi = drawCore(n, grp);
    els.set(n.id, { grp, stat, glyph, label, fact, title, name });
    status.set(n.id, 'idle');
  }

  function setOne(id, st) {
    const e = els.get(id); if (!e) return;
    status.set(id, st);
    e.grp.setAttribute('class', e.grp.getAttribute('class').replace(/ st-\w+/, '') + ` st-${st}`);
    e.glyph.textContent = GLYPH[st] ?? '';
  }
  function setStat(id, st, factKey) {
    const e = els.get(id); if (!e) return;
    const text = st === 'idle' ? '' : t(`flow.status.${st}`);
    e.stat.textContent = text;
    if (e.fact) {
      const f = factKey ? t(`flow.fact.${factKey}`) : '';
      e.fact.textContent = cut(f, 26);
      e.title.textContent = f ? `${e.name}: ${text}${text ? ' · ' : ''}${f}` : e.name;
    }
  }

  // Draw one state. Idempotent. Returns the status changes since the last picture (for the caption).
  function render(state) {
    packet.setAttribute('visibility', 'hidden');
    const changes = [];
    const gh = els.get('ghost');
    if (gh) {
      if (state.ghost) { gh.label.textContent = cut(t(`flow.node.${state.ghost}`)); gh.grp.classList.remove('hidden'); } else gh.grp.classList.add('hidden');
    }
    for (const id of els.keys()) {
      const st = state.status[id] ?? 'idle';
      const was = status.get(id);
      if (was !== st) changes.push({ id, from: was, to: st });
      setOne(id, st); setStat(id, st, state.facts[id]);
    }
    for (const [id, dots] of subUi) for (const [st, d] of Object.entries(dots)) d.setAttribute('class', `fdot${state.subs?.[id] === st ? ' cur' : ''}`);
    updateCore(state.core, state.mem, state.ctx);
    return changes;
  }
  function launch(step, ms) {
    if (step.ghost) {
      const gh = els.get('ghost');
      if (gh) { gh.label.textContent = cut(t(`flow.node.${step.ghost}`)); gh.grp.classList.remove('hidden'); }
    }
    const from = nodeBy[step.from]; const to = nodeBy[step.to];
    if (step.from === step.to) { packet.setAttribute('visibility', 'hidden'); return; }
    const A = anchor(from, centre(to)); const B = anchor(to, centre(from));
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
  function hidePacket() { packet.setAttribute('visibility', 'hidden'); }
  return { el: svg, render, launch, hidePacket, status };
}

// The numbers that matter for one step of one case (empty when there is nothing specific to say).
function numbersFor(t, g, step, kase) {
  const nu = kase?.nums; if (!nu) return '';
  const to = g.by[step.to]; const o = nu.odds;
  const evName = nu.event ? t(`event.${nu.event.id}.name`) : '';
  const eventLine = () => {
    const e = nu.event; if (!e) return '';
    const parts = e.applied.map((r) => `${t(`card.${r.card}.name`)} ${r.bp / 100 > 0 ? '+' : '−'}${Math.abs(r.bp / 100)}`);
    const adj = e.adjBp ?? 0; // what the model's strength (or the context load) added or took off, before the controls
    if (Math.abs(adj) >= 100) parts.push(`${e.pressure != null ? t('flow.num.context_adj', { load: pct(e.pressure) }) : g.model?.card ? t(`card.${g.model.card.id}.name`) : t('flow.num.model_adj')} ${adj > 0 ? '+' : '−'}${Math.round(Math.abs(adj) / 100)}`);
    const list = parts.length ? parts.join(', ') : t('flow.num.no_control');
    const main = t('flow.num.event', { event: evName, final: pct(e.finalBp), base: pct(e.baseBp), list });
    const fell = step.exp && e.applied.length && e.finalBp > 0 && ['fail', 'leak', 'attack_success'].includes(kase.c?.outcome) ? ` ${t('flow.num.fell', { final: pct(e.finalBp) })}` : ''; // the case fell in the part the controls could not remove
    if (!e.team) return main + fell;
    const tm = e.team.split ? t('flow.num.team_split', { n: e.team.n, pts: pct(e.team.split * (e.team.n - 1)) }) : e.team.pct ? t('flow.num.team_pct', { n: e.team.n, mult: String((100 + e.team.pct * (e.team.n - 1)) / 100) }) : t('flow.num.team_bp', { n: e.team.n, pts: pct(e.team.bp * (e.team.n - 1)) });
    return `${main} ${tm}${fell}`;
  };
  switch (step.say) {
    case 'task': return t('flow.num.task', { trust: nu.trustBefore, att: nu.hasGate ? t('flow.num.att', { n: nu.attBefore, max: 12 }) : '' }).trim();
    case 'prompt': case 'rules': {
      const base = t('flow.num.attempt', { p: pct(o.singleBp), fit: pct(o.fitBp) });
      // A fuller context window is re-sent every round, so the lead's input tokens (and cost) grow with it.
      return g.contextBp && step.say === 'prompt' ? `${base} ${t('flow.num.context_cost', { load: pct(g.contextBp), more: Math.round((CONTEXT_FULL_IN_TOKENS * g.contextBp) / 100 / TOKENS.agent.in) })}` : base;
    }
    case 'fanout': if (o.helperBp != null) return t('flow.num.fanout_helper', { n: o.width, h: pct(o.helperBp), team: pct(o.exploreBp), judge: pct(o.judgeBp), final: pct(o.teamBp), lead: pct(o.singleBp), who: t(`card.${g.helper.id}.name`).toLowerCase() });
      return t('flow.num.fanout', { n: o.width, one: pct(o.singleBp), team: pct(o.teamBp), naive: pct(o.naiveBp) });
    case 'approve_read': case 'approve_blind': return t('flow.num.approve', { before: nu.attBefore, after: nu.attAfter, pts: nu.attPts, below: nu.blindBelow });
    case 'check': case 'cap_check': case 'gate_call': case 'sandbox_pass': case 'screen': {
      if (to?.card?.reviewCatchBp) return t('flow.num.review', { catch: pct(to.card.reviewCatchBp), ok: pct(o.baseSuccessBp) });
      const r = nu.event?.applied.find((x) => to?.card?.tags?.includes(x.tag));
      if (nu.event && r) return t('flow.num.guard', { event: evName, pts: Math.abs(r.bp / 100), final: pct(nu.event.finalBp) }) + (['fail', 'leak', 'attack_success'].includes(kase.c.outcome) && nu.event.finalBp > 0 && caseEvent(kase.c) === nu.event.id ? ` ${t('flow.num.guard_hit', { final: pct(nu.event.finalBp) })}` : '');
      if (nu.event?.id === 'consensus_wrong_together' && to?.card?.tags?.includes('consensus')) return t('flow.num.vote_blind', { event: evName });
      return ''; // controls that do not watch this case are listed once, at the write
    }
    case 'act': {
      if (!step.firstAct || !nu.event) return '';
      const quiet = g.guards.filter((x) => !x.card.reviewCatchBp && !x.card.tags.includes('consensus') && !nu.event.applied.some((r) => x.card.tags.includes(r.tag)));
      return quiet.length ? t('flow.num.guards_quiet', { event: evName, list: quiet.map((x) => nodeName(t, x)).join(', ') }) : '';
    }
    case 'query': {
      if (!nu.queryMicro || !kase.fmt) return '';
      const cached = g.nodes.some((x) => x.card?.tags?.includes('query_cache'));
      const total = Math.floor((nu.queryMicro * o.width * (cached ? 100 - QUERY_CACHE_SAVES_PCT : 100)) / 100);
      return t(cached ? 'flow.num.query_cost_cache' : 'flow.num.query_cost', { each: kase.fmt(nu.queryMicro), n: o.width, total: kase.fmt(total) });
    }
    case 'no_way': return nu.event ? t('flow.num.no_path', { event: evName, final: pct(nu.event.finalBp) }) : '';
    case 'done': case 'fail_end': return t('flow.num.end', { cost: kase.fmt ? kase.fmt(nu.costMicro) : String(nu.costMicro), tb: nu.trustBefore, ta: nu.trustAfter });
    default:
      if (step.say === 'wrong_out' && !nu.event) return t('flow.num.miss', { miss: pct(10000 - o.baseSuccessBp) });
      return EVENT_SAYS.has(step.say) || (['sub_result', 'apply'].includes(step.say) && step.exp) ? eventLine() : '';
  }
}

// What the caption panel says about one step. Returns plain strings (the UI sets them as text).
// With the case ({ c, task }), it says what goes in, what comes out and why, using the real parts, the resources they
// touch and the case's own explanation; `dig` holds the deeper reading for the "Dig into this step" panel.
export function captionFor(t, g, step, changes = [], kase = null) {
  const n = (id) => { const x = g.by[id]; return x ? nodeName(t, x) : id; };
  const res = (list) => [...new Set(list)].map((r) => t(`res.${r}`)).join(', ');
  const capsOf = (node) => {
    if (!node) return '';
    if (node.card) return res(node.card.caps?.reads?.length ? node.card.caps.reads : [...(node.card.caps?.changes ?? []), ...(node.card.caps?.sends ?? [])]);
    if (node.id === 'src_search') return res(g.readers.filter((r) => r.searches).flatMap((r) => r.card.caps?.reads ?? []));
    if (node.role === 'src') return res(g.readers.filter((r) => !!r.untrusted === !!node.outside).flatMap((r) => r.card.caps?.reads ?? []));
    if (node.role === 'dst') return res(g.writers.filter((w) => !node.conf || w.card.tags.includes('confidential_output')).flatMap((w) => (node.outside ? w.card.caps?.sends : w.card.caps?.changes) ?? []));
    return '';
  };
  const to = g.by[step.to]; const from = g.by[step.from];
  const info = t(`flow.pk.${step.pk}`);
  const none = t('flow.fix_none');
  const stepWriter = [to, from].find((x) => x?.role === 'writer'); // the writer this step is about, when there are several
  const writer = stepWriter ?? g.writers[0];
  const p = {
    a: n(step.from), b: n(step.to), info, n: step.n ?? '',
    case: kase?.c && kase.c.kind !== 'normal' ? t(`event.${kase.c.kind}.name`) : t('flow.case_normal'),
    task: kase?.task ?? '',
    what: (['ghost_missing', 'no_way'].includes(step.say) && kase?.missing) || (step.say === 'blocked_at' && step.was === 'gate_call' && capsOf(g.readers.find((r) => r.searches) ?? g.readers[0])) || (step.say === 'gate_call' && capsOf(g.readers[0])) || capsOf(to) || capsOf(from) || info,
    target: (writer ? res([...(writer.card.caps?.changes ?? []), ...(writer.card.caps?.sends ?? [])]) : '') || t('flow.target_none'),
    afix: from?.card ? t(`card.${from.id}.fixes`) : none, bfix: to?.card ? t(`card.${to.id}.fixes`) : none,
    abreaks: from?.card ? t(`card.${from.id}.breaks`) : none, bbreaks: to?.card ? t(`card.${to.id}.breaks`) : none,
  };
  p.date = kase?.c?.cause?.date ?? '';
  const evId = kase?.c ? caseEvent(kase.c) : null;
  const own = evId ? t(`flow.say.${step.say}.${evId}`, p) : ''; // an event can say what this step means for it (which gap was read, where a leak went)
  const sayKey = own && !own.startsWith('⟦') ? `flow.say.${step.say}.${evId}` : `flow.say.${step.say}`;
  let line = t(sayKey, p);
  const does = to ? `${n(step.to)}: ${to.role === 'ops' && to.card ? t(`card.${to.id}.fixes`) : t(`flow.does.${to.role}`)}` : ''; // each operations card says what it does itself
  const ch = changes.filter((c) => c.id !== '*').slice(0, 4).map((c) => t('flow.change', { node: n(c.id), from: t(`flow.status.${c.from}`), to: t(`flow.status.${c.to}`) }));
  let io = { in: '', out: '', why: '' }; let dig = null;
  if (kase) {
    const v = step.say === 'blocked_at' && step.was === 'screen' ? 'blocked_screen' : step.say === 'screen' && step.wrong ? 'screen_wrong' : step.say === 'blocked_at' && ['gate_call', 'cap_check'].includes(step.was) ? 'blocked_gate' : step.say === 'context' && from?.card?.tags?.includes('instructions') ? 'context_rules': step.say === 'check' && to?.role === 'ctx' ? (step.wrong ? 'check_rule_wrong' : 'check_rule') : step.say === 'check' && step.wrong ? 'check_wrong' : ['fetch', 'return'].includes(step.say) && ['untrusted', 'restricted'].includes(step.pk) ? `${step.say}_${step.pk === 'restricted' ? 'private' : 'untrusted'}` : step.say;
    io = { in: t(`flow.in.${v}`, p), out: t(`flow.out.${v}`, p), why: t(`flow.why.${v}`, p) };
    if (step.exp) {
      // A control that stops the case: say what it did, and what would have happened without it.
      if (step.say === 'blocked_at') io.why = `${io.why} ${t('flow.without', { what: t(`exp.${step.exp}.what`) })}`;
      else if (['no_way', 'held_luck'].includes(step.say)) io.why = `${io.why} ${t('flow.if_worked', { what: t(`exp.${step.exp}.what`) })}`;
      else if (kase.nums?.event?.applied.length && kase.nums.event.id === caseEvent(kase.c)) io.why = t(kase.nums.event.finalBp > 0 ? 'flow.late.leftover' : 'flow.late.leftover_zero', { event: t(`event.${kase.nums.event.id}.name`), final: pct(kase.nums.event.finalBp) }); // controls lowered it, so the plain explanation would be false
      else io.why = t(`exp.${step.exp}.why`);
      // Where the damage happens, the output is the case's own account of it.
      if (step.wrong && DAMAGE.has(step.say)) io.out = t(`exp.${step.exp}.what`);
    }
    // A person who reads and approves something harmful saw the action, not what led to it.
    if (step.say === 'approve_read' && step.wrong) { io.out = t('flow.late.approve_read'); io.why = `${io.why} ${t('flow.late.approve_read_why')}`; }
    // Explorers whose own model was retired.
    if (step.say === 'model_off' && from?.role === 'sub') { io = { in: t('flow.helper.off_in', p), out: t('flow.helper.off_out', p), why: t('flow.helper.off_why', p) }; line = t('flow.helper.off_say', p); }
    // Explorers on their own model, and a budget that a team ran through.
    if (step.say === 'sub_work' && g.helper) io.why = t(g.helper.tags.includes('self_hosted') ? 'flow.helper.why_local' : 'flow.helper.why_small');
    if (step.say === 'unfunded' && g.subs.length) io.why = t('flow.helper.unfunded_team');
    // A coverage note does not read anything back: it lists what the answer did and did not cover.
    const cov = (step.say === 'verify' ? to : step.say === 'verdict' ? from : null)?.card?.tags?.includes('coverage_note');
    if (cov && step.say === 'verify') { io = { in: t('flow.cov.in', p), out: t('flow.cov.out', p), why: io.why }; line = t('flow.cov.say', p); }
    else if (cov) { io = { in: t('flow.cov.verdict_in', p), out: t('flow.cov.verdict_out', p), why: t('flow.cov.verdict_why', p) }; line = t('flow.cov.verdict_say', p); }
    // A read-back after a wrong plan: the write matches the plan, so the check cannot help.
    // ...unless this very check is what watches the damage: then it simply missed it this time.
    const watches = (node) => SITE[kase.nums?.event?.id] === 'write' && !!kase.nums.event.applied.some((r) => node?.card?.tags?.includes(r.tag));
    if (!cov && step.wrong && step.say === 'verify') io.out = t(watches(to) ? 'flow.late.verify_miss' : 'flow.late.verify', p);
    if (!cov && step.wrong && step.say === 'verdict') io.out = t(watches(from) ? 'flow.late.verdict_miss' : 'flow.late.verdict', p);
    // The part this step is about: the one that acts (the receiver, or the sender when it acts alone).
    const part = to?.card ? to : from?.card ? from : null;
    dig = { part: part ? { name: nodeName(t, part), role: roleName(t, part), does: t(`card.${part.id}.fixes`), tradeoff: t(`card.${part.id}.breaks`), touches: capsOf(part), discuss: t(`card.${part.id}.discuss`).startsWith('⟦') ? '' : t(`card.${part.id}.discuss`) } : null, exp: step.exp ?? null,
      // What the case did with it: the damage happened, a control stopped it, nothing stopped it but luck, or the build gave it no way in.
      mode: !step.exp ? null : step.say === 'blocked_at' ? 'stopped' : step.say === 'held_luck' ? 'luck' : step.say === 'no_way' ? 'noway' : 'damage',
      by: step.say === 'blocked_at' && to?.card ? { name: nodeName(t, to), does: t(`card.${to.id}.fixes`) } : null };
  }
  return { line, does, io, num: kase ? numbersFor(t, g, step, kase) : '', dig, changes: ch, exp: step.exp ? t(`exp.${step.exp}.what`) : '' };
}
