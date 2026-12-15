// Instructor results sheet, built from the logs kept on this device. Pure.
export function resultsRows(save, missions) {
  const guesses = save.guesses ?? [];
  return missions.map((m) => {
    const p = save.progress?.[m.id] ?? {};
    const g = guesses.filter((x) => x.mission === m.id);
    const first = g.filter((x) => x.first);
    return {
      mission: m.id, stars: p.stars ?? 0, best: p.best ?? 0, badges: (p.badges ?? []).join(' '),
      guesses: g.length, correct: g.filter((x) => x.ok).length, firstGuesses: first.length, firstCorrect: first.filter((x) => x.ok).length,
    };
  });
}

const safe = (v) => { const s = String(v); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
export function resultsCsv(rows) {
  const cols = ['mission', 'stars', 'best', 'badges', 'guesses', 'correct', 'firstGuesses', 'firstCorrect'];
  return [cols.join(','), ...rows.map((r) => cols.map((c) => `"${safe(r[c]).replace(/"/g, '""')}"`).join(','))].join('\n') + '\n';
}
