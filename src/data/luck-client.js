// Runs the luck computation in a module Web Worker, with a main-thread fallback.
import { luck } from '../engine/luck.js';

const cache = new Map();

export function computeLuck(app, req) {
  const key = JSON.stringify(req);
  if (cache.has(key)) return cache.get(key);
  const local = () => luck({ ...req, data: app.data, mission: app.data.missionsById[req.missionId] });
  const p = new Promise((resolve) => {
    try {
      const w = new Worker(new URL('../worker/luck-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { w.terminate(); resolve(e.data); };
      w.onerror = () => { w.terminate(); resolve(local()); };
      w.postMessage({ raw: app.raw, req });
    } catch {
      resolve(local());
    }
  });
  cache.set(key, p);
  return p;
}
