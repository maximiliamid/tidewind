// The hand-placed layout of Calder Isle and its neighbours: every landmark the terrain, the obstacles and the
// missions share, in metres. +X is east, -Z is north, sea level is y = 0.

export const SEA_LEVEL = 0;
export const WORLD_SEED = 7121;

/** Calder Field, runway 09/27: its axis runs east-west along the island's southern plain. */
export const CALDER_FIELD = Object.freeze({
  name: 'Calder Field',
  centerX: -250,
  centerZ: 950,
  length: 1000,
  width: 30,
  elevation: 8,
  /** Runway 09 lands toward the east (heading 090), runway 27 toward the west. */
  designators: ['09', '27'],
});

/** Raised land: ellipses with noisy coastlines. `lift` scales how high their plains rise. */
export const LANDMASSES = Object.freeze([
  { name: 'Calder Isle', x: -200, z: -150, rx: 2350, rz: 1600, lift: 1 },
  { name: 'the south-west downs', x: -1650, z: 880, rx: 760, rz: 430, lift: 0.8 },
  { name: 'Lantern Head', x: -2330, z: 1090, rx: 430, rz: 270, lift: 0.75 },
  { name: 'Heron Rock', x: 2440, z: -260, rx: 190, rz: 150, lift: 0.8 },
  { name: 'Gull Skerry', x: 2050, z: 1450, rx: 150, rz: 110, lift: 0.5 },
  { name: 'Gull Skerry', x: -900, z: -2150, rx: 170, rz: 120, lift: 0.5 },
  // Headlands that break up the west and north-west coasts, clear of every mission route.
  { name: 'Gannet Head', x: -2470, z: -380, rx: 430, rz: 170, lift: 0.75 },
  { name: 'Rook Point', x: -1420, z: -1560, rx: 320, rz: 190, lift: 0.9 },
]);

/** Sea carved back into the land. */
export const BAYS = Object.freeze([
  { name: 'Calder Bay', x: 1550, z: 760, radius: 700 },
  { name: 'Calder Bay', x: 1950, z: 330, radius: 430 },
  { name: 'Selkie Cove', x: -1950, z: -1150, radius: 330 },
  // Smaller coves on the south and east shores.
  { name: 'Skerry Cove', x: -720, z: 1500, radius: 230 },
  { name: 'Otter Cove', x: 1930, z: -930, radius: 250 },
]);

/** Ridges: a segment with a crest height and half-width. The Calder Range runs across the north. */
export const RIDGES = Object.freeze([
  { name: 'the Calder Range', ax: -1450, az: -760, bx: -520, bz: -1060, height: 360, halfWidth: 430 },
  { name: 'Mount Calder', ax: -520, az: -1060, bx: 60, bz: -1010, height: 520, halfWidth: 460 },
  { name: 'Brisa Peak', ax: 240, az: -1000, bx: 980, bz: -720, height: 430, halfWidth: 420 },
  { name: 'Turbine Ridge', ax: -1480, az: -320, bx: -1640, bz: 640, height: 165, halfWidth: 250 },
]);

/** The Windgap: a valley cut through the Calder Range from the north shore to the southern plain. */
export const VALLEYS = Object.freeze([
  {
    name: 'the Windgap',
    points: [
      [430, -1900],
      [250, -1300],
      [130, -1000],
      [-60, -750],
      [-400, -150],
      [-560, 320],
    ],
    floors: [10, 38, 62, 70, 55, 30],
    halfWidth: 170,
  },
]);

/** Sea stacks off the east coast. Two of them frame a checkpoint gate. */
export const SEA_STACKS = Object.freeze([
  { name: 'North Saltstack', x: 1732, z: 557, radius: 15, height: 62 },
  { name: 'South Saltstack', x: 1668, z: 443, radius: 14, height: 55 },
  { name: 'Saltstack', x: 1830, z: 660, radius: 11, height: 38 },
  { name: 'Saltstack', x: 1585, z: 360, radius: 10, height: 33 },
  { name: 'Saltstack', x: 1905, z: 430, radius: 9, height: 27 },
]);

/** Heron Arch: a free-standing sea arch whose opening faces the course (axis along heading 035). */
export const HERON_ARCH = Object.freeze({
  name: 'Heron Arch',
  x: 2300,
  z: -350,
  headingDeg: 35,
  innerRadius: 40,
  thickness: 14,
  depth: 16,
});

/** The lighthouse on the tip of Lantern Head. */
export const LIGHTHOUSE = Object.freeze({ name: 'Lantern Head lighthouse', x: -2450, z: 1180, height: 30, radius: 4.2 });

/** Wind turbines along Turbine Ridge, rotors facing the westerly wind. Two of them flank a gate. */
export const TURBINES = Object.freeze([
  { x: -1500, z: -200 },
  { x: -1529, z: -15 },
  { x: -1549, z: 95 },
  { x: -1568, z: 205 },
  { x: -1598, z: 390 },
  { x: -1625, z: 560 },
]);
export const TURBINE_TOWER_HEIGHT = 55;
export const TURBINE_BLADE_LENGTH = 26;

/** The prevailing wind: from the west-south-west. */
export const PREVAILING_WIND = Object.freeze({ fromDeg: 250, speed: 5.5, gust: 2.2 });
