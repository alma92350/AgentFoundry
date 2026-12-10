// Validates data files against data/schemas, checks cross references and that every literal t('key') in src/ exists.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { validateSchema, crossCheck, checkLocale } from '../src/data/validate.js';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const errs = [];
const check = (schemaFile, file) => { for (const e of validateSchema(read(`data/schemas/${schemaFile}`), read(file))) errs.push(`${file} ${e}`); };

const manifest = read('data/manifest.json');
check('cards.schema.json', 'data/cards.json');
check('events.schema.json', 'data/events.json');
check('prices.schema.json', 'data/prices.json');
const missions = manifest.missions.map((id) => { const f = `data/missions/${id}.json`; check('mission.schema.json', f); return read(f); });
const strings = read('data/strings/en.json');
errs.push(...crossCheck({ cards: read('data/cards.json'), events: read('data/events.json'), prices: read('data/prices.json'), missions }, strings));

errs.push(...checkLocale(strings, read('data/strings/fr.json')));

// Learning test: every question has three options, an explanation and a valid answer.
for (const q of read('data/learning.json').questions) {
  for (const k of ['text', 'o0', 'o1', 'o2', 'why']) if (!(`learn.${q.id}.${k}` in strings)) errs.push(`strings: missing learn.${q.id}.${k}`);
  if (![0, 1, 2].includes(q.correct)) errs.push(`learning ${q.id}: correct must be 0, 1 or 2`);
}

// Every other JSON file must at least parse.
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const f of walk('data').filter((x) => x.endsWith('.json'))) { try { read(f); } catch (e) { errs.push(`${f}: ${e.message}`); } }

// Literal translation keys used in the UI.
for (const f of walk('src').filter((x) => x.endsWith('.js'))) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) if (!(m[1] in strings)) errs.push(`${f}: missing string "${m[1]}"`);
}

// Static labels in index.html.
for (const m of readFileSync('index.html', 'utf8').matchAll(/data-i18n="([^"]+)"/g)) if (!(m[1] in strings)) errs.push(`index.html: missing string "${m[1]}"`);

for (const e of errs) console.error(e);
console.log(`validate-data: ${errs.length} problem(s)`);
process.exit(errs.length ? 1 : 0);
