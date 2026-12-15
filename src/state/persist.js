// Namespaced, versioned persistence. The github.io origin is shared with the owner's other
// repositories, so every key is prefixed. Reads never throw: a bad save falls back to fresh state.
import { decodeSheet } from './classsheet.js';
import { MUTATORS } from '../engine/mutators.js';

export const NAMESPACE = 'agentfoundry:v1:';
export const SAVE_VERSION = 1;
export const MAX_IMPORT_BYTES = 256 * 1024;

// migrations[n] upgrades a save from version n to n+1.
export const migrations = {};

export function freshSave() {
  return { saveVersion: SAVE_VERSION, settings: { audio: null, volume: 60, calm: false, cats: { alert: true, trust: true, reveal: true }, reducedMotion: null, contrast: false, projector: false, locale: 'en', theme: 'auto', choiceLevel: 'medium' }, progress: {}, custom: [], team: [], learning: {}, classSheet: [] };
}

export function migrate(save, migs = migrations, target = SAVE_VERSION) {
  let s = save;
  while (s.saveVersion < target) {
    const step = migs[s.saveVersion];
    if (!step) throw new Error(`no migration from v${s.saveVersion}`);
    s = { ...step(s), saveVersion: s.saveVersion + 1 };
  }
  return s;
}

function validShape(s) {
  return s && typeof s === 'object' && Number.isInteger(s.saveVersion) && s.saveVersion >= 1
    && s.saveVersion <= SAVE_VERSION && s.settings && typeof s.settings === 'object'
    && s.progress && typeof s.progress === 'object';
}

export function load(storage) {
  try {
    const raw = storage.getItem(NAMESPACE + 'save');
    if (!raw) return freshSave();
    const s = migrate(JSON.parse(raw));
    return validShape(s) ? cleanSave(s) : freshSave();
  } catch {
    return freshSave();
  }
}

export function save(storage, state) {
  try { storage.setItem(NAMESPACE + 'save', JSON.stringify(state)); return true; } catch { return false; }
}

export function exportSave(state) {
  return JSON.stringify({ app: 'agent-foundry', ...state }, null, 2);
}

// Imported files are untrusted: size cap, parse, shape check. Never executed.
export function importSave(text) {
  if (typeof text !== 'string' || text.length > MAX_IMPORT_BYTES) throw new Error('file too large');
  const parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text); // some editors add a byte-order mark
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an Agent Foundry save'); // null, a list, a number
  const { app, ...rest } = parsed;
  if (app !== 'agent-foundry') throw new Error('not an Agent Foundry save');
  const s = migrate(rest);
  if (!validShape(s)) throw new Error('invalid save');
  return s;
}

// A backup the learner restores: importSave's checks, then any part an older or partial file lacks comes from a fresh save,
// so the game never meets a missing list. Custom missions are checked again at the next start, like any stored save.
export const BACKUP_FILE = 'agent-foundry-save.json';
export function restoreSave(text) {
  const s = importSave(text);
  const f = freshSave();
  const list = (x, d) => (Array.isArray(x) ? x : d);
  return cleanSave({ ...f, ...s, settings: { ...f.settings, ...s.settings }, custom: list(s.custom, f.custom), team: list(s.team, f.team), classSheet: list(s.classSheet, f.classSheet), learning: s.learning && typeof s.learning === 'object' ? s.learning : f.learning });
}

// A save is read back on every start, from this browser or a backup file, and a player can edit either. A value of the
// wrong type or out of range (stars of 99, a team that is not a list, an empty class-sheet entry) broke the mission board,
// the team screen and the class report after every reload. Each part is put back in range here; anything that cannot be
// is replaced by its fresh value. Lists keep only entries of the right shape, capped in length.
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const pick = (v, ok, d) => (ok(v) ? v : d);
const bool = (x) => typeof x === 'boolean';
const boolOrNull = (x) => x === null || typeof x === 'boolean';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
export const LOCALES = ['en', 'fr', 'pseudo'];
export const THEMES = ['auto', 'light', 'dark'];
export const CHOICE_LEVELS = ['easy', 'medium', 'hard'];
const MAX_LIST = 60;
const shortStr = (x, n = 64) => typeof x === 'string' && x.length <= n;
const shortStrs = (x, n) => Array.isArray(x) && x.length <= n && x.every((y) => shortStr(y));
// A team build as the team screen keeps it (src/export/share.js decodeBuild checks the same, plus the mission and cards).
const teamEntry = (b) => obj(b) && shortStr(b.name, 40) && shortStr(b.missionId, 8) && shortStr(b.seed, 40) && shortStrs(b.cards, 30) && shortStrs(b.reasons, 10) && shortStrs(b.mutators ?? [], 8);
export function cleanSave(s) {
  const f = freshSave(); const st = obj(s.settings) ? s.settings : {};
  const settings = {
    ...st,
    audio: pick(st.audio, boolOrNull, f.settings.audio), reducedMotion: pick(st.reducedMotion, boolOrNull, f.settings.reducedMotion),
    volume: Number.isFinite(st.volume) ? clamp(st.volume, 0, 100) : f.settings.volume,
    calm: pick(st.calm, bool, f.settings.calm), contrast: pick(st.contrast, bool, f.settings.contrast), projector: pick(st.projector, bool, f.settings.projector),
    cats: Object.fromEntries(Object.entries(f.settings.cats).map(([k, d]) => [k, pick(obj(st.cats) ? st.cats[k] : d, bool, d)])),
    locale: pick(st.locale, (x) => LOCALES.includes(x), f.settings.locale), theme: pick(st.theme, (x) => THEMES.includes(x), f.settings.theme),
    choiceLevel: pick(st.choiceLevel, (x) => CHOICE_LEVELS.includes(x), f.settings.choiceLevel),
  };
  if ('instructor' in st) settings.instructor = st.instructor === true;
  const progress = {};
  for (const [id, p] of Object.entries(obj(s.progress) ? s.progress : {})) {
    if (!obj(p) || !/^[a-z0-9_-]{1,40}$/.test(id)) continue;
    const q = { ...p, stars: Number.isFinite(p.stars) ? clamp(p.stars, 0, 3) : 0 };
    if ('best' in p) { if (Number.isFinite(p.best)) q.best = clamp(p.best, 0, 100); else delete q.best; }
    progress[id] = q;
  }
  const list = (x) => (Array.isArray(x) ? x : []);
  return {
    ...s, settings, progress,
    custom: list(s.custom).filter(obj).slice(0, 10),
    team: list(s.team).filter(teamEntry).slice(0, MAX_LIST),
    classSheet: list(s.classSheet).filter(obj).slice(0, MAX_LIST).map((x) => decodeSheet(JSON.stringify({ ...x, app: 'agent-foundry', kind: 'results', v: 1 }))).filter((r) => r.ok).map((r) => r.sheet),
    learning: obj(s.learning) ? s.learning : f.learning,
    ...('guesses' in s ? { guesses: list(s.guesses).filter(obj) } : {}),
  };
}

// What a backup holds, shown before it replaces the progress on this device.
export function backupSummary(save) {
  const ps = Object.values(save.progress ?? {}).filter((p) => p && typeof p === 'object');
  const st = ps.map((p) => (Number.isInteger(p.stars) ? Math.max(0, Math.min(3, p.stars)) : 0));
  return { passed: st.filter((n) => n > 0).length, stars: st.reduce((a, b) => a + b, 0), custom: Array.isArray(save.custom) ? save.custom.length : 0 };
}

// The round in progress (seed, mutators, rounds and their runs) survives a reload. It is cached data:
// a bad or oversized value is ignored, and a full disk never breaks the game.
const SESSION_KEY = NAMESPACE + 'session';
export const MAX_SESSION_BYTES = 1.5 * 1024 * 1024;

export function loadSession(storage) {
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (!raw || raw.length > MAX_SESSION_BYTES) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s.seed !== 'string' || !s.rounds || typeof s.rounds !== 'object' || !Array.isArray(s.mutators)) return null;
    return { seed: s.seed, mutators: [...new Set(s.mutators.filter((m) => MUTATORS.includes(m)))], // known mutators, once each
      rounds: s.rounds, match: s.match && typeof s.match === 'object' && Array.isArray(s.match.log) ? s.match : null };
  } catch { return null; }
}

export function saveSession(storage, { seed, session, rounds, match = null }) {
  try {
    const text = JSON.stringify({ seed, mutators: session.mutators, rounds, match });
    if (text.length <= MAX_SESSION_BYTES) storage.setItem(SESSION_KEY, text);
  } catch { /* quota or private mode: play on without it */ }
}
