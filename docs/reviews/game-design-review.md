# Game design review of the PRD (v1.0)

Reviewer role: senior game designer (serious games, card-driven builders). Integrated into PRD v1.1; requirements GD1–GD10.

## Verdict

The core idea is strong: a deterministic, card-driven builder where every module fixes one thing and breaks another is the right engine for teaching trade-offs. As written, though, v1.0 cannot be played. The loop has no time budget. There are no win or fail states. Several resources have no numbers. The score can be gamed by shipping nothing.

## Issues and changes adopted

| # | Issue | Change made in PRD v1.1 |
| --- | --- | --- |
| 1 | Loop does not fit 10–20 min | Round timing table; at most 2 deploys per round; the second run reuses the seed and is the one scored |
| 2 | "Answer shown" in mission 0 removes the lesson | Scripted tutorial: build the suggested agent, see it fail, rebuild as a script, compare |
| 3 | Replay task undefined, free text cannot be graded | Up to 3 preselected failed cases; the player picks the step and the cause card |
| 4 | Resources have no numbers; reviewer attention unclear | Start, threshold and display values; 1 credit = $0.10; trust 100; reviewer attention 12 points; reviewer is simulated, the player sets the policy |
| 5 | Score exploit: shipping nothing earns 55 points | Safety, cost and time multiplied by success rate; approach points only from 70% success; separate test, scored and luck seeds |
| 6 | Traps must be readable; "justifies" cannot be graded | Trap signal in every brief; reason chips |
| 7 | Difficulty curve too steep at level 2 | At most 2 new card families per mission; level 4 becomes a mode |
| 8 | No win or fail states | Pass rule, 1 to 3 stars, end conditions |
| 9 | Little reason to replay | Mutator cards and session codes (release 2) |
| 10 | Red versus blue is unbalanced | Recon phase, attacks only through paths the build has, separate red score, roles swap |
| 11 | Mechanics hard to access | Keyboard and click for every action, no real-time input, text trace, resources revealed level by level |

## Open questions raised

- Is the score a learning outcome or only motivation? Should workshops show leaderboards?
- Should players ever act as the reviewer?
- How many rounds per session? Must missions be unlocked in order, or does the instructor choose?
- Target first-try pass rate per level (proposed: L0 90%, L1 70%, L2 50%, L3 35%)?
- Is level 4 worth its cost compared with more mission packs?
