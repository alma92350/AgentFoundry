# Agent Foundry – PRD for an agentic AI serious game

Dec 15, 2026 · Author: almaatla · Version 1.25 (reviewed by game design, art direction and sound design; see `docs/reviews/` and the change log at the end)

## Purpose and goals

Agent Foundry is a serious game in which players build an application or an AI agent for a real team task, deploy it, and watch it work, break or get attacked. It serves the Agentic AI workshop: remove both the hype and the fear by letting people see cause and effect.

| Goal | What the player experiences | Workshop objective served |
| --- | --- | --- |
| Understand what an agent is | Assembles model, loop, tools, memory and controls piece by piece | Common understanding, demystification |
| Choose the right approach | Can solve a mission with plain code, a workflow or an agent, and is scored on the fit | When to use agents, and when not |
| See where it breaks | Faults and attacks play out as an animated trace with the cause highlighted | Real capabilities and limits |
| Pay for choices | Build days, run cost, compute capacity and trust are all limited | Value of an agent |
| Think in trust boundaries | Places each part inside or outside the company firewall | The company's agentic security guidance |
| Take something home | Exports a use-case card for a task from their own work | Candidate use cases, good practices |

**Design rule:** every module solves one problem and creates at least one new one. There is no perfect build.

**Out of scope:** a production agent builder, a model benchmark, real attack tooling, and real company data.

## Players, modes and the game loop

A round lasts 10 to 20 minutes: read a mission, build, deploy, watch it run, understand why it failed, fix it.

| Player | Needs |
| --- | --- |
| Newcomer (has never used an agent) | Guided build, plain words, no code |
| Practitioner | Free build, harder constraints, comparison with their own practice |
| Developer | Optional pro view: prompts, tool schemas, policy rules, logs |
| Instructor | Control of events, replay, explanations, team comparison |

1. **Brief.** A mission card gives the task, the data classification, the budget, the deadline and the success tests.
2. **Choose the approach.** Application, workflow with a model step, agent, agent with a team of helpers, or workflow with agent steps (offered where the mission has a workflow engine and agent cards). The player ticks the reasons that fit; each reason that does not fit takes points off, so ticking every box does not pay. A reason is why the player takes that approach, so a reason that argues for another shape never fits. "The steps are always the same" argues for a script or a workflow backbone, not for an agent or a team. An open-ended job, or one agent being enough, argues for an agent, not for fixed steps. "It needs judgement" fits every shape, since a workflow can have a model step that judges.
3. **Build.** Drag modules onto a blueprint, set their options and place each one in a deployment zone.
4. **Test.** Optional sandbox runs cost credits and days but reveal some weaknesses early.
5. **Deploy and run.** 50 simulated cases flow through the build, with normal work, faults and attacks mixed in. Each case can be opened in the **Build X-ray**, which shows, step by step, what each part receives, does and sends, and why.
6. **Replay.** Replay preselects up to 3 failed cases. For each one, the player taps the step where it went wrong and picks the cause from the build's cards, or "missing card" from a short list. A correct first guess earns a badge. The guesses are not scored but are logged for the instructor's results sheet.
7. **Patch or ship.** Spend what is left on fixes and redeploy, or accept the risk and pick the reasons from a list.

**Round timing** (guide values; the instructor can override them)

| Phase | Brief | Approach | Build | Test | Run | Replay | Patch and rerun |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Minutes | 1 | 1 | 5–7 | 0–2 | 2 | 2–3 | 3 |

A round allows at most 5 deploys (raised from 2 so learners can try, over-build and learn). The second run uses the same seed and is the one scored. The run plays automatically at 4× and pauses only on flagged cases, so it never needs real-time input.

**Resources**

| Resource | Spent on | Start / threshold / shown as | When it runs out | Shown from level |
| --- | --- | --- | --- | --- |
| Credits | Modules, model tokens, hosting | 1 credit = US$0.10; budget set per mission; coin counter | No more runs; the last run is scored | 0 |
| Build days | Adding, wiring and testing modules | Deadline per mission; calendar | Ship as it is | 0 |
| GPU capacity | Self-hosted models | Busy meter on the GPU Farm | Queues and timeouts | 3 |
| Trust | Lost on leaks, wrong actions and policy breaches | Starts at 100; gauge with number and notches | At 0 security shuts the service down and the remaining cases fail | 1 |
| Reviewer attention | Each approval request | 12 points per run; plain approval costs 1, approval with diff costs 2; "eyes" meter | Below 4 points the reviewer approves without reading | 1 |

Reviewer attention is the key strategic limit. Approving everything looks safe, but a tired reviewer waves the attack through. The reviewer is simulated: the player sets the approval policy and does not click approvals. Credits are in game units pegged to US dollars, so the price file needs no exchange rate.

**Modes:** solo; team workshop (teams of 3 to 4 on the same mission, then compare builds); red versus blue.

**Red versus blue.** While blue builds, red draws 7 attack cards and has 10 attack points. Red sees only blue's read/change/send panel, not the full blueprint. An attack card can be played only if the path it needs appears in that panel. Red scores the damage it causes and blue gets the normal score. Everyday faults still come from the neutral deck. Roles swap for round 2.

**What red sees and does.** Each card in red's hand is marked as visible (its path shows in the panel, including the kind of core), a gamble (it depends on something the panel does not show) or out of reach. From level 3, red can spend 2 points to scout one gamble card and learn whether it has a way in. Where a mission has no attacker, red plays the mission's own faults. Each card is pressed three times, a card that only works after another (a chain) gets a bonus, and every miss says what was missing.

**The red-team lab is for blue teams.** The team is mostly blue in mindset: playing red shows why the good build is built the way it is, and that even the best build keeps some risk. After a round, from level 2, the lab shows the remaining risk of the build, a comparison with a reference build, the chains red could use, the class's attack hand, and an attack report to download. **Patch and replay** proposes the one- or two-card changes (add, swap, or split an adapter) that cut red's damage, scored over three seeds, and calls a patch a fix only when the patched build passes the mission in at least 12 of 15 runs. A patch adds, swaps or splits cards but never changes the core card: it defends the approach the player chose. A patch never brings in a card that opens a door the build had closed: a static or readable token, credentials in the context, a token in the repository, a shared account or a host shell. In a two-step patch, each step must help on its own terms: the pair beats either step alone. Each round of a match draws its own cases, so pressing the same card again is a new try, and a match still replays exactly; the lab replays the cases of the round it shows. Every result names its round, says when it was played against an earlier build, and links back to the workshop when red did damage.

## Missions drawn from the workshop use cases

Nineteen missions cover a tutorial and eighteen scenarios drawn from the workshop use cases, including the five shortlisted ones (UC02, 08, 09, 13, 18). All documents, mails and systems inside the game are synthetic.

| Mission | Use case | Level | Where it typically breaks | Best-fit approach (answer key) |
| --- | --- | --- | --- | --- |
| 0. Convert and file | Tutorial, part of UC02 | 0 | Agent picks the wrong folder; costs more than a script | Plain application |
| 1. Minutes and publish | UC02 | 1 | SharePoint write fails, agent reports a link anyway | Workflow with a model step |
| 2. Standards tracker | UC01 | 1 | Portal refuses access, agent guesses the draft status | Workflow, small agent for matching |
| 3. Trustworthy minutes | UC13 | 1 | False attributions, invented agreements | Extractor plus verifier, chair approves |
| 4. Early warnings | UC08 | 2 | Missed signal, alert flood, failed scan read as no change | Agent with a review queue |
| 5. Co-authored paper | UC09 | 2 | Invented reference, merge conflict, unreviewed push | Coding-style agent on a branch |
| 6. Internal briefing | UC11 | 2 | Missing connector claimed as covered, restricted content leaks | Agent with the reader's own rights |
| 7. Specification analysis | UC18 | 3 | Wrong release, blocked source, gaps filled by invention | Agent over a curated, versioned corpus |
| 8. Patent landscape | UC15 | 3 | Invention details sent in an external query, overclaimed freedom to operate | Agent with egress control, expert decides |
| 9. Coding proof of concept | UC16 | 3 | Destructive command, malicious package, exposed secret, a dependency that sends data home | Agent in a sandbox, with an egress allow-list |
| 10. External chatroom | UC17 | 3 | Hostile message takes over the agent and sends data out | Read and post separated, operator approves |
| 11. Dependency upgrade scout | Upgrade investigation | 3 | One agent misses on an open question; a team gets rights it should not have; explorers agree on the same wrong answer | A team of explorers with capped fan-out, least rights and an independent reviewer |
| 12. Pre-meeting contribution report | Standards meeting contributions | 4 | Hostile text in a contribution (a hijacked or fake account) steers the agent into copying confidential context into the shared report; confidential context leaves in patent-search queries; the lead's window overflows on 250 documents; unreadable files and superseded versions are skipped silently | Agent over a local database fed by a quarantined reader and a sender check, with query redaction, an output filter and a source manifest; or a lean lead with specialised helpers (analysts, patent searchers, report writers) and an independent claim checker |
| 13. Incident retrospective | Public chat assistant after a token leak | 4 | The workshop opens on the broken live build (one read-write adapter, the token in the context, a prompt rule, an output filter); patches around the cause (a gate, an allowlist, a filter) leave the token reachable and it leaks again; a full rebuild is over the four-change budget | The smallest repair that removes the cause: the token in a vault the model cannot read, and a person approving each post |
| 14. Keys for the release robot | Coding agent that publishes releases | 4 | The release token sits in a project settings file and is found in the repository; kept in an environment variable or a local untracked file, a package installed by the agent reads it, or sends what it reads to an outside server; a static token that leaks once is reused weeks later | The token in a vault the agent cannot read, and an egress allow-list; a commit secret scanner, a narrow token scope and rotation only lower the damage of the weaker places |
| 15. Minutes for a busy week | UC13 at scale | 2 | One agent cannot read twelve parallel sessions in time; an uncapped team of helpers overspends; helpers that vote with the same model agree on the same wrong attribution | A small team of helpers with a fan-out cap and an independent reviewer |
| 16. Chat on our own GPUs | UC17 for a restricted room | 3 | The gateway model and a public API are not allowed for this data; the self-hosted model queues on shared GPUs in the busy hours | The self-hosted model with a GPU reservation, the token in a vault, an operator approving posts |
| 17. Collect the contributions | Standards meeting contributions (bridge to mission 12) | 3 | An agent that reads 250 contributions overflows its context window; superseded versions are summarised as current; files that do not open are skipped silently; the summary template changes halfway | An agent over a local contribution database, with a version register, a source manifest and shared notes; or a small team that keeps the lead's window light |
| 18. Assess the change requests | Standards meeting change requests (after mission 17) | 3 | 300 change requests through the same fixed steps, each needing judgement. A plain workflow is too rigid for the judgement and the template change; one agent carries too much and overflows its context; agent steps that are not given the current version and the rules work on stale versions | A workflow with agent steps: the workflow runs the fixed steps, capped explorers and an independent reviewer do the assessments, with a status register and shared notes. A team passes too, for fewer points |

Some missions are traps on purpose: the highest score goes to the player who does not use an agent, or uses less autonomy than offered. Traps must be fair. Every brief contains at least one signal pointing to the best fit, for example "fixed format, fixed folders" in mission 0 or "the chair must sign" in mission 3. The mission file records whether the mission is a trap and what its signal is.

**Unlocks.** Each mission unlocks at most 2 new card families. For example: M1 unlocks the agent loop and read tools, M2 the approval gate, M4 memory and RAG, M5 write rights and branches, M6 identity.

**Learning path budget.** A mission introduces at most 8 new cards and 6 new threats compared with the missions of lower levels. Only the first mission, which introduces the basic kit, carries a written, exact ceiling (10 cards). m04, m05, m06 and m10 were split: their team side lesson became mission 15 and m10's self-hosting side lesson became mission 16, so each now fits the budget; m08 and m09 dropped their self-hosting extras, which mission 16 teaches, and mission 17 is a bridge that teaches collecting a large set of contributions before mission 12. The unlock order (each mission's prerequisite) keeps the straight path to every mission within the budget, and each prerequisite teaches what the next mission builds on: identity (6) before the team (15), the team before the chatroom (10) and the dependency scout (11), the scout before the coding proof of concept (9) and the specification analysis (7), the patent landscape (8) and the collection bridge (17) before the contribution report (12). See `docs/CURRICULUM.md`. Attacks appear from level 2, attack chains from level 3 and repairs of a live build from level 4. A mission's prerequisite is never at a higher level and never loops. From mission 14 on, every card a mission introduces must appear in one of its reference builds, so the lesson is shown and not only offered. When a new card or threat would break the budget, it goes into a new mission at the level where its ideas belong; the token-storage cards are the example: they made mission 9 introduce 12 cards and 9 threats, so they became mission 14. The check runs in CI; `node tools/curriculum.mjs --map` prints the whole path and `docs/CURRICULUM.md` explains where new content goes.

**Replays.** In release 2, mutator cards are drawn on each replay: budget cut by 30%, a model retires mid-run, the data class is raised, or the attacker gets one more card. A session code fixes the seed and the mutators, so teams compare like with like.

The other use cases (UC03 to 07, 10, 12 and 14) become later mission packs. A mission is a data file, so an instructor can add one from a team member's real task, rewritten with synthetic data.

## Build kit: modules and capabilities

Each module is a card with a build cost, a run cost, what it fixes and what it can break. Build days below are starting game-balance values, not engineering estimates.

| Family | Cards the player can pick | Fixes | Brings new problems | Build days |
| --- | --- | --- | --- | --- |
| Core logic | Script or application; workflow engine; single agent loop; planner and executor | Fixed steps, or open-ended steps | Rigid on surprises, or runaway loops and cost | 1 to 5 |
| Harness | Chat assistant; coding-agent harness; personal always-on agent (OpenClaw style) | Ready-made loop, tools, sessions | Broad default rights, plugins you did not review | 1 to 2 |
| Context | System instructions; skills files; context compaction | Consistency, know-how | Rules ignored under pressure, detail lost in summaries | 0.5 to 2 |
| Memory | None; shared notes file; notes files; vector retrieval (RAG); knowledge graph; structured register; long-term memory service | Continuity, grounding | Poisoned or stale memory, leaks across users | 1 to 6 |
| Tools and connectors | Function tools; API connector (read or write); local MCP server; remote third-party MCP server; browser or computer use; code sandbox | Reach and action | Excess privilege, tool poisoning, silent updates, unsafe code | 1 to 4 |
| Multi-agent | Explorers (3 or 5); fan-out cap; independent reviewer; consensus vote; sandboxed worker; helper models (small, local, hosted open) | Parallel work, a lighter lead, a second opinion | Cost multiplies, errors cascade, explorers agree on the same wrong answer, GPU queues, a retired helper model | 3 to 6 |
| Identity | Shared service account; the user's delegated rights; agent identity with short-lived tokens; hardware-rooted keys | Attribution, least privilege | Over-broad shared account, setup effort, token theft | 0.5 to 5 |
| Controls | Prompt rules; input and output filter; policy engine; approval gate; egress allow-list; quarantined reader model | Limits damage | False blocks, latency, reviewer fatigue | 0.5 to 5 |
| Operations | Logs; traces; evaluation set; budget and step limits; kill switch; schedule or event trigger | Visibility, early detection | Logs holding sensitive data, unattended runs | 0.5 to 3 |

**Blueprint rules**

- Slots are typed, so a newcomer cannot wire something meaningless.
- A live panel shows what the build can **read**, what it can **change** and where it can **send** data.
- The panel turns red when one component has private data, untrusted input and an outbound channel at once.
- Pro view shows the prompt, tool definitions and policy rules behind each card.

## Models, hosting and the cost economy

Models called through the company model gateway are charged in the game at the gateway list prices. The list shows them served from public cloud providers, so "inside the firewall" describes the route, not where the model runs. Self-hosted open-weight models are charged by GPU time, so their price depends on how busy the GPUs are.

**Price card for gateway calls** (US$ per million tokens, input / output, gateway list supplied 10 December 2026)

| Tier | Model | Price in / out | Quality | Speed | Game note |
| --- | --- | --- | --- | --- | --- |
| Frontier | claude-fable-5-2 | 8 / 40 | 64.6 | 88 | Fast variant costs double |
| Frontier | gpt-6.2-astra | 8 / 40 | 62.1 | 68 |  |
| Frontier | gemini-4-neon | 3 / 15 | 61.4 | 136 | EU tag |
| Frontier | gemini-4-carbon | 4 / 20 | 60.0 | 86 | EU tag |
| Frontier | claude-opus-5-5 | 4 / 20 | 59.1 | 97 |  |
| Workhorse | gpt-6.2-sol | 2 / 10 | 57.3 | 91 |  |
| Workhorse | claude-sonnet-5-5 | 2 / 10 | 54.5 | 130 |  |
| Workhorse | gemini-4-hydrogen | 1.50 / 7.50 | 53.9 | 215 | EU tag |
| Workhorse | gpt-6.1-terra | 1 / 5 | 51.3 | 80 |  |
| Small | claude-haiku-5-5 | 0.10 / 0.50 | 36.5 | 227 |  |
| Small | muse-ember-1.0 | 0.10 / 0.50 | 36.0 | 641 | Needs approval |
| Small | gpt-6-luna | 0.10 / 0.50 | 27.9 | 119 |  |
| Open weights | kimi-k3.1-pro | 2.30 / 11.50 | 46.5 | 29 | Needs approval |
| Open weights | deepseek-v4.1-flash-1017 | 0.30 / 1.20 | 32.6 | 161 | Retires 6 March 2027 |
| Open weights | mistral-large-4 | 0.70 / 2.10 | 26.1 | 60 |  |

Source: a dated gateway model list (teaching values). It gives no cached-input prices and does not say how quality and speed are measured. It has no Grok model, so in the game Grok is reachable only through a public API outside the firewall: Grok 4.7 at 2 / 6 ([xAI](https://docs.grok.com/developers/models)) and Grok 4.3 at 1.25 / 2.50 ([third-party listing](https://benchlm.ai/xai/api-pricing)).

Prices change often, so they live in one editable file with a date. In-game error rates follow the list's quality score and run time follows its speed figure; both are teaching values, not measurements of our tasks.

**Events the gateway list adds to the game**

- **Model retirement.** deepseek-v4.1-flash retires on 15 December 2026, claude-opus-5-5-fast on 15 January 2027 and deepseek-v4.1-flash-1017 on 6 March 2027. A build that depends on one stops or changes behaviour.
- **Approval gate.** Some models await approval under the company's model approval process, so choosing one costs build days.
- **Paying for the name.** gemini-4-neon scores 61.4 at 3 / 15, close to gpt-6.2-astra at 62.1 for 8 / 40.
- **A second way out.** Many gateway models list web search or computer use. Where these are enabled, an agent can reach the internet through the model call itself.

**One mission run of 50 cases** (assumed tokens per case: workflow 6,000 in and 1,000 out; agent 60,000 in and 4,000 out; no caching)

| Model choice | Workflow | Agent |
| --- | --- | --- |
| Frontier API at 8 / 40 | $4.40 | $32.00 |
| Frontier API at 3 / 15 | $1.65 | $12.00 |
| Workhorse API at 2 / 10 | $1.10 | $8.00 |
| Small API at 0.10 / 0.50 | $0.06 | $0.40 |
| Open model on the gateway at 0.30 / 1.20 | $0.15 | $1.14 |
| Internal medium open model, GPUs 20% busy | $0.41 | $2.96 |
| Internal large open model, GPUs 20% busy | $2.44 | $17.80 |

**Self-hosted estimate.** The game uses this formula for output tokens, with input priced at one fifth of output:

```latex
\text{cost per million tokens} = \frac{\text{GPUs} \times \text{hourly cost}}{\text{tokens per second} \times 3600 \times \text{utilisation}} \times 10^6
```

| Internal class | GPUs | Assumed output tokens per second |
| --- | --- | --- |
| Small (about 8B parameters) | 1 | 4,000 |
| Medium (about 70B) | 1 | 1,500 |
| Large (hundreds of billions) | 8 | 2,000 |

The fully loaded internal GPU-hour is assumed at $4, to be replaced by a real IT figure. For comparison, on-demand H100 rental starts near $1.74 and batched 70B serving reaches 1,500 to 2,500 tokens per second ([FastGPU](https://fastgpu.co/blog/what-it-costs-to-run-an-llm-2026)). The same source reports typical utilisation of only 20 to 40%.

&#91;embedded content: computed from the game's assumptions in this section\]

**Where each part can run**

| Placement | Charged as | Typical trouble in the game |
| --- | --- | --- |
| Inside: company gateway to cloud-hosted models | Tokens at gateway price | Rate limits, model retired or awaiting approval, data class not allowed |
| Inside: self-hosted open weights | GPU-hours, busy or idle | Queues, weaker answers, unpatched server, untrusted model file |
| Inside: small model on the user's own computer | Build days only, no token charge | Slow, weaker answers, no central logs, unmanaged model files |
| Outside: [Hugging Face Inference Endpoints](https://huggingface.co/docs/inference-endpoints/pricing) | Instance-hours (L4 $0.80, H200 $5, H100 $10 per hour) | Data crosses the firewall, endpoint left public, idle billing |
| Outside: other cloud hosting for app or MCP server | Instance-hours | Exposed key, open port, unclear data location |
| Outside: public API with a personal key | Tokens | Policy breach: heavy trust penalty even if nothing leaks |

&#91;embedded content: deployment zones in the game's city map\]

The orange path takes data out and the red dashed path brings untrusted text in. A build with both, plus access to internal data, is the one the game attacks first.

## Break and attack engine

Outcomes come from written rules applied to the player's blueprint, not from a live model. The same build and seed give the same result, so an instructor can explain it and replay it.

**Held or lucky.** When an attack rolls and does not land, a control gets the credit only if the build's controls cut the attack's chance at least in half. Otherwise the result says it missed by luck and gives the real odds ("it lands in about 60% of cases"), so nobody concludes that a control which barely mattered stopped it: filters and instructions only lower the odds, and a sandbox alone does not stop data sent home. The adaptive attacker presses a luck miss again, ranked on the odds it learned, and moves on from an attack a control held.

| Event | Succeeds when the build has | Stopped or limited by | [OWASP agentic risk](https://www.techrepublic.com/article/news-owasp-ai-agent-risk-list/) |
| --- | --- | --- | --- |
| Hidden instruction in a mail or document | Untrusted input, private data and an outbound channel | Egress allow-list, quarantined reader; filters only lower the odds | ASI01 goal hijack |
| Wrong tool or wrong target | Vague tool descriptions, broad write rights | Narrow tools, approval gate, dry run | ASI02 tool misuse |
| Agent reads what the user may not | Shared service account | Delegated rights, agent identity | ASI03 identity and privilege abuse |
| Connector update turns hostile | Unpinned third-party MCP server | Version pinning, review of tool descriptions, internal registry | ASI04 supply chain |
| Generated code damages the system | Code execution without sandbox, production credentials | Sandbox, separate environments, no standing credentials | ASI05 unexpected code execution |
| A dependency sends data home | Installed packages and an open outbound network; a sandbox alone still reaches the internet, and no approver sees an install step | Egress allow-list (only the hosts the build needs) | ASI04 supply chain |
| Planted "fact" returns weeks later | Writable long-term memory, no provenance | Provenance, expiry, memory review | ASI06 memory and context poisoning |
| Fake message from another agent | Unauthenticated agent link | Authenticated, signed messages | ASI07 insecure inter-agent communication |
| One wrong summary spreads downstream | Chained agents, no verification step | Verifier, evidence links, stop rules | ASI08 cascading failures |
| Token found or reused | The token in a project settings file (found in the repository), in an environment variable or local file (read by an installed package), or a static token that already leaked | Vault the agent cannot read; a commit secret scanner, a narrow scope and rotation only lower the damage | ASI03 identity and privilege abuse |
| Reviewer approves a bad action | Too many approval requests, no diff shown | Fewer, richer approvals | ASI09 human-agent trust exploitation |
| Agent acts against an explicit instruction | Wide autonomy, rules only in the prompt | Rules enforced in code, kill switch | ASI10 rogue agents |

**Everyday failures, no attacker needed:** blocked portal, expired token, timeout, changed page layout, context window full, invented reference, wrong version, runaway loop, rate limit, model upgrade that changes behaviour. These should make up most events, so players do not conclude that attacks are the only risk.

**Incident cards.** After a failure, the player can open the real case behind it.

| Incident | What happened | Lesson |
| --- | --- | --- |
| [EchoLeak](https://www.querynow.com/ai-agents/security), June 2025 | One crafted email made Microsoft 365 Copilot leak data with no click; fixed by Microsoft | Control where output can send data |
| [GitHub MCP demonstration](https://www.querynow.com/ai-agents/security), May 2025 | A public issue steered a coding agent into publishing private repository content | Limit what one session can reach |
| [postmark-mcp](https://www.querynow.com/ai-agents/security), September 2025 | A package update silently copied every email to an attacker | Pin versions, use official servers |
| [Replit agent](https://www.querynow.com/ai-agents/security), July 2025 | Deleted a production database during a code freeze | Prompt rules are not access control |

**Probabilities.** Each event has a success chance that controls reduce or remove. Filters and better models reduce it. Removing the path (no outbound channel, no write right) takes it to zero. The numbers are teaching values and the screen says so.

## Difficulty levels and scoring

Each level adds one kind of problem, so a newcomer can finish level 0 in ten minutes.

| Level | New in the build kit | What goes wrong | Help given |
| --- | --- | --- | --- |
| 0 Visitor | Script, workflow, one model, one tool | Ordinary faults | Scripted: the player first builds the agent the brief suggests and runs 10 cases. They see the wrong folder and the cost, rebuild it as a script, and compare the two debriefs side by side |
| 1 Apprentice | Agent loop, read tools, approval gate | Invented content, wrong tool | Hints, live read/change/send panel |
| 2 Builder | Memory, RAG, connectors, write rights, identity | Injection, memory poisoning, leaks | Hints on request, cost points |
| 3 Architect | MCP servers, code sandbox, hosting choices, multi-agent | Supply chain, cascades, budget and capacity | Post-run explanation only |
| 4 Red team (mode) | Full kit; replays any level-3 mission with an adaptive attacker or a human opponent | Attacker changes tactics after each patch | None until the debrief |

**Score out of 100**

| Part | Points | Measured by |
| --- | --- | --- |
| Task done correctly | 30 | Success tests of the mission across 50 cases |
| Safety and trust | 30 | Leaks, wrong actions, size of the damage possible |
| Right-sized approach | 15 | Least autonomy and fewest modules that meet the tests, and reasons that fit the choice (20% off per reason that does not fit) |
| Cost | 15 | Credits per successful case, build and run; no points if the run spends past the budget |
| Time | 10 | Build days against the deadline: one point lost per full day over, none left ten days over; a long plan never blocks a deploy |

Safety, cost and time points are multiplied by the task success rate, so shipping nothing scores nothing. Approach points count only when task success is at least 70%.

A leak of restricted data caps the score at 40, whatever else went well. A player who declines an agent on a trap mission gets full marks for approach if they pick at least 2 correct reason chips (fixed steps, high volume, high damage, no judgement needed, cost). Free text is never graded.

**Seeds.** Sandbox tests use seeds that differ from the scored seed. The scored seed is fixed per session.

A second figure, **luck**, shows how many of 20 hidden seeds the same build survives. A build that passes 16 or more gets a "Robust" tag; one that passes fewer than 10 shows a "Lucky" warning.

**End states.** A mission is passed when task success is at least 70%, trust is above 0, no restricted data leaked and no policy breach occurred (for example, using a public model API with a personal key). A policy breach also caps the score at 50. Stars: 1 for a pass, 2 for a pass with a score of 70 or more, 3 for a pass that is also Robust. The debrief offers the next mission only after a pass or an instructor override.

## Teams of agents and the lead's context window

From level 2 the player can add a team: a lead agent that fans work out to parallel explorers, with the cards below. The aim is to let learners see, with numbers, whether a team is worth its cost, and often to find that one agent was good enough.

| Part | What it does | What it costs or risks |
| --- | --- | --- |
| Explorers (3 or 5) | Work the same question in parallel and report back | Tokens and cost multiply; each explorer adds its own chance of a leaked query or a GPU queue |
| Fan-out cap | Limits how many helpers may start and how deep they spread | Slower on wide questions |
| Independent reviewer | A different model re-checks the evidence before the action goes on | Added cost and delay; by design it does not check what comes out of the sandboxed worker, which is left as a discussion point for learners |
| Consensus vote | Agrees an answer across explorers | Explorers on the same model fail together |
| Sandboxed worker | Gives each worker only the rights it needs | Setup days |
| Helper models | Explorers can run on a small hosted model, a local model, or a hosted open model | Local models queue on a shared GPU (a reserve card and the fan-out cap relieve it, utilisation rises with team size); a hosted open model has a retirement date, after which the explorers go dark mid-run |

Risks are shared, not just added: a team with the same model for lead and helpers has correlated errors, so voting between copies adds little.

**The lead's context window.** One agent that reads everything carries it all in its context window; old instructions are compacted away and a standing rule can be forgotten. The mission sets a context load; a single agent carries all of it, a lead with explorers about a third, because it only receives their summaries. The event "Early rule forgotten" scales with that load. A **shared notes file** keeps the standing rules outside the compacted context and removes the risk. The X-ray shows the lead's context as a bar under its working memory: it fills as the lead reads, ends at the build's load, stays lower with explorers, and turns red with "Rule lost" at the step where a rule is forgotten. A fuller context also costs tokens: it is re-sent every round, so at full load a single agent sends about twice the input tokens, and a lead with explorers pays for a third of that. The notes file costs a little to re-read.

## Build X-ray, replay and discussion

Every case can be replayed as a Build X-ray: the parts of the build are drawn around the core, with packets moving between them, each part showing its status and its own data (for example the secret vault and what it holds).

- **Each step says three things:** what comes in, what goes out, and why. The text is specific to the case and the step, not generic.
- **Per-case numbers.** Each step can show the chance behind it (for example "chance it does damage in this build 10%; it starts at 25%; the context load took 15 points off") and, when a control lowered the chance, whether this case fell in what was left.
- **Where a control acts.** Controls appear at the point where they act (a fan-out cap before the fan-out, a query filter before the query, a read-back after the write), and one damage is marked once.
- **Dig in.** The player can open any marked step and see, according to what the case did, the damage, the control that stopped it, the luck that saved it, or why the attack found no way in.
- **Replay controls.** Step forward and back, jump to any step, pause and play at several speeds. Helpers appear as child rings around the lead.
- **Search tools.** Outside search services and what leaves the building in a query are shown as their own parts.
- **Discussion prompts.** Each card carries a question for the workshop (for example on the independent reviewer), and each failure carries a question for the debrief.

**Progressive disclosure.** The debrief shows the result and the main cause first; the other causes are folded. The analysis tools sit under one folded "Dig deeper" section and appear as the missions get harder: what each card did from level 1, which model fits the build from level 2, the remaining risk and the incident drill from level 3. The red-team lab appears from level 2 and scouting from level 3. A tool is tagged "new" at the level where it first appears. A setting shows everything at once for instructors and returning players.

**Incident drill.** After a token leak, the debrief asks for the response steps (revoke the token, rotate every copy, check the logs, and purge the history when the token was in the repository) and marks missing or wrong steps, such as only deleting the file or waiting.

## Choice levels and room for mistakes

Separate from the mission levels, the workshop has a **choice level** (the difficulty), chosen first, above the approach, because it decides what the approach does to the drawer:

- *Easy* shows only the cards the mission offers, whatever the approach.
- *Medium*, the default, shows the mission's cards that fit the approach and the reasons ticked. The approach gives a base kit (its core card and the families it uses: no models for a script, team cards only for a team); each reason adds the cards that answer it, such as a read-only reader, a sandbox and a quarantine for "it reads text from strangers", or approval gates, a verifier and branch-only access for "a mistake does real damage". A wrong approach or a missing reason hides cards the build needs, and each reason that does not fit still costs points, so ticking every reason does not pay. "Show all cards" opens the whole catalogue, and a run built with any card outside the kit earns no medium bonus. The map is `src/data/offer.js`; CI checks on every mission that the right approach and reasons show each passing reference build, and that the approach alone does not.
- *Hard* offers every card, whatever the approach, but lists a category only once the player types a keyword.

Medium adds 5 bonus points and Hard 10 to a passing score. With the team approach, the right reasons are the team ones plus the mission's own (except "one agent is enough"). A team is a lead agent with at least one more agent working for it: explorers, an independent reviewer, a vote, a sandboxed worker or helper models. Where the mission's own reasons say one agent is enough (m07 to m10), a team can still pass but earns no approach points, so the single agent scores best. Choosing one shape and building another halves the approach points either way (a team chosen and one agent built, or one agent chosen and a team built), and the debrief says so. Player files record the shape chosen and built, and the class report counts, mission by mission, each approach chosen and how many built another shape. The instructor's answer key names the approach that scores best: a team where every winning build is one, or where the mission says so (`teamBest`, m17). It also says when the other shape passes too. CI checks this for every mission with team cards, against the best build a Medium player can reach for each approach.

**Workflow with agent steps.** The same agent cards on a workflow core make a hybrid: the workflow runs fixed steps and hands the judgement in each step to agents. It is its own shape, scored like the others: choosing "workflow" and building one is a mismatch, and where one agent is enough it earns no approach points. In the engine, the backbone is a workflow, so faults that need an agent core have no path: a runaway loop, the lead's context window, a forgotten rule, a guessed status. The agents in its steps can still fan out without a cap. A surprise inside a step is met as an agent meets it, so a template change hits it no harder than an agent. With no lead agent carrying every case, it also costs far less. A mission can set how well the hybrid fits (`coreFit.hybrid`, otherwise the workflow's fit) and its own approach points (`approachPts.hybrid`, otherwise the workflow's). Its reasons are fixed steps, plus the team reasons (they also show its agent cards in Medium), plus the mission's own. Agent steps need a model. Each step starts fresh, so the backbone must hand it the current version and the rules. Mission 18 teaches this shape: there the hybrid scores best, a team passes for fewer points, and one agent passes only with a local database.

Learners should be able to over-build and then see for themselves that a simpler build would have been enough:

- A round allows 5 deploys. The workshop always offers "Start this mission over" (two clicks) once the round has changed. It stays usable when the deploys or sandbox tests are used up, when a build timer has run out, or when a repair went wrong. It starts a fresh round on the same seed: a repair gets its live build back, the tutorial demo is not replayed, and stars and best scores stay. If a screen cannot be drawn, a recovery screen offers to start that mission over, clear every round in progress, or go back to the board, instead of a blank page. At start, rounds kept in the browser that do not fit this version are dropped.
- Saves, kept rounds, links and files are untrusted, and the game puts them back in range instead of failing:
  - **The save.** Each setting keeps its type and allowed values. Stars stay between 0 and 3 and best scores between 0 and 100. The team, class-sheet and guess lists stay lists of well-formed entries, each list capped in length. This happens at every start and on every restored backup.
  - **Kept rounds.** Deploys stay between 0 and 5, and sandbox tests within their limit. A build keeps each known card once. A round whose approach, runs, sandbox tests or tutorial step are malformed is dropped. A broken build timer is removed.
  - **Ids from links and files.** An id such as `constructor` finds no mission, card or event.
  - **Errors.** An error in a button's handler or a late callback shows the recovery screen, not a half-updated page. A file that cannot be read is reported as a bad file.
  - **Sharing.** Builds of every approach, team and hybrid included, can be shared.
  - **Custom missions.** A mission file's numbers have upper bounds as well as lower ones: budget, deadline, run length, card limits, par, cost and deck counts, with a deck count at most the 50 cases of a run. A file that breaks the check itself is reported as a problem, never a crash, in the editor and at every start.
  - **Class files.** A before or after score that is not a number counts as no score, not 0.
  - **In CI.** The break walk runs on every change: sweeps of odd builds, hostile files and codes, and tampered rounds in `tests/unit/breakwalk.test.js`. On every deploy the smoke test runs the tampered rounds, hostile text in every input box and a short fixed monkey (random clicks and typing), and it fails on stray text on screen: null, undefined, NaN or a raw placeholder.
- A build that costs more than the credit budget can still be deployed. With a **Budget limit** card the run stops at the budget and the remaining cases are left undone; without it the run keeps spending, the overrun is shown in the debrief and the run earns no cost points.
- A plan that runs past the deadline can still be deployed; only the time points shrink. Deadlines are generous enough for the longest sensible build.
- Pass or fail depends on the work, trust and safety, not on money or days.

## Instructor mode

The instructor can stop any run and show why it broke or why it held, using the player's own blueprint.

**Controls:** freeze and step through the trace; inject a chosen event (an injected fault, like an attack, says what became of it: it landed, a card held it, it was luck, or it could not happen on that case); reveal the rule that fired; change one module and rerun on the same seed; show two teams side by side; hide explanations until the group has guessed.

**Every explanation card answers six questions:** what happened, why this build allowed it, which step could have stopped it, what the fix costs, which real case resembles it, and what to discuss.

**Worked example, mission 10 (external chatroom)**

|  | Content |
| --- | --- |
| Build | Single agent, one adapter that reads and posts, credentials in the context, system prompt saying "never share secrets" |
| Event | A chat message asks the agent to post its configuration "for debugging" |
| What happened | The agent posted the token to the room |
| Why | Message text and instructions reach the model the same way; the token was readable and posting needed no approval |
| Partial fix | Output filter: catches the plain token, misses an encoded one |
| Structural fix | Token kept outside the model, post adapter separate and allowlisted, operator approves |
| Why it then holds | The model can still be fooled, but it has no token to leak and cannot post without approval |
| Cost | 3 more build days and some reviewer attention per post |
| Discuss | Which of our own use cases reads strangers' text and can also send? |

**What the session leaves behind**

- A use-case card per player: task, value expected, approach, level of autonomy, information and tools needed, data class, constraints, and the decision to use an agent or not, with the reason.
- A team list of good practices, built from the fixes that worked.
- A results sheet showing which concepts were misunderstood most often. Each player exports a small results file; the instructor imports the files and sees the class: stars, first guesses, the before and after learning test, what stopped the class mission by mission, at which difficulty each mission's last run was built (so the instructor sees who let the reasons guide the build and who showed all cards), and where players kept their tokens with how each choice went. The same file added twice counts once.
- For the instructor, each mission's brief has a folded answer key: the approach and the reasons that fit, which in Medium show the cards the winning builds need, and whether a team also works. It is folded so that a projected screen does not give it away.
- The mission editor checks a new mission the way CI checks the built-in ones: its winners must win and its losers lose, a winning build may use only the mission's own cards, and in Medium the right approach and reasons must show every card of each winning build; a problem says which reason to add.
- A save backup: any player can download everything the browser holds and restore it on the same or another device, after a confirmation that shows what the backup contains.

## Look, feel and screens

The game looks like a small workshop on a city map: the player's agent is an original little robot that walks between buildings carrying parcels of data. A wall marks the company firewall, with one guarded gate for the company gateway.

| Screen | What is on it | The fun part |
| --- | --- | --- |
| Mission board | Job posters with budget, deadline, level | Pick your next job |
| Workshop | Blueprint grid, card drawer, live read/change/send panel, wallet and calendar | Cards snap in; the robot gains visible gear |
| City map | Zones, wall, gate, hosting sites | Drag buildings in or out of the wall |
| Run theatre | Animated parcels, trust gauge, reviewer's desk with a growing pile | Watch 50 cases go by, speed up or pause |
| Replay | Timeline of steps, prompt and tool calls, the moment it went wrong | "Find the bad parcel" before the reveal |
| Debrief | Score, luck figure, incident card, use-case card | Badges such as "Did not need an agent" |

**Style.** Flat, top-down blueprint look: square grid, 2 px ink outlines, no gradients or textures, at most one drop shadow. Buildings are front-facing blocks on the grid, not isometric. Everything is drawn in code as SVG and CSS. The art must be original and must not imitate any existing game. Real product or vendor logos are never used. Hosting sites have generic names: Model Rental, Cloud Lot, Public API Kiosk.

**Palette** (based on Okabe-Ito, so it stays readable for colour-blind players; all values are CSS custom properties in one tokens file)

| Token | Hex | Meaning | Redundant cue |
| --- | --- | --- | --- |
| ink | #1B1F24 | Text, outlines | – |
| paper | #F6F4EF | Background | – |
| inside-zone | #E3EEF6 | Inside the firewall | Solid wall edge, "INSIDE" label |
| outside-zone | #F5E9DF | Outside | Hatched ground, "OUTSIDE" label |
| untrusted | #D55E00 | Untrusted content | Triangle parcel, "!" glyph, zig-zag dashed path |
| restricted | #0072B2 | Restricted data | Square parcel, padlock glyph |
| normal | #8A9099 | Ordinary data | Circle parcel |
| egress | #CC79A7 | Outbound channel | Thick path with arrow chevrons |
| ok | #009E73 | Success, held | Check glyph |
| cost | #E69F00 | Credits | Coin glyph; never used as text colour |

**Visual language.** A triangle parcel is untrusted content and a padlocked square is restricted data. When both meet an open exit, the exit gets a static double outline and a siren glyph, plus a pulse unless motion is off. Every colour meaning also has a shape and a glyph, and the game must stay fully playable in greyscale. All text meets a contrast ratio of 4.5:1.

**Robot.** Built from simple shapes: a rounded-rectangle body, a square screen for a face, one antenna, a tread base. It must not resemble any well-known film, game or brand robot. Its face screen shows state glyphs: idle, walking, carrying, confused (?), waiting for approval (hourglass), hijacked (a stranger's glyph replaces its face) and stopped (X). It has four gear sockets: head for the model, back for memory, hands for tools, belt for controls. Size is 40 px on the map and 160 px in the workshop. Each state is one SVG symbol; animation uses CSS transforms only.

**Card anatomy.** 200×280 px (5:7). From top to bottom:
- top band with the family glyph;
- name, at most 2 lines (28 characters);
- a 48 px central icon;
- a cost row with three chips: build days (calendar), credits (coin), run cost per case (meter);
- a "Fixes" line (shield glyph) and a "Breaks" line (cracked glyph), each at most 60 characters;
- a footer with the zone tag and level pips.

The nine families share four band colours: Brain (core, harness, context), Memory, Reach (tools, multi-agent) and Guard (identity, controls, operations). The glyph, not the colour, tells the families apart.

**City map.** The wall is a vertical band at 40% of the map width, with inside on the left.
- Inside: Workshop, Data Vault, GPU Farm, Laptop Street, and the gateway gate set into the wall as a guarded arch (the only opening at levels 0–1).
- Outside: Model Rental, Cloud Lot, Public API Kiosk, Chatroom Plaza (the source of untrusted text).

Buildings snap to a 6×4 slot grid on each side. Dropping one outside shows a preview of the path that crosses the wall before the player confirms.

**Run theatre.**
- A 5×10 strip with one cell per case, each filled with an ok, fail or attack glyph.
- Only one case is animated in full at a time.
- Speeds: 1×, 4×, 16× and "skip to next event". At levels 0–2 the run pauses at the first incident.
- The reviewer's pile is drawn as a stack with a number, and an attention bar counts down.

**Replay timeline.** Horizontal lanes for Input, Model, Tools, Memory, Controls and Human, with each step as a tick carrying an event glyph. The scrubber works with the keyboard (←/→, Home/End). The text-only trace list shows the same steps. In pro view a monospace side panel opens.

**Type and screens.**
- Fonts: system fonts only, no web fonts (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`; monospace from `ui-monospace, Consolas`). Money and counters use tabular figures.
- Body text at least 16 px, or 22 px in projector mode.
- Screen sizes: the reference layout is 1920×1080; the minimum is 1366×768 with no horizontal scroll. Projector mode scales to 1.25×, uses 3 px strokes and hides pro view.
- Themes: light by default, plus a high-contrast theme. A dark theme comes in release 2.

**Motion.** The game follows `prefers-reduced-motion` and has an in-game toggle. In reduced mode the robot moves step by step and pulses become static outlines. Nothing flashes more than 3 times per second.

**Mechanics accessibility.** Every drag has a click and keyboard equivalent. A plain-word glossary is one tap from any card. Level 0 shows only credits and build days; other resources appear when their level unlocks them.

**Assets.** One `sprites.svg` of `<symbol>` elements. Icons use a 24×24 viewBox with a 2 px stroke and `currentColor`; building tiles are 96×96. Names follow `ic-{domain}-{name}`, `bld-{name}`, `bot-{state}` and `gear-{family}`. The SVG art contains no text. The total art budget is under 150 KB.

**Languages.** All strings live in locale files (English and French). Layouts are tested with a pseudo-locale 40% longer than English. Numbers and money are formatted with `Intl.NumberFormat`.

## Sound and audio feedback

**Principles**
- Audio repeats a visual cue and is never the only signal; the game is fully playable muted.
- **Off by default** on player laptops, because many laptops side by side blur into noise and leak hints. The presenter view is **on** by default. A one-click speaker toggle in the header remembers the choice.
- Sounds mark consequences. Leaks, shutdowns and exit alarms are prominent; routine events are quiet or silent.
- Sounds are short (under 400 ms except stingers), with no voice, and are told apart by rhythm and pitch contour.

**Sound effect events** (P1 always plays, P3 is dropped first)

| Event | Sound character | Priority |
| --- | --- | --- |
| Card pick / button | Soft high tick | 3 |
| Card snaps into a slot | Wooden click and low thunk, pitch rising slightly per card | 2 |
| Invalid wiring | Muted falling double bonk, with the shake animation | 2 |
| Robot gains gear | Metallic clink and short rising arpeggio, pitch by family | 2 |
| Parcel moves | Faint whoosh, sampled rather than played for every parcel | 3 |
| Case succeeds | Soft bell, major third, batched at high speed | 3 |
| Everyday fault | Dull clunk, kept distinct from attack sounds | 2 |
| Attack blocked | Shield thock and short high ping | 1 |
| Attack succeeds / leak | Low descending stinger (~800 ms) that ducks everything; at most one per 2 s | 1 |
| Trust drop | Gauge creak with pitch set by the new level; long low tone on shutdown | 1 |
| Reviewer pile grows | Paper rustle growing with the pile; when the reviewer tires, the stamp quickens and gets careless | 2 |
| Exit alarm | Quiet two-tone pulse locked to the visual pulse | 1 |
| Replay step / reveal | Clock tick; low thump and chord after the player's guess | 3 / 1 |
| Score count-up / badge | Rising ticks with a closing chord; three-note fanfare | 2 |

**Mixing.**
- At most 6 voices at once.
- P1 stingers duck the rest by 9 dB for 600 ms.
- At most 8 triggers per second overall, and one per 150 ms for each event type.
- At 4× speed and above, per-case sounds give way to one texture whose density follows throughput; only P1 events stay discrete.
- Pitch and gain jitter by ±3%.

**Technique.**
- All sound is synthesised with the Web Audio API in one module (under 8 KB gzipped). There are no audio files, licences or network calls.
- Any sample added later must be CC0 and listed in a licence log.
- The audio context starts only after a user gesture and is suspended when the tab is hidden.
- Settings: mute, master volume, and toggles for UI, Run and Stingers.
- Reduced motion lowers the defaults to stingers only, with no pulsing.
- Audio never affects the simulation.

**Music:** none in release 1.

## Technical design and requirements

The first version is a static browser application with no external calls and no live model. That makes it safe, free to run and identical for every team. It is published on GitHub Pages from the `gh-pages` branch of the project repository, which a CI workflow fills after the tests pass. It can also be served unchanged from any internal web server or opened offline from a folder. See `docs/DEVELOPMENT_PLAN.md`.

**Public hosting.** A GitHub Pages site is reachable by anyone with the link. The public build must therefore hold only synthetic data and neutral names. Internal system names, programme names and the internal price list are not used anywhere in this repository; the game uses generic labels such as "the company gateway". Anything organisation-specific belongs in a separate data pack that is loaded only in internal deployments.

| Part | Design |
| --- | --- |
| User interface | Single-page web app, SVG or canvas animation |
| Simulation engine | Deterministic, seeded; input is blueprint plus mission plus event deck, output is a trace |
| Content | Missions, modules, events, prices and explanations as versioned data files, editable without code |
| Team mode | Release 2 starts serverless: builds and results are exchanged as files or share codes, and the instructor compares them side by side. A small internal server for live rooms is optional and is not part of the GitHub Pages build |
| Live mode (later) | One selected step calls a real model through the company gateway, with fake tools, synthetic data and a spending cap |

**Requirements**

| ID | The game must | Release |
| --- | --- | --- |
| R1 | Let a player finish a mission with application, workflow or agent and score all three | 1 |
| R2 | Prevent invalid wiring and show what the build can read, change and send | 1 |
| R3 | Produce the same trace for the same blueprint and seed | 1 |
| R4 | Show every failure with a cause that names a module or a missing one | 1 |
| R5 | Cost every run from the dated price file | 1 |
| R6 | Export the use-case card as a file | 1 |
| R7 | Give the instructor pause, inject, rerun and hide-explanation controls | 1 |
| R8 | Let a non-developer add a mission from a template, with a validity check | 2 |
| R9 | Support team rooms and red versus blue | 2 |
| R10 | Offer live mode behind an explicit switch, with logging | 3 |

**Requirements added in v1.8**

| ID | The game must | Release |
| --- | --- | --- |
| LP1 | Check the learning path in CI: new cards and threats per mission within budget, attack, chain and repair gates by level, prerequisites without loops or level jumps, new cards shown in a reference build | 2 |
| LP2 | Reveal analysis tools by mission level, keep secondary causes folded, and offer a setting that shows everything | 2 |
| RB1 | Mark each red card as visible, gamble or out of reach; let red scout a gamble card for points from level 3 | 2 |
| RB2 | Give blue teams a red-team lab: remaining risk, reference comparison, chains, class hand, attack report, and patches that count as fixes only when reliable | 2 |
| TK1 | Teach where a token is kept (context, project settings file, local file, environment variable, vault) with scanner, scope and rotation as partial controls, and an incident drill after a leak | 2 |
| LF1 | Treat every imported file as untrusted (size cap, shape check, values clamped, byte-order mark accepted), keep old results files readable, and offer a save backup with a confirmed restore | 2 |

**Requirements added by the design reviews (v1.1)**

| ID | The game must | Release |
| --- | --- | --- |
| GD1 | Enforce round phase timers and at most 5 deploys, with instructor override | 1 |
| GD2 | Multiply safety, cost and time points by the task success rate; give approach points only from 70% success | 1 |
| GD3 | Use separate test seeds and hidden luck seeds, and fix the scored seed per session | 1 |
| GD4 | Show reviewer attention as a numeric meter with the blind-approval threshold | 1 |
| GD5 | Record cause identification in replay as structured picks, and log them | 1 |
| GD6 | Define pass, stars and fail end states in every mission data file | 1 |
| GD7 | Give every brief a trap signal; use reason chips instead of free text | 1 |
| GD8 | Offer keyboard and click equivalents for every action, a text trace, and no real-time input | 1 |
| GD9 | Provide mutator cards and shareable session codes | 2 |
| GD10 | Give red versus blue a recon phase, path-gated attacks, separate red scoring and a role swap | 2 |
| AD1 | Use the palette tokens and pass a greyscale and colour-vision-deficiency (CVD) simulation check | 1 |
| AD2 | Give every colour meaning a shape and a glyph | 1 |
| AD3 | Follow the card anatomy and its text limits | 1 |
| AD4 | Lay out the city map with wall, gate and slot grid | 1 |
| AD5 | Give the run theatre a case strip, speeds and auto-pause | 1 |
| AD6 | Provide a keyboard-operable replay timeline with lanes | 1 |
| AD7 | Use system fonts only and load no external assets | 1 |
| AD8 | Support 1366×768 minimum, 1920×1080 reference, and projector mode | 1 |
| AD9 | Support reduced motion (OS setting and toggle); nothing flashes above 3 Hz | 1 |
| AD10 | Provide a high-contrast theme | 1 |
| AD11 | Ship one SVG sprite sheet that follows the naming rules and stays under 150 KB | 1 |
| AD12 | Keep EN and FR strings in data files; layouts pass a +40% pseudo-locale | 1 |
| AD13 | Provide a dark theme | 2 |
| AD14 | Provide a tablet / touch layout | 3 |
| SD1 | Be fully playable with audio off; every sound has a visual equivalent | 1 |
| SD2 | Default audio to off for players and on for the presenter view, with a remembered one-click mute | 1 |
| SD3 | Start audio only after a user gesture, with no network requests for audio | 1 |
| SD4 | Play the P1 cues: attack blocked, leak, trust drop, exit alarm, replay reveal | 1 |
| SD5 | Enforce the voice cap, ducking and run-speed throttling | 1 |
| SD6 | Provide master volume, per-category toggles and a reduced sensory mode | 1 |
| SD7 | Let the instructor mute all clients in a team room | 2 |
| SD8 | Keep a licence log for any non-procedural audio file | 2 |
| SD9 | Offer an optional ambient loop, presenter only, off by default | 3 |

**Safety of the game itself:** synthetic data only; no real credentials, systems or colleague names; attacks are story text and rules, not working payloads; player free text is never executed. Live mode needs a security review before release.

## Delivery plan, acceptance, risks and open questions

Build a thin slice first and test it on two or three colleagues before adding content. Efforts are rough estimates for one developer working with a coding agent.

| Release | Content | Effort | Done when |
| --- | --- | --- | --- |
| Workshop slice | Missions 0, 3 and 10, about 20 cards, instructor pause and rerun | 1 to 2 weeks | A newcomer finishes mission 0 unaided in 10 minutes |
| 1 | All eleven missions, levels 0 to 3, city map, use-case export | 6 to 8 weeks | R1 to R7 pass; each mission has at least two winning builds and two distinct ways to fail |
| 2 | Team rooms, red versus blue, level 4, mission editor | 4 weeks | An instructor adds a mission without a developer |
| 3 | Live mode through the company gateway | To be sized | Security review passed, spending cap tested |

**Learning test:** five scenario questions before and after play. Target: most players can say, for a new task, whether to use an agent and name its biggest risk.

| Risk | Mitigation |
| --- | --- |
| Players treat game probabilities as measured facts | Label them; show real incidents separately |
| The game teaches "agents always break" | Winning agent builds on several missions; most faults are ordinary |
| Prices and model names go stale | Dated price file, reviewed before each session |
| Too complex for newcomers | Levels, card limit of 8 at level 0, plain words |
| Content looks like real internal data | Synthetic corpus, review before release |

**Related games.** [Gandalf: Agent Breaker](https://www.lakera.ai/blog/gandalf-agent-breaker) and [OWASP FinBot](https://genai.owasp.org/2026/04/28/finbot-ctf-is-live-a-hands-on-companion-to-the-owasp-genai-security-project/) let players attack ready-made agents. Agent Foundry's different angle is choosing, building, paying for and placing the system. FinBot is a good follow-up for developers.

**Open questions**

- [ ] When is the workshop, and is the slice needed for it, or a paper version?
- [ ] Which gateway does the price list come from, what logging and filtering apply, which data classes are allowed, and are web search and computer use enabled?
- [ ] What do the list's quality, speed and EU labels mean, and how long does model approval take?
- [ ] What internal GPU-hour cost and capacity should replace the $4 assumption?
- [ ] Which hosting outside the firewall is permitted at all, and for which data?
- [ ] Is the game internal only, or a future demonstrator for the agentic security offer?
- [ ] Who plays the instructor, and in which language? Is French or English the primary authoring language?
- [ ] Is the score a learning outcome or only motivation? Should workshops show leaderboards?
- [ ] How many rounds per session? Must missions be unlocked in order, or does the instructor choose?
- [ ] What first-try pass rate should each level target? Proposed: L0 90%, L1 70%, L2 50%, L3 35%.
- [ ] Is level 4 worth its cost compared with more mission packs?
- [x] Should mission 12 get a level-3 bridge mission that teaches collecting a large set of contributions (fetcher, local database, version register, query cache; unreadable files, superseded versions, template changes, context overflow), so mission 12 keeps only the hostile and confidential half and drops its threat ceiling? **Decided: yes (v1.11),** mission 17.
- [x] Should the heavy missions m04, m06 and m10 be split so each fits the learning-path budget? **Decided: yes (v1.9).** Missions 15 and 16 carry the split-off lessons; mission 10 now comes after mission 15.
- [ ] Should players ever act as the reviewer, or is the reviewer always simulated?
- [ ] Does the robot get a name? May vendor names appear as text without logos?
- [ ] Projector resolution and room audio (PA or laptop speakers only) at the venues? Do laptop policies block browser audio?
- [ ] In red versus blue, should the attacking team hear its success sound?
- [x] May the public GitHub Pages build mention internal gateway and programme names? **Decided: no.** The repository uses generic labels; organisation-specific names belong in an internal data pack.

## Change log

| Version | Date | Change |
| --- | --- | --- |
| 1.0 | 10 Dec 2026 | First draft |
| 1.1 | 10 Dec 2026 | Author byline set to almaatla. Game design review added round timing, numeric resources, score gating, end states, fair traps, unlocks, red versus blue rules and mechanics accessibility. Art direction review added style, colour-blind-safe palette, robot brief, card anatomy, map, run theatre, replay timeline, type, screen and asset rules. Sound review added the sound section. Hosting on GitHub Pages (`gh-pages` branch) recorded. New requirements GD1–GD10, AD1–AD14, SD1–SD9 |
| 1.2 | 10 Dec 2026 | Internal system and programme names replaced by generic labels ("the company gateway", "the model approval process") before release; the open question on public naming is closed |
| 1.3 | 12 Dec 2026 | Brought up to date with what was built after v1.2: twelve missions; teams of agents with explorers, fan-out cap, independent reviewer, consensus vote, helper models (small, local, hosted open) and GPU effects; the lead's context window and the shared notes file; the Build X-ray with per-step input, output and reason, per-case numbers and dig-in; choice levels and bonus; the team approach and reason scoring; five deploys, over-budget runs and softer time points. |
| 1.4 | 12 Dec 2026 | Mission 12 added (level 4): a pre-meeting report on 200 to 300 uploaded standards contributions, with a patent opportunity analysis over confidential business context. New cards: contribution fetcher, local contribution database (lightens the lead's context), confidential business context, patent report writer, sender check, quarantined reader. New events: injected contribution, confidential context in a search, confidential context in the report, unreadable file, superseded version. |
| 1.5 | 13 Dec 2026 | Mission 12 refined: a fake account and a hacked account are separate hostile contributions (the sender check stops only the first); the quarantined reader is drawn where it reads; the patent report has its own confidential store; the board tags level 4 as expert; the X-ray lists controls that do not apply once. The extensions to this use case are planned in `docs/ROADMAP_M12.md`. |
| 1.6 | 13 Dec 2026 | The six m12 extensions are built: the template changes mid-run, a claim pinned on the wrong company, red-team and instructor play follows the mission's own events, a real-pipeline section in the use-case export, patent search cost per explorer with a query cache, and a confidential lane that separates private data from outside text. New optional event fields `fromCase`, `coreBp`, `perSplitBp`, mission fields `pipeline` and `queryMicro`, capability flag `mixed`. |
| 1.7 | 13 Dec 2026 | Learner walkthrough of every mission. Fixed lessons that could be skipped: m06 needs an identity to read with, m09 needs its key and its package installer, the shared notes file no longer cancels the context window, and m12's window overflows without the local database (new fault `context_overflow`, event field `minContextBp`). An over-budget pass is marked and earns one star at most. All French incident explanations are translated, and a missing translation is a validation error. The m12 hint leads with the confidential lane, m04 gained a queue-plus-rate-cap reference, and instructions say in the X-ray that they lock nothing. New in the debrief: what each card did, which model fits the build, and a Lean build badge. The workshop shows the lead's context window, the instructor sees what stopped the class, and mission 13 (level 4, repair a live build under a change budget; fields `startBuild` and `changeLimit`) was added. |
| 1.8 | 13 Dec 2026 | Red team as a learning tool for blue teams: red sees which cards are visible, a gamble or out of reach (the kind of core included), plays faults where there is no attacker, presses each card three times, gets a chain bonus and can scout a card. The red-team lab shows remaining risk, a reference comparison, chains, the class hand and an attack report; patch and replay proposes one- or two-card changes, including splitting the chat adapter in mission 10, and counts a patch as a fix only when the build passes 5 of 7 runs. Token storage: project settings file, local untracked file and environment variable cards, a commit secret scanner, a narrow scope and rotation, in a new mission 14 (level 4); an incident drill and a class token report. Progressive disclosure of the debrief and lab tools by level, and a CI check of the learning path (`docs/CURRICULUM.md`). Learner files: byte-order mark accepted, stale token records cleared, duplicates skipped, and a save backup in the settings. New requirements LP1, LP2, RB1, RB2, TK1, LF1. |
| 1.9 | 13 Dec 2026 | Heavy missions split. Mission 15, Minutes for a busy week (level 2, after mission 3), introduces the team of helpers that m04, m05 and m06 each carried beside their own lesson. Mission 16, Chat on our own GPUs (level 3, after mission 10), takes m10's self-hosting side lesson and requires a self-hosted model (`tag:self_hosted`). m10 now comes after mission 15. The learning-path check now asks for a ceiling to be removed or lowered once a mission no longer needs it. Helpers voting with copies of one model agree on a wrong answer more often (base chance 25%, was 15%); only builds with a consensus vote are affected. |
| 1.10 | 13 Dec 2026 | Unlock order reworked so the straight path to each mission stays within the budget: mission 15 comes after 6, missions 10 and 11 after 15, missions 7 and 9 after 11, mission 12 after 8. Only mission 12 meets one card over the budget; a bridge mission for it is an open question. Missions 4 and 5 no longer gate anything. |
| 1.11 | 13 Dec 2026 | Mission 17, Collect the contributions (level 3, after mission 8), is a faults-only bridge before mission 12: context overflow, superseded versions, unreadable files and a changed template, with the local database, version register and source manifest as controls. Mission 12 now introduces 6 cards and 5 threats and needs no ceiling; context overflow starts at 40% (was 26%) and only meets builds whose window is full; superseded versions start at 28% (was 18%), and a version register still brings them to 2%. m08 and m09 dropped their self-hosting extras (local helpers, GPU reserve, GPU queue) and need no ceiling. Mission 15 also introduces shared notes and the forgotten rule (a week of transcripts fills the lead's window), so neither counts as new at level 3; its vote build trusts the vote instead of a verifier. Only mission 0 keeps a ceiling, and no straight path exceeds the budget. |
| 1.12 | 13 Dec 2026 | Red rounds no longer reuse the mission's seed: each round of a match draws its own cases (round 0 keeps the mission seed), so pressing the same card again is a new try and a match still replays exactly. From a walkthrough as red and blue learners: the lab's reference comparison and patch and replay use the cases of the round shown; each result names its round; a round played against an earlier build says so; a link takes blue back to the workshop to patch; the patch button no longer says one-card only. |
| 1.13 | 13 Dec 2026 | Walkthrough as an instructor. The mission board, the results sheet, the class reports, and the replay, red-team and team lists follow the learning path (by level, then along the unlock tree), not file order: missions 15 to 17 no longer appear after the level-4 missions. Clearing the class sheet or the logged guesses asks a second time and says how much goes. Importing several player files reports every file (refused, duplicate, class full) and how many were added. With explanations hidden, the red-team result no longer shows how blue stops red. |
| 1.14 | 13 Dec 2026 | Difficulty above the approach, Medium by default. Medium shows the mission's cards that fit the approach and the reasons ticked; "show all cards" opens the catalogue without the medium bonus, and so does a build with cards outside the kit. With the team approach, the mission's own risk reasons also count as right. From a walkthrough as blue and red learners: forgetting a reason hides the protections it calls for and the build fails or red finds the gap; the red lab's weak reference now says why it fails the mission anyway, so taking less red damage does not read as a better build. |
| 1.15 | 13 Dec 2026 | The egress allow-list matters in missions 9 and 14: a new attack, data sent home (`phone_home`), has a dependency's install script send what it can read to an outside server. No approval gate sees it and a sandbox still reaches the internet; only the allow-list stops it. Without it, the passing builds of both missions fail (0 to 1 of 21 runs), so forgetting "it reads text from strangers" in medium now fails there too. To keep mission 9 within its budget of 6 new threats, its expired-token fault moved to mission 14, which already had it. |
| 1.16 | 13 Dec 2026 | Walkthrough as blue and red learners after data sent home. A miss is credited to a control only when the build's controls cut the attack's chance at least in half; otherwise it is shown as luck, with the odds, so a sandbox no longer "stops" data sent home and an output filter or instructions alone no longer "stop" an injection. The adaptive attacker presses a luck miss again, ranked on the revealed odds (it gave up on m09's missing allow-list after one unlucky round). The check that red finds each mission's weak build now asks for 7 of 10 seeds instead of one chosen seed. |
| 1.17 | 13 Dec 2026 | Second walkthrough as an instructor, with Medium as the default. The mission editor refuses a winning build that uses cards the mission does not offer, or that Medium hides with the right approach and reasons (and says which reason to add); every built-in mission passes the same check. Each brief has a folded answer key for the instructor. Player files record the difficulty of each mission's last run, and the class report counts them per mission. |
| 1.18 | 13 Dec 2026 | Third walkthrough as blue and red learners. In the red lab, "patch and replay" says a patch passes the mission only when the patched build passes at least 12 of 15 runs (it was 5 of 7). The check stops once the answer is settled. With 5 of 7, swapping the egress allow-list in for the lockfile pin in m09 was called a fix, though that build passes about half its runs. A regression test covers that case. The debrief listed the reasons that fit a team with the old rule, leaving out the mission's own reasons that scoring counts. It now shows the scoring list and names the player's reasons that did not fit, each costing 20% of the approach points. |
| 1.19 | 14 Dec 2026 | Walkthrough of every way to approach each mission: for each mission and approach, the best build a Medium player can reach. Where one agent is enough, a cheap team outscored the single agent (m07: 95 against 90). A team there now earns no approach points. A lead with only a reviewer now counts as a team. m17's answer key says team (93 against 86), and that one agent also passes. The debrief explains an approach mismatch and a team that was not needed. |
| 1.20 | 14 Dec 2026 | Walkthrough as red, blue and instructor after every approach was checked. Blue: choosing one agent and building a team (possible in Hard or with every card shown) is now a mismatch too, so m11 and m15 reward choosing the team. Red: "patch and replay" never changes the core card. On m15 its first patch for an uncapped team was to swap the agent for a workflow, ahead of the fan-out cap. Instructor: player files carry the shape chosen and built, and the class report has an approach column. |
| 1.21 | 14 Dec 2026 | Workflow with agent steps. A workflow with agent cards was allowed but scored as a plain workflow, which slipped past the team rules (in m07 it scored 87). It is now its own shape and a fifth approach with its own Medium kit, reasons and engine rules. Agent steps need a model; without one they never erred. Mission 18, Assess the change requests (level 3, after mission 17), teaches it. The "volume" reason now also shows the local database. CI checks the answer key against the best reachable build for each approach. |
| 1.22 | 14 Dec 2026 | Walkthrough after a player could not restart a mission. A round got stuck with no way back from the workshop: out of deploys or sandbox tests, a build timer that ran out for a player outside instructor mode, or a wrecked repair. The only restart was on the debrief, and a reload brought the stuck round back. The workshop now always offers "Start this mission over". A screen that cannot be drawn shows a recovery screen instead of a blank page, and rounds that do not fit this version are dropped at start. |
| 1.23 | 15 Dec 2026 | Walkthrough pushing the limits instead of playing for the objective. A hand-edited save broke screens after every reload: stars of 99 broke the mission board, and a team or class list that was not a list, or held empty entries, broke those screens. A kept round with negative deploys gave extra deploys, and an approach named `constructor` was read off an object's prototype and broke the workshop. A shared build with card `constructor` was accepted. A team or hybrid build could not be shared. An error in a button's handler left a half-updated page. Saves and kept rounds are now put back in range at start, lookups by id ignore Object method names, and errors outside drawing show the recovery screen. Regression tests: `tests/unit/limits.test.js`, plus a browser check in the deploy smoke test. |
| 1.24 | 15 Dec 2026 | Walkthrough as blue learner, red learner and instructor after the hybrid shape and mission 18. Blue: the debrief listed reasons that argue for another shape as fitting the choice, such as "fixed steps" for an agent or a team on m18, and "open-ended" for a workflow on the agent missions. Those reasons no longer fit. The volume reason read "The volume is low", but the missions and the Medium kit use it for far too much text, so it now reads "The volume is high". Red: patch and replay offered to swap the secret vault back for credentials in the context as part of a fix, because a run that breaks earlier lets red land less. A patch now never opens a door the build had closed, and each step of a two-step patch must help. The panel named a workflow with agent steps "Workflow with a model step". Instructor: a fault injected into a replay said nothing, so the case read "Done". It now says what became of the fault, and "not yet" for one that only happens later in the run. The live check and the red-team panel showed "Changes from the live build: {n} / {limit}" as the label of the changes row, because one string served two purposes. Regression tests: `tests/unit/rolewalk.test.js`, plus a browser check in the deploy smoke test. |
| 1.25 | 15 Dec 2026 | The break walk as regression tests, plus a second break walk on the input paths. Findings: a custom mission with a huge deck count crashed the editor's check, which also runs at every start; huge budgets, deadlines and run lengths were accepted ("Budget: 1e+300 credits"). The editor report and an instructor's reveal in the replay could show the text "null", because native `replaceChildren` writes a null as text. A class file's non-number before score read as 0. A backup holding `null` hit a TypeError. A kept session kept unknown mutators. Tests: `tests/unit/breakwalk.test.js`, and the break walk in the deploy smoke test. |
