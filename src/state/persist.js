// Namespaced, versioned persistence. The github.io origin is shared with the owner's other
// repositories, so every key is prefixed. Reads never throw: a bad save falls back to fresh state.
export const NAMESPACE = 'agentfoundry:v1:';
export const SAVE_VERSION = 1;
export const MAX_IMPORT_BYTES = 256 * 1024;

// migrations[n] upgrades a save from version n to n+1.
export const migrations = {};

export function freshSave() {
  return { saveVersion: SAVE_VERSION, settings: { audio: null, volume: 60, calm: false, cats: { alert: true, trust: true, reveal: true }, reducedMotion: null, contrast: false, projector: false, locale: 'en', theme: 'auto' }, progress: {}, custom: [], team: [] };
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
  const { app, ...rest } = JSON.parse(text);
  if (app !== 'agent-foundry') throw new Error('not an Agent Foundry save');
  const s = migrate(rest);
  if (!validShape(s)) throw new Error('invalid save');
  return s;
}
