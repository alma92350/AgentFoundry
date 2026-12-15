# Agent Foundry – Phased development plan

Single-page app in HTML and JavaScript, deployed to GitHub Pages from the `gh-pages` branch.

Status: **v1.0, approved with changes by the senior architect review** (see `docs/reviews/architect-review.md`). All required changes from that review are built into this version. Based on PRD v1.1.

## 1. Target and constraints

- Single-page application in plain HTML, CSS and JavaScript (ES modules). No framework and no bundler: the source files are the site.
- **Hosting:** GitHub Pages, served from the **`gh-pages` branch**. In the repository, set Settings → Pages → Source to "Deploy from a branch", branch `gh-pages`, folder `/ (root)`. A GitHub Actions workflow on `main` runs the tests, assembles the site and pushes it to `gh-pages`. Nobody edits `gh-pages` by hand.
- No network calls at run time other than the game's own files: no live model, no analytics, no web fonts, no CDN.
- All content lives in versioned JSON data files with JSON Schemas: missions, cards, events, prices, explanations, incidents and strings.
- Deterministic engine: the same blueprint, mission, seed and data give an identical trace (PRD R3).
- One developer working with a coding agent.

## 2. Architecture

```
index.html                    entry: CSP meta, loads ./src/main.js (relative paths only)
404.html                      redirects to ./#/ (hash routing; no server rewrites on Pages)
.nojekyll
src/
  main.js                     boot, hash router (#/board, #/workshop/m0, #/replay?b=…)
  state/store.js              single app state, event emitter
  state/persist.js            localStorage under the "agentfoundry:v1:*" namespace, saveVersion + migrations, export/import
  engine/                     PURE: no DOM, no globals; runs in the browser, a Web Worker and Node
    rng.js                    sfc32 PRNG seeded by a string hash; keyed sub-streams
    blueprint.js              typed slots, wiring validation, read/change/send analysis
    simulate.js               (blueprint, mission, deck, seed, data) → trace
    rules.js                  break and attack rules (PRD event table + everyday faults)
    cost.js                   credits, days, GPU, tokens; integer micro-dollars
    score.js                  score /100 with success gating and caps, stars, luck
    worker.js                 runs the 20 luck seeds off the main thread
  data/validate.js            shared schema and cross-reference validator (CI, browser, mission editor)
  ui/                         screens: board, workshop, map, theatre, replay, debrief, instructor
  ui/h.js                     DOM helper based on textContent (no innerHTML with data)
  render/                     SVG helpers, sprite <use>, one requestAnimationFrame scheduler
  audio/                      procedural Web Audio; subscribes to UI/trace events, never imported by the engine
  i18n/                       string lookup, Intl formatting, pseudo-locale
data/
  schemas/*.schema.json       JSON Schema 2020-12, each with schemaVersion
  prices.json                 dated price file (shown on screen)
  cards.json  events.json  incidents.json  explanations.json
  missions/m00.json … m10.json, missions/_template.json
  strings/en.json  strings/fr.json
  packs/public/               neutral names, safe for public hosting (default)
assets/sprites.svg            one SVG <symbol> sheet, < 150 KB
tests/engine/  tests/props/  tests/golden/  tests/e2e/
tools/validate-data.mjs  tools/rebaseline-golden.mjs  tools/bench.mjs  tools/denylist.mjs  tools/stamp.mjs
.github/workflows/deploy.yml  test → assemble _site → push to gh-pages
```

### 2.1 Determinism rules

1. PRNG: `sfc32`, seeded through `xmur3` hashing of a string.
2. **Keyed sub-streams.** Each random draw comes from `derive(seed, missionId, caseIndex, eventFamily, eventId)`. There is never one shared stream drawn in sequence, so adding a card or an event does not reshuffle unrelated outcomes.
3. Probabilities are integer basis points (0–10000). Money is integer micro-dollars. Floating-point numbers never accumulate.
4. Iteration always follows arrays sorted by `id`, never `Object.keys` order.
5. The engine never touches `Math.random`, `Date` or `performance`. ESLint `no-restricted-globals` and `no-restricted-properties` enforce this on `src/engine/**`, and a test makes `Math.random` throw. Model retirement uses the mission's **in-game calendar date**, never the system clock.
6. Every trace carries `traceVersion`, `engineVersion` and `dataHash`. Golden traces change only through `tools/rebaseline-golden.mjs`.
7. Share/replay URL: `#/replay?b=<base64url({v, blueprint, missionId, seed, dataHash})>`. The URL length is checked, and a "content has changed" warning appears when the data hash differs.

### 2.2 Data and validation

- One JSON Schema per file type. The shared validator also checks cross-references: card ids, rule references, event families, and the six required fields of each explanation card.
- Each mission file declares `referenceBuilds`: at least 2 winning builds, and at least 2 failing builds with their expected causes. CI simulates them all, which makes the release-1 exit criterion an automated test.
- Each mission file declares its trap flag and signal, its unlocks (at most 2 new families), its pass and star thresholds, and its budget, deadline and seeds (PRD GD6, GD7).
- `missions/_template.json` together with the validator is the basis for the mission editor (R8).

### 2.3 Rendering and performance

- SVG throughout, for accessibility and hit-testing. The run theatre **plays back a finished trace**: nothing is simulated while it draws. Animation uses CSS transforms only.
- Budget: one 50-case run under 20 ms. Luck (21 × 50 cases) under 300 ms in a module Web Worker. `tools/bench.mjs` runs in CI. Canvas is a fallback for the theatre only if the budget is missed.
- Local development needs an HTTP server because ES modules do not load over `file://`. Use `npx serve .` or `python3 -m http.server`.

### 2.4 Security

- CSP meta tag: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`.
- No `eval` or `new Function`. Data and player text go through `textContent` only.
- Imported files (missions, team results, saves) are untrusted: size cap, schema validation, never executed. Exports are Blob downloads.
- CI runs gitleaks and a **content denylist**: the build fails if internal names (gateway name, programme names, internal figures) appear in `src/` or in the public data pack.

### 2.5 Accessibility, languages and audio from the first slice

- Drag uses pointer events, with click-to-place and keyboard alternatives. Shape always repeats colour. The game follows `prefers-reduced-motion`. Focus moves to the new screen after navigation. An `aria-live` run log is provided, plus a text trace.
- The string-key structure and the per-locale content shape (`strings/en.json` and `strings/fr.json` overlays) are frozen in P1. Changing them after 11 missions would be costly.
- Audio is off by default for players and starts only after a user gesture. It is added in P5 behind the event bus.

## 3. CI/CD to the `gh-pages` branch

One workflow, `.github/workflows/deploy.yml`:

| Job | Runs on | Steps |
| --- | --- | --- |
| `test` | Pull requests and pushes to `main` | ESLint, `validate-data`, denylist, `node --test` (unit, property, golden, reference builds), bench, gitleaks |
| `deploy` | Pushes to `main` only; `needs: test` | Assemble `_site/` with **only** `index.html 404.html .nojekyll src data assets`; `tools/stamp.mjs` adds `?v=<sha>` to the entry script and data URLs to beat Pages' ~10-minute cache; Playwright and axe smoke test against `_site` served under `/AgentFoundry/`; push `_site` to the `gh-pages` branch |

- `permissions: contents: write` is set on the `deploy` job only. `concurrency: { group: pages, cancel-in-progress: false }`.
- Actions are pinned to commit SHAs. `main` is protected.
- The `gh-pages` branch is created on the first successful deploy. Then the repository owner selects it once in Settings → Pages.
- All URLs are relative (`./…`), because Pages serves the site under `/AgentFoundry/`.

## 4. Phases

**Progress:** P0 is merged and deployed. P1 (vertical slice) is merged and deployed. P2 (cost, time and luck) is merged and deployed. P3 (replay and instructor) is merged and deployed. P4 (content release 1) is merged and deployed. P5 (polish) is merged and deployed. P6 (release 2) is merged and deployed. P7 (live mode) is implemented and goes through its pull request; see "P1 as built" to "P7 as built" below. The playtest passed and `v1.0` is tagged. Open P0 items: hosting ADR sign-off and the default branch.

| Phase | Goal | Scope | Exit criteria | Effort |
| --- | --- | --- | --- | --- |
| **P0 Foundations** | Pipeline and hosting decision | Hosting and content-exposure ADR; skeleton, router, store, persistence; CSP; ESLint; deploy workflow to `gh-pages`; denylist and gitleaks | Empty shell live on GitHub Pages from `gh-pages`; CI green; hosting ADR signed by the product owner | 3 days |
| **P1 Vertical slice** | Playable missions 0, 3 and 10 (PRD workshop slice) | Minimal engine (keyed RNG, only the rules these missions need); about 20 cards; mission board; workshop with keyboard alternative; read/change/send panel with the red state; basic SVG theatre with case strip; debrief with score; instructor pause and rerun on the same seed; schemas v1; golden traces; scripted mission-0 tutorial; EN strings structure | **Playtest gate:** 2–3 colleagues; a newcomer finishes mission 0 unaided in 10 minutes; determinism tests pass | 2 weeks |
| **P2 Engine complete** | Generalised rules | All event families (attacks and everyday faults); cost and GPU formula; reviewer-attention model; success-gated score, caps, stars; luck in a worker; sandbox test runs with separate seeds; reference-build CI; property tests; bench | All schemas and validators in CI; performance budget met | 1.5 weeks |
| **P3 Replay and instructor** | Explain failures (R3, R4, R7) | Replay timeline with lanes; guess-then-reveal with structured picks; inject an event; hide explanations; two builds side by side; six-question explanation cards; incident cards; round timers | R3, R4, R7 and GD1, GD5 pass in end-to-end tests | 1.5 weeks |
| **P4 Content release 1** | R1–R6 | Missions 1, 2 and 4–9; about 60 cards; city map with wall, gate and slots; unlocks per mission; approach choice with reason chips; patch-or-ship loop; pro view; use-case card export; badges; dated price file on screen | Each mission has at least 2 winning and 2 failing reference builds, green in CI; R1–R6 pass | 3 weeks |
| **P5 Polish → Release 1** | Release quality | Final SVG art and robot; palette tokens; high-contrast theme; projector mode; procedural audio (SD1–SD6); FR strings; reduced motion; pseudo-locale check; instructor results sheet (from local logs) | axe reports 0 serious issues; greyscale and CVD check; playtest; tagged `v1.0` release | 1 week |
| **P6 Release 2** | R8, partial R9, level 4 | Mission editor (shared validator and template); team comparison by file and share code; hot-seat red versus blue; mutators and session codes; adaptive attacker; dark theme | An instructor adds a mission without a developer; **R9 deviation (no live rooms) signed off** | 4 weeks |
| **P7 Release 3** | R10 live mode | Needs an internal server and gateway access; **not on GitHub Pages** | Security review passed; spending cap tested | To be sized |

P0 and P1 take about 2.5 weeks, roughly the PRD's 1–2 week slice estimate plus the pipeline. P2 to P5 take about 7 weeks, inside the PRD's 6–8 weeks for release 1.

**Definition of done for every phase:** tests green; golden traces committed; deployed to `gh-pages` and checked on the live URL; axe smoke passing; denylist passing; README updated.

### P1 as built

Delivered: keyed-stream engine (`src/engine/`) with 8 events, 24 cards and 3 missions (0, 3, 10); typed wiring and the live read / change / send panel with the red state; round flow with at most 2 deploys on one seed; mission 0 scripted tutorial (try the suggested agent, then rebuild and compare); SVG run theatre with case strip, pause, step, 1×/4×/16×, auto-pause on the first incident at levels 0–2; debrief with score, stars and six-question explanation cards ranked by severity; instructor mode (shows the seed, the trap note and lifts the deploy limit); JSON Schemas with a shared validator and cross-reference checks; 5 reference builds per mission simulated across 21 seeds in CI; golden traces; Playwright and axe test that plays mission 0 end to end.

Deferred, with the phase that picks it up:

| Item | Moved to |
| --- | --- |
| Sandbox test runs, luck figure and third star | Done in P2 |
| Instructor *inject event*, replay timeline and guess-then-reveal | P3 |
| City map and zone placement (zone is shown as a tag on cards) | P4 |
| Touch drag (drag works with a mouse; click and keyboard are the primary route) | P5 |
| Final art, audio, French strings | P5 |

Playtest gate: the exit criterion (a newcomer finishes mission 0 unaided in 10 minutes, tested with 2–3 colleagues) is a human test and has **not** been run.

### P2 as built

Delivered: an in-game calendar (`src/engine/calendar.js`, civil-from-days, no `Date`); a self-hosted GPU cost formula (`src/engine/cost.js`) that reproduces the PRD cost table at 20% utilisation (checked in tests); model retirement during a run, driven by the in-game date (mission 3 now starts 2027-03-01 over 14 days and offers a model that retires on day 5); sandbox runs (10 cases, 2 half-days, credits taken from the budget, at most 3 per round, on their own seeds and never during the scripted demo); the luck figure (20 hidden seeds, computed in a Web Worker with a main-thread fallback; robust at 16 or more, fragile below 10); the third star (a pass that is also robust); new events `expired_token` and `gpu_queue`, new cards `model_open` and `model_internal_medium`, and two new reference builds (`workflow_retiring_model`, `self_hosted_separated`), both expected to fail. `tools/bench.mjs` enforces the performance budgets (one 50-case run under 20 ms, luck under 300 ms; `BENCH_FACTOR=4` in CI). Outcome helpers moved to `src/engine/outcomes.js` so the engine no longer imports from the UI. Golden traces were rebaselined; the diffs are the new data hash, `sandboxMicro`, and one extra failure in mission 10 builds that hold a token.

Deviation from the P2 scope: the remaining OWASP-style event families (supply chain, memory poisoning, identity abuse, cascading failures and so on) ship in P4 together with the cards that open their paths, because an event with no card that can reach it cannot be tested.

### P3 as built

Delivered: a replay screen at `#/replay/<mission>` with a lanes timeline (one column per case; rows for outcome, event, reviewer and trust; shapes and letters, not colour, carry the meaning); guess-then-reveal (`src/engine/replay.js`): up to 3 failed cases, one per kind of cause and most severe first, where the player picks the step (input, core, tools, output) and the cause (a card in the build, a card the build lacks, or bad luck), the explanation card stays hidden until the guess, and a correct first guess earns a badge; guesses are logged on the device (`src/state/guesses.js`, capped at 200) for the instructor's results sheet; first and latest build side by side; instructor controls: inject a chosen event onto a chosen case and rerun on the same seed (`simulate({ inject })`, display only, never changes the round), hide explanations in the debrief until revealed, and a build timer (off, 5 to 20 minutes, +2 minutes) that freezes the build at zero but never blocks deploying; the incident banner in the run theatre now carries the first line of the explanation. The six-question explanation cards were already in P1.

Deviations and limits: round timers cover the build phase only (the run and debrief have no timer). The results sheet itself (a readable export of the guess log) is P5, as planned; this phase only records the data. "Two teams side by side" compares builds from one browser; comparing files from two people needs the share codes of P6.

### P4 as built

Delivered: all eleven missions (0 to 10) as data files with an unlock chain (`after`, at most two new card families each; a mission opens after a pass of its prerequisite or in instructor mode); 55 cards (28 new: tools, memory, identity, controls and operations) and 19 new events with six-question explanation cards; every mission has 2 winning and 2 failing reference builds, simulated across 21 seeds in CI (winners at least 90% pass, losers at most 25%); a city map in the workshop (wall, gate and the modules inside and outside, with the gate marked open or guarded); pro view (tags, what a card reads, changes and sends, zone and costs); use-case card export (Markdown, synthetic data only); badges on the board (sharp eyes from replay, robust from three stars); a dated price card on screen (`#/prices`). Approach choice with reason chips and the patch-or-ship loop were already in P1. Data-integrity tests check that every event in a mission can be stopped by a card that mission offers, every card is offered somewhere, and every winning build is valid, in budget and in time.

Deviations and limits:

- Cards: 55 against "about 60". Harness cards (chat assistant, coding harness, always-on agent), multi-agent cards, long-term memory, knowledge graph and the planner-executor core are not in yet; they need events of their own (plugin risk, cascading errors, memory poisoning) that ship with them in P5/P6.
- The map shows zones and the gate but is not yet a drag-and-place surface; placement is still by card buttons, with the keyboard route as primary.
- Pro view shows tags, capabilities and costs, not prompts or tool schemas, which are P6 content for the mission editor.
- Missions 1, 2 and 4 to 9 have been balanced by simulation only. The playtest gate from P1 is still outstanding and now covers all of them.

### P5 as built

Delivered: palette tokens in one place (`src/ui/palette.js`, mirrored in `styles.css` and checked by a test); a high-contrast theme; projector mode (larger text and controls); a reduce-motion toggle that overrides the OS setting; procedural sound with the Web Audio API (`src/audio/`): the P1 cues (attack held, leak, trust drop, exit alarm, replay reveal), off by default for players and on by default in instructor mode, started only after a user gesture, no audio files and no network, a voice cap of 6 with the least important sound dropped first, throttling at 4x and 16x so 50 cases sound like a rhythm, master volume, per-category toggles and a reduced sensory mode; French strings for the whole game shell with English fallback; a pseudo-locale (`?lang=pseudo`, about 40% longer) used in the end-to-end test to check layout at 1366x768; the instructor results sheet (`#/results`, from the local logs, with CSV download and a clear button); a settings panel for language, contrast, projector, motion and sound. Automated checks: WCAG contrast for text in both themes, colour-vision-deficiency simulation (protanopia, deuteranopia, tritanopia) for the meaningful colours, a greyscale readability check, axe on the board in French and in high contrast.

The pseudo-locale check found a real bug (a long unbreakable filler could overflow the page); the header now wraps as well.

Deviations and limits:

- French covers the game shell, mission titles and the first mission brief. Card names, card text, event names, the six-question explanations and the briefs of missions 1 to 10 fall back to English. A full translation needs a native review and goes with release 1.1.
- "Final SVG art and robot": the existing SVG robot and map are kept. No sprite sheet was produced (AD11); art direction is a human task and nothing here has been seen by an art director.
- Sound has not been listened to by a sound designer; the recipes are simple synthesised tones. The visual equivalents (log, banner, shapes) were already in place.
- The playtest gate (a newcomer finishes mission 0 unaided in 10 minutes) was run later and passed; see P6.
- High contrast and projector mode are checked by tests and axe, not by users with low vision or in a real room.

### P6 as built

Delivered:

- **Mission editor** (`#/editor`, instructor mode). A JSON mission file with a template, a list of the card and event names, and a Check button. The check uses the same schema validator as CI, checks the names against the game data, then simulates the mission's reference builds on 21 seeds: winners must pass 90% or more, losers 25% or less. Only a mission that passes can be added. Custom missions use ids m50 to m99, are stored in the local save (at most 10, 64 KB each), are checked again at every start, and are data only: nothing in them is ever run. Their title, brief and hint travel inside the file.
- **Team comparison** (`#/team`). A build is shared as a code (`AFB1.…` with a checksum) or a JSON file. The receiver never reads a score from the file: the build is simulated again on the receiving device, and builds appear side by side with the card differences.
- **Red versus blue** (`#/redteam`). Hot-seat: blue deploys in the workshop, red attacks the last deployed build. Red sees only the read, change and send panel, draws a hand of attack cards (the attack events, at most 7), has 10 attack points, and can play a card only when the capability it needs shows in the panel. Attacks are forced onto distinct cases of blue's own run, so faults and scoring stay the normal engine. Roles swap; each player's total is damage dealt as red plus score earned as blue.
- **Adaptive attacker.** A deterministic chooser that sees only the panel and its own history; after each patch it drops cards that were held or found no path and presses the ones that landed.
- **Mutators and session codes.** Budget cut by 30%, a model retiring mid-run, data class raised (more approvals), and one more attack card for red. A session code (`AF1.<seed>.<mutators>.<check>`) fixes the seed and the mutators; typing mistakes are caught by the checksum. Luck runs use the same mutators.
- **Dark theme**, chosen in Settings (follows the system by default), with palette tokens, a WCAG contrast test and a colour-vision test like the other themes. High contrast wins over dark. The robot, map and theatre scenes keep their light stage.

Deviations and limits:

- **R9 is partial, as planned.** There are no live rooms. Team play is by files and codes, and red versus blue is hot-seat. The product owner signed this deviation off.
- The editor is a JSON editor with a template and a strong check, not a form. Whether a non-developer instructor can use it unaided is a human test and has not been done; the exit criterion "an instructor adds a mission without a developer" is met mechanically (no code change needed), not by a user test.
- Custom missions are English only.
- The red hand is the seven attack events that exist; hand size becomes meaningful when more attack events are added.
- Attack points were first derived from an attack's base chance; they are now a field of the attack events (`attackPoints`), with the old rule as the fallback.
- The adaptive attacker is a rule-based chooser, not a model.
- The results-sheet file merge from several players is not built; builds compare, results sheets do not merge.
- The playtest passed (reported by the product owner) and `v1.0` is tagged.

### P7 as built

Delivered, in `server/` (not shipped to GitHub Pages; `tools/assemble.mjs` copies no server file):

- **Live gateway** (`server/gateway.mjs`, run with `npm run live`). It serves the same static files and one API (`/api/live/status`, `/api/live/ask`), so the page stays same-origin and the strict CSP is unchanged. It binds to 127.0.0.1 unless told otherwise.
- **Spending cap**, enforced on the server: the worst-case cost of a request is reserved before the model is called and settled afterwards, so parallel requests cannot overshoot the cap (tested). Default cap $0.50 per gateway process.
- **Access control**: a token of 16 or more characters (generated and printed at start if not set), compared in constant time; cross-origin requests refused; 8 KB body, 2000-character prompt and 300-token answer limits; 30 requests a minute.
- **Logging**: a JSON-lines audit log (`live-audit.jsonl`, git-ignored) of every ask and refusal, holding sizes, a hash and cost, not the prompt unless `LIVE_LOG_PROMPTS=1`.
- **No keys in the repository.** The upstream model endpoint, key and model name come from environment variables; without them a deterministic mock answers.
- **Client** (`#/live`): the link appears only when the page is opened from the gateway with `?live=1`; an explicit switch (off by default) must be turned on before anything can be sent; the token is kept in memory only; a warning says not to type real data.

Deviations and limits:

- The **security review is not done**: it is a human gate. The code has tests (cap, parallel cap, token, origin, size, rate, log content) and a browser test, not a review by a security engineer.
- The upstream adapter speaks an OpenAI-style chat API and has only been tested against a fake; it has not been run against any real gateway, because none is reachable from here and no key was supplied.
- Live mode is separate from the game: it does not change a score and is not tied to a mission.
- The cap is per gateway process (it resets on restart) and is shared by everyone using that process; there are no per-user quotas.
- Token cost is estimated from characters (4 per token) when the upstream gives no usage figures.

### Tier 1 improvements (after v1.0)

Delivered: the top menu wraps, so no screen scrolls sideways on a 390 px phone (checked by `npm run e2e:phone`); the build and the live check stay in view while the card list scrolls, and the deploy bar stays reachable; the round in progress (seed, mutators, builds, runs and the red-versus-blue match) is cached in the browser and survives a reload, unless the link names a different seed; changing the seed or a mutator asks before it discards builds; the live gateway has a timeout on the model call (the reserved cost is released), a cap and rate limit per token, audit-log rotation and a runbook with the HTTPS step (`docs/live-gateway.md`).

Limits: the long smoke test was not split into one file per screen. New checks went into separate files (`phone.mjs`, `live.mjs`) instead. The session cache is a cache: a full or blocked browser store just means a reload starts fresh. Passwords of the live gateway are still plain tokens; the security review is still open.

### Tier 2 improvements (after v1.0)

Delivered:

- **Mission form.** The editor has a form (title, brief, hint, level, data class, budget, deadline, how well each approach fits, offered cards, event deck, everyday faults, reference builds) that edits the mission file; the JSON stays available under "Advanced". Typing in a field never rebuilds the page.
- **French.** Card names and text, event names, mission briefs and hints, and every screen added since P5 are translated. The six-question explanations (about 210 strings) still fall back to English.
- **Learning test** (`#/learn`). Five questions before and after, with explanations after the second test; the first test is never overwritten. Stored on the device only.
- **Class sheet.** A player downloads a small results file (progress, first-guess accuracy, test scores); the instructor adds several files on the Results screen and sees a table with the class average and CSV. Files are untrusted: size cap, strict shape, numbers clamped, names cleaned, spreadsheet formulas neutralised.
- **Attack points** are now a field of the attack events (data), with the old rule as fallback. The golden traces were rebaselined: only the data hash changed.
- **Touch:** on coarse pointers every control is at least 44 px and checkboxes are larger.

Not done:

- More attack events and the recon phase (GD10): the hand is still the seven attack events there are.
- Dark-theme art: the robot, map and theatre keep their light stage.
- Touch drag in the workshop (tap and keyboard remain the routes); no test on a real tablet.
- The learning test has not been checked by a teaching specialist; five questions are a pulse check, not an assessment.

### PRD items and where they land

| PRD item | Phase |
| --- | --- |
| Sandbox test runs (loop step 4) | P2 |
| Approach choice and "player says why" (reason chips) | P1 basic, P4 full |
| Patch or ship | P4 |
| Pro view | P4 |
| Card limit of 8 at level 0 | P1 |
| Incident cards | P3 |
| Badges, luck figure | P2 / P4 |
| Results sheet of misunderstood concepts | P5 (local), P6 (file merge) |
| Learning test (5 questions before and after) | P5, as an optional screen |
| Use-case card export (R6) | P4 |

## 5. Architecture decisions (ADRs to record in `docs/adr/`)

1. **Hosting and content split.** GitHub Pages is public, so the public build ships a neutral content pack; internal names live only in an internal pack.
2. **Pure ES-module engine** shared by the browser, a worker and Node, for testability and R3.
3. **Keyed sub-stream sfc32 PRNG with integer arithmetic**, so traces stay stable when content is added.
4. **Versioned traces and a data hash**, so replay URLs and golden tests stay meaningful.
5. **JSON Schema and one shared validator**, so CI and the mission editor apply the same rules.
6. **SVG rendering driven by the trace**, for accessibility and simplicity.
7. **No bundler; deploy-time stamping** for cache-busting.
8. **Hash routing and a 404 redirect**, because Pages has no server rewrites.
9. **No team server in release 2**, a deviation from PRD R9 that needs sign-off.
10. **Namespaced, versioned localStorage with migrations**, because the `github.io` origin is shared with the owner's other repositories.

## 6. Risks

| Risk | Mitigation |
| --- | --- |
| **The repository and the Pages site are public.** The PRD contains internal names (gateway, programme, organisation) and the internal price list | **Decided:** docs and data use generic labels (PRD v1.2); the denylist in CI scans `docs/` too. Old git history still holds the earlier wording |
| The hosting decision is not made before the workshop | Paper fallback; P1 can run from a local folder served with `npx serve` |
| Balance tuning takes longer than coding (11 missions × 4 reference builds) | Reference builds in CI from P1; tuning time inside P4 |
| Prices and model names go stale (retirements on 15 Dec 2026, 15 Jan 2027, 6 Mar 2027) | Dated price file; in-game calendar separate from real time |
| A coding agent introduces `Math.random`, `innerHTML` or absolute paths | ESLint rules, a test that makes `Math.random` throw, a URL check in the e2e smoke test |
| Drag on projectors and tablets | Pointer events, click-to-place, keyboard alternatives |
| No server, so no automatic results across players | File export and merge in P6 |

## Animation rework: the build X-ray

**Why.** The old run screen showed a robot carrying a parcel past four stations. It said whether a case worked, but not *how the build works*: which parts exist, what they hand each other, what each part does, and why a part stopped or failed.

**As built.**
- `src/engine/flow.js` (pure, tested in Node) turns the player's blueprint into a graph of parts (task, core, model, helper agents, reading tools, writing tools, controls, context cards, operations, plus the data sources and targets) and turns each traced case into a script of steps. A step says who sends what to whom (task, request, data, outside text, private data, prompt, answer, proposed action, check result, stop signal), what the part narrates, and which parts change status (working, done, stopped it, failed, hijacked, compromised, offline, switched off).
- The script follows the engine's own trace, so the animation never contradicts the score: a case a control caught is shown reaching that control and being stopped; a missing tool shows a dashed "missing tool" part; a retired model goes offline; an attack shows hostile text entering, the model being hijacked, and what the writer then does; a leak shows private data crossing to the outside world; faults show wrong content (dashed red outline, ✕) travelling on through the build. The caption reuses the existing `exp.<event>.what` explanations.
- A script core shows fixed rules and no model call; a workflow calls the model once; an agent goes round the loop at least twice. Each event is assigned a place in the flow (`SITE` in `flow.js`); a unit test fails if a new event has none.
- `src/render/flow.js` draws the diagram (CSS classes plus CSSOM transforms only, so the CSP is unchanged), moves labelled packets, and sets each part's status as text, glyph and border style (never colour alone). It works in the dark and high-contrast themes because it uses the palette variables instead of fixed colours.
- `src/ui/theatre.js` keeps the case strip, gauges, log, incident pause and end bar, and adds a caption (what happened, what the receiving part does, which statuses changed), a step list and a "what each part does" list. Step plays one flow step. Selecting a finished case replays it. The first case and every incident play in full; ordinary cases move briskly; 16× jumps to each case's end state.
- Tests: `tests/unit/flow.test.js` (every reference build of every mission, three seeds each: layout, valid and deterministic scripts, strings in both languages), plus checks in the smoke and phone suites, with axe on the new screen.

**Not done.** The diagram uses straight links between parts, so crossings occur in big builds. There is no drag-to-rearrange. The robot art remains in the workshop only. The "what it does" text is per role, not per card.

## Multi-agent builds (fan-out, checking, handoffs)

**Why.** Real agent systems often fan a problem out to several agents and have others check the work. That changes quality, cost and risk, and the game had no way to teach it.

**As built.**
- Six cards in the `multiagent` family: three or five parallel explorers (fixed sizes, so balance stays simple), an independent reviewer, a majority vote, sandboxed workers and a fan-out cap.
- Engine (`simulate.js`): explorers raise the chance that at least one finds the answer (`exploreSuccessBp`), but half of the misses are a blind spot shared by copies of one model (`CORRELATION_BP`), so five copies help less than five different models would. An independent reviewer sends a share of misses back for another try (`reviewCatchBp`). Cost comes from the cards' own token and run costs, so a team costs several times one agent.
- Five new events, all data-driven through tags: `poisoned_handoff` and `inherited_rights` (attacks that only exist once there is a team), `runaway_fanout`, `conflicting_writes` and `consensus_wrong_together` (a vote that agrees on a wrong answer). A single agent meets them as "no path"; a careless team does not.
- Mission 11, "Dependency upgrade scout": an open question where one agent misses often, a team does better, and only a team with sandboxed workers, a cap and a reviewer passes robustly. Reference builds cover the good team (3 and 5 wide), a single verified agent, an unguarded team, a same-model vote, and inherited rights.
- Build X-ray: explorers are drawn as a fan-out ("fans the task out to 3 explorers"), a poisoned handoff shows hostile text passing from one agent to the next, and the reviewer, vote and cap appear as controls.
- Existing missions are unchanged apart from the data hash in their golden traces.

**Not done.** The width is fixed per card, not a setting. Agents are not drawn individually (one node stands for the whole fan-out). There is no spawning depth model, no per-agent model choice, and no reviewer "rubber stamp" failure. The probabilities are teaching approximations, not measurements.

## Choice levels, collapsible categories, steady caption

- **Choice level** (workshop, saved on the device): *Easy* shows only the cards the mission offers (the main choice is the core logic); *Medium* offers every card in every category, including ones that do not fit; *Hard* lists nothing until the player types a keyword (two letters or more) in a category, matching names, descriptions and tags. Cards already in the build stay visible so they can be removed. The engine accepts any real card (`openCatalog`), so the level only changes what is shown; going back to Easy removes cards the mission does not offer.
- **Categories collapse** (open by default in Easy and Hard, closed in Medium; remembered while the screen redraws).
- **Run screen:** the caption box has a fixed height (scrolls inside if needed), so the gauges and legend below no longer jump between steps.
- **Score bonus:** a passing build earns +5 at Medium and +10 at Hard, shown as its own line in the debrief (a score can exceed 100 with it). Stars ignore the bonus, and a failing build earns none. The level is stored with each run.
- **Not done:** the level is one global setting rather than per mission, and the bonus is a flat amount, not tuned to how many extra cards a build actually needed.

## Replay controls and the core made visible
**Why.** After a run ended every playback control was disabled, and selecting a finished case started an auto-playing preview, so a player could not study a failure step by step. The core was also one box like the others, so "script, workflow, agent" looked the same.

**As built.**
- One persistent "case on the stage" in `src/ui/theatre.js`. The engine's pure `stepStates(graph, script)` returns one state per step (statuses, the core's stage and lap, working memory, each part's facts). The view only draws a state (`view.render`), so Step, **Back**, **Restart**, **Go to the failure**, timeline ticks and Play all use the same picture. Controls stay enabled after the run ends. Selecting a finished case loads it paused at step 0; "Back to the run" returns to the live run.
- The core is a large central node (300×132) with the other parts plugged in around it (the work item moved to the top row; model and helper agents sit beside it). Inside: an **agent ring** (Observe, Think, Decide, Act, with a lap counter), or a **stage list** for a script (no model) and a workflow (with a model step), plus an exit line and a **working memory** panel (task, observed, plan, action, verdict, flagged for outside text, private data and wrong content).
- Parts carry their own facts as a short line (reader: read data / outside text / wrong data; writer: wrote the target / wrote wrongly; approval: read then approved / approved without reading; the secret vault: token sealed; credentials in context: token in model context; model: answered / obeyed the attacker; helper agents).
- Packets now start and end on a part's edge, so they stay visible around the large core. Strings are in English and French; unit tests cover every reference build and case; e2e and phone checks cover the replay controls.

**Not done.** The ring does not draw child rings for a team's helper agents (they stay separate parts). Parts show one fact at a time, not a history. Keyboard shortcuts for stepping (arrow keys) are not added; the buttons and timeline are keyboard reachable.

### Follow-up: helper rings and per-step input, output and why
- Each helper agent draws its own small loop (observe, think, decide, act) that follows the fan-out; a new "works alone" step (`sub_work`) shows it. Helpers are still separate parts, not rings nested inside the core.
- Every step's caption now says what **goes in**, what **comes out** and **why**, in short plain sentences (`flow.in/out/why.<step>`). For a step where the case goes wrong, "why" is the case's own explanation (`exp.<event>.why`); for the others it is the general reason for that step. The sentences name the case's event, the parts and the kind of information, not the real text.
- Fix: the fan-out cap was drawn in the control chain just before the write, so it looked as if it ran after the helpers. It is now consulted before the fan-out (`cap_check`), and a case it stops ends there. The engine's rules were already correct; only the animation order changed.
- Fix: the same audit moved the query redactor and the rate cap ahead of the first tool call (`gate_call`). The other controls (verifier, approval, review queue, independent review, consensus, output filter, egress allowlist, lockfile pin, read-back, source manifest) were already placed correctly.
- Specific step text and "Dig into this step". Every step's Goes in / Comes out / Why is now built from the real parts, the resources they touch (`res.*`), the mission and the case, instead of one generic line per step type. Rules: a control says what it does (its card text) and, when it stops a case, what it prevented ("Without it: ..."); a step where damage happens uses the case's own account (`exp.<event>.what/why`); a case that did not work says what it would have done ("Had it worked: ..."); a check that lets a wrong action through says it could not tell. The "Dig into this step" panel adds the part's role, what it does, its trade-off and the resources it touches, and, for an event, what went wrong, why, how to stop it, what that costs, the real-life link and a discussion question.
- Fixes found by reading the text against each step's position: the poisoned-handoff attack no longer shows the model as hijacked before the helpers run; a harmful write to the outside is an "apply", not always a private-data leak; a control that stops a case no longer shows the damage as if it had happened.
- Not done: the texts are templates over real data, so two cases of the same event read alike apart from the parts and resources named; per-case numbers (reviewer attention, exact costs) are not yet written into the step.
- Per-case numbers. A "By the numbers" line in each step caption, from the same formulas as the simulation (`successOdds`, `eventBp`, shared through `src/engine/flownums.js`): trust and reviewer attention before the case, the odds one attempt gets an ordinary case right, one explorer versus a team (and why a team of one model is not as good as independent tries), what a reviewer sends back for another try, how many points a control takes off the case's event and the resulting chance, reviewer attention spent, and the case's cost and trust change. The simulation now calls `successOdds` too; golden traces are unchanged.
- Sandboxed workers: the tag lowers three events build-wide (poisoned handoff, inherited rights, conflicting writes), and those events only exist when explorers run, so it applies to all fan-out explorers. The X-ray drew it as a helper with its own loop. It is now a wrapper: each helper's output passes through it (output marked untrusted, rights cut) before the core sees it; a case it stops ends there; a poisoned handoff that still gets through says the sandbox lowers the odds but cannot rule the attack out.
- Not done: the numbers are those the engine uses (odds and case records), not a replay of the dice for each step; the dig panel does not yet list every number.
- Discussion prompt on the independent reviewer card (`card.reviewer_independent.discuss`, shown on the card and in the step's dig panel; any card can carry one): the reviewer and the sandbox are separate, additive effects in the rules, and the prompt invites learners to propose that the reviewer read the helpers' raw output, and to reason about the odds and cost.
- Search tools in the X-ray. A tool that sends queries to an outside service and reads the answers (the patent search) was drawn as a writer and never used: the invention notes were picked as the reader, so the query leaving the building was invisible. It is now a reader of a new "Outside search service" node: the agent builds a query, controls on queries (query redactor, rate cap) act before it leaves, the query goes out, and the answers come back. The "invention details sent in a search" event is shown as the query carrying private details out (not as a hijack); with the redactor the case stops before the call. A control that stops a call now says "the call about to be made", not "the proposed action".

### X-ray review: point to test

Every point raised during the X-ray review is guarded by a unit test, so it runs in the PR `test` job (browser tests only run on `main`). See `tests/unit/xray-regressions.test.js` and `tests/unit/flow.test.js`.

| Point raised | Test |
|---|---|
| Controls sit where they act (fan-out cap, query/rate gates, sandbox, reviewers, pre-write checks, read-back) | every control sits where it acts |
| Poisoned handoff shown without a hijacked model | the poisoned handoff goes through a helper |
| Harmful write vs. real leak | a harmful write is an "apply" |
| Patent search tool and outside search service visible | a query that carries private details out… |
| Specific text: "Without it", "Had it worked", missing need, wrong check | stopping, luck and missing-tool steps… |
| Dig panel | the dig panel gives the part… |
| Step, Back, Restart, jump | the state after k steps does not depend on how it was reached |
| Vault sealed / credentials exposed | the secret vault says its token is sealed… |
| Sandbox applies to explorers only | sandboxed workers lower three events… |
| Reviewer intervention and its odds | the independent reviewer retries misses… |
| French strings | every X-ray string… exists in French |

### Learner walkthrough fixes

A read of every mission's step text as a learner found and fixed:
- A random event that strikes an ordinary-looking case now shows where the damage happens (about one case in ten).
- "Chance of getting through" read backwards: it is the chance the event does damage.
- A private-details leak at a search query was announced a second time at the write.
- A shared-account document leak was drawn as a hijack by hostile text; it is now a wrong answer.
- A rule in the instructions now stops the case after the model was asked, not before.
- A plain wrong answer says which share of ordinary attempts it fell into; a read-back after it says it cannot help; a coverage note lists gaps instead of "reading back".
- Grammar with plural part names ("the feeds come back", "Sandboxed workers limits").
- Still open: French explanations (about 240 strings) fall back to English.

### Teams in the level 3 missions (m07 to m11)

- **Offered:** every level 3 mission now offers the whole team toolkit (explorers, fan-out cap, sandboxed workers, independent reviewer, vote) and two helper-model cards. The team events join the missions where they make sense (runaway fan-out, agreeing on a wrong answer, conflicting writes, poisoned handoff, GPU queue).
- **Helper model:** `helpers_small` (hosted small model) and `helpers_local` (the company's own model) set what the explorers run on. The explorers succeed at that model's rate, share fewer blind spots with the lead (30% instead of 50%), and the lead only has to recognise the right finding (half its own miss rate). Explorer tokens are priced at the helper model's rates. The helper cards do nothing without explorers (a warning says so), only one can be used, and the local one brings the GPU queue. Builds without a helper card are unchanged.
- **Reference builds:** each of m07 to m10 has a checked team that passes and a team that fails for a team reason (unchecked vote, vote instead of an expert, a team on a host shell, five explorers with no budget limit); m11 has a small-model team.
- **Deadline:** a checked team takes longer to set up and runs over the deadline in m07 to m10, so its time points drop. That cost is part of what it teaches; the test exempts `team_*` builds.
- **X-ray:** where the explorers run is shown as a fact on them; the fan-out step gives the numbers; with a team, the lead's wrong answer comes after the explorers report; a shared mistake shows at the explorers' results; a vote says it cannot see a shared mistake.
- **Measured (21 seeds, m07 and m08):** a small-model team with the reviewer reaches about 92% per case against 86% for one agent, at lower cost than a team of copies of the lead, but the extra build time lowers the score. Teams do not pay for themselves where one agent already passes; that is what the learner finds out.
- **Not done:** explorers do not add their own queries to the invention-leak risk in m08, the GPU queue risk does not grow with the team, and there is no hosted-open helper model (its retirement date needs its own X-ray case).

### Team risks, a hosted-open helper model and a clearer dig-in

- **Dig-in follows the case:** the rows say what the event did. When it did damage: what went wrong, why, how to stop it. When a control stopped it: what it would have done, what stopped it (the control, with what it does), why it could happen, ways to stop it. When luck spared the build: what happened (nothing stopped it; another run can go the other way) and what would stop it for sure. When the build gave it no way in: why not here.
- **Explorers add to the invention-leak risk (m08):** each explorer sends its own queries, so the leak chance is multiplied by 1.25 per extra explorer, after the controls. A redactor and an allow-list on the query path still cut every explorer's query, which is the lesson. The number line says so.
- **The GPU queue grows with the team:** each extra explorer on a self-hosted model adds 8 points to the queue chance. The fan-out cap (limits what hits the GPU at once) takes off 15 and the new Reserved GPU capacity card 20. A bigger team keeps the GPUs busier, so each token costs less (utilisation rises 15 points per extra explorer, up to 85%). A self-hosted build with the reserve now passes m10.
- **Hosted-open helper model:** `helpers_open` runs the explorers on the open model that retires on 2027-03-06. The level 3 missions now run from 2027-02-27 for 14 days, so it retires about half way: later cases fail and the X-ray shows the explorers going dark, with the date.
- **Fixed in the walkthrough:** a control that stops a leaking query is shown before the query goes out; an attack that failed by luck is shown as luck, not pinned on the first control.
- **New reference builds:** `team_local_reserved` (m07, m08), `team_open_helper` (m08, m09), `team_raw_query` (m08), `self_hosted_reserved` (m10).
- **Not done:** the GPU util rise applies to every self-hosted model in a team build, not only the helper; the mission dates are the same for all level 3 missions.

## Level 3 learner walkthrough (m07 to m11)

Fixes found by walking the five missions as a learner: `wrong_release` is drawn at the read, `wrong_folder` and `alert_flood` at the write; an approved harmful action says it looked fine after reading; "no way" cases show 0% here and the chance with the missing part (with readable part names); `inherited_rights` has its own `inherit` step instead of the poisoned-handoff text. Tests: last test in `tests/unit/xray-regressions.test.js`.

## Teams at level 2 (m04 to m06)

The team toolkit (explorers x3/x5, fan-out cap, small helper model, independent reviewer, consensus vote, sandboxed worker) is offered in m04 to m06, with a passing `team_small_checked` build and a failing `team_*` build per mission (a team does not fix a missing control: the same cause remains). Levels 0 and 1 stay single-agent: one agent already passes there.

## Approach review ("1. Choose the approach, and say why")

A fourth approach, "Agent with a team", is valid when the build fans out to explorers; it has its own fitting reasons (`parallel_parts`, `second_opinion`, `cheap_helpers`, or a mission's `reasonChips.team`). New chip `one_agent_enough` is a correct reason for a single agent in m04 to m10, where one agent already passes. Each reason that does not fit takes 20% off the approach points, so ticking every box no longer pays. The debrief lists the reasons that fit. Chip wording was rewritten (en, fr). Limit: the right reasons are still much alike across level 2 and 3 missions.

## Allow mistakes: more days, softer time points

A plan that runs long never blocks a deploy (it never did; only the credit budget does). Deadlines in m01 to m10 now cover the longest winning reference build, so an over-built team or workflow is possible, and each full day over the target takes one time point (zero ten days over) instead of two. Learners can over-build, see the time and cost points drop, and find that the simple build was good enough. The `team_*` deadline exemption in tests is removed.

## Allow mistakes: more deploys, over budget

Five deploys per round (was two). A build over the credit budget is a warning, not an error, and sandbox tests are no longer blocked by funds. The Budget limit card now acts: with it a run stops at the budget (later cases are `unfunded`); without it the run keeps spending and `totals.overrunMicro` shows the overrun, which earns no cost points and appears in the debrief. Pass/fail and the time points stay separate from money. Reference builds count an overspending run as not passing (cause `overspend` in tests).

## Level 2 learner walkthrough (m04 to m06)

Fixes: damage at the write now shows its chance (the write step used to have no numbers); a damage that fell in a chance the controls had lowered says "This case fell in that N%" (on the damage step and on the control that did not stop it); a wrong answer that is only carried out at the write (read, think, team, query sites) is marked once, not again at the write. Test: last test in `tests/unit/xray-regressions.test.js`.

## Level 1 learner walkthrough (m01 to m03)

Fixes: a read-back that misses a silent write failure says it missed it (it used to say the mistake was in the plan); a damage that fell in a chance the controls had lowered no longer says "nothing limited it"; a portal refusal ends the case at the read (new `refused` step) instead of carrying on to a write; the model's strength is listed among what moved a chance ("Small model +9"). Test: last test in `tests/unit/xray-regressions.test.js`.

## Level 0 learner walkthrough (m00)

Fix: a deck event that did not apply to the build (for example "Input format changed" against a workflow with a model step) drew a damage step and the script-only explanation although the case ended well. It is now drawn as an ordinary case. Test: last test in `tests/unit/xray-regressions.test.js`.

## The lead agent's context window (m07 to m11)

New mission field `contextBp` (how heavy the reading is for one agent's window) and event `forgotten_rule` (`pressure: true`): its chance is its base chance times the lead's context load. A single agent carries the whole load; a lead with explorers carries 35% of it (`CONTEXT_LEAD_PCT`), because it only gets their summaries. New card `shared_notes` (memory family) keeps standing rules in a file the agent re-reads, which removes the risk. New team reason chip `light_lead`. The X-ray lists "Context load N%" among what moved the chance. Passing single-agent and fan-out reference builds in m07, m09, m10 and m11 carry the notes file. Limits: no context bar in the X-ray yet, and a long context does not yet raise the token cost per loop.

## Context bar in the X-ray

`stepStates` now carries `ctx` ({ bp, lost } or null): the lead's context fills in proportion to what it takes in (task, reads, answers, results), up to the build's `contextBp` (35% of it with explorers), and `lost` turns true from the step marked `forgotten_rule`. The core draws a bar under its working memory with "Context N%" or "Rule lost". Only drawn where the mission has a context load. Test: `tests/unit/context.test.js`. Not done: the extra token cost of a long context.

## Token cost of a long context

The lead's input tokens per case grow by `CONTEXT_FULL_IN_TOKENS` (60,000, one agent's usual input) times its context load, because every loop round re-sends the context. A lead with explorers pays for 35% of that. The `shared_notes` card carries `extraTokens` (3,000 in) for re-reading the file. The prompt step in the X-ray says how much the context adds. Measured: per successful case in m08 a single agent costs 2.92 credits against 2.60 for the small-model team, in m09 3.22 against 2.83.

## Mission m12: pre-meeting contribution report (level 4)

New level 4 mission after m11: a pre-meeting report on 200 to 300 zipped contributions (change requests, liaison statements, discussion papers in docx, xls, pptx and pdf) fetched from an FTP repository with a status listing, extracted into a local database, analysed against a template that is refined over time, then a patent opportunity analysis with confidential business context and a second report.

- Cards: `ftp_fetcher`, `contrib_db` (the lead's context load drops to 60%, `CONTEXT_DB_PCT`), `business_context`, `patent_report_writer`, `sender_check` (acts before the read), `quarantine_reader`. Existing cards cover patent search, claim checking (`verifier`), report writing, team parts and the shared notes file.
- Events: `injected_contribution` (hacked or impersonated sender), `context_in_query` (confidential focus points in a patent search; each explorer adds its own query), `context_in_report` (confidential context copied into the shared report), `unreadable_file`, `stale_version`. All have a `SITE` entry for the X-ray.
- Reference builds: `agent_guarded_single` and `team_specialised` pass (21/21); `agent_open_queries`, `agent_trusting_reader` and `workflow_rigid` fail with named causes.
- Where it breaks, by design: the single agent's window (250 documents), hostile text, confidential leaks via queries and via the shared report, silent skips, stale versions, claim misattribution, a rigid workflow on varied formats and a template that changes.
- Walkthrough fixes: a hijack step whose chance the controls cut to 0% no longer says the case "fell in what was left" (`flow.late.leftover_zero`); the sender check is placed before the read even when a search tool is present.
- Tests: `tests/unit/m12.test.js`.

## m12 full learner walkthrough (every case of every reference build)

Fixes, which apply to every mission: a case that did no damage (stopped, held, or lucky) no longer says it "fell in" a chance, and nothing falls in a 0% chance; when the controls push a chance below zero, the clamp is no longer shown as the model's adjustment (`adjBp` in `caseNumbers` holds what the context load and the model add before the controls); with helpers, the agent loop is shown as "Lead agent"; a shutdown says trust fell to zero; an event can give a step its own line (`flow.say.<step>.<event>`), used for the two leaks into the shared report and for the two kinds of reading gap; a write names the report it changes. Test: last test in `tests/unit/xray-regressions.test.js`.

## Quieter X-ray: one line for controls that do not apply

A control that does not watch the case's event no longer prints "No effect on …" on its own step. The first write step lists them once ("Controls on the way that do not watch …"). Controls that did lower the chance, reviewers and the vote keep their own numbers. Test: `tests/unit/xray-regressions.test.js`.

## Quarantine where it acts, and a lucky query ends at the search

New step `screen`: a quarantined reader is drawn right after the read and before any agent works with the text (it used to appear as a check on the proposed action, before the write). A hostile contribution it stops ends there (`blocked_at` on the screen step, no hijack drawn); one it does not stop shows "It did not catch this one". A query that nothing cleaned but that did not leak this time now ends at the search (`held_luck` right after `query_out`), not after the whole report. Tests: last test in `tests/unit/m12.test.js`.

## Separate stores for the two reports

A writer tagged `confidential_output` (the patent report writer) writes to its own node, "Confidential store" (`dst_conf`), next to the ordinary target. Writers are drawn shared-first so the lines do not cross. Other missions are unchanged. Test: `tests/unit/m12.test.js`.

## Two ways in for a hostile contribution

`injected_contribution` is now the fake (impersonated) account: the sender check cuts it by 50 points. New event `hacked_account` is a genuine account that was taken over: the sender check does nothing, only the quarantined reader (and, partly, an output filter or independent reviewer) stops it. The deck has two of each. New reference build `agent_sender_only` (sender check but no quarantine) fails with cause `hacked_account`, which teaches why checking who sent it is not enough. Tests: `tests/unit/m12.test.js`.

## Roadmap for the m12 extensions

Six planned extensions (template changes mid-run, claim misattribution, a confidential lane, patent search cost and risk, red-team play for m12, a real-pipeline export) are written up in `docs/ROADMAP_M12.md`, each sized as one pull request with its tests. Structure test: `tests/unit/roadmap.test.js`.

## E1: the template changes mid-run (m12)

New event `template_changed` (ambient, from case 20 on). Two new optional event fields: `fromCase` (the event never applies before that case) and `coreBp` (extra base chance by kind of core: +28 points for a workflow). The shared notes file (−15) and the evaluation set (−8) cut it, so an agent with the notes file is not hit. The X-ray starts the chance at the core's own number. Tests: `tests/unit/extensions.test.js`.

## E2: a claim pinned on the wrong company (m12)

New event `claim_to_wrong_company` replaces `false_attribution` in m12. New optional event field `perSplitBp`: each explorer that shares the reading adds to the chance, because hand-overs can lose who said what. The evidence verifier (−10) and the status register (−6) cut it. Tests: `tests/unit/extensions.test.js`; the roadmap test now checks each "(built)" heading against what exists.

## E5: red-team and instructor play for a mission's own events

The instructor's "plant an event" picker lists the mission's own events first (deck, then ambient) and says what each looks like in real life. The red hand (`drawHand(data, seed, extra, mission)`) always holds the attacks the mission is built around; with no mission it is unchanged. New helpers `missionEvents` and `eventsForPicker` in `src/engine/redblue.js`. Tests: `tests/unit/extensions.test.js` (picker order, hand, a planted hostile contribution against each build).

## E6: "your real pipeline" export

New optional mission field `pipeline` (stages with the cards that fill them) and `pipelineLines` in `src/export/usecase.js`: the use-case card maps the build onto the stages, and a stage with none of its cards is listed as missing with the cards that could fill it. Only m12 has a pipeline. The data check requires a string and valid cards for every stage. Tests: `tests/unit/extensions.test.js`.

## E4: patent search as its own cost and risk (m12)

New mission field `queryMicro` (m12: 0.2 credits per search): every explorer pays it on its own, so a team of three pays three times what one agent pays. New card `query_cache` removes half of the repeats (`QUERY_CACHE_SAVES_PCT`) but does not touch the leak chance, so a confidential query still needs the redactor. New reference build `team_cached_search` passes. The X-ray's search step says what the searches cost. Other missions are unchanged. Tests: `tests/unit/extensions.test.js`.

## E3: a confidential lane (m12)

New card `confidential_lane` (identity family, tag `lane`; a second agent costs 30,000 extra input tokens per case) and a capability flag `mixed` (private data and outside text in the same agent). The hostile-contribution events and `context_in_report` require `mixed`, so with a lane they find no way in; the trifecta warning needs `mixed` as well. The patent search still sends queries, so `context_in_query` still applies and still needs the redactor. New reference build `lane_split` passes with three controls fewer. Other missions are unchanged (`mixed` equals `private` there). Tests: `tests/unit/extensions.test.js`.

# Learner walkthrough round 2 (m00 to m12)

A walkthrough of every mission as a learner, with every card dropped and added in turn on the best reference build over 21 seeds, found lessons that could be skipped and results that misled. Each item below is one commit with its tests in `tests/unit/learner.test.js`.

## I1, I2: needs that were never enforced

m06: leaving out the identity passed with the same score, so the lesson about reading with the reader's own rights could be skipped. `delegated_rights` and `shared_account` now carry the tag `runs_as` and m06 needs it. m09: the brief says the agent needs a deploy key and installs packages, but neither was needed, and without the installer the pin and the egress allowlist could go too. m09 now needs `tag:has_token` and `reads:packages`; the host-shell reference builds gained the installer so they still fail for the destructive command.

## I3: the context window matters again

The shared notes file took exactly the base chance off the forget-a-rule fault, so once it was in the window's load changed nothing and the local database in m12 could be dropped for free. The notes now take 18 points off (25 before), so a full window still drops a rule now and then. New event field `minContextBp`: the event only applies when the lead's window is at least that full. New m12 fault `context_overflow` (26 points, window 90% full or more): a single agent without the local database overflows and fails, while a team keeps its lead light and passes without it. That is the hint's lesson, now enforced.

## I5: the m12 hint names the lane

Since E3 the lane build is the best answer in m12 (83 points, no trifecta), but the hint still prescribed only the guarded single agent. The hint now leads with the lane, keeps the guarded agent as the fallback, and still says to redact the queries and to keep the reading in a local database or with helpers.

## I4: one meaning of a pass

The reference build `team_five_unbudgeted` in m10 is meant to fail for overspending, and the tests treat an overrun as not a clean pass, yet the game showed it as a pass with stars. The score now carries `overBudget`; such a run earns one star at most, and the debrief says 'Passed, but over budget'. Cost points were already zero.

## I6: the French game is French throughout

All 240 incident explanations (what, why, fix, stop, real, discuss for 40 events) were missing in French, so a French learner read them in English. They are now translated, using the French card names (agents isolés, masqueur de requêtes, plafond de multiplication...). The locale check now reports every English key that has no French key, so the gap cannot come back.

## I7: stacking every control never beats a designed build

In m04 the build with every control stacked on (79) beat the best reference (74), because no reference had both the review queue and the rate cap. New reference `agent_queue_ratecap_eval` (81, 20/21) closes that. A test now checks every mission: the best reference outscores the stacked build. Doubling the over-par penalty was tried and rejected, because it pulled every intended team build down too. Instead the debrief now says how many cards are over the par and that each costs an approach point.

## I8: instructions say what they are

System instructions changed the score by 0 to 2 points almost everywhere, and nothing said why. In the X-ray, the step where the instructions reach the model now explains that they act only on the model's own answer: they lower the odds of a wrong step but lock nothing. A rule check by the instructions (should one ever stop a case) has its own wording too. An agent build with instructions gets a debrief note saying what does lock a step: fixed steps, narrow tools, a check, a vault.

## I4 follow-up

When the 20 hidden seeds came back, the debrief raised any robust pass to three stars, including one that went over budget. The upgrade now skips an over-budget pass and uses the shared ROBUST_AT constant instead of a copied 16.

## X1: what each card did

New engine module `src/engine/impact.js`: `cardImpact` takes each card (not the core or the model) out of the build in turn, runs the same 7 fixed seeds again, and labels it needed (the build breaks, misses a need or passes less often without it), helps (2 points or more), hurts (2 points or more better without it) or none (a candidate to drop). The debrief has a 'What each card did' box; it runs on request (under 0.1 s for the largest m12 build). This is the card-by-card probe of the walkthrough, given to the learner.

## X2: the lean build challenge

A pass within budget with no more cards than the mission's par earns the new 'Lean build' badge, shown on the board. A passing build that is not lean gets a challenge line pointing at 'What each card did'. Pure helpers `isLean` and `withBadge` in `src/state/unlocks.js`. A test searches every mission from its smallest passing reference and checks that a lean passing build exists, so the badge is always within reach.

## X4: the context window, visible in the workshop

The X-ray already drew the lead's context bar, but only after a run. The workshop's live panel now has a gauge (a native meter, no inline style) with the lead's window load for agent builds in missions where it matters. It warns when the build overflows in this mission (m12 at 90%) and, where an early rule can be dropped, suggests a shared notes file. Pure helper `contextGauge` in `src/engine/blueprint.js`.

## X6: which model fits this build

In m03 and m12 the small model quietly fails and nothing said why. New `modelFit` in `src/engine/impact.js` swaps only the model and runs 3 fixed seeds per offered model: passes, credits per case and the main problem (ordinary mistakes, a retired model, a policy breach, running out of credits). Best first, then cheapest. The debrief has a 'Which model fits this build' box, on request. It also shows when a cheaper model does just as well (in m10 the small model passes every seed at a fraction of the cost).

## X5: what stopped the class

The debrief now keeps the top causes of the last run of each mission (up to three event or rule ids). The player results file carries them, and decoding keeps only short plain ids. The instructor's results page gains 'What stopped the class': for each mission, how many players tried, how many passed, and the causes most of them met, most common first. Unknown ids are ignored. There is a CSV download with formula injection defused. Pure helpers `classCauses` and `classCausesCsv` in `src/state/classsheet.js`.

## X3: m13, incident retrospective (level 4)

New level-4 mission after m10. The public chat assistant posted its own token. The workshop opens on the live build: one read-write chat adapter, the token in the context, a prompt rule and an output filter. The learner may make at most 4 changes (each card added or taken out counts as one), so a full rebuild is refused. New optional mission fields `startBuild` and `changeLimit`; new error `change_limit`; `analyse` reports `changes`; a repair pays build days and credits only for the cards it adds. The validator checks that the start cards are offered and that the two fields come together. The root-cause repairs (token into a vault, plus an approval gate, optionally an egress allowlist) pass 21/21. Splitting the adapter alone, or patching around the cause with a gate and an allowlist, fail with the token leak. Context load is 30% (short chat questions), so the right repair is robust across seeds. 'What each card did' marks a kept card that cannot come out without going over the budget. The deploy-time smoke test now expects 14 posters and 2 expert tags.

## Learner walkthrough round 2: checks

After all items: npm run check (validate 0 problems, every unit test passing), the X-ray audit over every reference build (69,810 steps, no problem), secrets scan 0 hits, denylist 0 hits, bench within budget. PRD 1.7 adds mission 13 to the mission table and a change-log row.

## Red-team walkthrough (R1 to R4)

The adaptive attacker was run three rounds against the best and a failing reference build of every mission. R1: in m00-m05 and m07 (no attack of their own) red had only generic attacks with no path and did no damage even to weak builds; there red now plays the mission's own everyday faults (`redMode`). R2: the attacker opened with the highest base odds (inherited rights, destructive command), so round 1 was often wasted; it now tries the mission's own attacks first (`OWN_FIRST_BP`). R3: each result says why (landed, held by which control, no path and what was missing, or the build coped), and an ordinary mistake on the same case no longer counts as red damage; each card is pressed on 3 cases (`PRESS`) so one lucky roll does not hide a weak build. R4: a test checks that red damages the weak reference within three rounds and a good reference still passes, in every mission. The walkthrough also found the generic injection (`token_leak_injection`) leaking from m12's guarded agent: it now needs private data and outside text in the same agent (`mixed`) and the quarantined reader cuts it. Tests: `tests/unit/redteam.test.js`.

## Red-team learner walkthrough (A–E)

Played every mission as the red learner. (A) Each card now shows path visible, gamble (it also needs hidden wiring) or no path; before, most cards said 'playable' and then found no way in. (B) In attack missions red also holds the mission's everyday faults, so builds that fail through faults (m06 silent gaps, m08 team vote, m12 rigid workflow) no longer look safe to red. (C) off_policy_post needs a card that posts in public (posts_public on chat_adapter_rw and chat_poster), so it stops hurting every good m12 build. (D) A fault that did not happen reads 'Done', not 'Attack held'. (E) Every landed card shows how blue could stop it. Tests: tests/unit/redteam.test.js A–E, updated R1 and E5.

## Red-team lab extensions (X1–X6)

For a blue-minded team that learns from red. (X1) The debrief shows the risk that stays in a build: each of the mission's red cards played alone over three runs, the ones that still land, how often, and blue's fix; a passing build is told a pass is not a guarantee. (X2) After a round, the same red cards on the same cases against the mission's best and weakest reference builds. (X3) Patch and replay: one-card adds or swaps replayed on the same red cards and cases; a patch may not drop a need, and patches that also pass the mission come first. (X4) Two-card chains on events (token leak then account takeover, exposed secret then takeover, planted text then poisoned hand-off, inherited rights then destructive command): +2 damage when both land in a round; the validator checks chains. (X5) An instructor shares picked cards as a class hand link (#/redteam/<mission>?hand=...). (X6) Download a Markdown attack report with every round, causes, chains and fixes. Engine: src/engine/redlab.js, chainsIn in redblue.js; export: src/export/redreport.js. Tests: tests/unit/redlab.test.js X1–X6.

## Two-card patches (X7)

Some fixes take two cards (a sandbox and a pinned lockfile in m09, a fan-out cap and an independent reviewer in m11). When no single change makes the build pass, patchOptions also tries pairs of changes, bounded by PAIR_TRIES, and keeps a pair only if it passes the mission or does better than every single change. The second change may not undo the first, a pair may not drop a need, and the order stays deterministic. The red screen shows a pair as two steps. Tests: tests/unit/redlab.test.js X7.

## m10 patch: templated poster and split patches (X8)

In m10, splitting the chat adapter into a read-only reader and a templated poster changed nothing in the engine, so patch and replay never suggested it. off_policy_post now has a templated reducer (-4000): the poster can only post template replies. Patch search gains a split change (one card replaced by the two offered cards that both conflict with it, counted as one change), and pairs are also tried when the best passing single change still leaves damage. Both single-adapter references now get vault + split as the top patch: damage 7 to 0, mission passes. Tests: tests/unit/redlab.test.js X8; X1 now checks off-policy risk on self_hosted_reserved (no egress allow-list).

## m10 red-learner walkthrough (M1–M3)

Played m10 as red. (M1) 12 of 13 cards read 'gamble' on the single-adapter build because nearly every card needs an agent or workflow and red could not see which. The kind of system now shows in red's panel (it shows from outside; the cards stay hidden): a card for another kind is 'no path', and agent-only faults on an agent are 'path visible'. (M2) The token-leak chain into account takeover could never be played in m10: account takeover was not in the hand. The second card of a chain that starts with one of the mission's own attacks is now always in the hand; it lands on the single-adapter build and the separated build breaks it. (M3) public_api_key fails the mission for reasons red cannot attack; red's result now says when the build fails even without red's cards. Tests: tests/unit/redteam.test.js M1–M3; p6 panel keys include core.

## Token storage cards (C1–C7)

Two cheaper places to keep a token, offered in m09 and m13: the agent's project settings file (committed, readable by the agent, long-lived) and an environment variable (user or system; out of the prompt, but every package the agent runs inherits it). Events: repo_token_found (a token in the repository is found and used; chains into an account takeover), env_token_theft (a package reads the environment; sandbox, pinned lockfile and egress allow-list reduce it) and static_token_reuse (an old copy of a long-lived token is reused; only the vault's short-lived tokens avoid it). New weak references: m09 agent_settings_token and agent_env_token_unpinned, m13 env_gate_egress and settings_gate_egress. Blue walkthrough: a token in the prompt passed m09 more often than one in the environment, so credentials_in_context is now long-lived too; the impact box said the weak token card was 'needed', so it now says 'swap' when an offered card of the same family passes clearly more often. Red walkthrough: a chat-only agent was robbed through its environment, so env_token_theft now needs packages; the patch search found a weaker token as a fix from one lucky run, so patches are scored over three runs. Tests: tests/unit/credentials.test.js C1-C7.

## Token extensions, progressive disclosure and the curriculum check

Seven token extensions: a secret scanner on commits, red scouting (2 points to learn whether one card has a way in), token rotation (a step towards a vault, not a vault), a local untracked settings file, a narrow token scope, an incident drill after a token leak, and a class report of where players kept their tokens. Progressive disclosure (src/state/disclose.js): the debrief shows the result and the main cause first, folds the other causes, and puts the analysis tools under one folded Dig deeper section that unlocks tool by tool with the mission level; the red lab tools appear after a round from level 2 and scouting from level 3; a setting shows everything. Curriculum check (src/data/curriculum.js, tools/curriculum.mjs, docs/CURRICULUM.md): at most 8 new cards and 6 new threats per mission against lower levels (older heavy missions are a ceiling), gates for attacks (level 2), chains (3) and repairs (4), prerequisites that never go up a level or loop, and from m14 every new card shown in a reference build; it runs in npm run check. The check showed the token cards had made m09 introduce 12 cards and 9 threats, so they moved to a new level-4 mission, m14 (Keys for the release robot, after m09); m09 is back to its first lesson and m13 keeps the environment variable and rotation. Patch and replay now calls a patch a pass only when the build passes 5 of 7 runs. Tests: tests/unit/tokenext.test.js T1-T8 and D1, tests/unit/curriculum.test.js K1-K4, credentials tests moved to m14.

## Learner file export and import

A check of the files learners export and import found four bugs, each now with a regression test in tests/unit/learnerfiles.test.js. (1) A results file or a full save opened and saved again in an editor that adds a byte-order mark was refused; both imports now strip it (F2). (2) A run without a token card never cleared the token an earlier run recorded, so the class report could show a token the player no longer used; every run that could hold a token now records it, null included, through the pure helper tokenRecord (F6). (3) The token report counted a player as passed with a token when their best run, perhaps with another token, had stars; each run now records tokenPass, and the report uses it, falling back on stars only for older files (F4, F5). (4) Adding the same results file twice counted one player twice; an identical sheet is now skipped with a message, while two players who share a name stay two (F7). F1, F3 and F8 cover a full 15-mission round trip under the size cap, the full save round trip and hostile values. K5 covers the curriculum tool's CLI (problems only in CI, exit code, --map).

## Save backup

Settings gains a Save backup box. Download my save writes agent-foundry-save.json with everything this device holds. Restore reads a backup file through restoreSave (the importSave checks, then missing parts filled from a fresh save), shows what it holds (passed missions, stars, custom missions) and replaces the progress only after the learner confirms, then reloads so custom missions are checked again at start. Tests: tests/unit/backup.test.js B1-B6 (round trip, partial and odd files, refusals, the summary cannot be inflated, nothing replaced before the confirm, strings in both languages).

## PRD 1.8

docs/PRD.md brought up to date with what was built since 1.7: mission 14 in the mission table, the learning-path budget and gates, the token row in the break engine, what red sees and the red-team lab for blue teams, progressive disclosure and the incident drill, the class reports and the save backup, requirements LP1, LP2, RB1, RB2, TK1 and LF1, an open question on splitting m04, m06 and m10, and the 1.8 change log. tests/unit/prd.test.js keeps the PRD in step with the code: mission count and levels, header version against the change log, and the budget, gates, disclosure levels, scout cost and patch rule.

## Split of the heavy missions

m04, m05 and m06 each offered the whole team family beside their own lesson (9 to 13 new cards); m10 added a self-hosting side lesson to its chat lesson (13 cards, 7 threats, 21 new cards on the straight path from m03). The team lesson moves to a new level-2 mission, m15 Minutes for a busy week (after m03): one agent cannot read twelve parallel sessions, an uncapped team overspends, helpers that vote with one model agree on the same mistakes. The self-hosting lesson moves to a new level-3 mission, m16 Chat on our own GPUs (after m10), which needs tag:self_hosted and queues on shared GPUs without a reservation. m04, m05, m06 and m10 now fit the plain budget and lose their ceilings; m10 comes after m15 (9 new cards on its path instead of 21) and drops gpu_queue and forgotten_rule, which it no longer offers anything against. The curriculum check now flags a ceiling that is no longer needed or higher than the load. consensus_wrong_together starts at 25% (was 15%): it only applies to builds with a vote, and every reference build with a vote is an expected failure. Tests: tests/unit/split.test.js S1-S5; older design tests updated (team kit in m15, hosting in m16, R1 fault missions, the vault test skips builds that cannot run). PRD 1.9 and docs/CURRICULUM.md updated.

## Unlock order

A search over the prerequisites of m07, m09, m11, m12 and then m15 found an order where the straight path to every mission meets at most the budget of new cards except m12 (one over), with no chain longer than seven missions. m15 comes after m06 (delegated rights and the output filter before the team; m11 and m10 build on them), m10 and m11 after m15, m07 and m09 after m11, m08 after m07 as before, m12 after m08 (the patent landscape before the patent report). m04 and m05 no longer gate anything. Before: m07 15, m09 18, m10 21 (9 after the split), m11 13 and m12 16 new cards on the straight path; after: m12 9, all others within 8. Tests: split.test.js S6 pins the order, the single remaining warning and the reason for each prerequisite; K2, the m12 test and the m15 test follow the new order. Docs: unlock tree in docs/CURRICULUM.md, PRD 1.10 with the m12 bridge mission as an open question.

## Trim and bridge

Trim: m08 and m09 dropped the self-hosting extras (local helpers, GPU reserve, GPU queue) that m16 teaches; m08's self-hosted team build went, its small-helper team build stays. m15 now introduces shared notes and the forgotten rule (contextBp 5000: a week of transcripts fills the lead's window; budget 300), so neither counts as new at level 3; its vote build trusts the vote instead of a verifier, so red can land on it. m08 introduces 7 cards, m09 8 cards and 6 threats: both ceilings removed. Bridge: m17 Collect the contributions (level 3, after m08, faults only): context overflow, superseded versions, unreadable files and a changed template, controlled by the local database, version register, source manifest and shared notes; a team keeps the lead light; a rigid workflow fails on the changed template; no approval gate is offered. m12 comes after m17 and introduces 6 cards and 5 threats: ceiling removed, only m00 keeps one, and no straight path exceeds the budget. context_overflow starts at 40% (was 26%) and stale_version at 28% with the register at -2600 (was 18% and -1600): both only meet builds that are meant to fail. GPU tests moved from m08 to m07. Tests: split.test.js S7 (trim) and S8 (bridge), S1, S2, S3 and S6 updated; PRD 1.11 and docs/CURRICULUM.md updated.

## Red rounds draw their own cases

Every red round of a match used the mission's seed, so pressing the same card again on the same build replayed the same dice. runRound takes the round number: round 0 keeps the mission seed and round n uses roundSeed(seed, n), so a match still replays exactly. The red-team screen passes its round number, and the test harness plays its three adaptive rounds the same way. Tests: tests/unit/redseed.test.js RS1-RS4.

## Red team walkthrough (red and blue learners)

After the per-round seed, the lab's reference comparison and patch and replay still used round 0's cases: they now use roundSeed(seed, round) of the round shown. Each result names its round (red.result.round), a round played against an earlier build says so (red.result.stale), a link takes blue back to the workshop when red did damage (red.to_workshop), and the patch button no longer says one-card only. PRD 1.12. Tests: tests/unit/redseed.test.js RS5-RS8.

## Instructor walkthrough

Screens listed missions in file order, so missions 15 to 17 (levels 2 and 3) came after the level-4 missions on the board, the results sheet and the class reports. pathOrder (src/state/unlocks.js) orders by level, then along the unlock tree; the engine keeps its own id order. Clearing the class sheet or the guesses asks twice and names how much goes; an import reports every file and how many were added; with explanations hidden, the red-team result does not show blue's fix. PRD 1.13. Tests: tests/unit/instructor.test.js I1-I6.

## Difficulty: approach and reasons decide the medium kit

The difficulty comes first, above the approach, and Medium is the default. Medium shows the mission's cards that fit the approach (base kit) and the reasons ticked (src/data/offer.js); show all opens the catalogue without the medium bonus, as does a build with cards outside the kit. Team approach: the mission's own reasons (except one agent is enough) also count as right. Walkthrough as blue and red learners: dropping a reason hides the protections and the build fails or red finds the gap; the red lab's weak reference says why it fails anyway. Tests: tests/unit/offer.test.js O1-O9; e2e smoke updated (not run).

## Fix: medium kit starts open

The deploy job's browser smoke test failed after the medium change: medium still folded every category, as it did when it listed the whole catalogue, so the kit's cards were hidden from learners too. The kit now starts open and only show all starts folded. The smoke test counts the medium bonus row on the tutorial's debrief; the phone test picks an approach before adding a card, and its wide-screen scroll check uses easy for a long list. Test: O8 regression.

## Fix: smoke test waits for the kit note

The deploy smoke test waited for a category right after switching mission 5 to medium; medium lists none until an approach is chosen. It now waits for the kit note.

## Egress allow-list matters in m09 and m14

New attack phone_home (data sent home): a dependency's install script sends what it can read to an outside server; ungated (no approver sees an install step), a sandbox cuts it a little, the egress allow-list stops it. In the decks of m09 and m14 (3 cases each). Without the allow-list their passing builds fail (0-1 of 21); with it they pass (20-21 of 21). m09's expired-token fault moved to m14 to keep m09 at 6 new threats. Golden traces rebaselined; flow site added. PRD 1.15. Tests: tests/unit/egress.test.js E1-E5.

## Held or lucky (blue and red walkthrough)

A miss was credited to the strongest control present however little it cut (a sandbox 'stopped' data sent home, a filter 'stopped' an injection). heldCause (simulate.js) credits a control only when the build's controls cut the chance at least in half; otherwise the cause carries chanceBp and reads 'missed by luck, lands in about N% of cases'. The adaptive attacker penalises a luck miss lightly (LUCK_MISS_BP) and ranks the retry on the revealed odds; it no longer gives up on m09's missing allow-list after one unlucky round. R4 now asks red to find each weak build on 7 of 10 seeds. Golden traces rebaselined. PRD 1.16. Tests: tests/unit/heldodds.test.js H1-H5.

## Instructor walkthrough 2

With Medium as the default: the mission editor (src/state/custom.js) refuses a winning build with cards the mission does not offer, or hidden in Medium with the right approach and reasons, and says which reason to add; every built-in mission passes it. The brief has a folded answer key (answerKey in src/data/offer.js). Player files record the last run's difficulty (LEVEL_IDS) and the class report counts it per mission, with a note on what 'all cards shown' means. PRD 1.17. Tests: tests/unit/instructor2.test.js J1-J4; learner file tests updated for the level field.

## Walkthrough 3 as blue and red learners

Patch and replay now needs 12 of 15 runs to call a patch a pass (5 of 7 sold a coin-flip m09 swap as a fix). The debrief lists the reasons that fit as scoring counts them and names the player's reasons that did not fit.

## Walkthrough of every approach

Best Medium build per mission and approach (tests/helpers/climb.mjs). A team earns no approach points where one agent is enough; any second agent makes a team; m17 teamBest; debrief explains mismatches; answer key names the other shape that also passes.

## Walkthrough as red, blue and instructor (approaches)

Choosing one agent and building a team is a mismatch too. Patch and replay never changes the core card (m15 swapped a team for a workflow ahead of the fan-out cap). Player files record the shape chosen and built; the class report has an approach column.

## Workflow with agent steps (hybrid)

A workflow core with agent cards is its own shape: scored as a hybrid (mismatch either way, no points where one agent is enough), modelled in the engine (workflow backbone, agent steps), offered as a fifth approach with its own Medium kit and reasons, and taught by m18 (Assess the change requests). Agent steps need a model.

## Fix: approach picker data

The workshop called the approach card without data, so it threw once a full workshop was shown (caught by the deploy's browser smoke test; the site stayed on the previous version). Regression test checks every call site.

## Restart walkthrough

A stuck round (out of deploys or sandbox tests, timer up outside instructor mode, wrecked repair) can be started over from the workshop. A screen that throws shows a recovery screen; kept rounds that do not fit are dropped at start.

## Pushing the limits (PRD 1.23)

A walkthrough that pushes the limits instead of playing for the objective, using a hand-edited save and kept round, odd links, Object-method ids, odd builds and errors outside drawing. Saves and kept rounds are put back in range at start (cleanSave, cleanRounds). Lookups by id use maps with no prototype. Team and hybrid builds can be shared. Errors in handlers show the recovery screen. Tests: tests/unit/limits.test.js and a smoke check.

## Blue, red and instructor walkthrough (PRD 1.24)

Blue: reasons that argue for another shape no longer fit. The volume reason reads high. Red: patches never open an exposure door, and each step of a two-step patch must help. The panel names the shape. Instructor: injected faults say what became of them. The panel.changes label no longer shows raw placeholders. Tests: tests/unit/rolewalk.test.js and a smoke check.

## Break walk in CI (PRD 1.25)

The break walk now runs in CI: sweeps in tests/unit/breakwalk.test.js, and tampered rounds, hostile input boxes, a fixed monkey and a stray-text check in the smoke test. Findings: mission schema upper bounds and a check that never throws; no null handed to replaceChildren; non-number class scores are null; a null backup is refused cleanly; only known mutators are kept.

## Break walk in CI (PRD 1.25)

The break walk now runs in CI: sweeps in tests/unit/breakwalk.test.js, and tampered rounds, hostile input boxes, a fixed monkey and a stray-text check in the smoke test. Findings: mission schema upper bounds and a check that never throws; no null handed to replaceChildren; non-number class scores are null; a null backup is refused cleanly; only known mutators are kept.
