# Agent Foundry – Phased development plan (SPA, HTML + JavaScript, GitHub Pages)

Status: DRAFT v0.1 – awaiting senior architect review

## 1. Target and constraints

- Single-page application in plain HTML, CSS and JavaScript (ES modules), no framework, no build step required to run.
- Hosted as static files on GitHub Pages, served from the `gh-pages` branch (Settings → Pages → Source: "Deploy from a branch", branch `gh-pages`, folder `/`). A GitHub Actions workflow on `main` runs the tests, then publishes the site files to `gh-pages`; nobody edits `gh-pages` by hand.
- No external network calls at run time, no live model, no analytics, no web fonts or CDN scripts.
- All content (missions, cards, events, prices, explanations, strings) lives in versioned JSON data files.
- Deterministic simulation: same blueprint + mission + seed → identical trace (PRD R3).
- One developer working with a coding agent.

## 2. Architecture outline

```
index.html                 entry, loads src/main.js as module
src/
  main.js                  boot, router (hash-based: #/board, #/workshop/m0 …)
  state/store.js           single app state, event emitter, localStorage persistence
  engine/                  PURE, no DOM – runnable in Node for tests
    rng.js                 seeded PRNG (sfc32) + named sub-streams
    blueprint.js           typed slots, wiring validation, read/change/send analysis
    simulate.js            blueprint + mission + deck + seed → trace[]
    rules.js               break/attack rule evaluation
    cost.js                credits, build days, GPU, tokens from price file
    score.js               score /100, caps, luck (20 seeds)
  ui/                      screens: board, workshop, map, theatre, replay, debrief
  render/                  SVG helpers, sprite use, animation scheduler
  audio/                   Web Audio procedural SFX (later phase)
data/
  prices.json  cards.json  missions/*.json  events.json  incidents.json  strings.en.json
assets/sprites.svg
tests/engine/*.test.js     node --test
tests/e2e/*.spec.js        Playwright
.github/workflows/ci.yml   lint + tests
.github/workflows/deploy.yml test, then publish site to gh-pages branch
```

## 3. Phases

| Phase | Goal | Main content | Exit criteria |
| --- | --- | --- | --- |
| P0 Foundations | Repo, CI, deploy pipeline | Skeleton SPA, router, store, gh-pages deploy workflow, CI with node tests | Empty game shell live on Pages; CI green |
| P1 Engine core | Deterministic simulation headless | RNG, blueprint model, validation, simulate, rules, cost, score; JSON schemas | Golden trace tests pass; same seed same trace |
| P2 Workshop slice | Playable missions 0, 3, 10 | Board, workshop (drag cards), read/change/send panel, run theatre (basic), debrief | Newcomer finishes mission 0 in 10 min |
| P3 Replay + instructor | Understand failures | Replay timeline, cause reveal, instructor pause/inject/rerun/hide | R3, R4, R7 pass |
| P4 Content release 1 | All 11 missions, levels 0–3 | Remaining missions, ~60 cards, city map, use-case card export | R1–R7; each mission ≥2 winning builds, ≥2 failure modes |
| P5 Polish | Art, audio, a11y, i18n | Final SVG art, procedural sound, reduced motion, FR strings | Accessibility checks pass |
| P6 Release 2 | Team and editor | Mission editor with validation, team comparison via file import/export, red vs blue hot-seat | Instructor adds a mission without a developer |
| P7 Release 3 | Live mode | Out of scope for static Pages; needs server | Security review |

## 4. Risks

- GitHub Pages is public: internal names in the PRD (gateway name, programme names, internal model list) would be published.
- Team rooms need a server, which Pages cannot provide.
