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
