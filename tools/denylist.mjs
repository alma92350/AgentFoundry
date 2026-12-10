// Fails when internal names appear in files that ship on the public site.
// The list is deliberately small and edited by the product owner (see docs/adr/0001).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DENY = [/synapse/i, /\bA4I\b/, /\bCDI\b/];
const ROOTS = ['src', 'data', 'docs', 'index.html', '404.html'];

function walk(p) {
  if (!statSync(p).isDirectory()) return [p];
  return readdirSync(p).flatMap((n) => walk(join(p, n)));
}

let hits = 0;
for (const root of ROOTS) {
  let files;
  try { files = walk(root); } catch { continue; }
  for (const f of files) {
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const re of DENY) if (re.test(line)) { hits++; console.error(`DENYLIST ${f}:${i + 1} matches ${re}`); }
    });
  }
}
console.log(`denylist: ${hits} hit(s)`);
process.exit(hits ? 1 : 0);
