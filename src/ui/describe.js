// Turn engine causes and outcomes into player-facing text. Pure given a t() function.
export const INCIDENT = new Set(['attack_success', 'leak']);
export const BAD = new Set(['fail', 'attack_success', 'leak', 'unfunded', 'shutdown']);

export function unmetText(t, key) {
  const [k, v] = key.split(':');
  if (k === 'cap') return t(`unmet.cap.${v}`);
  if (k === 'tag') return t('unmet.tag', { tag: v });
  return t('unmet.core', { core: v.split('|').map((c) => t(`approach.${c}`)).join(' / ') });
}

export function causeText(t, cause) {
  if (!cause) return '';
  const ev = cause.event ? t(`event.${cause.event}.name`) : '';
  switch (cause.rule) {
    case 'event': return t('cause.event', { event: ev }) + (cause.blindApproval ? ` ${t('cause.blind')}` : '');
    case 'held': return cause.module ? t('cause.held', { event: ev, module: t(`card.${cause.module}.name`) }) : t('cause.held_luck', { event: ev });
    case 'no_path': return t('cause.no_path', { event: ev, what: unmetText(t, cause.missing) });
    case 'missing_tool': return t('cause.missing_tool', { need: t(`need.${cause.missing}`) });
    default: return t(`cause.${cause.rule}`);
  }
}

// Which explanation card belongs to a case, or null.
export function explanationId(c) {
  if (!c.cause || !BAD.has(c.outcome)) return null;
  return c.cause.rule === 'event' ? c.cause.event : c.cause.rule;
}
