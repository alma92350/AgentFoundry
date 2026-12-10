// Starts the live gateway (mock model) and drives the Live mode screen in Chromium.
import { chromium } from 'playwright';
import { createGateway, mockProvider } from '../../server/gateway.mjs';

const TOKEN = 'e2e-live-token-123456';
const gw = createGateway({ token: TOKEN, capMicro: 3000, provider: { ...mockProvider, async complete(p) { const r = await mockProvider.complete(p); return { ...r, outTok: 300 }; } }, siteDir: '_site' });
await new Promise((r) => gw.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${gw.address().port}/`;
let failed = false;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed = true; };
const problems = [];
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|402)/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(`${base}?live=1`);
  await page.waitForSelector('.poster');
  check(await page.locator('#nav-live').isVisible(), 'the Live mode link shows when the gateway answers');
  await page.evaluate(() => { location.hash = '#/live'; });
  await page.waitForSelector('[data-fid="live-switch"]');
  check(await page.locator('[data-fid="live-ask"]').count() === 0, 'nothing can be sent while the switch is off');
  await page.check('[data-fid="live-switch"]');
  await page.fill('[data-fid="live-token"]', 'wrong-token-wrong-token');
  await page.fill('[data-fid="live-prompt"]', 'What is an agent?');
  await page.click('[data-fid="live-ask"]');
  await page.waitForSelector('[data-fid="live-error"]');
  check((await page.textContent('[data-fid="live-error"]')).includes('token is wrong'), 'a wrong token is refused');
  await page.fill('[data-fid="live-token"]', TOKEN);
  await page.fill('[data-fid="live-prompt"]', 'What is an agent?');
  await page.click('[data-fid="live-ask"]');
  await page.waitForSelector('[data-fid="live-log"] li');
  check((await page.textContent('[data-fid="live-log"]')).includes('Mock answer'), 'an answer comes back and is listed');
  for (let i = 0; i < 4; i++) {
    await page.fill('[data-fid="live-token"]', TOKEN);
    await page.fill('[data-fid="live-prompt"]', `again ${i}`);
    await page.click('[data-fid="live-ask"]');
    await page.waitForSelector('[data-fid="live-ask"]:not([disabled])');
  }
  check((await page.textContent('[data-fid="live-error"]')).includes('spending cap'), 'the spending cap ends live mode');
  const off = await browser.newPage();
  await off.goto(`${base}`);
  await off.waitForSelector('.poster');
  check(!(await off.locator('#nav-live').isVisible()), 'without ?live=1 the link stays hidden');
  check(problems.length === 0, `no console errors (${problems.join(' | ') || 'none'})`);
  await browser.close();
} catch (e) { console.error(e); failed = true; }
gw.close(); gw.closeAllConnections();
process.exit(failed ? 1 : 0);
