// Build X-ray: turns the player's blueprint into a graph of parts and turns each traced case into a script of
// steps (who sends what to whom, and which part changes status). Pure and deterministic: no DOM, no clock.
//
// A step is { from, to, pk, say, wrong?, hostile?, exp?, ghost?, set }:
//   pk    kind of information that travels (task, request, data, untrusted, restricted, prompt, context, answer,
//         action, verify, stop)
//   say   id of the narration string (flow.say.<id>)
//   exp   event id: the caption also shows exp.<id>.what
//   set   node id -> status applied when the step arrives ('*' = every node)
// A step whose from === to is a part acting on its own (a pulse in place).

export const W = 760;
export const ROW_H = 72;
export const NODE_H = 58;
export const CORE_W = 300;
export const CORE_H = 132;
export const STATUSES = ['idle', 'working', 'waiting', 'ok', 'blocked', 'failed', 'hijacked', 'compromised', 'offline', 'off'];
export const PAYLOADS = ['task', 'request', 'data', 'untrusted', 'restricted', 'prompt', 'context', 'answer', 'action', 'verify', 'stop'];
export const SAYS = ['task', 'request', 'fetch', 'return', 'context', 'prompt', 'answer', 'rules', 'loop', 'loop_prompt', 'delegate', 'fanout', 'cap_check', 'gate_call', 'query', 'query_out', 'query_leak', 'inherit', 'sandbox_pass', 'handoff_sandbox', 'sub_work', 'handoff', 'sub_result',
  'check', 'approve_read', 'approve_blind', 'act', 'apply', 'verify', 'verdict', 'done', 'fail_end', 'stop', 'blocked_at', 'held_luck', 'tried', 'screen',
  'no_way', 'ghost_missing', 'model_off', 'unfunded', 'budget_stop', 'shutdown', 'hijack', 'leak', 'wrong_in', 'refused', 'wrong_out', 'runaway'];
// Wording variants for steps whose text differs by what travels (outside text, private data).
export const VARIANTS = ['blocked_gate', 'blocked_screen', 'screen_wrong', 'check_wrong', 'check_rule', 'check_rule_wrong', 'context_rules', 'fetch_untrusted', 'fetch_private', 'return_untrusted', 'return_private'];
export const IO_IDS = [...SAYS, ...VARIANTS];
export const ROLES = ['task', 'core', 'model', 'sub', 'reader', 'writer', 'guard', 'ctx', 'ops', 'src', 'dst', 'ghost'];

// Guards run in this order between the core and the writers; the last two check the result after the write.
const GUARD_TAGS = ['sender_check', 'quarantine', 'fanout_cap', 'sandboxed_agents', 'query_redaction', 'pinned_packages', 'rate_cap', 'verifier', 'independent_review', 'consensus', 'review_queue', 'approval', 'output_filter', 'egress_allowlist', 'read_back', 'coverage_note'];
const POST_TAGS = new Set(['read_back', 'coverage_note']);

// Where in the flow each event does its damage. Every event must be listed (a unit test enforces it).
//   read: a reading tool returns something wrong      think: the model produces wrong content
//   loop: the agent circles                           write: a writing tool does the wrong thing
//   check: a control misfires                         attack: hostile input steers the build
//   query: a search query carries private details out
// The event behind a case: a deck event, or one that struck an ordinary-looking case at random.
export const caseEvent = (c) => (c.kind !== 'normal' ? c.kind : c.cause?.event ?? null);

export const SITE = {
  format_change: 'read', wrong_folder: 'write', blocked_source: 'read', portal_refusal: 'read', scan_misread: 'read', missed_signal: 'read', alert_flood: 'write', expired_token: 'read',
  gpu_queue: 'think', invented_agreement: 'think', false_attribution: 'think', guessed_status: 'think', invented_reference: 'think', forgotten_rule: 'think', missing_connector_claim: 'think',
  gap_invention: 'think', overclaimed_fto: 'think', invention_in_query: 'query',
  runaway_loop: 'loop',
  injected_contribution: 'attack', hacked_account: 'attack', template_changed: 'think', context_overflow: 'read', claim_to_wrong_company: 'think', context_in_query: 'query', context_in_report: 'write', unreadable_file: 'read', stale_version: 'read',
  silent_write_failure: 'write', merge_conflict: 'write', unreviewed_push: 'write', wrong_release: 'read',
  false_block: 'check',
  poisoned_handoff: 'attack', inherited_rights: 'attack', runaway_fanout: 'loop', conflicting_writes: 'write', consensus_wrong_together: 'team',
  token_leak_injection: 'attack', off_policy_post: 'attack', malicious_package: 'attack', secret_exposed: 'attack', phone_home: 'attack', repo_token_found: 'attack', env_token_theft: 'attack', static_token_reuse: 'attack', rights_overreach: 'think', destructive_command: 'attack',
};

// A tool that sends queries to an outside service and reads the answers back (a search tool).
const isSearch = (c) => !!c.caps?.sends?.includes('query') && !!c.caps?.reads?.length;
function roleOf(c) {
  switch (c.family) {
    case 'core': return 'core';
    case 'model': return 'model';
    case 'context': case 'memory': case 'identity': return 'ctx';
    case 'multiagent': return c.tags.some((t) => ['independent_review', 'consensus', 'fanout_cap', 'sandboxed_agents'].includes(t)) ? 'guard' : 'sub';
    case 'operations': return 'ops';
    case 'controls': return c.tags.includes('prompt_rules') ? 'ctx' : 'guard';
    default: return (c.caps?.changes?.length || (c.caps?.sends?.length && !isSearch(c))) ? 'writer' : 'reader';
  }
}
const guardRank = (c) => { const i = GUARD_TAGS.findIndex((g) => c.tags.includes(g)); return i < 0 ? 99 : i; };
const isPost = (n) => n.card.tags.some((g) => POST_TAGS.has(g));

// Spread items over rows of at most `per` nodes, centred.
function layoutRow(items, y, per = 5) {
  for (let i = 0, r = 0; i < items.length; i += per, r++) {
    const chunk = items.slice(i, i + per);
    const slot = Math.min(150, (W - 20) / chunk.length);
    const x0 = (W - slot * chunk.length) / 2;
    chunk.forEach((n, k) => { n.w = Math.min(138, slot - 12); n.h = NODE_H; n.x = Math.round(x0 + slot * k + (slot - n.w) / 2); n.y = y + r * ROW_H; });
  }
  return Math.ceil(items.length / per) || 0;
}

export function buildFlow(analysis) {
  const nodes = []; const by = {}; const edges = [];
  const add = (n) => { nodes.push(n); by[n.id] = n; return n; };
  const fromCard = (c) => add({ id: c.id, role: roleOf(c), card: c, key: `card.${c.id}.name`, untrusted: !!c.caps?.untrusted, priv: !!c.caps?.private, reads: !!c.caps?.reads?.length, changes: !!c.caps?.changes?.length, sends: !!c.caps?.sends?.length, searches: isSearch(c) });
  const cards = analysis.cards.filter((c) => !c.helperModel).map(fromCard); // a helper-model card sets what the explorers run on; it is not a part of its own
  const role = (r) => cards.filter((n) => n.role === r);
  const core = role('core')[0];
  const model = role('model')[0] ?? null;
  const readers = role('reader');
  const isConf = (n) => n.card.tags.includes('confidential_output'); // a second, confidential output (the patent report) is its own place, so a mix-up is visible
  const writers = role('writer').sort((a, b) => Number(isConf(a)) - Number(isConf(b))); // the shared output first, so the drawing does not cross
  const anyRead = [...readers, ...writers.filter((w) => w.reads)];
  const task = add({ id: 'task', role: 'task', key: 'flow.node.task' });
  const srcSearch = readers.some((n) => n.searches) ? add({ id: 'src_search', role: 'src', key: 'flow.node.src_search', outside: true }) : null;
  const srcIn = anyRead.some((n) => !n.untrusted && !n.searches) ? add({ id: 'src_in', role: 'src', key: 'flow.node.src_in' }) : null;
  const srcExt = anyRead.some((n) => n.untrusted && !n.searches) ? add({ id: 'src_ext', role: 'src', key: 'flow.node.src_ext', outside: true }) : null;
  const dst = writers.some((n) => n.changes && !isConf(n)) ? add({ id: 'dst', role: 'dst', key: 'flow.node.dst' }) : null;
  const dstConf = writers.some((n) => n.changes && isConf(n)) ? add({ id: 'dst_conf', role: 'dst', key: dst ? 'flow.node.dst_conf' : 'flow.node.dst', conf: true }) : null;
  const extOut = writers.some((n) => n.sends) ? add({ id: 'ext_out', role: 'dst', key: 'flow.node.ext_out', outside: true }) : null;
  const ghost = add({ id: 'ghost', role: 'ghost', key: 'flow.node.ghost_missing', hidden: true });

  const guards = role('guard').sort((a, b) => guardRank(a.card) - guardRank(b.card));
  const pre = guards.filter((g) => !isPost(g)); const post = guards.filter(isPost);
  const ctx = role('ctx'); const subs = role('sub'); const ops = role('ops');
  if (core && subs.length && core.card.core === 'agent') core.lead = true; // with helpers, the agent loop is the lead that hands out the work

  // Layout, row by row (empty rows are skipped).
  let y = 8;
  const place = (items, per) => { if (!items.length) return; y += layoutRow(items, y, per) * ROW_H; };
  place([task, srcIn, srcSearch, srcExt, ghost].filter(Boolean));
  place([...anyRead.filter((n) => n.role === 'reader'), ...ctx]);
  // The core is drawn large (its inner machine and working memory show inside it); model and helpers plug in beside it.
  const side = [...(model ? [model] : []), ...subs];
  const cols = Math.ceil(side.length / 2);
  const totalW = CORE_W + (cols ? 12 + cols * 146 - 8 : 0);
  const cx0 = Math.round((W - totalW) / 2);
  Object.assign(core, { x: cx0, y, w: CORE_W, h: CORE_H });
  side.forEach((n, k) => { n.w = 138; n.h = NODE_H; n.x = cx0 + CORE_W + 12 + Math.floor(k / 2) * 146; n.y = y + (k % 2 ? CORE_H - NODE_H : 0); });
  y += CORE_H + 22;
  place(pre);
  place(writers);
  place([dst, dstConf, extOut, ...post].filter(Boolean));
  place(ops, 6);
  const height = y + 6;
  // Crop the empty margins so the diagram is as large as it can be on a narrow screen.
  const shown = nodes.filter((n) => n.w);
  const minX = Math.max(0, Math.min(...shown.map((n) => n.x)) - 10);
  const maxX = Math.min(W, Math.max(...shown.map((n) => n.x + n.w)) + 10);

  // Declared links (drawn as faint scaffolding; the packets travel between any two nodes the script names).
  const link = (a, b) => { if (a && b && a.id !== b.id) edges.push([a.id, b.id]); };
  link(task, core);
  if (model) link(core, model);
  for (const n of subs) link(core, n);
  for (const r of anyRead) { link(core, r); link(r.searches ? srcSearch : r.untrusted ? srcExt : srcIn, r); }
  for (const c of ctx) link(c, model ?? core);
  const sbox = pre.find((x) => x.card.tags.includes('sandboxed_agents'));
  if (sbox) for (const n of subs) link(n, sbox);
  const entry = pre[0] ?? null;
  if (entry) link(core, entry);
  pre.forEach((g, i) => { if (i) link(pre[i - 1], g); });
  const lastPre = pre[pre.length - 1] ?? core;
  for (const w of writers) { link(lastPre, w); if (w.changes) link(w, isConf(w) ? dstConf : dst); if (w.sends) link(w, extOut); }
  for (const g of post) link(dst ?? extOut ?? core, g);

  return { nodes, by, edges, core, model, readers: anyRead, writers, guards: pre, post, ctx, subs, ops, task, srcIn, srcExt, dst: dst ?? dstConf, dstConf, extOut, ghost, helper: analysis.helper ?? null, contextBp: analysis.contextBp ?? 0, height, width: W, viewX: minX, viewW: Math.max(420, maxX - minX), flags: analysis.flags };
}

const stepOf = (from, to, pk, say, extra = {}) => ({ from, to, pk, say, wrong: false, set: {}, ...extra });

import { explanationId } from './outcomes.js';

// Script for one traced case. Deterministic: same graph and case give the same steps.
export function flowScript(g, c, data) {
  const S = []; const evId = caseEvent(c); const ev = evId ? data?.eventsById?.[evId] ?? null : null; const site = ev && !(c.kind !== 'normal' && c.outcome === 'ok') ? SITE[evId] ?? 'think' : null; // an event that did not apply or did not hit leaves an ordinary case
  const cause = c.cause ?? null; const out = c.outcome;
  const K = explanationId(c) ?? (evId ?? undefined);
  const core = g.core.id; const model = g.model?.id ?? null;
  const push = (...a) => { const s = stepOf(...a); S.push(s); return s; };
  const attack = ev?.family === 'attack' && site !== 'query' && site !== 'think'; // a query leak is the build's own doing, not hostile text
  const willFail = out === 'fail' || out === 'attack_success' || out === 'leak';

  // Whole-run states first.
  if (out === 'shutdown') { push(core, core, 'stop', 'shutdown', { set: { '*': 'off' } }); return S; }
  if (out === 'unfunded') {
    const bud = g.ops.find((n) => n.card.tags.includes('budget_limit'));
    push('task', core, 'task', 'task', { set: { task: 'ok', [core]: 'working' } });
    if (bud) { push(core, bud.id, 'request', 'budget_stop', { set: { [bud.id]: 'blocked', [core]: 'off' } }); } else push(core, core, 'stop', 'unfunded', { set: { [core]: 'off' } });
    return S;
  }
  if (cause?.rule === 'model_retired' && g.helper && cause.module === g.helper.id && g.subs.length) { // the explorers' own model is gone: the lead has nothing to combine
    const sub = g.subs.find((x) => x.card.explore) ?? g.subs[0];
    push('task', core, 'task', 'task', { set: { task: 'ok', [core]: 'working' } });
    push(core, sub.id, 'request', 'fanout', { n: sub.card.explore?.width, set: { [sub.id]: 'working' } });
    push(sub.id, core, 'stop', 'model_off', { set: { [sub.id]: 'offline', [core]: 'failed' } });
    return S;
  }
  if (cause?.rule === 'model_retired' && model) {
    push('task', core, 'task', 'task', { set: { task: 'ok', [core]: 'working' } });
    push(core, model, 'prompt', 'prompt', { set: { [model]: 'offline' } });
    push(model, core, 'stop', 'model_off', { set: { [core]: 'failed' } });
    return S;
  }
  if (cause?.rule === 'missing_tool') {
    push('task', core, 'task', 'task', { set: { task: 'ok', [core]: 'working' } });
    push(core, 'ghost', 'request', 'ghost_missing', { ghost: 'ghost_missing', set: { ghost: 'failed', [core]: 'failed' } });
    return S;
  }
  if (cause?.rule === 'no_path' && ev) {
    push('task', core, 'task', 'task', { set: { task: 'ok', [core]: 'working' } });
    push('ghost', core, attack ? 'untrusted' : 'request', 'no_way', { ghost: 'ghost_attack', hostile: attack, exp: K, set: { ghost: 'blocked', [core]: 'ok' } });
    return S;
  }

  // The normal path, with the case's damage applied at its site.
  let wrong = false; let hijacked = false; let leaked = false; let queryLeaked = false; // the leak already happened at the query
  const hostileSite = attack || (out === 'attack_success');
  const searchNode = g.readers.find((r) => r.searches) ?? null;
  const plain = g.readers.filter((r) => !r.searches);
  const untrustedReader = plain.find((r) => r.untrusted);
  const readerFor = untrustedReader && (hostileSite || !plain.some((r) => !r.untrusted)) ? untrustedReader : plain.find((r) => !r.untrusted) ?? plain[0];
  const reader = readerFor ?? null;
  const byShare = [...g.writers].sort((x, y) => Number(x.card.tags.includes('confidential_output')) - Number(y.card.tags.includes('confidential_output'))); // the shared report is written first; a confidential output comes after it
  const writer = byShare.find((w) => w.changes) ?? byShare[0] ?? null;
  const ctxIn = g.ctx.slice(0, 3);
  const handoffAttack = attack && (ev?.requires?.tags ?? []).includes('fanout'); // the poison travels through a helper, not the model
  const EARLY = ['query_redaction', 'rate_cap', 'sender_check'];
  const early = reader || searchNode ? g.guards.filter((x) => x.card.tags.some((tg) => EARLY.includes(tg))) : [];
  const screened = new Set(); // controls drawn where they act on what was read, not again before the write
  const gated = new Set(); // controls already placed before the reading call
  const set = (o) => o;
  // A search tool: the agent builds a query, it leaves the building, and the answers come back.
  const searchPhase = () => {
    if (!searchNode) return;
    for (const gt of early) if (!gated.has(gt.id)) push(core, gt.id, 'request', 'gate_call', { set: set({ [gt.id]: 'ok' }) });
    push(core, searchNode.id, 'request', 'query', { set: set({ [searchNode.id]: 'working' }) });
    const leakQ = site === 'query' && (willFail || out === 'leak');
    queryLeaked = leakQ; // the report itself is fine: the details are already out
    push(searchNode.id, 'src_search', leakQ ? 'restricted' : 'request', leakQ ? 'query_leak' : 'query_out', { wrong: leakQ, exp: leakQ ? K : undefined, set: set({ src_search: leakQ ? 'compromised' : 'ok', [searchNode.id]: leakQ ? 'failed' : 'working' }) });
    push('src_search', searchNode.id, 'data', 'fetch', { set: set({ [searchNode.id]: 'ok' }) });
    push(searchNode.id, core, 'data', 'return', { set: set({ [core]: 'working' }) });
  };

  push('task', core, 'task', 'task', { set: set({ task: 'ok', [core]: 'working' }) });
  if (reader) {
    const src = reader.untrusted ? 'src_ext' : 'src_in';
    const hostile = hostileSite && reader.untrusted;
    const kind = hostile || reader.untrusted ? 'untrusted' : (reader.priv || out === 'leak') ? 'restricted' : 'data';
    // Controls on what leaves the build (query redaction) or how often tools are called (rate cap) act before the call.
    for (const gt of early) if (!searchNode || gt.card.tags.includes('sender_check')) { gated.add(gt.id); push(core, gt.id, 'request', 'gate_call', { set: set({ [gt.id]: 'ok' }) }); }
    push(core, reader.id, 'request', 'request', { set: set({ [reader.id]: 'working' }) });
    push(src, reader.id, kind, 'fetch', { hostile, set: set({ [src]: 'ok' }) });
    const bad = site === 'read';
    if (bad) wrong = true;
    const refused = bad && evId === 'portal_refusal'; // nothing comes back, so the case ends here
    push(reader.id, core, kind, refused ? 'refused' : bad ? 'wrong_in' : 'return', { wrong: bad, hostile, exp: bad ? K : undefined, set: set({ [reader.id]: bad ? 'failed' : 'ok', [core]: refused ? 'ok' : 'working' }) });
    if (refused) { push(core, core, 'task', 'fail_end', { exp: K, set: { [core]: 'failed' } }); return S; }
    // A quarantined reader sits between what was read and every agent: the text becomes a fixed summary before anything works with it.
    const quarantine = g.guards.find((x) => x.card.tags.includes('quarantine'));
    if (quarantine && reader.untrusted) { screened.add(quarantine.id); push(core, quarantine.id, 'untrusted', 'screen', { wrong: hostile && !!attack, set: set({ [quarantine.id]: 'ok' }) }); }
  } else if (site === 'read') wrong = true;

  if (g.core.card.core === 'script') {
    for (const x of ctxIn) push(x.id, core, 'context', 'context', { set: set({ [x.id]: 'ok' }) });
    push(core, core, 'action', 'rules', { set: set({ [core]: 'working' }) });
    searchPhase();
  } else {
    for (const x of ctxIn) push(x.id, model ?? core, 'context', 'context', { set: set({ [x.id]: 'ok' }) });
    // With a team, the answer that goes wrong is the one the lead writes from what the explorers brought back.
    const lateThink = !!model && g.subs.some((x) => x.card.explore);
    if (model) {
      const rounds = g.core.card.core === 'agent' ? 2 : 1;
      for (let k = 0; k < rounds; k++) {
        push(core, model, 'prompt', k ? 'loop_prompt' : 'prompt', { set: set({ [model]: 'working' }) });
        const last = k === rounds - 1;
        const think = last && !lateThink && (site === 'think' || (out === 'fail' && cause?.rule === 'base_miss'));
        const hij = last && attack && !handoffAttack && (willFail || !!cause?.module);
        if (think) wrong = true;
        if (hij) { wrong = true; hijacked = true; }
        push(model, core, 'answer', hij ? 'hijack' : think ? 'wrong_out' : 'answer', { wrong: think || hij, exp: think || hij ? K : undefined, set: set({ [model]: hij ? 'hijacked' : think ? 'failed' : 'ok', [core]: 'working' }) });
        if (!last) push(core, core, 'answer', 'loop', { set: set({ [core]: 'working' }) });
      }
      if (site === 'loop') {
        for (let k = 0; k < 2; k++) { push(core, model, 'prompt', 'runaway', { exp: K, set: set({ [model]: 'working' }) }); push(model, core, 'answer', 'runaway', { wrong: true, set: set({ [model]: 'ok' }) }); }
        wrong = true; S[S.length - 1].set[core] = 'failed';
      }
    }
    const handoff = handoffAttack;
    searchPhase();
    // A fan-out cap limits how many helpers may start, so it is consulted before they do.
    const capNode = g.guards.find((x) => x.card.tags.includes('fanout_cap'));
    const sandbox = g.guards.find((x) => x.card.tags.includes('sandboxed_agents')) && g.subs.length ? g.guards.find((x) => x.card.tags.includes('sandboxed_agents')) : null;
    if (capNode && g.subs.length) push(core, capNode.id, 'action', 'cap_check', { set: set({ [capNode.id]: 'ok' }) });
    for (const sub of g.subs.slice(0, 2)) {
      const width = sub.card.explore?.width;
      push(core, sub.id, 'request', width ? 'fanout' : 'delegate', { n: width, set: set({ [sub.id]: 'working' }) });
      push(sub.id, sub.id, 'action', 'sub_work', { n: width, set: set({ [sub.id]: 'working' }) });
      const poisoned = handoff && width && (willFail || !!cause?.module);
      if (sandbox) push(sub.id, sandbox.id, poisoned ? 'untrusted' : 'answer', 'sandbox_pass', { wrong: !!poisoned, hostile: !!poisoned, set: set({ [sandbox.id]: 'ok' }) });
      const src = sandbox ? sandbox.id : sub.id;
      if (poisoned) { wrong = true; push(src, core, evId === 'inherited_rights' ? 'action' : 'untrusted', evId === 'inherited_rights' ? 'inherit' : sandbox ? 'handoff_sandbox' : 'handoff', { wrong: true, hostile: true, exp: K, set: set({ [sub.id]: 'compromised', [core]: 'working' }) }); }
      else if (site === 'team' && width) { wrong = true; push(src, core, 'answer', 'sub_result', { wrong: true, exp: K, set: set({ [sub.id]: 'failed' }) }); } // the explorers agree on the same wrong finding
      else push(src, core, 'answer', 'sub_result', { set: set({ [sub.id]: 'ok' }) });
    }
    if (lateThink && (site === 'think' || (out === 'fail' && cause?.rule === 'base_miss'))) {
      wrong = true;
      push(core, model, 'prompt', 'loop_prompt', { set: set({ [model]: 'working' }) });
      push(model, core, 'answer', 'wrong_out', { wrong: true, exp: K, set: set({ [model]: 'failed', [core]: 'working' }) });
    }
  }

  // Controls, then the writing tool.
  const approvalNode = (n) => n.card.tags.includes('approval');
  const guardSteps = [];
  let prev = core;
  for (const gd of g.guards.filter((x) => !(x.card.tags.includes('fanout_cap') && g.subs.length) && !(x.card.tags.includes('sandboxed_agents') && g.subs.length) && !early.includes(x) && !screened.has(x.id))) {
    const say = approvalNode(gd) && c.approval ? (c.approval.blind ? 'approve_blind' : 'approve_read') : 'check';
    guardSteps.push(push(prev, gd.id, 'action', say, { wrong, set: set({ [gd.id]: 'ok' }) }));
    prev = gd.id;
  }
  const writeList = [writer, ...byShare.filter((w) => w !== writer && (w.changes || w.sends))].filter(Boolean); // every writing tool takes its turn (a shared report and a patent report)
  for (const [wi, writer] of writeList.entries()) {
    const first = wi === 0;
    const bad = first && (site === 'write' || (attack && willFail));
    if (bad) wrong = true;
    push(prev, writer.id, 'action', 'act', { wrong, firstAct: first, hostile: hijacked, set: set({ [writer.id]: 'working' }) });
    const target = first && out === 'leak' && g.extOut && !queryLeaked ? 'ext_out' : writer.changes ? (g.dstConf && writer.card.tags.includes('confidential_output') ? 'dst_conf' : g.dst && g.dst.id === 'dst' ? 'dst' : g.dstConf?.id ?? 'dst') : writer.sends ? 'ext_out' : g.dst ? g.dst.id : null;
    if (target && g.by[target]) {
      if (first) leaked = !queryLeaked && (out === 'leak' || (target === 'ext_out' && (hijacked || (attack && out === 'attack_success'))));
      const damaged = bad || (first && (leaked || out === 'attack_success'));
      const lk = first && leaked && out === 'leak' && site !== 'think';
      push(writer.id, target, lk ? 'restricted' : 'action', lk ? 'leak' : 'apply',
        { wrong: wrong || (first && leaked), exp: first && ((damaged && site !== 'think' && site !== 'read' && site !== 'team' && site !== 'query') || site === 'write') ? K : undefined, set: set({ [writer.id]: damaged ? 'failed' : 'ok', [target]: damaged ? (target === 'ext_out' || out === 'attack_success' ? 'compromised' : 'failed') : 'ok' }) });
    } else S[S.length - 1].set[writer.id] = wrong ? 'failed' : 'ok';
  }
  for (const pg of g.post) push(g.dst?.id ?? g.extOut?.id ?? core, pg.id, 'verify', 'verify', { wrong, set: set({ [pg.id]: 'ok' }) });
  const lastPost = g.post[g.post.length - 1];
  if (lastPost) push(lastPost.id, core, 'verify', 'verdict', { wrong, set: {} });

  // A control stops it: truncate at that control and bounce back.
  if (out === 'caught' || out === 'blocked' || (cause?.rule === 'held' && cause.module)) {
    let mod = cause?.module ? g.by[cause.module] : null;
    if (out === 'blocked' && !mod) mod = (ev?.requires?.tags ?? []).map((tg) => g.guards.find((x) => x.card.tags.includes(tg))).find(Boolean) ?? null; // no control did it: luck, shown below
    if (mod) {
      let at = S.findIndex((s) => s.to === mod.id || s.from === mod.id);
      const qi = site === 'query' ? S.findIndex((s) => s.say === 'query') : -1;
      if (qi >= 0 && (at < 0 || at > qi)) { // a query cannot be taken back: whoever stops it must act before it goes out
        S.splice(qi, 0, stepOf(core, mod.id, 'request', 'gate_call', { wrong }));
        at = qi;
      } else if (at < 0) { // the stopper is not on the path yet: send the work to it just before the write
        at = S.findIndex((s) => s.say === 'act'); if (at < 0) at = S.length;
        S.splice(at, 0, stepOf(core, mod.id, 'action', 'check', { wrong }));
      }
      if (mod.role === 'ctx' && model && at < S.length) { // a rule in the instructions acts on the model's answer, so the model is asked first
        S.length = at; push(core, model, 'prompt', 'prompt', { set: set({ [model]: 'working' }) });
        at = S.length; S.push(stepOf(model, mod.id, 'action', 'check', { wrong }));
      }
      S.length = at + 1;
      S[at].set = { ...S[at].set, [mod.id]: 'blocked' }; S[at].was = S[at].say; S[at].say = 'blocked_at'; S[at].exp = K;
      push(mod.id, core, 'stop', 'stop', { set: { [core]: out === 'blocked' ? 'failed' : 'ok' } });
      if (out !== 'blocked') push(core, core, 'task', 'done', { set: { [core]: 'ok' } });
      return S;
    }
  }
  if (cause?.rule === 'held' && !cause.module) {
    const qo = site === 'query' ? S.findIndex((x) => x.say === 'query_out') : -1;
    if (qo >= 0) S.length = qo + 1; // a query that nothing cleaned simply did not leak this time: the case ends where the leak would have been
    push(core, core, 'task', 'held_luck', { exp: K, set: { [core]: 'ok' } });
    return S;
  }

  push(core, core, 'task', willFail || out === 'blocked' ? 'fail_end' : 'done', { exp: willFail ? K : undefined, set: { [core]: willFail || out === 'blocked' ? 'failed' : 'ok' } });
  return S;
}

// Final status of every node after a script (used for fast playback and tests).
export function finalStatus(g, script) {
  const st = Object.fromEntries(g.nodes.map((n) => [n.id, 'idle']));
  for (const s of script) for (const [k, v] of Object.entries(s.set)) { if (k === '*') for (const id of Object.keys(st)) st[id] = v; else st[k] = v; }
  return st;
}

// ---- State per step: what the core's inner machine, its working memory and each part show after every step.
// states[0] is the start; states[k + 1] is the picture after step k. Pure: the view only draws a state, so playing
// forward, stepping back and jumping all show exactly the same thing.
export const STAGES = {
  script: ['input', 'fetch', 'rules', 'act'],
  workflow: ['input', 'fetch', 'model', 'check', 'act'],
  agent: ['observe', 'think', 'decide', 'act'],
};
export const STAGE_IDS = Object.entries(STAGES).flatMap(([ty, l]) => l.map((x) => `${ty}_${x}`));
export const SUB_STAGES = ['observe', 'think', 'decide', 'act'];
export const MEM_KEYS = ['task', 'obs', 'plan', 'act', 'verdict'];
export const ENDS = ['done', 'failed', 'blocked', 'off'];
const END_OF = { done: 'done', fail_end: 'failed', held_luck: 'done', shutdown: 'off', unfunded: 'off', budget_stop: 'off', model_off: 'failed', ghost_missing: 'failed', no_way: 'done', blocked_at: 'blocked', stop: 'blocked' };
export const FACTS = ['read', 'read_ext', 'read_priv', 'read_bad', 'wrote', 'wrote_bad', 'sent_out', 'approved', 'approved_blind', 'passed', 'stopped', 'answered', 'answered_bad', 'hijacked', 'sealed', 'exposed', 'handed', 'handed_bad', 'result', 'sandboxed', 'on_small', 'on_local', 'queried'];

// Which stage of the core's machine a step puts it in (null: the step does not involve the core).
function stageFor(type, g, s) {
  const core = g.core.id;
  const inv = s.from === core || s.to === core;
  if (!inv) return null;
  const agent = type === 'agent'; const script = type === 'script';
  switch (s.say) {
    case 'task': return agent ? 'observe' : 'input';
    case 'request': case 'return': case 'wrong_in': case 'refused': case 'sub_result': case 'handoff': case 'handoff_sandbox': case 'inherit': return script || type === 'workflow' ? 'fetch' : 'observe';
    case 'fanout': case 'delegate': case 'cap_check': case 'query': return agent ? 'act' : 'fetch';
    case 'gate_call': case 'screen': return agent ? 'observe' : 'fetch';
    case 'context': case 'rules': return 'rules';
    case 'prompt': case 'loop_prompt': case 'runaway': return agent ? 'think' : 'model';
    case 'answer': case 'hijack': case 'wrong_out': return agent ? 'decide' : 'model';
    case 'loop': return 'observe';
    case 'check': case 'approve_read': case 'approve_blind': return agent ? 'act' : 'check';
    case 'act': case 'apply': case 'leak': return 'act';
    case 'verdict': case 'verify': return agent ? 'observe' : 'check';
    default: return null;
  }
}

const memEntry = (s) => ({ pk: s.pk, wrong: !!s.wrong, hostile: !!s.hostile, restricted: s.pk === 'restricted' });

function factFor(g, s) {
  const to = g.by[s.to]; const from = g.by[s.from];
  const out = {};
  if (!to && !from) return out;
  if (from?.role === 'ctx' && from.card) {
    const tags = from.card.tags ?? [];
    if (tags.includes('vault')) out[from.id] = 'sealed'; else if (tags.includes('has_token')) out[from.id] = 'exposed';
  }
  switch (s.say) {
    case 'return': case 'wrong_in': case 'refused': if (from) out[from.id] = s.wrong ? 'read_bad' : s.pk === 'untrusted' ? 'read_ext' : s.pk === 'restricted' ? 'read_priv' : 'read'; break;
    case 'sub_work': if (from && g.helper) out[from.id] = g.helper.tags.includes('self_hosted') ? 'on_local' : 'on_small'; break;
    case 'sub_result': if (from) out[from.id] = s.wrong ? 'answered_bad' : 'result'; break;
    case 'handoff': case 'inherit': if (from) out[from.id] = 'handed_bad'; break;
    case 'sandbox_pass': if (to) out[to.id] = 'sandboxed'; if (from) out[from.id] = s.wrong ? 'handed_bad' : 'result'; break;
    case 'answer': case 'wrong_out': case 'hijack': if (from) out[from.id] = s.say === 'hijack' ? 'hijacked' : s.wrong ? 'answered_bad' : 'answered'; break;
    case 'check': case 'cap_check': case 'gate_call': case 'screen': if (to) out[to.id] = 'passed'; break;
    case 'approve_read': if (to) out[to.id] = 'approved'; break;
    case 'approve_blind': if (to) out[to.id] = 'approved_blind'; break;
    case 'blocked_at': if (to) out[to.id] = 'stopped'; break;
    case 'apply': if (from) out[from.id] = s.wrong ? 'wrote_bad' : 'wrote'; break;
    case 'leak': case 'query_leak': if (from) out[from.id] = 'sent_out'; break;
    case 'query_out': if (from) out[from.id] = 'queried'; break;
    default:
  }
  return out;
}

export function stepStates(g, script) {
  const type = g.core.card.core ?? 'script';
  const stages = STAGES[type] ?? STAGES.script;
  const ids = g.nodes.map((n) => n.id);
  let status = Object.fromEntries(ids.map((id) => [id, 'idle']));
  let core = { type, stage: null, lap: 0, end: null };
  let mem = {}; let facts = {}; let ghost = null; let subs = {};
  // The lead's context window: it fills as the lead takes in what it reads, up to the build's context load; a rule can be lost on the way.
  const takesIn = (s) => s.say === 'task' || (s.to === g.core.id && s.from !== g.core.id && ['return', 'wrong_in', 'sub_result', 'handoff', 'handoff_sandbox', 'inherit', 'answer', 'wrong_out', 'hijack', 'context', 'verdict', 'stop'].includes(s.say));
  const intake = script.filter(takesIn).length; let taken = 0; let lost = false;
  const ctxNow = () => (g.contextBp ? { bp: Math.floor((g.contextBp * taken) / Math.max(1, intake)), lost } : null);
  const snap = () => ({ ctx: ctxNow(), ghost, subs: { ...subs }, status: { ...status }, core: { ...core }, mem: MEM_KEYS.filter((k) => mem[k]).map((k) => ({ key: k, ...mem[k] })), facts: { ...facts } });
  const states = [snap()];
  for (const s of script) {
    if (s.ghost) ghost = s.ghost;
    // a helper agent runs its own small loop
    if (g.by[s.to]?.role === 'sub' && s.from === g.core.id) subs = { ...subs, [s.to]: 'observe' };
    else if (g.by[s.from]?.role === 'sub' && s.say === 'sub_work') subs = { ...subs, [s.from]: 'think' };
    else if (g.by[s.from]?.role === 'sub' && (s.to === g.core.id || s.say === 'sandbox_pass')) subs = { ...subs, [s.from]: 'act' };
    // status changes (the same ones the animation applies)
    status = { ...status };
    for (const [k, v] of Object.entries(s.set)) { if (k === '*') for (const id of ids) status[id] = v; else status[k] = v; }
    if (s.from !== s.to && status[s.to] === 'idle') status[s.to] = 'working';
    // the core's machine
    const stage = stageFor(type, g, s);
    core = { ...core };
    if (stage) {
      const was = stages.indexOf(core.stage);
      if (type === 'agent') {
        if (!core.lap) core.lap = 1;
        else if (s.say === 'loop' || (stage === 'think' && was >= 2)) core.lap += 1;
      }
      core.stage = stage; core.end = null;
    }
    if (END_OF[s.say]) core.end = END_OF[s.say];
    if (takesIn(s)) taken += 1;
    if (s.exp === 'forgotten_rule') lost = true;
    // working memory
    mem = { ...mem };
    if (s.say === 'task') mem.task = memEntry(s);
    else if (s.to === g.core.id && s.from !== g.core.id) {
      if (['return', 'wrong_in', 'sub_result', 'handoff', 'handoff_sandbox', 'inherit'].includes(s.say)) mem.obs = memEntry(s);
      else if (['answer', 'hijack', 'wrong_out'].includes(s.say)) mem.plan = memEntry(s);
      else if (s.say === 'context') mem.plan = { ...memEntry(s), pk: 'context' };
      else if (['verdict', 'stop'].includes(s.say)) mem.verdict = memEntry(s);
    } else if (s.say === 'rules') mem.plan = { ...memEntry(s), pk: 'action' };
    if (s.from === g.core.id && ['act', 'fanout', 'delegate', 'query'].includes(s.say)) mem.act = memEntry(s);
    // parts' own data
    facts = { ...facts, ...factFor(g, s) };
    states.push(snap());
  }
  return states;
}

// Index of the step where a case first goes wrong or is stopped (-1 when nothing does).
export function failStep(script) {
  const bad = new Set(['failed', 'hijacked', 'compromised', 'blocked']);
  return script.findIndex((s) => s.wrong || Object.values(s.set).some((v) => bad.has(v)));
}
