# Sound design review of the PRD (v1.0)

Reviewer role: senior sound designer / audio lead. Integrated into PRD v1.1 as the section "Sound and audio feedback" and requirements SD1–SD9.

## Verdict

The PRD has no audio section, but three things it describes are easy to hear: cause and effect in the run theatre, reviewer fatigue, and the flashing exit. Sound would sharpen them at very little cost. The main risk is 30 laptops beeping out of sync in one room, so audio is **off by default on player laptops** and **on in the presenter view**. All sound is synthesised in code, which needs no asset files, no licences and no network calls.

## Key recommendations

- Audio repeats a visual cue and never carries information on its own; the game is fully playable muted.
- Loud sounds only for moments with consequences (leak, shutdown, exit flash); routine events stay quiet.
- Priorities P1–P3, at most 6 voices at once, ducking for P1 stingers, throttling at high run speed so 50 cases sound like a rhythm and not like noise.
- Procedural Web Audio module of under 8 KB gzipped; the AudioContext starts only after a user gesture; mute, master volume and per-category toggles; a reduced sensory mode.
- No music in Release 1.

The full event table, mixing rules and requirements are in the PRD section "Sound and audio feedback".

## Open questions raised

- Does the workshop room have projector or PA audio, or only laptop speakers?
- Should students wear headphones (and turn sound on) when playing solo?
- In red versus blue, should the attacking team hear their success sound? It could leak information to the room.
- Does a corporate laptop policy block audio in the browser?
- Hosting inconsistency: the PRD says "inside the firewall" while the plan uses GitHub Pages.
