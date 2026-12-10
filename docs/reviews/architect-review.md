# Senior software architect review of the development plan

Reviewed: `docs/DEVELOPMENT_PLAN.md` draft v0.1 against the PRD. Verdict: **approve with changes**. All required changes are built into plan v1.0.

## Verdict

The structure is sound: a pure engine with no DOM, data in JSON, hash routing and Node tests. The draft, though, built the full engine before anything was playable, which inverts the PRD's "thin slice first, test on colleagues" rule. It had no effort estimates and no definition of done. It also listed public exposure as a risk, when it is a blocker that must be settled before the first deploy.

## Required changes and how they were resolved

| # | Required change | Resolution in plan v1.0 |
| --- | --- | --- |
| 1 | Public exposure is a blocker | Hosting ADR as a P0 gate; public and internal content packs; denylist in CI (§2.4, §5, §6) |
| 2 | Vertical slice before the full engine | P1 is now the slice for missions 0, 3 and 10, with a playtest gate; engine generalisation moved to P2 |
| 3 | Effort and definition of done | Effort column and definition of done for every phase (§4) |
| 4 | Determinism rules | Keyed sfc32 sub-streams, integer arithmetic, sorted iteration, lint ban on `Math.random`/`Date`, versioned traces, share URL (§2.1) |
| 5 | Data schemas and validation | JSON Schema 2020-12, shared validator, reference builds in CI, mission template (§2.2) |
| 6 | Persistence | Namespaced keys, saveVersion with migrations, export and import |
| 7 | Rendering and performance | SVG driven by the trace, luck computed in a worker, performance budget, bench in CI (§2.3) |
| 8 | Testing pyramid | Unit, property, golden, reference builds, Playwright and axe on the assembled site |
| 9 | CI/CD to `gh-pages` | Single workflow; job-scoped `contents: write`; concurrency; minimal `_site`; `.nojekyll`; relative URLs; cache stamp; 404 redirect; pinned actions (§3) |
| 10 | Security | CSP, no eval, textContent only, imports validated, gitleaks (§2.4) |
| 11 | Team mode needs a server | Recorded as a deviation from R9, needing sign-off; level 4 added to P6; P7 marked as not on Pages |
| 12 | Accessibility and languages from the slice | Moved into P1 (§2.5) |
| 13 | Audio placement | Event-bus subscriber, never imported by the engine; P5 |
| 14 | PRD items not covered | Mapping table in §4 |

## Open risks noted

- The hosting answer may not arrive before the workshop date.
- Balance tuning may take longer than coding.
- Price and model data goes stale: retirement dates fall within weeks.
- Drag interaction on projectors and tablets.
- A coding agent may introduce non-deterministic or unsafe patterns; lint and CI are the guard.
- Without a server there is no automatic results sheet across players.
