# Agent Foundry

A browser-based serious game about agentic AI: build an application, a workflow or an AI agent for a team task, deploy it, and watch it work, break or get attacked.

## Documents

- [PRD v1.1](docs/PRD.md): product requirements, updated after the game design, art direction and sound design reviews
- [Development plan v1.0](docs/DEVELOPMENT_PLAN.md): phased plan, reviewed by a senior software architect
- [Reviews](docs/reviews/) and [architecture decisions](docs/adr/)

## Develop

Needs Node 20 or newer. There is no build step: the source files are the site.

```bash
npm install
npm run serve        # http://localhost:8080 (ES modules need http, not file://)
npm run check        # lint, data validation, denylist, unit tests
```

```bash
npm run assemble     # builds _site/ with only the shipping files
npm run e2e          # browser smoke and accessibility test on _site (needs Playwright's Chromium)
```

## Deployment

The workflow `.github/workflows/deploy.yml` runs the checks on every push. On pushes to `main` it also assembles the site and publishes it to the `gh-pages` branch. After the first deploy, set Settings → Pages → Source to "Deploy from a branch", branch `gh-pages`, folder `/ (root)`.

Status: version 1.0 is released. P0 and P1 are merged and deployed; P2 (cost, time, sandbox runs and the luck figure) is merged and deployed; P3 (replay and instructor controls) is merged and deployed; P4 (all eleven missions, city map, pro view, use-case export, price card) is merged and deployed; P5 (French, high contrast, projector mode, sound, results sheet) is merged and deployed; P6 (mission editor, team comparison by code, red versus blue, mutators and session codes, dark theme) is merged and deployed; P7 (live mode through a separate gateway, with a spending cap and an audit log; see `server/`) is in review. Play with `npm run serve`, then open the mission board. Add `?seed=abc` to fix the seed and `?instructor=1` for instructor mode. See the plan for what comes next.
