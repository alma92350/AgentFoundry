// Mission unlocks and badges. Pure.
export const isUnlocked = (mission, progress, instructor = false) => instructor || !mission.after || (progress[mission.after]?.stars ?? 0) >= 1;

export function badgesFor(progressEntry) {
  const list = [...(progressEntry?.badges ?? [])];
  if ((progressEntry?.stars ?? 0) >= 3) list.push('robust');
  return [...new Set(list)];
}

// A lean pass: within budget, with no more cards than the mission's par. It rewards understanding, not stacking.
export const isLean = (score, cardCount, mission) => !!score.pass && !score.overBudget && cardCount <= mission.parCards;
export const withBadge = (progressEntry, badge) => [...new Set([...(progressEntry?.badges ?? []), badge])];

// The order a class meets the missions: by level, and within a level along the unlock tree (a mission after the one
// that opens it). Mission ids are file names, not the path: mission 15 is level 2 and comes before the level-4 missions.
// A mission whose prerequisite is not in the list (an instructor's own mission) starts its own branch.
export function pathOrder(missions) {
  const ids = new Set(missions.map((m) => m.id));
  const kids = new Map();
  for (const m of [...missions].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const parent = m.after && ids.has(m.after) && m.after !== m.id ? m.after : null;
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(m);
  }
  const rank = new Map();
  const walk = (parent) => { for (const m of kids.get(parent) ?? []) if (!rank.has(m.id)) { rank.set(m.id, rank.size); walk(m.id); } };
  walk(null);
  for (const m of missions) if (!rank.has(m.id)) rank.set(m.id, rank.size); // a loop in the data: still listed, at the end
  return [...missions].sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || rank.get(a.id) - rank.get(b.id));
}
