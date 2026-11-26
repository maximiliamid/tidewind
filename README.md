# Tidewind

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/maximiliamid/tidewind/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/maximiliamid/tidewind/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Tidewind is a flight game for the desktop browser. You fly the Skerry TW-7, a small high-wing island hopper, around Calder Isle: thread gates through a sea arch and a mountain valley, drop supply crates that drift with the wind, keep an eye on fuel and damage, and land on a 1 km runway that grades your touchdown.

![Heron Arch on the Lantern Run](screenshots/1-heron-arch.jpg)

## Run it

```sh
node serve.ts                                   # serves game/ on http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # the hand-in: copies game/ and screenshots/, writes dossier.json
node tools/check-entry.ts                       # pre-submission check: two byte-identical hand-in runs, gate caps, references
```

The game is static files under `game/` with no build step and no network request: any static server works. It needs Node.js 22.18 or later for the scripts and a desktop browser with WebGL 2 for the game.

## Missions

- **First flight.** A ten-step interactive tutorial: open the throttle, lift off, climb, fly three gates around Calder Bay, then come round and land on runway 27. Each instruction clears when you do it.
- **The Lantern Run.** Eleven gates in order: the Saltstack gap, through Heron Arch at 20 m over the sea, round Brisa Point and the north cliffs, down the Windgap valley, between two turning wind turbines, past the Lantern Head lighthouse, then a landing on runway 09. Gold par is 4:20, and the fuel load will not cover the whole run at full throttle.
- **Supply Drop.** Two crates on parachutes, one for the Lantern Head cottage and one for the shepherds in the Windgap. A crate drifts with the wind, so read the orange smoke and drop upwind. Each landing is measured against its mark.

Every run ends with a touchdown that is graded from the real sink rate, bank, centre-line offset and distance past the threshold. Crashes name what hit what and at what speed, and you can retry from the last gate.

## Controls

| Keys | Action |
| --- | --- |
| W / S or Up / Down | Nose down / nose up |
| A / D or Left / Right | Bank left / right |
| Q / E | Rudder (steers on the ground) |
| R or Shift / F, mouse wheel | Throttle up / down |
| Hold left mouse button | Fly with the mouse as a stick |
| Hold right mouse button | Look around |
| X / Z | Flaps down / up |
| Space | Wheel brakes |
| B | Drop a crate (Supply Drop) |
| C | Near or far chase camera |
| P or Esc | Pause |
| Backspace | Restart the run |

Flight assist (on by default, in Settings) holds your flight path when the stick is centred and softens stalls; turns still need back pressure.

## How it is built

- `game/src/flight/`: the flight model (lift curve with a stall, induced drag, propeller thrust, rate-command handling with angle-of-attack and sideslip stability), spring-damper landing gear with brakes and nose-wheel steering, engine, fuel and damage, and airframe contacts that decide crash or scrape.
- `game/src/world/`: Calder Isle's height field (physics samples the same triangles the mesh draws), the terrain mesh, Calder Field with painted runway markings and a working PAPI, sea stacks, Heron Arch, the lighthouse and wind turbines with matching colliders, trees, clouds, sea and sky.
- `game/src/mission/`: the mission catalog, gates, supply drops, touchdown grading and the tutorial coach.
- `game/src/hud/`, `game/src/ui/`: the HUD with its lit instrument panel, and the menus.
- `game/src/audio/`: engine, wind, stall horn and cues synthesized with WebAudio.
- `game/src/render/`: the renderer and graphics presets, the procedural aircraft model, the chase camera and particle effects.

All geometry, textures and sounds are generated in code. Graphics presets (Low to Ultra) trade shadows, draw distance, resolution and tree count for frame rate.

## Credits and licences

- Tidewind code: MIT, see `LICENSE`.
- [Three.js](https://threejs.org) r170, MIT, vendored as `game/vendor/three.module.min.js` with its licence in `game/vendor/three-LICENSE.txt`.
- B612 by the B612 Project and Big Shoulders Stencil Display, both SIL Open Font License 1.1, in `game/vendor/fonts/` with their licences.
- Built with Claude Code for make.fun's "Make the best flight game" bounty.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
