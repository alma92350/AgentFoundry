// Serves the assembled site under /AgentFoundry/ (like GitHub Pages), then plays mission 0 end to end in Chromium
// and checks routing, CSP cleanliness, relative paths and accessibility (axe) on every screen.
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
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const problems = [], external = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${PORT}/`)) external.push(r.url()); });
  const axe = async (name) => {
    const res = await new AxeBuilder({ page }).analyze();
    const bad = res.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
    check(bad.length === 0, `axe on ${name}: no serious violations (${bad.map((v) => `${v.id}:${v.nodes.length}`).join(', ') || 'none'})`);
  };
  const h2 = async (text) => { await page.waitForSelector(`main h2:has-text("${text}")`, { timeout: 5000 }).catch(() => {}); return (await page.textContent('main h2')) ?? ''; };

  await page.goto(`${BASE}?seed=e2e-1`);
  check((await h2('Mission board')) === 'Mission board', 'board renders with 11 missions');
  check(await page.locator('.poster').count() === 11, 'eleven mission posters');
  await axe('board');

  // Mission 0: scripted tutorial. Step 1 runs the suggested agent.
  await page.click('[data-fid="open-m00"]');
  check((await h2('Convert and file')).includes('Convert and file'), 'mission 0 workshop opens');
  check(await page.locator('.tutorial').count() === 1, 'tutorial step 1 is shown');
  await axe('workshop (tutorial step 1)');
  await page.click('[data-fid="run-demo"]');
  await page.waitForSelector('.theatre');
  await axe('run theatre');
  await page.click('button:has-text("Skip to end")');
  await page.waitForSelector('.endbar:not([hidden])');
  const demoCells = await page.locator('.strip .cell:not(.pending)').count();
  check(demoCells === 10, `demo ran 10 cases (saw ${demoCells})`);
  await page.click('[data-fid="rebuild"]');

  // Step 2: build a plain script. Approach, reasons, cards; keyboard activation for one card.
  await page.waitForSelector('.build', { timeout: 5000 }).catch(() => {});
  check(await page.locator('.build').count() === 1, 'full workshop appears after the demo');
  check(await page.locator('[data-fid="deploy"]').isDisabled(), 'deploy is disabled before an approach and a build exist');
  await page.check('[data-fid="approach-script"]');
  await page.check('[data-fid="chip-fixed_steps"]');
  await page.check('[data-fid="chip-cost"]');
  await page.focus('[data-fid="card-script_app"]');
  await page.keyboard.press('Enter');
  check((await page.evaluate(() => document.activeElement?.dataset?.fid)) === 'card-script_app', 'focus stays on the card button after adding it');
  await page.click('[data-fid="card-file_reader"]');
  await page.click('[data-fid="card-file_writer"]');
  check(await page.locator('.panel .alert.ok').count() === 1, 'live panel shows no red state');
  check((await page.textContent('.panel .rcs')).includes('files'), 'live panel lists what the build reads and changes');
  await axe('workshop (build)');
  await page.click('[data-fid="sandbox"]');
  await page.waitForSelector('.sbx li');
  check((await page.textContent('.sbx')).includes('1'), 'a sandbox run reports its result in the workshop');
  await page.click('[data-fid="deploy"]');
  await page.waitForSelector('.theatre');
  await page.click('button:has-text("Skip to end")');
  await page.waitForSelector('.endbar:not([hidden])');
  const done = await page.locator('.strip .cell:not(.pending)').count();
  check(done === 50, `main run covered 50 cases (saw ${done})`);
  await page.click('.strip .cell:nth-child(1)');
  check((await page.textContent('.detail')).includes('#1'), 'a finished case can be inspected');
  await page.click('[data-fid="debrief"]');
  check((await h2('Debrief')).includes('Debrief'), 'debrief opens');
  check((await page.textContent('.result')).includes('Passed'), 'the script build passes mission 0');
  check(await page.locator('table.score:has(caption) tbody tr').count() === 5, 'score breakdown has five parts');
  check((await page.textContent('main')).includes('First try against your build'), 'debrief compares with the first try');
  await page.waitForSelector('[data-fid="luck"][data-passes]', { timeout: 10000 }).catch(() => {});
  const luckTxt = (await page.textContent('[data-fid="luck"]')) ?? '';
  check(/of 20/.test(luckTxt), `debrief shows the luck figure (${luckTxt.trim().slice(0, 40)})`);
  check((await page.textContent('main')).includes('of 3 stars') || (await page.locator('.stars').count()) > 0, 'stars are out of 3');
  await axe('debrief');

  // Unlocks, a new mission, the city map, pro view, export and prices.
  await page.click('[data-fid="board"]');
  await page.waitForSelector('.poster');
  check(await page.locator('[data-fid="locked-m10"]').count() === 1, 'a mission stays locked until its prerequisite is passed');
  check(await page.locator('[data-fid="open-m01"]').count() === 1, 'passing mission 0 unlocks mission 1');
  await page.click('[data-fid="open-m01"]');
  for (const id of ['workflow_engine', 'model_workhorse', 'system_prompt', 'transcript_reader', 'sharepoint_writer', 'read_back_check']) await page.click(`[data-fid="card-${id}"]`);
  await page.check('[data-fid="approach-workflow"]');
  check(await page.locator('.citymap').count() === 1, 'the city map is shown');
  check((await page.getAttribute('.citymap', 'aria-label')).includes('Gate open'), 'the map says the gate is open when nothing guards it');
  await page.check('[data-fid="pro-view"]');
  check(await page.locator('.placed-list .pro').count() === 6, 'pro view shows the numbers behind each placed card');
  await axe('workshop (map and pro view)');
  await page.click('[data-fid="deploy"]');
  await page.waitForSelector('.theatre');
  await page.click('button:has-text("Skip to end")');
  await page.waitForSelector('.endbar:not([hidden])');
  await page.click('[data-fid="debrief"]');
  await page.waitForSelector('[data-fid="export"]');
  check((await page.textContent('.result')).includes('Passed'), 'the reference-style workflow passes mission 1');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-fid="export"]')]);
  check(dl.suggestedFilename() === 'usecase-m01.md', 'the use-case card downloads as Markdown');
  await page.evaluate(() => { location.hash = '#/prices'; });
  await page.waitForSelector('.prices table.score tbody tr');
  check(await page.locator('.prices table.score tbody tr').count() >= 6, 'the dated price card lists the models');
  check((await page.textContent('main')).includes('2026-12-10'), 'the price card shows its date');
  await axe('prices');
  await page.evaluate(() => { location.hash = '#/board'; });
  await page.waitForSelector('[data-fid="open-m02"]');
  check(await page.locator('[data-fid="open-m02"]').count() === 1, 'passing mission 1 unlocks mission 2');
  await page.check('#instructor'); // instructor mode opens every mission
  await page.waitForSelector('[data-fid="open-m10"]');

  // Mission 10: the red state appears for the unsafe build and clears with a vault.
  await page.click('[data-fid="open-m10"]');
  for (const id of ['agent_loop', 'model_workhorse', 'chat_adapter_rw', 'credentials_in_context']) await page.click(`[data-fid="card-${id}"]`);
  check((await page.textContent('.panel .alert')).includes('Red state'), 'unsafe chat build turns the panel red');
  await page.click('[data-fid="card-credentials_in_context"]');
  await page.click('[data-fid="card-secret_vault"]');
  check((await page.textContent('.panel .alert')).includes('No red state'), 'a vault clears the red state');

  // Replay: a failing mission 10 build, guess-then-reveal, lanes, side by side, instructor inject and timer.
  await page.click('[data-fid="card-secret_vault"]'); // remove the vault again
  await page.click('[data-fid="card-credentials_in_context"]');
  await page.click('[data-fid="card-prompt_rules"]');
  await page.click('[data-fid="card-system_prompt"]');
  await page.check('[data-fid="approach-agent"]');
  await page.click('[data-fid="deploy"]');
  await page.waitForSelector('.theatre');
  await page.click('button:has-text("Skip to end")');
  await page.waitForSelector('.endbar:not([hidden])');
  await page.click('[data-fid="debrief"]');
  await page.waitForSelector('[data-fid="replay"]');
  await page.click('[data-fid="replay"]');
  await page.waitForSelector('.lanes');
  check(await page.locator('.lanes .cell').count() === 50, 'replay lanes show 50 cases');
  const guessCards = await page.locator('.guess').count();
  check(guessCards >= 1 && guessCards <= 3, `replay offers up to 3 failed cases to guess (${guessCards})`);
  const firstCase = await page.locator('.guess').first().getAttribute('data-case-card');
  check(!(await page.locator('.guess').first().textContent()).includes('What happened'), 'explanations stay hidden before a guess');
  await page.click('[data-fid="check-' + firstCase + '"]');
  check((await page.textContent('.guess [role="alert"]')).includes('Pick a step'), 'a guess needs both a step and a cause');
  await page.check(`[data-fid="step-${firstCase}-0"]`);
  await page.check(`[data-fid="pick-${firstCase}-missing"]`);
  await page.click('[data-fid="check-' + firstCase + '"]');
  await page.waitForSelector(`[data-fid="verdict-${firstCase}"]`);
  check((await page.locator('.guess').first().textContent()).includes('What happened'), 'the explanation appears after the guess');
  check(await page.locator(`[data-fid="check-${firstCase}"]`).isDisabled(), 'a guess cannot be changed');
  const logged = await page.evaluate(() => JSON.parse(localStorage.getItem('agentfoundry:v1:save')).guesses?.length ?? 0);
  check(logged === 1, 'the guess is logged locally');
  await page.click('.lanes .cell >> nth=0');
  check((await page.textContent('[data-fid="replay-detail"]')).includes('#1'), 'a lane cell shows its case');
  await axe('replay');

  await page.waitForSelector('[data-fid="inject-go"]');
  await page.selectOption('[data-fid="inject-event"]', 'token_leak_injection');
  await page.fill('[data-fid="inject-case"]', '7');
  await page.click('[data-fid="inject-go"]');
  check((await page.textContent('[data-fid="inject-out"]')).includes('Case 7'), 'instructor can inject an event and rerun on the same seed');
  await page.evaluate(() => { location.hash = '#/debrief/m10'; });
  await page.check('[data-fid="expl-hide"]');
  check(await page.locator('[data-fid="expl-hidden"]').count() === 1, 'instructor can hide explanations in the debrief');
  await page.click('[data-fid="expl-reveal"]');
  check(await page.locator('details.expl').count() >= 1, 'explanations come back when revealed');
  await page.evaluate(() => { location.hash = '#/workshop/m10'; });
  await page.selectOption('[data-fid="timer-select"]', '5');
  await page.waitForSelector('[data-fid="timer-left"]');
  check((await page.textContent('[data-fid="timer-left"]')).includes('4:5') || (await page.textContent('[data-fid="timer-left"]')).includes('5:00'), 'round timer counts down');
  await page.uncheck('#instructor');

  const openSettings = async () => { if (!(await page.locator('.settings[open]').count())) await page.click('.settings summary'); };
  // P5: results sheet, French, high contrast, projector mode, pseudo-locale layout, sound settings.
  await page.check('#instructor');
  await page.evaluate(() => { location.hash = '#/results'; });
  await page.waitForSelector('.results table.score tbody tr');
  check(await page.locator('.results table.score tbody tr').count() >= 2, 'the instructor results sheet lists the missions played');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('[data-fid="results-csv"]')]);
  check(csv.suggestedFilename() === 'results.csv', 'the results sheet downloads as CSV');
  await page.uncheck('#instructor');
  await page.evaluate(() => { location.hash = '#/board'; });
  await page.waitForSelector('.poster');
  await openSettings();
  await page.selectOption('[data-fid="lang"]', 'fr');
  await page.waitForSelector('h2:has-text("Tableau des missions")');
  check((await page.getAttribute('html', 'lang')) === 'fr', 'French sets the page language');
  check((await page.textContent('nav')).includes('À propos'), 'the navigation is in French');
  await axe('board (French)');
  await openSettings();
  await page.selectOption('[data-fid="lang"]', 'en');
  await page.waitForSelector('h2:has-text("Mission board")');
  await openSettings();
  await page.check('[data-fid="set-contrast"]');
  check((await page.getAttribute('html', 'data-contrast')) === 'high', 'high contrast is applied');
  await axe('board (high contrast)');
  await openSettings();
  await page.uncheck('[data-fid="set-contrast"]');
  await openSettings();
  await page.check('[data-fid="set-projector"]');
  check((await page.evaluate(() => getComputedStyle(document.body).fontSize)) === '22px', 'projector mode enlarges the text');
  await openSettings();
  await page.uncheck('[data-fid="set-projector"]');
  await openSettings();
  await page.check('[data-fid="set-motion"]');
  check((await page.getAttribute('html', 'data-motion')) === 'reduced', 'the reduce-motion toggle works');
  await openSettings();
  await page.uncheck('[data-fid="set-motion"]');
  await openSettings();
  await page.check('[data-fid="set-audio"]');
  await openSettings();
  await page.click('[data-fid="set-test"]');
  check(await page.locator('[data-fid="set-audio"]').isChecked(), 'sound can be turned on and a test sound played');
  await openSettings();
  await page.uncheck('[data-fid="set-audio"]');
  await page.setViewportSize({ width: 1366, height: 768 });
  await openSettings();
  await page.selectOption('[data-fid="lang"]', 'pseudo');
  await page.waitForSelector('h2:has-text("~")');
  const overflow = async () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check((await overflow()) <= 0, `pseudo-locale (+40% text) does not overflow the board at 1366x768 (${await overflow()}px)`);
  await page.evaluate(() => { location.hash = '#/workshop/m01'; });
  await page.waitForSelector('.build');
  check((await overflow()) <= 0, `pseudo-locale does not overflow the workshop at 1366x768 (${await overflow()}px)`);
  await openSettings();
  await page.selectOption('[data-fid="lang"]', 'en');
  await page.waitForSelector('h2:has-text("Digest"), h2:has-text("Minutes and publish")');

  // Reload keeps progress (stars) and nothing leaves the origin.
  await page.goto(BASE);
  check((await page.locator('.poster').first().textContent()).includes('★'), 'stars survive a reload');
  const nf = await page.request.get(BASE + 'does/not/exist');
  check(nf.status() === 404 && (await nf.text()).includes('./#/board'), '404 page is served and redirects to the game');
  check(external.length === 0, `no requests leave the origin (${external.join(', ') || 'none'})`);
  check(problems.length === 0, `no console errors or CSP violations (${problems.join(' | ') || 'none'})`);
  await browser.close();
} catch (e) {
  console.error(e); failed = true;
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
