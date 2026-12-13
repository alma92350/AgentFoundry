# Roadmap: extensions to the pre-meeting report use case (m12)

Author: almaatla. Status: all six extensions are built (each heading below says so). Each extension is one pull request with its own tests. Order is by learning value per effort. All content stays synthetic and generic.

## E1. The template changes mid-run (built)

- **Learner story:** the expert refines the report template over time. Halfway through a run the template changes, and a rigid workflow keeps filling the old one while an agent with the shared notes file adapts.
- **Engine change:** new ambient event `template_changed` with `pressure`-style timing (it only applies to cases after a given index, via a new optional event field `fromCase`); reducers `shared_notes` and `eval_set`; a workflow core is hit hard, an agent less.
- **Data and strings:** event, `exp.*` strings (en, fr), SITE entry `think`, a new reference build `agent_notes_template` (passes) and a case in `workflow_rigid` (fails).
- **Tests:** event odds by core and by notes card; `fromCase` never applies before its index; the X-ray names the changed template; reference builds pass or fail as expected.
- **Risk:** `fromCase` touches the deck builder, so golden traces change for m12 only.
- **Size:** medium. Do first: it makes the "refined over time" requirement playable.

## E2. Claim misattribution as a real event (built)

- **Learner story:** a claim checker matches each claim to the company and contribution number that made it. When work is split among helpers, a claim can be pinned to the wrong company.
- **Engine change:** `false_attribution` stays for the other missions; m12 uses its own `claim_to_wrong_company`, with a new event field `perSplitBp` (each explorer sharing the reading adds to the chance, because hand-overs can lose who said what) and the reducers `verifier` and `register`. (Built without a new tag: the status register's existing `register` tag does the work.)
- **Data and strings:** event, strings, a note in the `verifier` card's `breaks` text.
- **Tests:** more explorers raise the chance; the verifier and register lower it; the X-ray names the wrong company.
- **Risk:** the verifier already has many roles; keep its text short (the explanation limit is 260 characters).
- **Size:** small.

## E3. A confidential lane (built)

- **Learner story:** an isolated agent does only the patent analysis and never sees raw contributions, only the database summaries. Compare it with one agent that holds everything.
- **Engine change:** Built as a card `confidential_lane` (family identity, tag `lane`, 30,000 extra input tokens per case for the second agent) and a new capability flag `mixed` (confidential context and outside text in the same agent). The hostile-contribution events and `context_in_report` require `mixed`, so with a lane they find no way in; the trifecta warning needs `mixed`. The patent search still sends queries from the lane, so `context_in_query` still applies. The flow does not draw a second core: the lane shows as a card that explains the split.
- **Data and strings:** card, strings, warning text change, new reference build `lane_split` that passes with fewer controls.
- **Tests:** the warning appears for one core and disappears with the lane; `context_in_report` and `injected_contribution` odds drop with the lane; cost goes up by one core.
- **Risk:** the warning logic is shared with m08 and m10; extend it, do not rewrite it.
- **Size:** large. Needs a blueprint change and a flow placement for a second core.

## E4. Patent search as its own risk and cost (built)

- **Learner story:** each explorer sends its own searches, so five explorers are a budget question as well as a leak question.
- **Engine change:** Built as a mission field `queryMicro` (cost of one search, 0.2 credits in m12) that every explorer pays on its own, and a new card `query_cache` that removes half of the repeats (`QUERY_CACHE_SAVES_PCT`). It is a mission field, not a card field, so other missions' costs do not change. The existing `perExplorerPct` leak scaling stays, and the cache does not touch it.
- **Data and strings:** card, price row in `prices.json`, strings, one reference build `team_cached_search`.
- **Tests:** cost grows with width and falls with the cache; the debrief shows search cost; leak chance unchanged by the cache.
- **Risk:** prices are shown on the prices screen; add the new row to its test.
- **Size:** medium.

## E5. Red-team play for m12 (built)

- **Learner story:** an instructor plants a hostile contribution (fake or hacked account) in a chosen case, then compares which builds survive.
- **Engine change:** none in the simulator (`inject` already forces an event onto a case). Built as: the instructor's "plant an event" picker lists the mission's own events first (deck, then ambient) and shows what each looks like in real life; the red hand always holds the attacks the mission is built around (`missionEvents`, `eventsForPicker`, `drawHand(…, mission)`).
- **Data and strings:** picker entries and strings (en, fr).
- **Tests:** the picker lists both events for m12 only; a forced case ends as the event says for each reference build.
- **Risk:** low. Keep the red-team screen unchanged for other missions.
- **Size:** small.

## E6. "Your real pipeline" export (built)

- **Learner story:** the winning m12 build becomes a checklist (fetch, unzip, extract, database, analysts, claim check, two reports, controls) that a standards expert can map onto their own setup.
- **Engine change:** none. Built as: an optional mission field `pipeline` (stages, each with the cards that fill it) and `pipelineLines` in `src/export/usecase.js`, which maps the build onto the stages and lists a stage with none of its cards as missing, with the cards that could fill it. Only m12 has one.
- **Data and strings:** a `pipeline.*` string family (en, fr) and an order for the steps.
- **Tests:** the export contains one line per card in the right order; a missing control is listed as "not in this build"; no real names, hosts or keys in the text (the denylist and secrets scan already cover this).
- **Risk:** the export is shared; add the section only for m12.
- **Size:** small.

## Order and dependencies

E1 and E2 first (small data and engine additions), then E5 and E6 (no simulator change), then E4, then E3 (largest). Each is one PR, merged after its tests pass; none blocks another.
