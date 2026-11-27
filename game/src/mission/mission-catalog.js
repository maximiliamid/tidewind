// The missions flown from Calder Field. Each one starts on runway 09, sets an objective, and ends with a
// landing that is graded. Gates face the direction they should be flown through: the leg from the previous
// gate by default, or an explicit heading where the line through the gate matters (the arch, final approach).

import { CALDER_FIELD } from '../world/island-layout.js';

/** Where every mission starts: the western end of runway 09, pointing east, engine idling. */
export const RUNWAY_09_START = Object.freeze({
  x: CALDER_FIELD.centerX - CALDER_FIELD.length / 2 + 45,
  z: CALDER_FIELD.centerZ,
  headingDeg: 90,
});

export const MISSIONS = Object.freeze([
  {
    id: 'first-flight',
    title: 'First flight',
    kind: 'tutorial',
    summary: 'Take off over Calder Bay, fly three gates around the water, then turn back and land on runway 27.',
    objective: 'Fly the bay circuit and land on runway 27',
    fuelLitres: 80,
    gates: [
      { x: 650, y: 80, z: 950, radius: 40, label: 'Straight out' },
      { x: 1300, y: 140, z: 500, radius: 40, label: 'Crosswind' },
      { x: 2000, y: 140, z: 450, radius: 40, label: 'Downwind' },
      { x: 1150, y: 66, z: 950, radius: 40, label: 'Final approach', headingDeg: 270, entry: 900 },
    ],
    // The jet's circuit: out past the bay, a wide right turn over the open sea, a long final onto runway 27.
    jet: {
      fuelLitres: 1500,
      gates: [
        { x: 1300, y: 150, z: 950, radius: 60, label: 'Straight out' },
        { x: 2600, y: 250, z: 250, radius: 60, label: 'Crosswind' },
        { x: 4000, y: 280, z: -50, radius: 60, label: 'Downwind' },
        // `via`: where a pilot swings wide to line up (the far side of the turn); not a gate.
        { x: 1400, y: 75, z: 950, radius: 55, label: 'Final approach', headingDeg: 270, entry: 1500, via: [{ x: 4750, y: 260, z: 450 }] },
      ],
    },
  },
  {
    id: 'lantern-run',
    title: 'The Lantern Run',
    kind: 'gates',
    summary: 'Eleven gates around Calder Isle: the Saltstack gap, Heron Arch, the north cliffs, the Windgap valley and the turbine ridge, then a landing at Calder Field.',
    objective: 'Fly all eleven gates in order, then land',
    fuelLitres: 70,
    par: { gold: 260, silver: 305, bronze: 360 },
    gates: [
      { x: 800, y: 70, z: 1000, radius: 28, label: 'Bay mouth' },
      { x: 1700, y: 46, z: 500, radius: 24, label: 'Saltstack gap' },
      { x: 2300, y: 20, z: -350, radius: 15, label: 'Heron Arch', headingDeg: 35 },
      { x: 2200, y: 50, z: -1550, radius: 24, label: 'Brisa Point' },
      { x: 1100, y: 55, z: -2030, radius: 24, label: 'North cliffs' },
      { x: 430, y: 70, z: -1880, radius: 22, label: 'Windgap mouth' },
      { x: 130, y: 118, z: -1000, radius: 22, label: 'The Windgap' },
      { x: -400, y: 140, z: -150, radius: 22, label: 'Valley exit' },
      { x: -1558, y: 212, z: 150, radius: 18, label: 'Turbine gate' },
      { x: -2280, y: 85, z: 930, radius: 24, label: 'Lantern Head' },
      { x: -1550, y: 60, z: 950, radius: 26, label: 'Final approach', headingDeg: 90 },
    ],
    // The jet's route: the same arch, stacks and valley with gates about twice as wide. Round the north coast it
    // follows one steady left arc of about 960 m radius (a 48 degree bank at 200 kt) from Brisa Point to the mouth
    // of the Windgap, lined up with the valley, then past the turbines to Gannet Head, round over the western sea
    // and down a long final onto runway 09. Full afterburner all the way would empty the tank.
    jet: {
      summary: 'Twelve gates around Calder Isle: the Saltstack gap, Heron Arch, a long arc round the north cliffs, the Windgap valley and the turbine ridge, then a landing at Calder Field.',
      objective: 'Fly all twelve gates in order, then land',
      fuelLitres: 950,
      par: { gold: 165, silver: 195, bronze: 235 },
      gates: [
        { x: 850, y: 90, z: 880, radius: 50, label: 'Bay mouth' },
        { x: 1700, y: 46, z: 500, radius: 32, label: 'Saltstack gap', headingDeg: 61 },
        { x: 2300, y: 20, z: -350, radius: 30, label: 'Heron Arch', headingDeg: 35 },
        { x: 2350, y: 60, z: -1600, radius: 45, label: 'Brisa Point' },
        { x: 1870, y: 65, z: -2430, radius: 50, label: 'North cliffs' },
        { x: 910, y: 70, z: -2430, radius: 50, label: 'North shore' },
        { x: 430, y: 80, z: -1900, radius: 45, label: 'Windgap mouth' },
        { x: 130, y: 118, z: -1000, radius: 40, label: 'The Windgap' },
        { x: -400, y: 140, z: -150, radius: 40, label: 'Valley exit' },
        { x: -1558, y: 212, z: 150, radius: 34, label: 'Turbine gate' },
        { x: -2650, y: 110, z: -150, radius: 55, label: 'Gannet Head' },
        { x: -2350, y: 100, z: 950, radius: 60, label: 'Final approach', headingDeg: 90, entry: 800, via: [{ x: -3300, y: 110, z: -50 }, { x: -3650, y: 110, z: 550 }] },
      ],
    },
  },
  {
    id: 'supply-drop',
    title: 'Supply Drop',
    kind: 'drops',
    summary: 'Two crates for the island: one for the Lantern Head cottage, one for the shepherds in the Windgap. A falling crate drifts with the wind, so read the orange smoke and drop upwind. Then land.',
    objective: 'Drop both crates close to their marks, then land',
    fuelLitres: 62,
    par: { gold: 230, silver: 285, bronze: 345 },
    gates: [],
    drops: [
      { x: -2385, z: 1108, radius: 25, label: 'Lantern Head cottage' },
      { x: -300, z: -330, radius: 25, label: 'Windgap camp' },
    ],
    // Par from the route length at about 220 kt (takeoff east, back west to Lantern Head, the Windgap, land).
    jet: {
      fuelLitres: 900,
      par: { gold: 175, silver: 210, bronze: 250 },
      summary: 'Two crates for the island: one for the Lantern Head cottage, one for the shepherds in the Windgap. At jet speed a crate flies on for some 200 m: the sight marks where it would land in still air, so release as it crosses the mark, a little upwind of it when the smoke leans. Then land.',
    },
  },
]);

/** Every gate leg of every mission as a segment { ax, ay, az, bx, by, bz }, the first from the runway climb-out. */
export function missionLegs() {
  const legs = [];
  for (const mission of MISSIONS) {
    for (const gates of [mission.gates, mission.jet?.gates ?? []]) {
      let previous = { x: RUNWAY_09_START.x + 500, y: 25, z: RUNWAY_09_START.z };
      for (const gate of gates) {
        legs.push({ ax: previous.x, ay: previous.y, az: previous.z, bx: gate.x, by: gate.y, bz: gate.z });
        previous = gate;
      }
    }
  }
  return legs;
}

/** A mission as flown with an aircraft layout ('prop' or 'jet'): the layout's gates, fuel and par replace the defaults. */
export function missionForLayout(mission, layout) {
  const override = mission[layout];
  return override ? { ...mission, ...override, layout } : { ...mission, layout: 'prop' };
}

/** The mission with this id, or the first one. */
export function missionById(id) {
  return MISSIONS.find((mission) => mission.id === id) ?? MISSIONS[0];
}
