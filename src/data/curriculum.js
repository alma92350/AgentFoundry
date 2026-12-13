// The learning path, checked: what each mission introduces, and whether it introduces too much at once.
// Pure. Used by tools/curriculum.mjs (the map an author reads before adding a card, a threat or a mission) and by the
// curriculum test in CI.
//
// Two views of "new":
// - level view (the gate): new at a mission = not offered by any mission of a lower level. By the time a learner plays
//   a level, they have usually played the levels below it.
// - path view (a warning): new = not offered by the missions on its `after` chain, the shortest way to reach it.
export const BUDGET = { cards: 8, threats: 6 }; // what one mission may introduce at once
// Missions that were already over budget when the check came in: their load is a ceiling (it may shrink, never grow),
// and each is a candidate for splitting. New missions get no entry here.
// Older missions that still introduce more than the budget, each with the reason. A ceiling is exact: once a mission fits
// the budget (or needs less), the check asks for its ceiling to go, so exceptions do not pile up. m04, m05, m06 and m10
// were split into m15 (the team of helpers) and m16 (self-hosting) and need none.
export const CEILING = {
  m00: { cards: 10, why: 'the first mission introduces the basic kit' },
  m08: { cards: 10, why: 'patent search tools' },
  m09: { cards: 11, threats: 8, why: 'code execution and secrets' },
  m12: { threats: 9, why: 'expert capstone' },
};
// Concepts that need earlier ones first: the lowest level where each may first appear.
export const GATES = { attack: 2, chain: 3, repair: 4 };
// From this mission on, every card a mission introduces must appear in one of its reference builds (it shows the lesson).
export const SHOW_FROM = 14;

const eventsOf = (m) => [...new Set([...m.deck.map((d) => d.event), ...m.ambient])];
const num = (id) => Number(id.replace(/\D/g, ''));

export function curriculumMap(data, ceiling = CEILING) {
  const by = Object.fromEntries(data.missions.map((m) => [m.id, m]));
  const chain = (m) => { const out = []; const seen = new Set(); let x = m.after && by[m.after]; while (x && !seen.has(x.id)) { seen.add(x.id); out.push(x); x = x.after && by[x.after]; } return out; };
  return [...data.missions].sort((a, b) => a.level - b.level || num(a.id) - num(b.id)).map((m) => {
    const lower = data.missions.filter((x) => x.level < m.level);
    const path = chain(m);
    const newIn = (pool) => {
      const cards = new Set(pool.flatMap((x) => x.cards)); const evs = new Set(pool.flatMap(eventsOf));
      return { cards: m.cards.filter((c) => !cards.has(c)), threats: eventsOf(m).filter((e) => !evs.has(e)) };
    };
    const level = newIn(lower); const onPath = newIn(path);
    const cap = { cards: Math.max(BUDGET.cards, ceiling[m.id]?.cards ?? 0), threats: Math.max(BUDGET.threats, ceiling[m.id]?.threats ?? 0) };
    return { id: m.id, level: m.level, after: m.after ?? null, path: path.map((x) => x.id).reverse(), new: level, onPath, cap, room: { cards: cap.cards - level.cards.length, threats: cap.threats - level.threats.length } };
  });
}

// Problems with the learning path: an empty list means it is fine.
export function curriculumProblems(data, ceiling = CEILING) {
  const errs = [];
  const by = Object.fromEntries(data.missions.map((m) => [m.id, m]));
  for (const m of data.missions) {
    if (m.after && !by[m.after]) errs.push(`${m.id}: after "${m.after}" is not a mission`);
    else if (m.after && by[m.after].level > m.level) errs.push(`${m.id}: comes after ${m.after}, which has a higher level`);
    const seen = new Set([m.id]); let x = m.after && by[m.after];
    while (x) { if (seen.has(x.id)) { errs.push(`${m.id}: its after chain loops`); break; } seen.add(x.id); x = x.after && by[x.after]; }
  }
  const rows = curriculumMap(data, ceiling);
  for (const [id, c] of Object.entries(ceiling)) {
    const row = rows.find((r) => r.id === id);
    if (!row) { errs.push(`${id}: has a ceiling but is not a mission`); continue; }
    for (const k of ['cards', 'threats']) {
      if (c[k] === undefined) continue;
      const n = row.new[k].length;
      if (n <= BUDGET[k]) errs.push(`${id}: introduces ${n} ${k}, within the budget of ${BUDGET[k]}: remove its ${k} ceiling`);
      else if (c[k] > n) errs.push(`${id}: introduces ${n} ${k}: lower its ${k} ceiling from ${c[k]} to ${n}`);
    }
  }
  for (const row of rows) {
    const m = by[row.id];
    if (row.new.cards.length > row.cap.cards) errs.push(`${row.id}: introduces ${row.new.cards.length} cards at once (at most ${row.cap.cards}): ${row.new.cards.join(', ')}`);
    if (row.new.threats.length > row.cap.threats) errs.push(`${row.id}: introduces ${row.new.threats.length} threats at once (at most ${row.cap.threats}): ${row.new.threats.join(', ')}`);
    for (const e of row.new.threats) {
      const ev = data.eventsById[e];
      if (ev.family === 'attack' && m.level < GATES.attack) errs.push(`${row.id}: attack ${e} before level ${GATES.attack}`);
      if (ev.chain && m.level < GATES.chain) errs.push(`${row.id}: chain ${e} before level ${GATES.chain}`);
    }
    if (m.startBuild && m.level < GATES.repair) errs.push(`${row.id}: a repair mission (startBuild) before level ${GATES.repair}`);
    if (num(row.id) >= SHOW_FROM) {
      const used = new Set(m.referenceBuilds.flatMap((b) => b.cards));
      for (const c of row.new.cards) if (!used.has(c)) errs.push(`${row.id}: new card ${c} is in none of its reference builds`);
    }
  }
  return errs;
}
