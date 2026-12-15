// Serves the assembled site under /AgentFoundry/ (like GitHub Pages), then plays mission 0 end to end in Chromium
// and checks routing, CSP cleanliness, relative paths and accessibility (axe) on every screen.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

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

  page.on('dialog', (d) => d.accept());
  await page.goto(`${BASE}?seed=e2e-1`);
  check((await h2('Mission board')) === 'Mission board', 'board renders with 12 missions');
  check(await page.locator('.poster').count() === 19, 'nineteen mission posters');
  check(await page.locator('.poster.expert .tag-expert').count() === 3, 'three expert (level 4) posters are tagged');
  await axe('board');

  // Mission 0: scripted tutorial. Step 1 runs the suggested agent.
  await page.click('[data-fid="open-m00"]');
  check((await h2('Convert and file')).includes('Convert and file'), 'mission 0 workshop opens');
  check(await page.locator('.tutorial').count() === 1, 'tutorial step 1 is shown');
  await axe('workshop (tutorial step 1)');
  await page.click('[data-fid="run-demo"]');
  await page.waitForSelector('.theatre');
  await axe('run theatre');
  // Build X-ray: the build's parts, packets moving between them, captions and statuses.
  check(await page.locator('.flow .fnode:not(.hidden)').count() >= 5, 'the run shows the build as connected parts');
  const cap1 = await page.textContent('.flowcap .capline');
  await page.waitForFunction((c) => document.querySelector('.flowcap .capline').textContent !== c, cap1, { timeout: 5000 });
  check(await page.locator('.flow .fnode.st-working, .flow .fnode.st-ok').count() >= 1, 'parts show a status while the case flows');
  check((await page.textContent('.flowcap')).includes('Step'), 'the caption says which step of the case this is');
  await page.click('.flowstepsbox summary');
  check(await page.locator('.flowsteps li').count() >= 6, 'the steps of the case are listed');
  await page.click('button:has-text("Pause")');
  await page.click('button:has-text("Step")');
  check(await page.locator('.flowsteps li[aria-current="step"]').count() === 1, 'stepping advances one flow step at a time');
  await page.click('button:has-text("Skip to end")');
  await page.waitForSelector('.endbar:not([hidden])');
  const demoCells = await page.locator('.strip .cell:not(.pending)').count();
  check(demoCells === 10, `demo ran 10 cases (saw ${demoCells})`);
  // Replay a finished case step by step: the run is over, the controls still work.
  await page.click('.strip .cell:nth-child(1)');
  await page.waitForFunction(() => /steps/.test(document.querySelector('.flowcap h3').textContent), null, { timeout: 5000 });
  check(await page.locator('[data-fid="back"]').isDisabled(), 'a replayed case starts paused at its first step (Back is disabled)');
  check(!(await page.locator('[data-fid="step"]').isDisabled()) && !(await page.locator('[data-fid="play"]').isDisabled()), 'Step and Play work after the run has ended');
  check(await page.locator('.fnode.role-core .fst').count() >= 4, 'the core draws its inner machine (stages or ring)');
  const ticks = await page.locator('.timeline .tick').count();
  check(ticks >= 5, `the timeline has one tick per step (saw ${ticks})`);
  await page.click('[data-fid="step"]');
  await page.waitForFunction(() => /Step 1 of/.test(document.querySelector('.flowcap h3').textContent) && document.querySelectorAll('.fnode.role-core .fst.cur').length === 1, null, { timeout: 5000 });
  check(true, 'Step plays one step of the replayed case and the core shows its stage');
  await page.click('[data-fid="step"]'); await page.waitForTimeout(700);
  await page.click('[data-fid="back"]');
  await page.waitForFunction(() => /Step 1 of/.test(document.querySelector('.flowcap h3').textContent), null, { timeout: 5000 });
  check(true, 'Back goes to the previous step');
  await page.click('.timeline .tick:nth-child(4)');
  await page.waitForFunction(() => /Step 4 of/.test(document.querySelector('.flowcap h3').textContent), null, { timeout: 5000 });
  check(true, 'a timeline tick jumps to that step');
  await page.click('.capdig summary');
  check((await page.textContent('.digbody')).includes('What it does'), 'Dig into this step shows what the part does');
  await axe('run theatre (replay of a case)');
  await page.click('[data-fid="restart"]');
  await page.waitForFunction(() => /steps/.test(document.querySelector('.flowcap h3').textContent), null, { timeout: 5000 });
  check(true, 'Restart returns to the first step');
  const bad = page.locator('.strip .cell:not(.out-ok):not(.pending)').first();
  if (await bad.count()) {
    await bad.click();
    await page.click('[data-fid="fail"]');
    check(await page.locator('.timeline .tick.bad.cur').count() === 1, 'Go to the failure lands on the marked step');
  }
  await page.click('[data-fid="rebuild"]');

  // Step 2: build a plain script. Approach, reasons, cards; keyboard activation for one card.
  await page.waitForSelector('.build', { timeout: 5000 }).catch(() => {});
  check(await page.locator('.build').count() === 1, 'full workshop appears after the demo');
  check(await page.locator('[data-fid="deploy"]').isDisabled(), 'deploy is disabled before an approach and a build exist');
  check(await page.locator('[data-fid="level-medium"]:checked').count() === 1, 'medium is the default difficulty');
  check(await page.evaluate(() => { const l = document.querySelector('.levelbox'); const a = document.querySelector('.approach'); return !!(l && a && (l.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)); }), 'the difficulty comes before the approach');
  check(await page.locator('[data-fid="kit-note"]').textContent().then((x) => x.includes('Choose an approach')), 'medium shows no cards before an approach is chosen');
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
  check(await page.locator('table.score:has(caption) tbody tr').count() === 6, 'score breakdown has five parts and the medium bonus');
  check((await page.textContent('main')).includes('Level bonus (Medium)'), 'the tutorial, built at the default medium level, earns the medium bonus');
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
  await page.click('[data-fid="level-easy"]');
  await page.waitForSelector('[data-fid="level-easy"]:checked');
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

  // Choice levels and collapsible categories (mission 5).
  await page.click('[data-fid="open-m05"]');
  await page.waitForSelector('[data-fid="level-easy"]');
  const easyCards = await page.locator('.drawer .citem').count();
  check(await page.locator('details.fam').count() >= 4, 'categories are collapsible');
  await page.locator('details.fam[data-fam="tools"] > summary').click();
  check(await page.locator('details.fam[data-fam="tools"]').getAttribute('open') === null, 'a category can be collapsed');
  await page.locator('details.fam[data-fam="tools"] > summary').click();
  await page.click('[data-fid="level-medium"]');
  await page.waitForSelector('[data-fid="kit-note"]'); // medium lists no category until an approach is chosen
  check(await page.locator('.drawer .citem').count() === 0, 'medium lists no cards before an approach');
  await page.check('[data-fid="approach-agent"]');
  await page.waitForSelector('.drawer .citem');
  const kitCards = await page.locator('.drawer .citem').count();
  check(await page.locator('[data-fid="card-repo_branch_rw"]').count() === 0, 'without "a mistake does real damage" the branch-only access is hidden');
  await page.check('[data-fid="chip-high_damage"]');
  await page.waitForSelector('[data-fid="card-repo_branch_rw"]');
  check(true, 'ticking a reason shows the cards that answer it');
  await page.check('[data-fid="show-all"]');
  for (const f of await page.locator('details.fam > summary').all()) { const d = f.locator('xpath=..'); if ((await d.getAttribute('open')) === null) await f.click(); }
  const mediumCards = await page.locator('.drawer .citem').count();
  check(mediumCards > easyCards + 10 && mediumCards > kitCards, `show all offers every card in every category (${easyCards}, kit ${kitCards} -> ${mediumCards})`);
  await page.uncheck('[data-fid="show-all"]');
  await axe('workshop (medium)');
  await page.click('[data-fid="level-hard"]');
  await page.waitForSelector('[data-fid="search-tools"]');
  check(await page.locator('.drawer .citem').count() === 0, 'hard lists nothing until a keyword is typed');
  await page.fill('[data-fid="search-tools"]', 'repository');
  await page.waitForSelector('.drawer .citem');
  const hardCards = await page.locator('.drawer .citem').count();
  check(hardCards >= 1 && hardCards < 10, `a keyword lists the matching options (${hardCards})`);
  await axe('workshop (hard)');
  // A passing build at the hard level earns a bonus that the debrief shows.
  await page.click('[data-fid="level-medium"]');
  await page.waitForSelector('[data-fid="level-medium"]:checked');
  for (const c of ['open_ended', 'high_damage', 'judgement']) await page.check(`[data-fid="chip-${c}"]`);
  for (const f of await page.locator('details.fam > summary').all()) { const d = f.locator('xpath=..'); if ((await d.getAttribute('open')) === null) await f.click(); }
  for (const id of ['agent_loop', 'model_workhorse', 'system_prompt', 'repo_branch_rw', 'verifier', 'approval_gate', 'budget_limit']) { const b = page.locator(`[data-fid="card-${id}"]`); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); }
  await page.check('[data-fid="approach-agent"]');
  await page.click('[data-fid="deploy"]');
  await page.waitForSelector('.theatre');
  await page.click('button:has-text("Skip to end")');
  await page.waitForSelector('.endbar:not([hidden])');
  await page.click('[data-fid="debrief"]');
  await page.waitForSelector('.result');
  check((await page.textContent('main')).includes('Level bonus (Medium)'), 'a passing medium-level build shows its level bonus in the debrief');
  await page.evaluate(() => { location.hash = '#/workshop/m05'; });
  await page.waitForSelector('[data-fid="level-easy"]');
  await page.click('[data-fid="level-easy"]');
  await page.waitForSelector('[data-fid="level-easy"]:checked');
  await page.evaluate(() => { location.hash = '#/board'; });
  await page.waitForSelector('[data-fid="open-m11"]');

  // Mission 11: a team of parallel explorers, shown as a fan-out in the build X-ray.
  await page.waitForSelector('[data-fid="open-m11"]');
  await page.click('[data-fid="open-m11"]');
  check((await page.locator('.citem:has([data-fid="card-reviewer_independent"]) .discuss').textContent()).includes('sandboxed workers'), 'the independent reviewer card carries a discussion prompt');
  for (const id of ['agent_loop', 'model_workhorse', 'system_prompt', 'chat_reader', 'repo_branch_rw', 'verifier', 'budget_limit', 'explorers_3', 'reviewer_independent', 'sandboxed_worker', 'fanout_cap']) await page.click(`[data-fid="card-${id}"]`);
  await page.check('[data-fid="approach-agent"]');
  await page.click('[data-fid="deploy"]');
  await page.waitForSelector('.flow [data-node="explorers_3"]');
  check(await page.locator('.flow [data-node="reviewer_independent"]').count() === 1, 'the team build shows its explorers and its independent reviewer');
  await page.waitForFunction(() => /explorers/i.test(document.querySelector('.flowsteps')?.textContent ?? ''), null, { timeout: 8000 });
  check(true, 'the steps of a team case mention the fan-out');
  check(await page.locator('.flow [data-node="explorers_3"] .fdot').count() === 4, 'a helper agent draws its own small loop');
  check((await page.textContent('.flowcap')).includes('Goes in') && (await page.textContent('.flowcap')).includes('Why'), 'the caption says what goes in, what comes out and why');
  check((await page.textContent('.flowcap')).includes('By the numbers'), 'the caption has a numbers line');
  check(await page.locator('.flow [data-node="sandboxed_worker"]').count() === 1 && await page.locator('.flow [data-node="sandboxed_worker"] .fdot').count() === 0, 'sandboxed workers are a wrapper around the helpers, not a helper with a loop');
  await page.click('button:has-text("Skip to end")');
  await page.waitForSelector('.endbar:not([hidden])');
  await page.evaluate(() => { location.hash = '#/board'; });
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


  // ---- P6: team share and compare, red versus blue, session code, dark theme, mission editor
  if (await page.locator('.settings[open]').count()) await page.click('.settings summary');
  await page.evaluate(() => { location.hash = '#/team'; });
  await page.waitForSelector('[data-fid="team-empty"]');
  await axe('team (empty)');
  await page.click('[data-fid="team-share-m10"]');
  const shareCode = await page.textContent('[data-fid="team-code"]');
  check(shareCode.startsWith('AFB1.'), 'a deployed build can be shared as a code');
  for (let i = 0; i < 2; i++) { await page.fill('[data-fid="team-paste"]', shareCode); await page.click('[data-fid="team-add"]'); await page.waitForSelector('[data-fid="team-table"]'); }
  check((await page.locator('[data-fid="team-table"] thead th').count()) === 3, 'two builds appear side by side');
  await page.fill('[data-fid="team-paste"]', shareCode.slice(0, -1) + (shareCode.endsWith('0') ? '1' : '0'));
  await page.click('[data-fid="team-add"]');
  check((await page.textContent('[data-fid="team-msg"]')).includes('typing mistake'), 'a damaged share code is refused');
  await axe('team (compare)');
  await page.evaluate(() => { location.hash = '#/redteam'; });
  await page.waitForSelector('[data-fid="red-m10"]');
  await page.evaluate(() => { location.hash = '#/redteam/m10'; });
  await page.waitForSelector('[data-fid="red-points"]');
  await axe('red team');
  await page.locator('.acard input:not([disabled])').first().check();
  await page.click('[data-fid="red-launch"]');
  await page.waitForSelector('[data-fid="red-result"]');
  check((await page.textContent('[data-fid="red-result"]')).includes('damage'), 'red can launch attacks and see the damage');
  await page.click('[data-fid="red-swap"]');
  check((await page.textContent('[data-fid="red-roles"]')).includes('Red: player B'), 'roles swap');
  await page.click('[data-fid="red-adaptive"]');
  check((await page.textContent('[data-fid="red-result"]')).includes('Adaptive attacker, round 1'), 'the adaptive attacker plays a round');
  check((await page.textContent('[data-fid="red-totals"]')).includes('Player A'), 'the match keeps a total for each player');

  await page.evaluate(() => { location.hash = '#/board'; });
  await page.waitForSelector('.poster');
  await page.click('.card > summary');
  await page.check('[data-fid="mut-budget_cut"]');
  const sessionCode = await page.textContent('[data-fid="session-out"]');
  check(/^AF1\.[a-z0-9_-]+\.[0-9a-f]\.[0-9a-f]{4}$/.test(sessionCode), `a session code is shown (${sessionCode})`);
  await page.uncheck('[data-fid="mut-budget_cut"]');
  await page.fill('[data-fid="session-code"]', 'AF1.oops.1.0000');
  await page.click('[data-fid="session-apply"]');
  check((await page.textContent('[data-fid="session-msg"]')).includes('typing mistake'), 'a wrong session code is refused');
  await page.fill('[data-fid="session-code"]', sessionCode);
  await page.click('[data-fid="session-apply"]');
  check(await page.locator('[data-fid="mut-budget_cut"]').isChecked(), 'a session code restores the mutators');
  await page.evaluate(() => { location.hash = '#/workshop/m01'; });
  await page.waitForSelector('.build');
  check((await page.textContent('main')).includes('Credits to build'), 'a mutated mission still opens');
  await page.evaluate(() => { location.hash = '#/board'; });
  await page.waitForSelector('.poster');
  await page.uncheck('[data-fid="mut-budget_cut"]');

  await openSettings();
  await page.selectOption('[data-fid="theme"]', 'dark');
  await page.click('.settings summary');
  check((await page.getAttribute('html', 'data-theme')) === 'dark', 'the dark theme can be chosen');
  await axe('board (dark)');
  await page.evaluate(() => { location.hash = '#/workshop/m01'; });
  await page.waitForSelector('.build');
  await axe('workshop (dark)');
  await openSettings();
  await page.selectOption('[data-fid="theme"]', 'light');
  await page.click('.settings summary');
  check((await page.getAttribute('html', 'data-theme')) === 'light', 'the light theme can be chosen again');

  const base = JSON.parse(readFileSync('data/missions/m06.json', 'utf8'));
  delete base.after; delete base.unlocks; base.id = 'm55';
  const wrapper = JSON.stringify({ app: 'agent-foundry', kind: 'mission', text: { title: 'Instructor mission', brief: 'Made in the editor.', hint: 'Look at the data.' }, mission: base }, null, 1);
  await page.evaluate(() => { location.hash = '#/editor'; });
  await page.waitForSelector('[data-fid="mission-form"]');
  await axe('mission editor');
  await page.fill('[data-fid="f-title"]', 'Form title');
  await page.click('[data-fid="f-deck-add"]');
  await page.fill('[data-fid="f-budget"]', '77');
  await page.waitForTimeout(300);
  if (!(await page.locator('details.card[open] [data-fid="editor-text"]').count())) await page.click('.card > summary:has-text("Advanced")');
  const json = await page.inputValue('[data-fid="editor-text"]');
  check(json.includes('Form title') && json.includes('"budgetCredits": 77') && (json.match(/"event"/g) ?? []).length === 2, 'the mission form edits the mission file ' + json.slice(0, 0) + JSON.stringify([json.includes('Form title'), json.includes('"budgetCredits": 77'), (json.match(/"event"/g) ?? []).length]));
  await page.click('[data-fid="editor-check"]');
  check((await page.textContent('[data-fid="editor-report"]')).includes('problem'), 'the template is not accepted until it has reference builds');
  await page.fill('[data-fid="editor-text"]', wrapper);
  await page.click('[data-fid="editor-check"]');
  check((await page.textContent('[data-fid="editor-report"]')).includes('All checks passed'), 'a complete mission passes the check');
  await Promise.all([page.waitForNavigation(), page.click('[data-fid="editor-add"]')]);
  await page.evaluate(() => { location.hash = '#/board'; });
  await page.waitForSelector('.poster');
  check((await page.textContent('main')).includes('Instructor mission'), 'a mission added in the editor appears on the board');
  await page.evaluate(() => { location.hash = '#/workshop/m55'; });
  await page.waitForSelector('.build, [data-fid="rebuild"], h2');
  check((await page.textContent('main')).includes('Made in the editor'), 'the custom mission opens in the workshop');


  // ---- Tier 2: learning test and class sheet
  await page.evaluate(() => { location.hash = '#/learn'; });
  await page.waitForSelector('[data-fid="learn-submit"]');
  await page.click('[data-fid="learn-submit"]');
  check((await page.textContent('[data-fid="learn-msg"]')).includes('Choose an answer'), 'the learning test asks for every answer');
  await axe('learning test');
  for (let i = 1; i <= 5; i++) await page.check(`[data-fid="learn-q${i}-0"]`);
  await page.click('[data-fid="learn-submit"]');
  await page.waitForSelector('[data-fid="learn-feedback"]');
  check((await page.textContent('[data-fid="learn-summary"]')).includes('Before: '), 'the first test is saved as the before score');
  for (const [i, o] of [[1, 1], [2, 2], [3, 0], [4, 2], [5, 1]]) await page.check(`[data-fid="learn-q${i}-${o}"]`);
  await page.click('[data-fid="learn-submit"]');
  await page.waitForSelector('[data-fid="learn-feedback"] strong');
  check((await page.textContent('[data-fid="learn-summary"]')).includes('After: 5 of 5'), 'the second test is saved as the after score, with explanations');
  if (!(await page.locator('#instructor').isChecked())) await page.check('#instructor');
  await page.evaluate(() => { location.hash = '#/results'; });
  await page.waitForSelector('[data-fid="class-sheet"]');
  const sheet = JSON.stringify({ app: 'agent-foundry', kind: 'results', v: 1, name: 'Player One', missions: [{ id: 'm00', stars: 3, best: 90 }], firstGuesses: 4, firstCorrect: 3, before: 2, after: 5 });
  await page.setInputFiles('[data-fid="class-file"]', { name: 'p1.json', mimeType: 'application/json', buffer: Buffer.from(sheet) });
  await page.waitForSelector('[data-fid="class-rm-0"]');
  check((await page.textContent('[data-fid="class-sheet"] tbody')).includes('Player One') && (await page.textContent('[data-fid="class-sheet"] tfoot')).includes('3'), 'the instructor can add a player file and see the class');
  await axe('class sheet');
  await page.setInputFiles('[data-fid="class-file"]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"x"}') });
  await page.waitForSelector('[data-fid="class-msg"]:not(:empty)');
  check((await page.textContent('[data-fid="class-msg"]')).includes('not an Agent Foundry'), 'a wrong file is refused');

  // Reload keeps progress (stars) and nothing leaves the origin.
  await page.goto(BASE);
  check((await page.locator('.poster').first().textContent()).includes('★'), 'stars survive a reload');
  const nf = await page.request.get(BASE + 'does/not/exist');
  check(nf.status() === 404 && (await nf.text()).includes('./#/board'), '404 page is served and redirects to the game');
  check(external.length === 0, `no requests leave the origin (${external.join(', ') || 'none'})`);
  check(problems.length === 0, `no console errors or CSP violations (${problems.join(' | ') || 'none'})`);

  // Pushing the limits: a hand-edited save and kept round, odd links and an error in a button's handler never leave a
  // broken or blank screen (tests/unit/limits.test.js holds the rules; this checks them in the browser).
  const ctx2 = await browser.newContext(); const p2 = await ctx2.newPage(); const errs2 = [];
  p2.on('pageerror', (e) => errs2.push(String(e)));
  const R0 = { missionId: 'm03', seed: 'abc', approach: 'constructor', reasons: ['x', 'x'], cards: ['nope', 'workflow_engine', 'workflow_engine'], runs: [], deploys: -100, tutorial: null, demo: null, lastRun: { kind: 'main', trace: null }, sandboxes: [null], sandboxMicro: 'lots', sandboxHalfDays: 0, sandboxError: null, timer: { minutes: 'x' } };
  const tampered = { saveVersion: 1, settings: { volume: 'loud', locale: 'xx', theme: 42, choiceLevel: 'insane', cats: null }, progress: { m00: { stars: 99, best: -5 }, m01: { stars: 3 }, m02: { stars: 3 }, m05: null, m07: 'x' }, custom: [null, 's'], team: 'nope', learning: [1], classSheet: [null, { name: 5, missions: 'x' }], guesses: 'x' };
  await p2.goto(BASE);
  await p2.evaluate(([a, s]) => { localStorage.setItem('agentfoundry:v1:save', a); localStorage.setItem('agentfoundry:v1:session', s); }, [JSON.stringify(tampered), JSON.stringify({ seed: 'abc', mutators: ['nope'], rounds: { m03: R0 }, match: null })]);
  let fell = [];
  for (const r of ['#/board', '#/team', '#/results', '#/workshop/m03', '#/run/m03', '#/debrief/m03', '#/redteam/m03', '#/workshop/constructor', '#/redteam/__proto__']) {
    await p2.goto('about:blank'); await p2.goto(BASE + r); await p2.waitForSelector('main h2', { timeout: 5000 }).catch(() => {});
    if (await p2.locator('[data-fid="recover"]').count() || !(await p2.textContent('main')).trim()) fell.push(r);
  }
  check(fell.length === 0 && errs2.length === 0, `a hand-edited save and kept round are put back in range: every screen draws (${fell.join(', ') || 'all'} ${errs2.join(' | ')})`);
  await p2.goto(`${BASE}#/board`); await p2.waitForSelector('main h2');
  await p2.evaluate(() => { const b = document.createElement('button'); b.id = 'boom'; b.addEventListener('click', () => { throw new Error('boom'); }); document.getElementById('main').append(b); });
  await p2.click('#boom'); await p2.waitForSelector('[data-fid="recover"]', { timeout: 3000 }).catch(() => {});
  check(await p2.locator('[data-fid="recover"]').count() === 1, 'an error in a button handler shows the way back, not a half-updated screen');
  // No raw {placeholder} on a screen (the live check's "changes" row read "Changes from the live build: {n} / {limit}").
  const raw = [];
  for (const r of ['#/workshop/m00', '#/redteam']) { await p2.goto('about:blank'); await p2.goto(BASE + r); await p2.waitForSelector('main h2'); if (/\{[a-z]+\}/.test(await p2.textContent('main'))) raw.push(r); }
  check(raw.length === 0, `no raw {placeholder} on the workshop or red team (${raw.join(', ') || 'none'})`);

  // The break walk, run on every deploy (tests/unit/breakwalk.test.js holds the rules). Stray text is a value that leaked to
  // the screen: null, undefined, NaN, [object Object] or a raw {placeholder}.
  const strayOn = () => p2.evaluate(() => { const w = document.createTreeWalker(document.getElementById('main'), NodeFilter.SHOW_TEXT); const out = []; let n; while ((n = w.nextNode())) { if (/(^|[^A-Za-z])(null|undefined|NaN)([^A-Za-z]|$)|\[object Object\]|\{[a-z]+\}/.test(n.nodeValue) && !n.parentElement.closest('textarea,input,code,.codebox')) out.push(n.nodeValue.trim().slice(0, 60)); } return out; });
  const openAll = () => p2.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  const fresh = async (hash, extra = {}) => {
    await p2.goto(BASE); await p2.evaluate(([a]) => { localStorage.clear(); localStorage.setItem('agentfoundry:v1:save', a); }, [JSON.stringify({ saveVersion: 1, settings: { locale: 'en', choiceLevel: 'medium', instructor: true, ...extra }, progress: Object.fromEntries(Array.from({ length: 19 }, (_, i) => [`m${String(i).padStart(2, '0')}`, { stars: 3, best: 90 }])), custom: [], team: [], learning: {}, classSheet: [] })]);
    await p2.goto('about:blank'); await p2.goto(BASE + hash); await p2.waitForSelector('main h2', { timeout: 5000 }).catch(() => {}); await openAll();
  };
  const errs3 = []; p2.on('pageerror', (e) => errs3.push(String(e)));
  // Each tampered kept round on the screens that read it.
  const R1 = { missionId: 'm03', seed: 'abc', approach: 'workflow', reasons: ['fixed_steps'], cards: [], runs: [], deploys: 0, tutorial: null, demo: null, lastRun: null, sandboxes: [], sandboxMicro: 0, sandboxHalfDays: 0, sandboxError: null };
  const tamper = { negDeploys: { deploys: -100 }, badSandboxes: { sandboxes: [null, 5, {}] }, badLastRun: { lastRun: { kind: 'main', trace: null } }, badTimer: { timer: { minutes: 'x', endsAt: 'y' } }, badMicro: { sandboxMicro: 'lots' }, badApproach: { approach: 'constructor', reasons: ['x', 'x'] }, unknownCards: { cards: ['nope', 'workflow_engine', 'workflow_engine'] } };
  const broke = [];
  for (const [name, patch] of Object.entries(tamper)) {
    await fresh('#/board');
    await p2.evaluate((s) => localStorage.setItem('agentfoundry:v1:session', s), JSON.stringify({ seed: 'abc', mutators: ['nope', 'budget_cut', 'budget_cut'], rounds: { m03: { ...R1, ...patch } }, match: { log: [null, 5] } }));
    for (const r of ['#/workshop/m03', '#/run/m03', '#/redteam/m03']) {
      await p2.goto('about:blank'); await p2.goto(BASE + r); await p2.waitForSelector('main h2', { timeout: 5000 }).catch(() => {});
      if (await p2.locator('[data-fid="recover"]').count() || (await strayOn()).length) broke.push(`${name} ${r}`);
    }
  }
  check(broke.length === 0, `every tampered kept round draws cleanly (${broke.join(', ') || 'all'})`);
  // Hostile text in every box answers with a message, never a crash or stray text.
  await fresh('#/board');
  const said = [];
  for (const v of ['', 'garbage', `AF1.${'a'.repeat(3000)}.0.abcd`, 'AF1.seed.f.0000']) { await p2.fill('[data-fid="session-code"]', v); await p2.click('[data-fid="session-apply"]'); said.push(await p2.textContent('[data-fid="session-msg"]')); }
  await fresh('#/team');
  for (const v of ['', 'x'.repeat(20000), 'AFB1.abc.def']) { await p2.fill('[data-fid="team-paste"]', v); await p2.click('[data-fid="team-add"]'); said.push(await p2.textContent('[data-fid="team-msg"]')); }
  check(said.every((x) => x && x.trim()), 'session and team codes: hostile text gets a message');
  await fresh('#/editor');
  const reports = [];
  for (const v of ['', 'x'.repeat(70000), '['.repeat(5000), '{"app":"agent-foundry","kind":"mission","mission":{"id":"m55","cards":5},"text":{"title":"T","brief":"B","hint":"H"}}']) { await p2.fill('[data-fid="editor-text"]', v); await p2.click('[data-fid="editor-check"]'); reports.push(await p2.textContent('[data-fid="editor-report"]')); }
  check(reports.every((x) => /problem/.test(x) && !/null|undefined/.test(x)), `the editor lists problems for hostile files, with no stray "null" (${reports.map((x) => x.slice(-30)).join(' | ')})`);
  await fresh('#/workshop/m03', { choiceLevel: 'hard' });
  for (const box of await p2.$$('[data-fid^="search-"]')) for (const v of ['(((', '.*', '\\', 'x'.repeat(3000)]) await box.fill(v);
  check(!(await strayOn()).length, 'hard-mode search takes regex characters and long text');
  // A short fixed monkey: random clicks and typing on the busiest screens.
  let seedN = 7; const rnd = (n) => { seedN = (seedN * 1103515245 + 12345) % 2147483648; return seedN % n; };
  const monkeyBad = [];
  for (const r of ['#/workshop/m03', '#/workshop/m18', '#/team', '#/results', '#/replay/m03']) {
    await fresh(r);
    for (let k = 0; k < 25; k++) {
      const els = await p2.$$('#main button:not([disabled]), #main input:not([type="file"]), #main select, #main textarea');
      if (!els.length) break;
      const el = els[rnd(els.length)];
      const tag = await el.evaluate((e) => `${e.tagName}:${e.type || ''}`);
      try {
        if (/INPUT:(text|search|number)|TEXTAREA/.test(tag)) await el.fill(['', '-1', '1e309', 'x'.repeat(5000), '<b>x</b>'][rnd(5)], { timeout: 500 });
        else if (tag.startsWith('SELECT')) { const o = await el.$$eval('option', (os) => os.map((x) => x.value)); if (o.length) await el.selectOption(o[rnd(o.length)], { timeout: 500 }); }
        else await el.click({ timeout: 500 });
      } catch { /* the element went away with a redraw */ }
      if (!p2.url().startsWith(BASE)) await p2.goto(BASE + r);
    }
    if (await p2.locator('[data-fid="recover"]').count() || (await strayOn()).length) monkeyBad.push(`${r}: ${(await strayOn()).join(' / ')}`);
  }
  check(monkeyBad.length === 0, `random clicks and typing leave no broken screen or stray text (${monkeyBad.join(', ') || 'none'})`);
  check(errs3.length === 0, `no page errors during the break walk (${errs3.join(' | ') || 'none'})`);
  await ctx2.close();
  await browser.close();
} catch (e) {
  console.error(e); failed = true;
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
