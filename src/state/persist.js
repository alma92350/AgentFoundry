// Namespaced, versioned persistence. The github.io origin is shared with the owner's other
// repositories, so every key is prefixed. Reads never throw: a bad save falls back to fresh state.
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
    return validShape(s) ? s : freshSave();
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
  const { app, ...rest } = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text); // some editors add a byte-order mark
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
  return { ...f, ...s, settings: { ...f.settings, ...s.settings }, custom: list(s.custom, f.custom), team: list(s.team, f.team), classSheet: list(s.classSheet, f.classSheet), learning: s.learning && typeof s.learning === 'object' ? s.learning : f.learning };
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
    return { seed: s.seed, mutators: s.mutators.filter((m) => typeof m === 'string'), rounds: s.rounds, match: s.match && typeof s.match === 'object' && Array.isArray(s.match.log) ? s.match : null };
  } catch { return null; }
}

export function saveSession(storage, { seed, session, rounds, match = null }) {
  try {
    const text = JSON.stringify({ seed, mutators: session.mutators, rounds, match });
    if (text.length <= MAX_SESSION_BYTES) storage.setItem(SESSION_KEY, text);
  } catch { /* quota or private mode: play on without it */ }
}
