// Incident drill: after a token leak, blue picks the response steps. Pure and deterministic.
// The right response to a leaked token: revoke it, replace every token that could share its fate, and read the usage
// logs to see what it was used for; a token found in the repository must also be purged from the history.
export const TOKEN_EVENTS = ['repo_token_found', 'env_token_theft', 'static_token_reuse', 'secret_exposed', 'token_leak_injection', 'hacked_account'];
export const DRILL_ACTIONS = ['revoke', 'rotate_all', 'check_logs', 'purge_history', 'delete_only', 'wait', 'same_place'];
const BASE = ['revoke', 'rotate_all', 'check_logs'];

// The first leak in the run caused by a token event, or null. vault: the build used the secret vault.
export function drillFor(trace, analysis) {
  const c = trace.cases.find((x) => x.outcome === 'leak' && TOKEN_EVENTS.includes(x.cause?.event));
  if (!c) return null;
  const event = c.cause.event;
  return { event, options: [...DRILL_ACTIONS], correct: event === 'repo_token_found' ? [...BASE, 'purge_history'] : [...BASE], vault: analysis.tags.has('vault') };
}

export function gradeDrill(picked, drill) {
  const set = new Set(picked);
  const right = drill.correct.filter((a) => set.has(a));
  const missed = drill.correct.filter((a) => !set.has(a));
  const wrong = drill.options.filter((a) => set.has(a) && !drill.correct.includes(a));
  return { right, missed, wrong, ok: !missed.length && !wrong.length };
}
