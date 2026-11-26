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
  },
]);

/** The mission with this id, or the first one. */
export function missionById(id) {
  return MISSIONS.find((mission) => mission.id === id) ?? MISSIONS[0];
}
