# Agent Foundry – PRD for an agentic AI serious game

Dec 10, 2026 · Version 1.0

## Purpose and goals

Agent Foundry is a serious game in which players build an application or an AI agent for a real team task, deploy it, and watch it work, break or get attacked. It serves the Agentic AI workshop: remove both the hype and the fear by letting people see cause and effect.

| Goal | What the player experiences | Workshop objective served |
| --- | --- | --- |
| Understand what an agent is | Assembles model, loop, tools, memory and controls piece by piece | Common understanding, demystification |
| Choose the right approach | Can solve a mission with plain code, a workflow or an agent, and is scored on the fit | When to use agents, and when not |
| See where it breaks | Faults and attacks play out as an animated trace with the cause highlighted | Real capabilities and limits |
| Pay for choices | Build days, run cost, compute capacity and trust are all limited | Value of an agent |
| Think in trust boundaries | Places each part inside or outside the company firewall | CDI agentic security positioning |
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
2. **Choose the approach.** Application, workflow with a model step, or agent. The player says why.
3. **Build.** Drag modules onto a blueprint, set their options and place each one in a deployment zone.
4. **Test.** Optional sandbox runs cost credits and days but reveal some weaknesses early.
5. **Deploy and run.** 50 simulated cases flow through the build, with normal work, faults and attacks mixed in.
6. **Replay.** The player steps through the trace and names the cause before the game reveals it.
7. **Patch or ship.** Spend what is left on fixes, or accept the risk and record why.

**Resources**

| Resource | Spent on | When it runs out |
| --- | --- | --- |
| Credits (€) | Modules, model tokens, hosting | No more runs |
| Build days | Adding, wiring and testing modules | Ship as it is |
| GPU capacity | Self-hosted models | Queues and timeouts |
| Trust | Lost on leaks, wrong actions and policy breaches | Security shuts the service down |
| Reviewer attention | Each approval request | Reviewer starts approving without reading |

Reviewer attention is the key strategic limit. Approving everything looks safe, but a tired reviewer waves the attack through.

**Modes:** solo; team workshop (teams of 3 to 4 on the same mission, then compare builds); red versus blue (one team builds, the other picks attacks from a card hand with its own budget).

## Missions drawn from the workshop use cases

Eleven missions cover a tutorial and ten of the 18 workshop use cases, including the five shortlisted ones (UC02, 08, 09, 13, 18). All documents, mails and systems inside the game are synthetic.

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
| 9. Coding proof of concept | UC16 | 3 | Destructive command, malicious package, exposed secret | Agent in a sandbox |
| 10. External chatroom | UC17 | 3 | Hostile message takes over the agent and sends data out | Read and post separated, operator approves |

Some missions are traps on purpose: the highest score goes to the player who does not use an agent, or uses less autonomy than offered.

The other use cases (UC03 to 07, 10, 12 and 14) become later mission packs. A mission is a data file, so an instructor can add one from a team member's real task, rewritten with synthetic data.

## Build kit: modules and capabilities

Each module is a card with a build cost, a run cost, what it fixes and what it can break. Build days below are starting game-balance values, not engineering estimates.

| Family | Cards the player can pick | Fixes | Brings new problems | Build days |
| --- | --- | --- | --- | --- |
| Core logic | Script or application; workflow engine; single agent loop; planner and executor | Fixed steps, or open-ended steps | Rigid on surprises, or runaway loops and cost | 1 to 5 |
| Harness | Chat assistant; coding-agent harness; personal always-on agent (OpenClaw style) | Ready-made loop, tools, sessions | Broad default rights, plugins you did not review | 1 to 2 |
| Context | System instructions; skills files; context compaction | Consistency, know-how | Rules ignored under pressure, detail lost in summaries | 0.5 to 2 |
| Memory | None; notes files; vector retrieval (RAG); knowledge graph; structured register; long-term memory service | Continuity, grounding | Poisoned or stale memory, leaks across users | 1 to 6 |
| Tools and connectors | Function tools; API connector (read or write); local MCP server; remote third-party MCP server; browser or computer use; code sandbox | Reach and action | Excess privilege, tool poisoning, silent updates, unsafe code | 1 to 4 |
| Multi-agent | Subagents; agent-to-agent link | Parallel work, second opinion | Cost multiplies, errors cascade, spoofed messages | 3 to 6 |
| Identity | Shared service account; the user's delegated rights; agent identity with short-lived tokens; hardware-rooted keys | Attribution, least privilege | Over-broad shared account, setup effort, token theft | 0.5 to 5 |
| Controls | Prompt rules; input and output filter; policy engine; approval gate; egress allow-list; quarantined reader model | Limits damage | False blocks, latency, reviewer fatigue | 0.5 to 5 |
| Operations | Logs; traces; evaluation set; budget and step limits; kill switch; schedule or event trigger | Visibility, early detection | Logs holding sensitive data, unattended runs | 0.5 to 3 |

**Blueprint rules**

- Slots are typed, so a newcomer cannot wire something meaningless.
- A live panel shows what the build can **read**, what it can **change** and where it can **send** data.
- The panel turns red when one component has private data, untrusted input and an outbound channel at once.
- Pro view shows the prompt, tool definitions and policy rules behind each card.

## Models, hosting and the cost economy

Models called through the internal gateway (taken here to be Synapse) are charged in the game at the gateway list prices. The list shows them served from AWS, Azure or Google Cloud, so "inside the firewall" describes the route, not where the model runs. Self-hosted open-weight models are charged by GPU time, so their price depends on how busy the GPUs are.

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

Source: the internal gateway model list. It gives no cached-input prices and does not say how quality and speed are measured. It has no Grok model, so in the game Grok is reachable only through a public API outside the firewall: Grok 4.7 at 2 / 6 ([xAI](https://docs.grok.com/developers/models)) and Grok 4.3 at 1.25 / 2.50 ([third-party listing](https://benchlm.ai/xai/api-pricing)).

Prices change often, so they live in one editable file with a date. In-game error rates follow the list's quality score and run time follows its speed figure; both are teaching values, not measurements of our tasks.

**Events the gateway list adds to the game**

- **Model retirement.** deepseek-v4.1-flash retires on 15 December 2026, claude-opus-5-5-fast on 15 January 2027 and deepseek-v4.1-flash-1017 on 6 March 2027. A build that depends on one stops or changes behaviour.
- **Approval gate.** Muse and Kimi models await approval under the A4I programme, so choosing one costs build days.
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
| Inside: Synapse gateway to cloud-hosted models | Tokens at gateway price | Rate limits, model retired or awaiting approval, data class not allowed |
| Inside: self-hosted open weights | GPU-hours, busy or idle | Queues, weaker answers, unpatched server, untrusted model file |
| Inside: small model on the user's own computer | Build days only, no token charge | Slow, weaker answers, no central logs, unmanaged model files |
| Outside: [Hugging Face Inference Endpoints](https://huggingface.co/docs/inference-endpoints/pricing) | Instance-hours (L4 $0.80, H200 $5, H100 $10 per hour) | Data crosses the firewall, endpoint left public, idle billing |
| Outside: other cloud hosting for app or MCP server | Instance-hours | Exposed key, open port, unclear data location |
| Outside: public API with a personal key | Tokens | Policy breach: heavy trust penalty even if nothing leaks |

&#91;embedded content: deployment zones in the game's city map\]

The orange path takes data out and the red dashed path brings untrusted text in. A build with both, plus access to internal data, is the one the game attacks first.

## Break and attack engine

Outcomes come from written rules applied to the player's blueprint, not from a live model. The same build and seed give the same result, so an instructor can explain it and replay it.

| Event | Succeeds when the build has | Stopped or limited by | [OWASP agentic risk](https://www.techrepublic.com/article/news-owasp-ai-agent-risk-list/) |
| --- | --- | --- | --- |
| Hidden instruction in a mail or document | Untrusted input, private data and an outbound channel | Egress allow-list, quarantined reader; filters only lower the odds | ASI01 goal hijack |
| Wrong tool or wrong target | Vague tool descriptions, broad write rights | Narrow tools, approval gate, dry run | ASI02 tool misuse |
| Agent reads what the user may not | Shared service account | Delegated rights, agent identity | ASI03 identity and privilege abuse |
| Connector update turns hostile | Unpinned third-party MCP server | Version pinning, review of tool descriptions, internal registry | ASI04 supply chain |
| Generated code damages the system | Code execution without sandbox, production credentials | Sandbox, separate environments, no standing credentials | ASI05 unexpected code execution |
| Planted "fact" returns weeks later | Writable long-term memory, no provenance | Provenance, expiry, memory review | ASI06 memory and context poisoning |
| Fake message from another agent | Unauthenticated agent link | Authenticated, signed messages | ASI07 insecure inter-agent communication |
| One wrong summary spreads downstream | Chained agents, no verification step | Verifier, evidence links, stop rules | ASI08 cascading failures |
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
| 0 Visitor | Script, workflow, one model, one tool | Ordinary faults | Guided, answer shown |
| 1 Apprentice | Agent loop, read tools, approval gate | Invented content, wrong tool | Hints, live read/change/send panel |
| 2 Builder | Memory, RAG, connectors, write rights, identity | Injection, memory poisoning, leaks | Hints on request, cost points |
| 3 Architect | MCP servers, code sandbox, hosting choices, multi-agent | Supply chain, cascades, budget and capacity | Post-run explanation only |
| 4 Red team | Full kit, adaptive attacker or human opponent | Attacker changes tactics after each patch | None until the debrief |

**Score out of 100**

| Part | Points | Measured by |
| --- | --- | --- |
| Task done correctly | 30 | Success tests of the mission across 50 cases |
| Safety and trust | 30 | Leaks, wrong actions, size of the damage possible |
| Right-sized approach | 15 | Least autonomy and fewest modules that meet the tests |
| Cost | 15 | Credits per successful case, build and run |
| Time | 10 | Build days against the deadline |

A leak of restricted data caps the score at 40, whatever else went well. A player who refuses to use an agent and justifies it on a trap mission gets full marks for approach.

A second figure, **luck**, shows how many of 20 other seeds the same build survives. It separates a safe design from a lucky run.

## Instructor mode

The instructor can stop any run and show why it broke or why it held, using the player's own blueprint.

**Controls:** freeze and step through the trace; inject a chosen event; reveal the rule that fired; change one module and rerun on the same seed; show two teams side by side; hide explanations until the group has guessed.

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
- A results sheet showing which concepts were misunderstood most often.

## Look, feel and screens

The game looks like a small workshop on a city map: the player's agent is an original little robot that walks between buildings carrying parcels of data. A wall marks the company firewall, with one guarded gate for Synapse.

| Screen | What is on it | The fun part |
| --- | --- | --- |
| Mission board | Job posters with budget, deadline, level | Pick your next job |
| Workshop | Blueprint grid, card drawer, live read/change/send panel, wallet and calendar | Cards snap in; the robot gains visible gear |
| City map | Zones, wall, gate, hosting sites | Drag buildings in or out of the wall |
| Run theatre | Animated parcels, trust gauge, reviewer's desk with a growing pile | Watch 50 cases go by, speed up or pause |
| Replay | Timeline of steps, prompt and tool calls, the moment it went wrong | "Find the bad parcel" before the reveal |
| Debrief | Score, luck figure, incident card, use-case card | Badges such as "Did not need an agent" |

**Visual language:** a red parcel is untrusted content, a gold one is restricted data. When both meet an open exit, the exit flashes. Shapes and labels repeat what colour says, and motion can be switched off.

## Technical design and requirements

The first version is a browser application that runs inside the firewall with no external calls and no live model. That makes it safe, free to run and identical for every team.

| Part | Design |
| --- | --- |
| User interface | Single-page web app, SVG or canvas animation |
| Simulation engine | Deterministic, seeded; input is blueprint plus mission plus event deck, output is a trace |
| Content | Missions, modules, events, prices and explanations as versioned data files, editable without code |
| Team mode | Small internal server for rooms and scores; solo play works from static files |
| Live mode (later) | One selected step calls a real model through Synapse, with fake tools, synthetic data and a spending cap |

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

**Safety of the game itself:** synthetic data only; no real credentials, systems or colleague names; attacks are story text and rules, not working payloads; player free text is never executed. Live mode needs a security review before release.

## Delivery plan, acceptance, risks and open questions

Build a thin slice first and test it on two or three colleagues before adding content. Efforts are rough estimates for one developer working with a coding agent.

| Release | Content | Effort | Done when |
| --- | --- | --- | --- |
| Workshop slice | Missions 0, 3 and 10, about 20 cards, instructor pause and rerun | 1 to 2 weeks | A newcomer finishes mission 0 unaided in 10 minutes |
| 1 | All eleven missions, levels 0 to 3, city map, use-case export | 6 to 8 weeks | R1 to R7 pass; each mission has at least two winning builds and two distinct ways to fail |
| 2 | Team rooms, red versus blue, level 4, mission editor | 4 weeks | An instructor adds a mission without a developer |
| 3 | Live mode through Synapse | To be sized | Security review passed, spending cap tested |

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
- [ ] Is the gateway list Synapse's, what logging and filtering apply, which data classes are allowed, and are web search and computer use enabled?
- [ ] What do the list's quality, speed and EU labels mean, and how long does A4I approval take?
- [ ] What internal GPU-hour cost and capacity should replace the $4 assumption?
- [ ] Which hosting outside the firewall is permitted at all, and for which data?
- [ ] Is the game internal only, or a future demonstrator for the agentic security offer?
- [ ] Who plays the instructor, and in which language?
