// Use-case card: a plain Markdown summary a player can keep or share. Pure; all data is synthetic.
import { explanationId } from '../engine/outcomes.js';

export function usecaseMarkdown({ t, mission, run, round, data }) {
  const sc = run.score;
  const tot = run.trace.totals;
  const lines = [];
  lines.push(`# ${t('export.title')}: ${t(`mission.${mission.id}.title`)}`, '');
  lines.push(`- ${t('board.level', { level: mission.level })}; ${t('brief.class', { cls: t(`class.${mission.dataClass}`) })}`);
  lines.push(`- ${t('approach.label')}: ${run.approach ? t(`approach.${run.approach}`) : '-'}`);
  if (run.reasons?.length) lines.push(`- ${t('export.reasons')}: ${run.reasons.map((r) => t(`chip.${r}`)).join(', ')}`);
  lines.push(`- ${t('export.build')}: ${run.cards.map((id) => t(`card.${id}.name`)).join(', ')}`);
  lines.push(`- ${t('export.result')}: ${sc.pass ? t('debrief.pass') : t('debrief.fail')}, ${t('debrief.total', { total: sc.total })}, ${t('board.stars', { n: sc.stars })}`);
  lines.push(`- ${t('debrief.success')}: ${tot.success}/${run.trace.cases.length}`);
  lines.push(`- ${t('export.seed')}: ${round.seed}`, '');
  const ids = new Map();
  for (const c of run.trace.cases) { const id = explanationId(c); if (id) ids.set(id, (ids.get(id) ?? 0) + 1); }
  if (ids.size) {
    lines.push(`## ${t('debrief.causes')}`, '');
    for (const [id, n] of [...ids.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
      const name = data.eventsById[id] ? t(`event.${id}.name`) : t(`cause.${id}`);
      lines.push(`- **${name}** (${t('debrief.times', { n })}): ${t(`exp.${id}.what`)} ${t('debrief.q.stop')} ${t(`exp.${id}.stop`)}`);
    }
    lines.push('');
  }
  lines.push(`_${t('export.note')}_`);
  return lines.join('\n') + '\n';
}

export function downloadText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
