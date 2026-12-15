// Share codes and files for builds. A shared build carries only the choices (mission, seed, mutators,
// cards, approach, reasons, a name). Results are never trusted: the receiver simulates the build again.
import { fnv1a } from '../engine/hash.js';
import { analyse, simulate, scoreRun } from '../engine/index.js';
import { applyMutators } from '../engine/mutators.js';

import { SHAPE_IDS } from '../state/classsheet.js';

export const MAX_SHARE_BYTES = 16 * 1024;
const PREFIX = 'AFB1.';
const b64 = {
  enc: (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))),
};
const sum = (body) => fnv1a(`af-build|${body}`).slice(0, 4);

export function buildOf({ round, run, name = '', mutators = [] }) {
  return { app: 'agent-foundry', kind: 'build', v: 1, name: String(name).slice(0, 40), missionId: round.missionId, seed: round.seed, mutators: [...mutators], cards: [...run.cards], approach: run.approach, reasons: [...run.reasons] };
}

export function encodeBuild(build) {
  const body = b64.enc(JSON.stringify(build));
  return `${PREFIX}${body}.${sum(body)}`;
}

const isStr = (x, n = 64) => typeof x === 'string' && x.length <= n;
const strList = (x, n) => Array.isArray(x) && x.length <= n && x.every((y) => isStr(y));

// Accepts a share code or the JSON file text. Returns { ok, build } or { ok:false, reason }.
export function decodeBuild(text, data) {
  const s = String(text ?? '').trim();
  if (s.length > MAX_SHARE_BYTES) return { ok: false, reason: 'size' };
  let obj;
  try {
    if (s.startsWith(PREFIX)) {
      const [body, check] = s.slice(PREFIX.length).split('.');
      if (!body || sum(body) !== check) return { ok: false, reason: 'checksum' };
      obj = JSON.parse(b64.dec(body));
    } else obj = JSON.parse(s);
  } catch { return { ok: false, reason: 'format' }; }
  if (!obj || obj.app !== 'agent-foundry' || obj.kind !== 'build' || obj.v !== 1) return { ok: false, reason: 'format' };
  if (!isStr(obj.name, 40) || !isStr(obj.missionId, 8) || !isStr(obj.seed, 40) || !strList(obj.cards, 30) || !strList(obj.reasons, 10) || !strList(obj.mutators ?? [], 8)) return { ok: false, reason: 'format' };
  // Every approach the workshop offers, team and hybrid included (a team or hybrid build once could not be shared).
  if (![...SHAPE_IDS, null].includes(obj.approach)) return { ok: false, reason: 'format' };
  if (!data.missionsById[obj.missionId]) return { ok: false, reason: 'mission' };
  if (obj.cards.some((c) => !data.cardsById[c])) return { ok: false, reason: 'card' };
  return { ok: true, build: { ...obj, mutators: obj.mutators ?? [] } };
}

// Simulate a shared build here. Never reads a result from the file.
export function evaluateBuild(build, data) {
  const mission = applyMutators(data.missionsById[build.missionId], build.mutators, data);
  const analysis = analyse(build.cards, data, mission);
  if (!analysis.ok) return { ok: false, errors: analysis.errors.map((e) => e.code), analysis };
  const trace = simulate({ cards: build.cards, mission, data, seed: build.seed });
  const score = scoreRun({ trace, analysis, mission, approach: build.approach, reasons: build.reasons });
  return { ok: true, analysis, trace, score };
}

// Cards both builds use, and cards only one uses.
export function diffCards(a, b) {
  const A = new Set(a), B = new Set(b);
  return { both: [...A].filter((x) => B.has(x)).sort(), onlyA: [...A].filter((x) => !B.has(x)).sort(), onlyB: [...B].filter((x) => !A.has(x)).sort() };
}
