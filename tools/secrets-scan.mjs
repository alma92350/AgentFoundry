// Lightweight secret scan (no third-party action). Flags common token shapes in tracked files.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATTERNS = [
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bsk-[A-Za-z0-9]{32,}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
];
const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
let hits = 0;
for (const f of files) {
  let t; try { t = readFileSync(f, 'utf8'); } catch { continue; }
  for (const re of PATTERNS) if (re.test(t)) { hits++; console.error(`SECRET? ${f} matches ${re}`); }
}
console.log(`secrets-scan: ${hits} hit(s)`);
process.exit(hits ? 1 : 0);
