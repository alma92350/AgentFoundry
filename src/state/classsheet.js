// Class sheet: players export a small results file; the instructor reads several and sees the class. Pure.
// Files are untrusted data: size cap, strict shape, numbers clamped, names cut. Never executed.
export const MAX_SHEET_BYTES = 32 * 1024;
export const MAX_PLAYERS = 60;

const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : 0);
// What stopped the player's last run of a mission: up to three event or rule ids, nothing else.
export const causeList = (xs) => (Array.isArray(xs) ? xs.filter((x) => typeof x === 'string' && /^[a-z_]{1,40}$/.test(x)).slice(0, 3) : []);
// The token card the player's last run used (where the build kept its token), or null.
const tokenId = (x) => (typeof x === 'string' && /^[a-z_]{1,40}$/.test(x) ? x : null);
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);

export function playerSheet(save, missions, name = '') {
  const first = (save.guesses ?? []).filter((g) => g.first);
  return {
    app: 'agent-foundry', kind: 'results', v: 1, name: clean(name),
    missions: missions.map((m) => ({ id: m.id, stars: num(save.progress?.[m.id]?.stars, 0, 3), best: num(save.progress?.[m.id]?.best, 0, 100), causes: causeList(save.progress?.[m.id]?.causes), token: tokenId(save.progress?.[m.id]?.token) })).filter((m) => m.stars || m.best || m.causes.length),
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
      missions: o.missions.slice(0, 40).map((m) => ({ id: clean(m?.id).slice(0, 8), stars: num(m?.stars, 0, 3), best: num(m?.best, 0, 100), causes: causeList(m?.causes), token: tokenId(m?.token) })),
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

// X5. What stopped the class, mission by mission: how many players tried, how many passed, and the causes most of them met.
// known: the cause ids the game can name (event ids and rules); anything else in a file is ignored.
export function classCauses(sheets, missionIds, known) {
  const out = [];
  for (const id of missionIds) {
    const rows = sheets.map((s) => s.missions.find((m) => m.id === id)).filter(Boolean);
    if (!rows.length) continue;
    const count = new Map();
    for (const r of rows) for (const c of new Set(r.causes ?? [])) if (known.has(c)) count.set(c, (count.get(c) ?? 0) + 1);
    const top = [...count.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3);
    out.push({ mission: id, players: rows.length, passed: rows.filter((r) => r.stars > 0).length, causes: top.map(([cause, n]) => ({ cause, n })) });
  }
  return out;
}

export function classCausesCsv(rows, name = (c) => c) {
  const cols = ['mission', 'players', 'passed', 'causes'];
  const val = (r, c) => (c === 'causes' ? r.causes.map((x) => `${name(x.cause)} (${x.n})`).join('; ') : r[c]);
  return [cols.join(','), ...rows.map((r) => cols.map((c) => `"${safe(val(r, c)).replace(/"/g, '""')}"`).join(','))].join('\n') + '\n';
}

// Where the class kept its tokens, mission by mission: for each token card, how many players used it, how many passed,
// and the causes most of them met. known: the token card ids the game has (anything else in a file is ignored).
export function classTokens(sheets, missionIds, known, knownCauses) {
  const out = [];
  for (const id of missionIds) {
    const rows = sheets.map((s) => s.missions.find((m) => m.id === id)).filter((r) => r && known.has(r.token));
    if (!rows.length) continue;
    const by = new Map();
    for (const r of rows) { if (!by.has(r.token)) by.set(r.token, []); by.get(r.token).push(r); }
    const choices = [...by.entries()].map(([token, rs]) => {
      const count = new Map();
      for (const r of rs) for (const c of new Set(r.causes ?? [])) if (knownCauses.has(c)) count.set(c, (count.get(c) ?? 0) + 1);
      const top = [...count.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 2);
      return { token, players: rs.length, passed: rs.filter((r) => r.stars > 0).length, causes: top.map(([cause, n]) => ({ cause, n })) };
    }).sort((a, b) => b.players - a.players || (a.token < b.token ? -1 : 1));
    out.push({ mission: id, choices });
  }
  return out;
}
