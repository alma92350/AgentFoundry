# ADR 0001: Hosting on GitHub Pages and the public/internal content split

Status: **Accepted.** The product owner asked for the internal names to be generalised before release (PRD v1.2). Git history before that change still contains the old wording; purging it would need a history rewrite on a public repository and has not been done.
Date: 10 Dec 2026

## Context

- The game is a static single-page app. The owner wants it served by GitHub Pages from the `gh-pages` branch.
- The PRD says the game runs "inside the firewall" and refers to internal systems by name. GitHub Pages sites are reachable by anyone with the link.
- On 10 Dec 2026 the repository `alma92350/AgentFoundry` was **public**, and `docs/PRD.md` already named the internal gateway, programme names and the internal model price list.

## Decision

1. Publish the game from the `gh-pages` branch. A workflow on `main` tests, assembles `_site/` with only the shipping files and force-pushes it to `gh-pages`. Nobody edits `gh-pages` by hand.
2. Everything under `src/` and `data/` is **public-safe**: synthetic data and neutral names ("the company gateway"). CI runs `tools/denylist.mjs` and fails the build if an internal name appears there.
3. Internal names and real figures, if wanted for a workshop, go in an **internal content pack** that is never committed here. It is loaded from a local file or an internal static host (feature arrives with the data pack loader in P1/P2).
4. All URLs are relative, because Pages serves the site under `/AgentFoundry/`.

## Open points for the product owner

- Is it acceptable that `docs/PRD.md` (public repo) names the gateway, programme and the price list? If not: neutralise the text, and decide whether to purge git history, or make the repository private (Pages from a private repo needs a paid GitHub plan).
- Edit the `DENY` list in `tools/denylist.mjs` if other names must never ship.

## Consequences

- The public site can be shown to anyone; internal workshops can use the same code with an internal pack.
- The denylist scans the site (`src/`, `data/`, `index.html`, `404.html`) and, since PRD v1.2, `docs/` as well.
