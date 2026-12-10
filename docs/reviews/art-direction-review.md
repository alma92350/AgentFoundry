# Art direction review of the PRD (v1.0)

Reviewer role: senior art director for games and UI. Integrated into PRD v1.1 in the section "Look, feel and screens"; requirements AD1–AD14.

## Verdict

The concept is strong and can be produced: a robot carrying data parcels around a city with a firewall wall makes trust boundaries visible. In v1.0, however, the visual section was too thin to guide a coding agent. It had no palette, no card anatomy, no map layout and no type or asset rules. Its single colour rule (red parcel = untrusted, gold parcel = restricted) fails for colour-blind players and clashes with the orange and red paths described elsewhere.

## Issues and changes adopted

| # | Issue | Change made in PRD v1.1 |
| --- | --- | --- |
| 1 | No style, so the look risks drifting toward existing games | Flat, top-down blueprint style drawn in code; no real logos; generic names for hosting sites |
| 2 | Palette not safe for colour-blind players | Token palette based on Okabe-Ito; untrusted = vermilion triangle, restricted = blue padlocked square |
| 3 | Colour carries meaning on its own | Every colour meaning also has a shape and a glyph; greyscale playability test |
| 4 | No brief for the robot | Robot built from simple shapes, 6 face states, 4 gear sockets, must not resemble known robots |
| 5 | No card anatomy | 5:7 card layout; 9 families grouped into 4 band colours |
| 6 | Map layout missing; figures were placeholders | Wall at 40% of map width, gate, building slots, preview of paths that cross the wall |
| 7 | 50 cases cannot be read in the run theatre | 5×10 case strip, speeds 1×, 4× and 16×, skip to next event, auto-pause |
| 8 | No replay timeline design | Lanes timeline controlled by keyboard |
| 9 | Web fonts would add downloads | System font stack, tabular numbers, minimum text sizes |
| 10 | No screen-size targets | Reference 1920×1080, minimum 1366×768, projector mode, light theme by default |
| 11 | Motion and themes | Follow reduced motion, no flashing faster than 3 Hz, high-contrast theme, design tokens in CSS |
| 12 | No asset pipeline | One SVG sprite sheet, naming and size rules, art budget under 150 KB |
| 13 | French and English layouts | Strings kept in locale files, character limits, a +40% pseudo-locale test, `Intl` number formats |

## Open questions raised

- Does the robot get a name, and should it be translated?
- May vendor names appear as text labels, without logos?
- Projector resolution at venues?
- Primary authoring language, French or English?
- Badge style?
