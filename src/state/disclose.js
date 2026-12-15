// Progressive disclosure: what a learner sees grows with the missions, so early missions stay simple.
// A tool shows from the mission level in UNLOCK_AT (0 = first mission, 4 = expert), or always with settings.showAll.
// Pure: the debrief and red-team screens ask it what to show.
export const UNLOCK_AT = {
  impact: 1, // what each card did
  models: 2, // the same build with each model
  redLab: 2, // red: the same cards on the reference builds, patch and replay, the attack report
  risk: 3, // the risk that stays in a good build
  drill: 3, // the incident drill after a token leak
  scout: 3, // red: pay points to learn whether a card has a way in
};
export const FEATURES = Object.keys(UNLOCK_AT);
export const shows = (feature, level, settings = {}) => !!settings.showAll || (level ?? 0) >= UNLOCK_AT[feature];
// Tools that open at exactly this level: the screen points them out once, as new.
export const newAt = (level, settings = {}) => (settings.showAll ? [] : FEATURES.filter((f) => UNLOCK_AT[f] === level));
// Explanation cards in the debrief: the first (most severe) cause is open, the others are folded.
export const OPEN_CAUSES = 1;
