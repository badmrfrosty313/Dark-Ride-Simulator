# GAME_DESIGN

Dark Ride Simulator is becoming a commercial Steam game: a dispatch / operations
puzzle about running a trackless dark ride. The V1 Operations Lab stays in the
build as a sandbox; the game is layered on top of the same engine.

## The core pivot

In the lab, the interlocking does everything and the player watches.
In the game, **the player is the interlocking**. Signals the player controls
decide when vehicles may enter the next block. Releasing a vehicle into an
occupied block trips the real safety diagnostics and ends the shift.
Automation (auto signals, auto dispatch, maintenance spur) becomes something the
player earns, not something that plays for them.

Reference point: Rail Route (railway dispatching, ~52k copies est.).
Closest competitor: Scream Operator (haunted dark ride sim, planned Q1 2027).

## Core loop (per level)

1. **Brief**: the level names the ride, fleet size, shift length, and guest goal.
2. **Shift**: guests arrive, vehicles cycle. Most block entries are automatic;
   the level marks some block entries as **manual signals** the player clears by
   clicking. A cleared signal admits exactly one vehicle, then drops to red.
3. **Fail**: any safety violation (double occupancy or reservation conflict that
   persists 3 frames) ends the shift immediately.
4. **Score**: guests delivered when the shift ends. Thresholds give 1 to 3 stars.

## Design rules

- Never fake the simulation. Score and failure come from the engine's real state.
- The player's mistakes must be visible and explainable (event log, block board).
- Spectacle matters now: Steam sells on capsule art and GIFs.
- The Operations Lab must keep passing its own drill.

## Roadmap (one chunk per working day)

Chunks are sized for about one focused session. Mark each `[x]` when merged to
the `game-mode` branch, with the date.

### Phase 1: Find the fun (playable on itch.io)

- [x] 01: Game layer skeleton. Level 1 "Opening Night": brief, shift timer,
      manual signals at B1 (station dispatch) and B3 (The Void), safety fail,
      results with stars, Lab/Game toggle. Fix stray `\n` in index.html. (2026-12-16)
- [ ] 02a: Fix pre-existing lab bug: "Run Full Drill" times out in WAIT_RETURN
      on `main` too (auto dispatch keeps the station busy so the maintenance
      vehicle never gets a return window). Pause auto dispatch during WAIT_RETURN.
- [ ] 02: Level data file + level select screen; levels 2 and 3
      (more vehicles, more manual signals). Per-level fleet size.
- [ ] 03: Readability pass: signal lamps pulse when a vehicle is waiting,
      hover tooltips, "why did I fail" replay of the last 5 seconds of log.
- [ ] 04: Hold cost: guests on held vehicles lose patience; patience feeds score.
- [ ] 05: Events during a shift: scripted faults and guest surges per level.
- [ ] 06: Progression: save stars in localStorage, unlock levels, unlock
      automation upgrades (auto signal on one block, auto dispatch).
- [ ] 07: Sound: signal click, hold chime, safety klaxon, shift-end sting.
- [ ] 08: Tutorial overlays for levels 1 and 2.
- [ ] 09: Package as a web build for itch.io; write the itch page.
- [ ] 10: Playtest feedback round (r/playmygame); triage list in this doc.

### Phase 2: Demo (Steam page + wishlists)

- [ ] 11-14: Levels 4 to 10, including the maintenance branch as a level mechanic.
- [ ] 15-16: Themed scene art for the five zones; vehicle sprite.
- [ ] 17: Tauri wrapper for Windows; Steamworks integration plan.
- [ ] 18: Steam store page assets: capsule, screenshots, 30-second GIF.
- [ ] 19: Demo build for Steam Next Fest.

## Balance notes

Level 1 was balanced with scripted bots through `window.DarkRideGame`
(4 vehicles, 48 guests/min, 180 s shift):

| Policy | Guests |
|---|---|
| Pre-clears when block empty and unreserved | 120 (3 stars) |
| Clears the instant a vehicle stops | 96 (2 stars) |
| Clears 2 s after a vehicle stops | 78 (1 star) |
| Clears when empty, ignoring reservations | safety fail |
| Leaves every signal green | safety fail |

With only 3 vehicles nothing is ever contested and "always green" wins, so
fleet density is what creates tension. Keep that in mind for every level.

## Open questions

- Is manual-signal timing alone fun past level 3? Chunk 04 (hold cost) and
  05 (events) are the bets if it is not.
- Pixel art vs clean schematic look. Decide before Phase 2 art chunks.
