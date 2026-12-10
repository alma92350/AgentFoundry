// Minimal string lookup. All player-visible text lives in data/strings/<locale>.json.
export function createT(dict) {
  return (key, params = {}) => {
    const s = dict[key];
    if (s === undefined) return `⟦${key}⟧`;
    return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
  };
}
export const fmtCredits = (micro) => (micro / 100000).toFixed(micro % 100000 === 0 ? 0 : 2);
export const fmtDays = (half) => (half % 2 === 0 ? String(half / 2) : (half / 2).toFixed(1));
