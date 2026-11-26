// The Skerry TW-7: a two-seat, high-wing island hopper. Numbers are SI (kg, m, N, m/s, rad).
// Body axes: forward is -Z, up is +Y, right is +X, origin at the centre of gravity. The 3D model in
// render/aircraft-model.js is built to the same offsets, so what you see is what touches the ground.

export const SKERRY_TW7 = Object.freeze({
  name: 'Skerry TW-7',
  registration: 'TW-7',
  engine: 'prop',
  /** Height of the centre of gravity above the ground when parked (gear offset + wheel radius - sag). */
  restHeightM: 1.49,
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

/**
 * The MiG-23 MLD, flown here without weapons. Mass, fuel, wing area, span and thrust follow the published
 * figures (10.5 t empty, 5,750 L internal fuel, 37.35 m2, 13.97 m, 83.6 kN dry and about 122 kN with
 * afterburner); the aerodynamic slopes, control rates and the assist's 6 G pull limit are tuned for a
 * keyboard, not taken from a flight manual. The wings sweep and the gear retracts on their own
 * (aircraft-systems.js): that moves the model and the wingtip contacts, not the aerodynamics. Origin at the
 * centre of gravity, forward -Z; wheels and hull points are measured from the 3D model at its real 16.7 m.
 */
export const MIG23_MLD = Object.freeze({
  name: 'MiG-23 MLD',
  registration: '23',
  engine: 'jet',
  restHeightM: 1.8,
  sweepsWings: true,
  retractsGear: true,
  emptyMassKg: 10550,
  crewMassKg: 100,
  fuelCapacityLitres: 5750,
  fuelKgPerLitre: 0.79,

  wingAreaM2: 37.35,
  wingSpanM: 13.97,
  inertia: Object.freeze({ pitch: 120000, yaw: 140000, roll: 30000 }),

  dryThrustN: 83600,
  reheatThrustN: 122000,
  /** Throttle above this lights the afterburner. */
  reheatFrom: 0.93,
  idleThrustFraction: 0.05,
  /** Engine spool response (1/s): a turbojet answers the throttle more slowly than a propeller. */
  spoolRate: 0.85,
  fuelIdleLps: 0.18,
  fuelDryLps: 2.6,
  fuelReheatLps: 7.4,

  cl0: 0.04,
  clAlpha: 3.9,
  stallAlpha: 0.4,
  negativeStallAlpha: 0.25,
  flapLift: 0.42,
  flapStallShift: -0.02,
  flapDrag: 0.085,
  flapTrimAlpha: -0.03,
  /** Profile drag with the two wing pylons it carries; higher than a clean airframe, which keeps cruise speeds sane. */
  cd0: 0.027,
  inducedK: 0.085,
  /** Extra drag as the airflow nears the speed of sound: full dry power tops out near 520 kt at sea level. */
  waveDrag: 0.075,
  /** Drag chute opened on touchdown with the throttle back (drag area, m2), released below releaseMs. */
  dragChute: Object.freeze({ dragAreaM2: 20, releaseMs: 14 }),
  /** Lift kept once the main wheels are down with the throttle back: the flaps unload the wing for braking. */
  groundLiftShare: 0.4,
  damageDrag: 0.03,
  sideForceSlope: 0.75,
  groundEffect: 0.12,

  maxPitchRate: 0.42,
  maxRollRate: 2.6,
  maxYawRate: 0.22,
  alphaStability: 2.6,
  weathervane: 2.2,
  dihedralEffect: 0.35,
  trimAlpha: 0.07,
  referenceDynamicPressure: 5000,
  rateResponse: 5,

  stallSpeedCleanMs: 66,
  vneMs: 360,
  gLimit: 7.5,
  assistGLimit: 6,
  /** Share of a bank's extra lift the flight-path assist adds: most of it, so a held bank turns nearly level. */
  assistBankShare: 0.85,
  noseSteerMax: 0.35,

  gear: Object.freeze([
    { id: 'nose', offset: [0, -1.585, -5.34], radius: 0.22, travel: 0.3, stiffness: 260000, damping: 32000, brakes: false, steers: true },
    { id: 'left main', offset: [-1.13, -1.65, 0.62], radius: 0.25, travel: 0.32, stiffness: 560000, damping: 62000, brakes: true, steers: false },
    { id: 'right main', offset: [1.13, -1.65, 0.62], radius: 0.25, travel: 0.32, stiffness: 560000, damping: 62000, brakes: true, steers: false },
  ]),

  hull: Object.freeze([
    { id: 'nose', label: 'The nose', offset: [0, 0.05, -8.74], fatal: true },
    { id: 'canopy', label: 'The canopy', offset: [0, 1.04, -4.87], fatal: true },
    // Wing points: `offset` with the wings spread (16 degrees), `swept` at 72 degrees; contacts blend by sweep.
    { id: 'left tip', label: 'The left wingtip', offset: [-5.61, 0.04, 0.49], swept: [-3.76, 0.04, 4.37], fatal: false },
    { id: 'right tip', label: 'The right wingtip', offset: [5.61, 0.04, 0.49], swept: [3.76, 0.04, 4.37], fatal: false },
    { id: 'left wing', label: 'The left wing', offset: [-3.3, 0.25, 0.6], swept: [-2.4, 0.25, 2.5], fatal: false },
    { id: 'right wing', label: 'The right wing', offset: [3.3, 0.25, 0.6], swept: [2.4, 0.25, 2.5], fatal: false },
    { id: 'left tailplane', label: 'The left tailplane', offset: [-2.65, -0.05, 6.45], fatal: false },
    { id: 'right tailplane', label: 'The right tailplane', offset: [2.65, -0.05, 6.45], fatal: false },
    { id: 'nozzle', label: 'The exhaust nozzle', offset: [0, -0.3, 6.4], fatal: false },
    { id: 'fin', label: 'The fin', offset: [0, 2.51, 5.83], fatal: false },
    { id: 'belly', label: 'The belly', offset: [0, -1.41, 0.3], fatal: false },
  ]),
});

/** Total mass for a fuel load. */
export function aircraftMassKg(spec, fuelLitres) {
  return spec.emptyMassKg + spec.crewMassKg + fuelLitres * spec.fuelKgPerLitre;
}
