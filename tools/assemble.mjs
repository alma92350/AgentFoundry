// Builds _site/ with ONLY the files that ship, and stamps ?v=<sha> for cache-busting.
// This is a copy-and-stamp step, not a bundler.
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const OUT = '_site';
const SHIP = ['index.html', '404.html', '.nojekyll', 'src', 'data', 'assets'];
const sha = (process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' })).trim().slice(0, 12);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const p of SHIP) if (existsSync(p)) cpSync(p, join(OUT, p), { recursive: true });

// Stamp the entry script and stylesheet. Module imports inside src/ stay relative and unstamped;
// P1 adds an import map if finer cache control is needed.
const idx = join(OUT, 'index.html');
let html = readFileSync(idx, 'utf8');
html = html.replace('./src/main.js', `./src/main.js?v=${sha}`).replace('./src/styles.css', `./src/styles.css?v=${sha}`);
writeFileSync(idx, html);
writeFileSync(join(OUT, 'version.txt'), `${sha}\n`);

const list = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? list(p) : [p]; });
console.log(`assembled ${list(OUT).length} files into ${OUT} (version ${sha})`);
