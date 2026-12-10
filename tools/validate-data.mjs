// P0: every file under data/ must be valid JSON. P1 adds JSON Schema and cross-reference checks.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let bad = 0, count = 0;
for (const f of walk('data').filter((f) => f.endsWith('.json'))) {
  count++;
  try { JSON.parse(readFileSync(f, 'utf8')); } catch (e) { bad++; console.error(`INVALID ${f}: ${e.message}`); }
}
console.log(`validate-data: ${count} file(s), ${bad} invalid`);
process.exit(bad ? 1 : 0);
