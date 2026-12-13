# Curriculum guide: adding cards, threats and missions

Agent Foundry teaches by adding a little at a time. This guide says where new content goes, so the learning path
stays progressive and learners are not overwhelmed. The check runs in CI (`npm run check`) and on its own:

```
node tools/curriculum.mjs --map
```

The map lists, for each mission, the cards and threats it introduces, its budget and the room left.

## The levels

| Level | Missions | What the learner meets for the first time |
|---|---|---|
| 0 | m00 | The three approaches (script, workflow, agent), models, files, a budget limit |
| 1 | m01–m03 | Checks on what was written, approval gates, verifiers; everyday faults only |
| 2 | m04–m06, m15 | Early warnings, branches, identities; the first attacks; a team of helpers (m15) |
| 3 | m07–m11, m16, m17 | Research, patents, code execution, chat, secrets in the vault, running a model on our own GPUs (m16), collecting a large set of documents (m17); attack chains |
| 4 | m12–m14 | Expert work: confidential context, repairing a live build, where keys are kept |

## The rules the check enforces

- **Budget.** A mission may introduce at most **8 new cards** and **6 new threats** (events), counted against every mission
  of a lower level. A few older missions were already heavier when the check came in. Their current load is a
  ceiling (`CEILING` in `src/data/curriculum.js`): it may shrink, never grow, and each is a candidate for splitting.
  A ceiling is exact: once a mission fits the budget or needs less, the check asks for its ceiling to be removed or lowered.
  m04, m05, m06 and m10 were split this way (see below), m08 and m09 were trimmed, and m12 got a bridge (m17): only m00
  keeps a ceiling.
- **Gates.** Attacks appear from level 2, attack chains from level 3, and repair missions (a `startBuild`) from level 4.
- **Prerequisites.** A mission comes `after` a mission of the same or a lower level, and the chain never loops.
- **Show what you teach.** From m14 on, every card a mission introduces must appear in one of its reference builds.
- **Path warning.** The map also warns when a learner who follows the `after` chain straight to a mission would meet
  more new cards than the budget. That is a warning, not an error: it tells you where a bridge mission would help.

## Where does a new card go?

1. **Does an existing mission teach this idea?** If the card is an alternative or a control for a threat that mission
   already has, add it there, if that mission has room (see `--map`). Example: a cheaper way to keep a token belongs
   with the missions about keys.
2. **Is it a variant of a card the learner already knows?** Put it at the same level or later, never earlier.
3. **Does it need a threat the mission does not have?** Then the threat counts against the budget too.
4. **No room, or a different idea?** Make a new mission (below).

Every card needs: a family, tags, strings (`name`, `fixes`, `breaks`) in English and French, a mission that offers it,
and a reference build that uses it in the mission that introduces it.

## Where does a new threat go?

- An **everyday fault** (a bad day, no attacker) can go at any level; prefer the lowest level where its cause exists.
- An **attack** waits for level 2, an attack with a `chain` for level 3.
- It must be stoppable: some card the mission offers reduces it (or the learner can avoid what it needs).
- Give it the six explanation strings (`what`, `why`, `stop`, `fix`, `real`, `discuss`) in both languages, and an
  X-ray site in `src/engine/flow.js`.
- Add a failing reference build whose expected cause is the new threat, so the check proves the trap works.

## When is a new mission needed?

Make a new mission when any of these is true:

- the idea needs **more than the room left** in the missions where it would fit;
- it is a **new kind of job** (a new brief), not a new tool for an existing job;
- it **combines** ideas from two branches of the path (put it after the later one, one level up);
- adding it to an existing mission would **change that mission's lesson**. For example, the token-storage cards
  were first added to m09, which made m09 introduce 12 cards and 9 threats. They moved to m14, so m09 still teaches
  its first lesson (keep the key in a vault, not in the prompt).

Choose the level from the hardest idea the mission needs (the gates above), and `after` from the mission that teaches
the idea it builds on. A new mission needs at least two passing and two failing reference builds (with the expected
cause), strings for its title, brief and hint, and an entry in `data/manifest.json`.

## Progressive disclosure on screen

The screens follow the same idea (`src/state/disclose.js`):

- The debrief shows the result, the score and the main cause first. The other causes are folded.
- The analysis tools sit folded under **Dig deeper** and unlock with the mission level: what each card did (level 1),
  other models (level 2), remaining risk and the incident drill (level 3). The first time a tool appears it is marked
  as new.
- On the red-team screen, the lab tools (reference builds, patches, the report) appear after a round from level 2,
  and scouting from level 3.
- The setting **Show every analysis tool now** opens everything at once, for instructors and experienced players.

When you add a screen tool, give it a level in `UNLOCK_AT` rather than showing it to everyone.

## Example: splitting heavy missions (m04, m05, m06 and m10)

The level-2 missions m04, m05 and m06 each offered the whole team family (explorers, fan-out cap, small helpers,
independent reviewer, consensus vote, sandboxed worker) beside their own lesson, so each introduced 9 to 13 cards.
m10 added a self-hosting side lesson (internal model, GPU reserve, local helpers, shared notes, GPU queue) to its chat
lesson and introduced 13 cards and 7 threats; a learner coming straight from m03 met 21 new cards.

- **m15 "Minutes for a busy week"** (level 2) now teaches the team: one agent cannot read twelve parallel
  sessions, an uncapped team overspends, and helpers that vote with one model agree on the same mistakes.
- m04, m05 and m06 keep their own lesson without the team cards (6, 2 and 6 new cards).
- **m16 "Chat on our own GPUs"** (level 3, after m10) teaches self-hosting: the data must stay on company servers
  (the mission needs `tag:self_hosted`), and the busy hours queue on shared GPUs without a reservation.
- m10 keeps the chat lesson (8 new cards, 4 threats) and now comes after m15, so its team builds are no longer new;
  the straight path to it meets 8 new cards instead of 21 (with the unlock order below).

## The unlock order

Each mission unlocks after one other (`after`). The order was chosen so that the learner who follows it straight meets
at most the budget of new cards in every mission, and so that each prerequisite teaches something the next mission
builds on:

```
m00 ─ m01 ─ m02
   └ m03 ─ m04, m05
         └ m06 ─ m15 ─ m10 ─ m13, m16
                     └ m11 ─ m09 ─ m14
                           └ m07 ─ m08 ─ m17 ─ m12
```

- **m06 before m15:** delegated rights and the output filter come before the team; m11's "a team inherits rights it
  should not have" builds on the first, and m10's "a filter is not enough" on the second.
- **m15 before m10 and m11:** both offer team builds.
- **m11 before m09 and m07:** a team working in a repository leads to code execution (m09) and to the research team (m07).
- **m08 and m17 before m12:** the patent landscape (queries that leak invention details) and collecting the
  contributions (a full window, superseded versions, unreadable files) come before the hostile, confidential report.

m04 and m05 unlock nothing: they stay open after m03 as lessons of their own (early warnings, branches), and nothing
later needs their cards. No straight path meets more than the budget. The instructor can unlock any mission.

## Example: trimming and a bridge (m08, m09 and m12)

- **Trim.** m08 and m09 offered the self-hosting extras (local helpers, GPU reserve, GPU queue) that m16 now teaches, so
  they were removed there. m15 also introduces shared notes and the forgotten rule, so neither counts as new at level 3.
  m08 now introduces 7 cards, m09 8 cards and 6 threats: no ceiling. Later, data sent home was added to m09 (so that
  its egress allow-list matters); to stay at 6 threats, m09's expired-token fault was dropped, since m14 (right after
  it) already teaches it.
- **Bridge.** m12 introduced 8 cards and 9 threats. Its "volume" faults (context overflow, superseded versions,
  unreadable files, a changed template) need no attacker, so they moved into a faults-only level-3 mission, **m17
  "Collect the contributions"**, which m12 now comes after. m12 introduces 6 cards and 5 threats: the hostile and
  confidential half. A bridge is the right tool when one mission carries two separable lessons and the first needs
  nothing from the second.

