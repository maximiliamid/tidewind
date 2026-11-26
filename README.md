# Tidewind

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/maximiliamid/tidewind/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/maximiliamid/tidewind/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Tidewind is a flight game for the desktop browser. You fly around Calder Isle at golden hour: thread gates through a sea arch and a mountain valley, drop supply crates that drift with the wind, keep an eye on fuel and damage, and land on a 1 km runway that grades your touchdown. Two aircraft: the MiG-23 MLD jet, whose wings sweep back as it speeds up and whose gear folds away after take-off, with its own engine, afterburner, drag chute, camera and wider gate layouts; and the Skerry TW-7, a small high-wing island hopper. Choose in Settings.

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

- `game/src/flight/`: the flight model (lift curve with a stall, induced and wave drag, propeller or turbojet thrust with an afterburner, rate-command handling with angle-of-attack and sideslip stability), spring-damper landing gear with brakes and nose-wheel steering, the jet's automatic wing sweep, retracting gear and drag chute, engine, fuel and damage, airframe contacts that decide crash or scrape, and the aircraft profiles.
- `game/src/world/`: Calder Isle's height field at 12.5 m (physics samples the same triangles the mesh draws), the terrain in culled chunks with a physically based splat of sand by the shore and triplanar rock on steep ground, Calder Field with painted runway markings and a working PAPI, sea stacks, Heron Arch, the lighthouse and wind turbines with matching colliders, and instanced woods: detailed trees around the camera, low-poly ones beyond, culled by distance.
- `game/src/world/sky-environment.js`, `ocean-surface.js`, `game/src/render/horizon-fog.js`: an HDR sky used as background and image-based light, turned so its low sun lines up with the directional light, shadows and the sea's glint; three.js r170's `Water` with a seabed tint and shoreline foam baked from the height field (reflection size per preset, none on Low); and fog whose colour follows the HDR's horizon in each direction.
- `game/src/mission/`: the mission catalog, gates, supply drops, touchdown grading and the tutorial coach.
- `game/src/hud/`, `game/src/ui/`: the HUD with its lit instrument panel, and the menus.
- `game/src/audio/`: engine, wind, stall horn and cues synthesized with WebAudio.
- `game/src/render/`: the renderer and graphics presets, the MiG-23's moving parts (wings, flaps, tailplanes, rudder, gear and doors, ventral fin) with its afterburner and drag chute, the procedural Skerry, the chase camera and particle effects.

Every file is local and the game makes no network request. Graphics presets (Low to Ultra) trade shadows, sea reflections, ground detail, draw distance, resolution and tree count for frame rate. The full asset list with sources, licences and changes is in `game/assets/CREDITS.txt`, and in the game under Credits.

## Credits and licences

- Tidewind code: MIT, see `LICENSE`.
- [Three.js](https://threejs.org) r170 (npm `three@0.170.0`), MIT, vendored as `game/vendor/three.module.min.js` with its licence in `game/vendor/three-LICENSE.txt`; the `Water`, `GLTFLoader` and `BufferGeometryUtils` addons from the same package, unchanged, in `game/vendor/three-addons/`; `waternormals.jpg` from the three.js repository at tag r170.
- [Mig-23 MLD](https://sketchfab.com/3d-models/mig-23-mld-7a13c91f07e042a685b4d265644fdc06) by [Tim Samedov](https://sketchfab.com/citizensnip), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): turned and scaled to 16.70 m, missiles removed, fixed parts merged per material, moving parts split onto hinges, textures re-encoded; the game animates the wings, controls and gear and draws the afterburner and drag chute.
- Trees from [Quaternius](https://quaternius.com)'s Ultimate Stylized Nature pack, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/): four models grounded, scaled to unit height and packed into one file with reduced textures (licence file in `game/assets/trees/`).
- [Kloppenheim 06 (Pure Sky)](https://polyhaven.com/a/kloppenheim_06_puresky) by Greg Zaal and Jarod Guest, [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02) by Amal Kumar and [Coast Sand 01](https://polyhaven.com/a/coast_sand_01) by Rob Tuytel, from Poly Haven, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), unchanged files (the sky is turned at run time to match the sun).
- B612 by the B612 Project and Big Shoulders Stencil Display, both SIL Open Font License 1.1, in `game/vendor/fonts/` with their licences.
- Built with Claude Code for make.fun's "Make the best flight game" bounty.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
