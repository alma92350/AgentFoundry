// The optional learning test: five multiple-choice questions, taken before and after playing. Pure.
export const MAX_LEARN = 5;

export function scoreAnswers(questions, answers) {
  if (!Array.isArray(answers)) return 0;
  return questions.reduce((n, q, i) => n + (answers[i] === q.correct ? 1 : 0), 0);
}

const valid = (a, n) => Array.isArray(a) && a.length === n && a.every((x) => Number.isInteger(x) && x >= 0 && x <= 2);

// phase: 'before' | 'after'. Returns the new save; the first test is never overwritten by a later "before".
export function recordTest(save, phase, questions, answers) {
  if (!['before', 'after'].includes(phase) || !valid(answers, questions.length)) return save;
  const cur = save.learning ?? {};
  if (phase === 'before' && cur.before) return save;
  return { ...save, learning: { ...cur, [phase]: { answers, score: scoreAnswers(questions, answers) } } };
}

export const learningSummary = (save) => ({ before: save.learning?.before?.score ?? null, after: save.learning?.after?.score ?? null });
