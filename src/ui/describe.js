// Turn engine causes and outcomes into player-facing text. Pure given a t() function.
export { INCIDENT, BAD, explanationId } from '../engine/outcomes.js';

export function unmetText(t, key) {
  if (!key.includes(':')) return t(`unmet.${key}`); // a plain condition, such as a fault that only happens once the run is under way
  const [k, v] = key.split(':');
  if (k === 'cap') return t(`unmet.cap.${v}`);
  if (k === 'context') return t('unmet.context');
  if (k === 'tag') { const named = t(`unmet.tag.${v}`); return named.startsWith('⟦') ? t('unmet.tag', { tag: v }) : named; }
  return t('unmet.core', { core: v.split('|').map((c) => t(`approach.${c}`)).join(' / ') });
}

export function causeText(t, cause) {
  if (!cause) return '';
  const ev = cause.event ? t(`event.${cause.event}.name`) : '';
  switch (cause.rule) {
    case 'event': return t('cause.event', { event: ev }) + (cause.blindApproval ? ` ${t('cause.blind')}` : '');
    case 'held': return cause.module ? t('cause.held', { event: ev, module: t(`card.${cause.module}.name`) })
      : cause.chanceBp !== undefined ? t('cause.held_odds', { event: ev, pct: Math.round(cause.chanceBp / 100) }) : t('cause.held_luck', { event: ev });
    // A fault that only happens later on is not something a build has or lacks ("which this build does not have" read oddly).
    case 'no_path': return cause.missing === 'after_start' ? t('cause.not_yet', { event: ev }) : t('cause.no_path', { event: ev, what: unmetText(t, cause.missing) });
    case 'missing_tool': return t('cause.missing_tool', { need: t(`need.${cause.missing}`) });
    default: return t(`cause.${cause.rule}`);
  }
}
