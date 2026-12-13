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
export const CEILING = {
  m00: { cards: 10, why: 'the first mission introduces the basic kit' },
  m04: { cards: 13, why: 'introduces the whole team (multi-agent) family at once' },
  m05: { cards: 9, why: 'the team family again for learners who skipped m04' },
  m06: { cards: 13, why: 'identity cards plus the team family' },
  m07: { threats: 7, why: 'research faults' },
  m08: { cards: 10, why: 'patent search tools' },
  m09: { cards: 11, threats: 9, why: 'code execution and secrets' },
  m10: { cards: 13, threats: 7, why: 'chat tools and the team family' },
  m12: { threats: 9, why: 'expert capstone' },
};
// Concepts that need earlier ones first: the lowest level where each may first appear.
export const GATES = { attack: 2, chain: 3, repair: 4 };
// From this mission on, every card a mission introduces must appear in one of its reference builds (it shows the lesson).
export const SHOW_FROM = 14;

const eventsOf = (m) => [...new Set([...m.deck.map((d) => d.event), ...m.ambient])];
const num = (id) => Number(id.replace(/\D/g, ''));

export function curriculumMap(data) {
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
    const cap = { cards: Math.max(BUDGET.cards, CEILING[m.id]?.cards ?? 0), threats: Math.max(BUDGET.threats, CEILING[m.id]?.threats ?? 0) };
    return { id: m.id, level: m.level, after: m.after ?? null, path: path.map((x) => x.id).reverse(), new: level, onPath, cap, room: { cards: cap.cards - level.cards.length, threats: cap.threats - level.threats.length } };
  });
}

// Problems with the learning path: an empty list means it is fine.
export function curriculumProblems(data) {
  const errs = [];
  const by = Object.fromEntries(data.missions.map((m) => [m.id, m]));
  for (const m of data.missions) {
    if (m.after && !by[m.after]) errs.push(`${m.id}: after "${m.after}" is not a mission`);
    else if (m.after && by[m.after].level > m.level) errs.push(`${m.id}: comes after ${m.after}, which has a higher level`);
    const seen = new Set([m.id]); let x = m.after && by[m.after];
    while (x) { if (seen.has(x.id)) { errs.push(`${m.id}: its after chain loops`); break; } seen.add(x.id); x = x.after && by[x.after]; }
  }
  for (const row of curriculumMap(data)) {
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
