// Replay guesses are not scored. They are logged locally so an instructor can read them out later.
export const MAX_LOG = 200;

export function logGuess(save, entry) {
  const log = save.guesses ?? [];
  const prior = log.some((g) => g.mission === entry.mission && g.seed === entry.seed && g.case === entry.case && g.run === entry.run);
  const full = { ...entry, first: !prior };
  const next = [...log, full].slice(-MAX_LOG);
  // The badge goes to a correct first guess.
  const progress = { ...save.progress };
  if (full.first && entry.ok) {
    const cur = progress[entry.mission] ?? {};
    progress[entry.mission] = { ...cur, badges: [...new Set([...(cur.badges ?? []), 'analyst'])] };
  }
  return { save: { ...save, guesses: next, progress }, entry: full };
}

export const guessesFor = (save, mission, seed) => (save.guesses ?? []).filter((g) => g.mission === mission && g.seed === seed);
