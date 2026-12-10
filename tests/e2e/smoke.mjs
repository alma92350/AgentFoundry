// Serves the assembled site under /AgentFoundry/ (like GitHub Pages), loads it in Chromium,
// checks routing, CSP cleanliness, relative paths and accessibility (axe).
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const PORT = 4173, BASE = `http://localhost:${PORT}/AgentFoundry/`;
const server = spawn('node', ['tools/serve.mjs', '_site', String(PORT), '/AgentFoundry'], { stdio: 'inherit' });
await new Promise((r) => setTimeout(r, 800));

let failed = false;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed = true; };

try {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const context = await browser.newContext();
  const page = await context.newPage();
  const problems = [];
  const external = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${PORT}/`)) external.push(r.url()); });

  await page.goto(BASE);
  check((await page.textContent('main h2')) === 'Mission board', 'home route renders the mission board');
  await page.click('a[data-route="about"]');
  await page.waitForSelector('main h2:text-is("About")', { timeout: 3000 }).catch(() => {});
  check((await page.textContent('main h2')) === 'About', 'hash navigation works');
  check(await page.locator('a[data-route="about"][aria-current="page"]').count() === 1, 'current nav link is marked');
  check(await page.evaluate(() => document.activeElement?.id) === 'main', 'focus moves to main after navigation');
  await page.goto(BASE + '#/workshop/m03');
  await page.waitForSelector('main h2:has-text("m03")', { timeout: 3000 }).catch(() => {});
  check((await page.textContent('main h2')).includes('m03'), 'deep link with parameter works');
  const nf = await page.request.get(BASE + 'does/not/exist');
  check(nf.status() === 404 && (await nf.text()).includes('./#/board'), '404 page is served and redirects to the game');
  await page.goto(BASE);
  check(external.length === 0, `no requests leave the origin (${external.join(', ') || 'none'})`);
  check(problems.length === 0, `no console errors or CSP violations (${problems.join(' | ') || 'none'})`);
  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
  check(serious.length === 0, `axe: no serious violations (${serious.map((v) => v.id).join(', ') || 'none'})`);
  await browser.close();
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
