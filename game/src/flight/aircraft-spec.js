// The Skerry TW-7: a two-seat, high-wing island hopper. Numbers are SI (kg, m, N, m/s, rad).
// Body axes: forward is -Z, up is +Y, right is +X, origin at the centre of gravity. The 3D model in
// render/aircraft-model.js is built to the same offsets, so what you see is what touches the ground.

export const SKERRY_TW7 = Object.freeze({
  name: 'Skerry TW-7',
  registration: 'TW-7',
  emptyMassKg: 790,
  crewMassKg: 95,
  fuelCapacityLitres: 120,
  fuelKgPerLitre: 0.72,

  wingAreaM2: 16.2,
  wingSpanM: 10.8,
  inertia: Object.freeze({ pitch: 1550, yaw: 2300, roll: 1150 }),

  maxThrustN: 3600,
  propZeroThrustSpeed: 95,
  idleThrustFraction: 0.07,

  cl0: 0.26,
  clAlpha: 5.0,
  stallAlpha: 0.27,
  negativeStallAlpha: 0.2,
  flapLift: 0.52,
  flapStallShift: -0.025,
  flapDrag: 0.065,
  flapTrimAlpha: -0.03,
  cd0: 0.03,
  inducedK: 0.056,
  damageDrag: 0.05,
  sideForceSlope: 0.9,
  groundEffect: 0.16,

  maxPitchRate: 1.1,
  maxRollRate: 1.7,
  maxYawRate: 0.6,
  alphaStability: 2.3,
  weathervane: 2.6,
  dihedralEffect: 0.6,
  trimAlpha: 0.045,
  referenceDynamicPressure: 1240,
  rateResponse: 6.5,

  stallSpeedCleanMs: 26,
  vneMs: 82,
  gLimit: 4.2,
  noseSteerMax: 0.42,

  /** Wheels: centre offset, radius, suspension travel, spring and damper. */
  gear: Object.freeze([
    { id: 'nose', offset: [0, -1.25, -1.85], radius: 0.27, travel: 0.32, stiffness: 38000, damping: 3800, brakes: false, steers: true },
    { id: 'left main', offset: [-1.25, -1.25, 0.32], radius: 0.3, travel: 0.3, stiffness: 52000, damping: 5200, brakes: true, steers: false },
    { id: 'right main', offset: [1.25, -1.25, 0.32], radius: 0.3, travel: 0.3, stiffness: 52000, damping: 5200, brakes: true, steers: false },
  ]),

  /** Airframe points checked against terrain, sea and obstacles. Fatal points crash on any firm contact. */
  hull: Object.freeze([
    { id: 'propeller', label: 'The propeller', offset: [0, -0.05, -3.45], fatal: true },
    { id: 'nose', label: 'The nose', offset: [0, -0.5, -2.85], fatal: true },
    { id: 'cabin', label: 'The cabin roof', offset: [0, 1.05, -0.6], fatal: true },
    { id: 'left tip', label: 'The left wingtip', offset: [-5.35, 0.92, -0.15], fatal: false },
    { id: 'right tip', label: 'The right wingtip', offset: [5.35, 0.92, -0.15], fatal: false },
    { id: 'left wing', label: 'The left wing', offset: [-2.7, 0.95, -0.15], fatal: false },
    { id: 'right wing', label: 'The right wing', offset: [2.7, 0.95, -0.15], fatal: false },
    { id: 'tail', label: 'The tail', offset: [0, 0.2, 4.05], fatal: false },
    { id: 'fin', label: 'The fin', offset: [0, 1.55, 4.15], fatal: false },
    { id: 'belly', label: 'The belly', offset: [0, -0.8, 0.6], fatal: false },
  ]),
});

/** Total mass for a fuel load. */
export function aircraftMassKg(spec, fuelLitres) {
  return spec.emptyMassKg + spec.crewMassKg + fuelLitres * spec.fuelKgPerLitre;
}
