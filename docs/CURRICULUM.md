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
| 2 | m04–m06 | Teams of agents, branches, identities; the first attacks |
| 3 | m07–m11 | Research, patents, code execution, chat, secrets in the vault; attack chains |
| 4 | m12–m14 | Expert work: confidential context, repairing a live build, where keys are kept |

## The rules the check enforces

- **Budget.** A mission may introduce at most **8 new cards** and **6 new threats** (events), counted against every mission
  of a lower level. A few older missions were already heavier when the check came in. Their current load is a
  ceiling (`CEILING` in `src/data/curriculum.js`): it may shrink, never grow, and each is a candidate for splitting.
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
