// Computes the luck figure (21 simulated runs) off the main thread so the debrief never blocks.
import { prepareData } from '../engine/data.js';
import { applyMutators } from '../engine/mutators.js';
import { luck } from '../engine/luck.js';

self.onmessage = (e) => {
  const { raw, req } = e.data;
  const data = prepareData(raw);
  self.postMessage(luck({ ...req, data, mission: applyMutators(data.missionsById[req.missionId], req.mutators ?? [], data) }));
};
