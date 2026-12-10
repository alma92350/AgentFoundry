# Agent Foundry

A browser-based serious game about agentic AI: build an application, a workflow or an AI agent for a team task, deploy it, and watch it work, break or get attacked.

## Documents

- [PRD v1.1](docs/PRD.md): product requirements, updated after the game design, art direction and sound design reviews
- [Development plan v1.0](docs/DEVELOPMENT_PLAN.md): phased plan for the SPA (HTML + JavaScript), deployed to GitHub Pages from the `gh-pages` branch, reviewed by a senior software architect
- [Reviews](docs/reviews/): game design, art direction, sound design and architecture

## Deployment

A GitHub Actions workflow on `main` runs the tests and pushes the static site to the `gh-pages` branch. The workflow is planned for phase P0. After the first deploy, set Settings → Pages → Source to "Deploy from a branch", branch `gh-pages`, folder `/`.
