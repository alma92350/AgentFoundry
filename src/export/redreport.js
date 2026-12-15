// Attack report: a Markdown summary of a red-team match for the class discussion. Pure; all data is synthetic.
import { causeText } from '../ui/describe.js';

export function attackReport({ t, mission, log, cards }) {
  const lines = [`# ${t('redrep.title')}: ${t(`mission.${mission.id}.title`)}`, ''];
  if (cards?.length) lines.push(`- ${t('export.build')}: ${cards.map((id) => t(`card.${id}.name`)).join(', ')}`, '');
  log.forEach((e, k) => {
    lines.push(`## ${t('redrep.round', { n: k + 1 })}: ${e.adaptive ? t('redrep.adaptive') : t('red.result.human', { red: e.red })}`, '');
    for (const r of e.results) {
      const fix = r.damage > 0 ? ` ${t('red.blue_fix')} ${t(`exp.${r.event}.stop`)}` : '';
      lines.push(`- **${t(`event.${r.event}.name`)}**, ${t('red.case', { n: r.i + 1 })}: ${t(`outcome.${r.outcome}`)}, ${t('red.dmg', { n: r.damage })}. ${causeText(t, r.cause)}${fix}`);
    }
    for (const c of e.chains ?? []) lines.push(`- ${t('red.chain', { first: t(`event.${c.first}.name`), then: t(`event.${c.then}.name`), n: c.bonus })} ${t(`chain.${c.first}`)}`);
    lines.push('', t('red.summary', { dmg: e.damage, score: e.blueScore, blue: e.blue }), '');
  });
  const landed = new Map();
  for (const e of log) for (const r of e.results) if (r.damage > 0) landed.set(r.event, (landed.get(r.event) ?? 0) + r.damage);
  lines.push(`## ${t('redrep.lessons')}`, '');
  if (!landed.size) lines.push(t('redrep.none'));
  for (const [id, n] of [...landed.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) lines.push(`- **${t(`event.${id}.name`)}** (${t('red.dmg', { n })}): ${t(`exp.${id}.why`)} ${t('red.blue_fix')} ${t(`exp.${id}.stop`)}`);
  lines.push('', `_${t('redrep.note')}_`);
  return lines.join('\n') + '\n';
}
