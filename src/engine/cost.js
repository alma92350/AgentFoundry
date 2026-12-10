// Money in integer micro-dollars. Prices are US cents per million tokens, so 1 cent/M = 10,000 micro-dollars/M.
export const DEFAULT_GPU_HOUR_MICRO = 4_000_000; // US$4, an assumption to be replaced by a real IT figure
export const DEFAULT_GPU_UTIL_BP = 2000; // GPUs 20% busy: typical utilisation is only 20 to 40%

// Self-hosted: cost per million OUTPUT tokens = GPUs x hourly cost / (tokens per second x 3600 x utilisation).
// Input is priced at one fifth of output (PRD).
export function selfHostedRates({ gpus, tps }, utilBp = DEFAULT_GPU_UTIL_BP, gpuHourMicro = DEFAULT_GPU_HOUR_MICRO) {
  const out = Math.round((gpus * gpuHourMicro * 1e6 * 10000) / (tps * 3600 * utilBp));
  return { in: Math.round(out / 5), out };
}

export function modelRates(model, { utilBp, gpuHourMicro } = {}) {
  if (!model) return null;
  if (model.selfHosted) return selfHostedRates(model.selfHosted, utilBp, gpuHourMicro);
  return { in: model.inCents * 10000, out: model.outCents * 10000 };
}

export const tokenCostMicro = (tin, tout, rates) => (rates ? Math.round((tin * rates.in + tout * rates.out) / 1e6) : 0);
