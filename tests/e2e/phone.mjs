// Phone and persistence checks on the assembled site (390x844, touch), kept apart from the long smoke test.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4174, BASE = `http://localhost:${PORT}/AgentFoundry/`;
const server = spawn('node', ['tools/serve.mjs', '_site', String(PORT), '/AgentFoundry'], { stdio: 'inherit' });
await new Promise((r) => setTimeout(r, 800));
let failed = false;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed = true; };
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
  await page.goto(`${BASE}?seed=ph1&instructor=1`);
  await page.waitForSelector('.poster');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  for (const r of ['#/board', '#/workshop/m05', '#/redteam', '#/team', '#/editor', '#/prices', '#/about']) {
    await page.evaluate((x) => { location.hash = x; }, r);
    await page.waitForTimeout(250);
    check((await overflow()) <= 0, `no sideways scroll on a phone at ${r} (${await overflow()}px)`);
  }

  // The run diagram scrolls inside its own box; the page itself does not.
  await page.evaluate(() => { location.hash = '#/workshop/m00'; });
  await page.waitForSelector('[data-fid="run-demo"]');
  await page.click('[data-fid="run-demo"]');
  await page.waitForSelector('.flow .fnode');
  await page.waitForTimeout(1500);
  check((await overflow()) <= 0, `no sideways scroll on the run screen (${await overflow()}px)`);
  await page.click('button:has-text("Skip to end")');
  await page.click('.strip .cell:nth-child(1)');
  await page.click('[data-fid="step"]');
  await page.waitForTimeout(500);
  check(await page.locator('.fnode.role-core .fst').count() >= 4, 'the core machine is drawn on a phone');
  check((await overflow()) <= 0, `no sideways scroll while replaying a case (${await overflow()}px)`);
  const tickH = await page.locator('.timeline .tick').first().evaluate((el) => el.getBoundingClientRect().height);
  check(tickH >= 28, `timeline ticks are big enough to touch (${tickH}px)`);

  // A build in progress survives a reload.
  await page.evaluate(() => { location.hash = '#/workshop/m05'; });
  await page.waitForSelector('.build');
  await page.check('[data-fid="approach-agent"]'); // medium, the default, lists the kit once an approach is chosen
  await page.waitForSelector('.drawer .citem');
  await page.locator('.drawer .citem button, .drawer button:has-text("Add")').first().click();
  await page.waitForTimeout(200);
  const before = await page.locator('.blueprint').textContent();
  await page.reload();
  await page.waitForSelector('.build');
  check((await page.locator('.blueprint').textContent()) === before && !before.includes('Nothing yet'), 'a build in progress survives a reload');

  // Changing the seed asks first.
  await page.evaluate(() => { location.hash = '#/board'; });
  await page.waitForSelector('.poster');
  await page.locator('.card > summary').first().click();
  await page.waitForSelector('[data-fid="mut-budget_cut"]', { state: 'visible' });
  await page.locator('[data-fid="mut-budget_cut"]').click();
  await page.waitForTimeout(400);
  check(dialogs.length === 1 && dialogs[0].includes('discards'), 'a seed or mutator change asks before discarding builds');
  check(!(await page.locator('[data-fid="mut-budget_cut"]').isChecked()), 'declining keeps everything as it was');
  check(problems.length === 0, `no console errors (${problems.join(' | ') || 'none'})`);
  await browser.close();

  // Wide screen: the build stays in view while the card list scrolls.
  const b2 = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const wide = await b2.newPage({ viewport: { width: 1366, height: 768 } });
  await wide.goto(`${BASE}?seed=ph2&instructor=1#/workshop/m05`);
  await wide.waitForSelector('.build');
  await wide.click('[data-fid="level-easy"]'); // a long card list, so the page scrolls
  await wide.waitForSelector('[data-fid="level-easy"]:checked');
  await wide.evaluate(() => window.scrollTo(0, 1200));
  await wide.waitForTimeout(200);
  const top = await wide.evaluate(() => document.querySelector('.blueprint').getBoundingClientRect().top);
  check(top >= 0 && top < 100, `the build stays in view while scrolling (top ${Math.round(top)}px)`);
  const bar = await wide.evaluate(() => { const r = document.querySelector('.deploybar').getBoundingClientRect(); return r.bottom <= innerHeight + 1; });
  check(bar, 'the deploy bar stays reachable');
  await b2.close();
} catch (e) { console.error(e); failed = true; } finally { server.kill(); }
process.exit(failed ? 1 : 0);
