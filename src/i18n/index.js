// Minimal string lookup. All player-visible text lives in data/strings/<locale>.json.
// A missing key in the chosen language falls back to English, then shows the key itself.
export const LOCALES = ['en', 'fr', 'pseudo'];

export function createT(dict, fallback = {}) {
  return (key, params = {}) => {
    const s = dict[key] ?? fallback[key];
    if (s === undefined) return `⟦${key}⟧`;
    return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
  };
}

// Pseudo-locale for layout checks: accented letters, about 40% longer, placeholders untouched.
const ACCENT = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', c: 'ç', n: 'ñ', y: 'ý' };
export function pseudo(s) {
  const out = s.replace(/\{\w+\}|[A-Za-z]/g, (m) => (m.startsWith('{') ? m : ACCENT[m] ?? m));
  const visible = s.replace(/\{\w+\}/g, '').length;
  const pad = '~'.repeat(Math.ceil(visible * 0.4)).replace(/(.{4})/g, '$1 ').trim(); // breakable, so it can wrap like real text
  return `[${out} ${pad}]`;
}
export const pseudoDict = (en) => Object.fromEntries(Object.entries(en).map(([k, v]) => [k, pseudo(v)]));

export function translator(locale, en, fr) {
  if (locale === 'fr') return createT(fr, en);
  if (locale === 'pseudo') return createT(pseudoDict(en), en);
  return createT(en);
}

export const fmtCredits = (micro) => (micro / 100000).toFixed(micro % 100000 === 0 ? 0 : 2);
export const fmtDays = (half) => (half % 2 === 0 ? String(half / 2) : (half / 2).toFixed(1));
