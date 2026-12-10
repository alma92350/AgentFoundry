// Mission unlocks and badges. Pure.
export const isUnlocked = (mission, progress, instructor = false) => instructor || !mission.after || (progress[mission.after]?.stars ?? 0) >= 1;

export function badgesFor(progressEntry) {
  const list = [...(progressEntry?.badges ?? [])];
  if ((progressEntry?.stars ?? 0) >= 3) list.push('robust');
  return [...new Set(list)];
}
