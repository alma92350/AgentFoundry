// Class sheet: players export a small results file; the instructor reads several and sees the class. Pure.
// Files are untrusted data: size cap, strict shape, numbers clamped, names cut. Never executed.
export const MAX_SHEET_BYTES = 32 * 1024;
export const MAX_PLAYERS = 60;

const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : 0);
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);

export function playerSheet(save, missions, name = '') {
  const first = (save.guesses ?? []).filter((g) => g.first);
  return {
    app: 'agent-foundry', kind: 'results', v: 1, name: clean(name),
    missions: missions.map((m) => ({ id: m.id, stars: num(save.progress?.[m.id]?.stars, 0, 3), best: num(save.progress?.[m.id]?.best, 0, 100) })).filter((m) => m.stars || m.best),
    firstGuesses: first.length, firstCorrect: first.filter((g) => g.ok).length,
    before: Number.isInteger(save.learning?.before?.score) ? save.learning.before.score : null,
    after: Number.isInteger(save.learning?.after?.score) ? save.learning.after.score : null,
  };
}

export function decodeSheet(text) {
  if (typeof text !== 'string' || text.length > MAX_SHEET_BYTES) return { ok: false, reason: 'size' };
  let o;
  try { o = JSON.parse(text); } catch { return { ok: false, reason: 'format' }; }
  if (!o || o.app !== 'agent-foundry' || o.kind !== 'results' || o.v !== 1 || !Array.isArray(o.missions)) return { ok: false, reason: 'format' };
  const fg = num(o.firstGuesses, 0, 1000);
  return {
    ok: true,
    sheet: {
      name: clean(o.name),
      missions: o.missions.slice(0, 40).map((m) => ({ id: clean(m?.id).slice(0, 8), stars: num(m?.stars, 0, 3), best: num(m?.best, 0, 100) })),
      firstGuesses: fg, firstCorrect: Math.min(fg, num(o.firstCorrect, 0, 1000)),
      before: o.before === null || o.before === undefined ? null : num(o.before, 0, 5),
      after: o.after === null || o.after === undefined ? null : num(o.after, 0, 5),
    },
  };
}

export function classRows(sheets) {
  return sheets.map((s) => ({
    name: s.name, stars: s.missions.reduce((n, m) => n + m.stars, 0), passed: s.missions.filter((m) => m.stars > 0).length,
    first: `${s.firstCorrect}/${s.firstGuesses}`, before: s.before, after: s.after, gain: s.before !== null && s.after !== null ? s.after - s.before : null,
  }));
}

export function classAverage(rows) {
  const avg = (xs) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) * 10) / xs.length) / 10 : null);
  return {
    stars: avg(rows.map((r) => r.stars)), passed: avg(rows.map((r) => r.passed)),
    before: avg(rows.filter((r) => r.before !== null).map((r) => r.before)), after: avg(rows.filter((r) => r.after !== null).map((r) => r.after)),
    gain: avg(rows.filter((r) => r.gain !== null).map((r) => r.gain)),
  };
}

const safe = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
export function classCsv(rows) {
  const cols = ['name', 'stars', 'passed', 'first', 'before', 'after', 'gain'];
  return [cols.join(','), ...rows.map((r) => cols.map((c) => `"${safe(r[c]).replace(/"/g, '""')}"`).join(','))].join('\n') + '\n';
}
