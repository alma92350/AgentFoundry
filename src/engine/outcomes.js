// Outcome classes shared by the engine, the sandbox summary and the UI.
export const INCIDENT = new Set(['attack_success', 'leak']);
export const BAD = new Set(['fail', 'attack_success', 'leak', 'unfunded', 'shutdown']);

// Which explanation card belongs to a case, or null when nothing went wrong.
export function explanationId(c) {
  if (!c.cause || !BAD.has(c.outcome)) return null;
  return c.cause.rule === 'event' ? c.cause.event : c.cause.rule;
}
