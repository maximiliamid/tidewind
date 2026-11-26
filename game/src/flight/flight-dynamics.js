// The Skerry's rigid-body flight model, stepped at a fixed rate.
// Forces: lift, drag and side force from the wing, propeller thrust, gravity and the wheels.
// Rotation: control surfaces command pitch, roll and yaw rates whose strength grows with airflow
// (dynamic pressure plus propeller wash at low speed), while angle-of-attack and sideslip stability pull the
// nose toward the relative wind. Wheel torques act on top, so the aircraft rests, rotates and bounces on its gear.

import { DEG, GRAVITY, clamp, compassHeading, damp, smoothstep } from '../core/math-utils.js';
import { valueNoise } from '../core/seeded-noise.js';
import {
  addScaled,
  cross,
  dot,
  multiplyQuat,
  normalize,
  normalizeQuat,
  quatFromAxisAngle,
  quaternion,
  rotateVec,
  setVec,
  unrotateVec,
  vec3,
} from '../core/vector-math.js';
import { dragCoefficient, liftCoefficient, stallProximity } from './aerodynamics.js';
import { aircraftMassKg } from './aircraft-spec.js';
import { applyLandingGear } from './landing-gear.js';

const FORWARD = vec3(0, 0, -1);
const UP = vec3(0, 1, 0);
const RIGHT = vec3(1, 0, 0);

const axes = { forward: vec3(), up: vec3(), right: vec3() };
const wind = vec3();
const airVelocity = vec3();
const bodyAir = vec3();
const airDir = vec3();
const liftDir = vec3();
const sideDir = vec3();
const force = vec3();
const aeroForce = vec3();
const torque = vec3();
const bodyTorque = vec3();
const bodyRates = vec3();
const worldRates = vec3();
const delta = quaternion();
const groundSample = {};

/** A fresh aircraft body with its telemetry. `spec` sets how high it sits on its wheels. */
export function createFlightBody(spec) {
  return {
    restHeight: spec?.restHeightM ?? 1.49,
    /** Drag chute: 'stowed', 'open' or 'released' (jets that carry one). */
    chute: 'stowed',
    position: vec3(),
    velocity: vec3(),
    orientation: quaternion(),
    pitchRate: 0,
    yawRate: 0,
    rollRate: 0,
    time: 0,
    gear: { wheelsOnGround: 0, mainOnGround: 0, maxSinkRate: 0, surface: null, wheelInWater: false },
    airspeed: 0,
    groundSpeed: 0,
    verticalSpeed: 0,
    alpha: 0,
    beta: 0,
    loadFactor: 1,
    stall: 0,
    headingDeg: 0,
    pitchDeg: 0,
    bankDeg: 0,
    groundHeight: 0,
    heightAboveGround: 0,
    windSpeed: 0,
    windFromDeg: 0,
  };
}

/** Parks the body on the ground at (x, z), nose pointing along `headingDeg`, at rest on its wheels. */
export function placeOnGround(body, x, z, headingDeg, world) {
  quatFromAxisAngle(body.orientation, 0, 1, 0, -headingDeg * DEG);
  world.groundAt(x, z, groundSample);
  setVec(body.position, x, groundSample.height + body.restHeight, z);
  setVec(body.velocity, 0, 0, 0);
  body.pitchRate = 0;
  body.yawRate = 0;
  body.rollRate = 0;
  updateTelemetry(body, world);
}

/** Places the body in flight at a position, heading and airspeed, wings level. */
export function placeInFlight(body, x, y, z, headingDeg, speed, world) {
  quatFromAxisAngle(body.orientation, 0, 1, 0, -headingDeg * DEG);
  setVec(body.position, x, y, z);
  rotateVec(body.velocity, body.orientation, FORWARD);
  body.velocity.x *= speed;
  body.velocity.y *= speed;
  body.velocity.z *= speed;
  body.pitchRate = 0;
  body.yawRate = 0;
  body.rollRate = 0;
  updateTelemetry(body, world);
}

/** The body's angular velocity in the world frame (rad/s). */
export function worldAngularVelocity(body, out) {
  setVec(bodyRates, body.pitchRate, -body.yawRate, -body.rollRate);
  return rotateVec(out, body.orientation, bodyRates);
}

/** Advances the aircraft by `dt` seconds. `systems` supplies thrust, wash, fuel mass and damage. */
export function stepFlight(body, controls, systems, world, spec, dt) {
  const q = body.orientation;
  rotateVec(axes.forward, q, FORWARD);
  rotateVec(axes.up, q, UP);
  rotateVec(axes.right, q, RIGHT);
  const mass = aircraftMassKg(spec, systems.fuelLitres);

  world.windAt(body.position, body.time, wind);
  setVec(airVelocity, body.velocity.x - wind.x, body.velocity.y - wind.y, body.velocity.z - wind.z);
  const airspeed = Math.hypot(airVelocity.x, airVelocity.y, airVelocity.z);
  unrotateVec(bodyAir, q, airVelocity);
  const forwardAir = -bodyAir.z;
  const alpha = airspeed > 2 ? Math.atan2(-bodyAir.y, forwardAir) : 0;
  const beta = airspeed > 2 ? Math.atan2(bodyAir.x, Math.hypot(forwardAir, bodyAir.y)) : 0;
  const dynamicPressure = 0.5 * world.airDensity(body.position.y) * airspeed * airspeed;

  const nearGround = 1 - smoothstep(0, spec.wingSpanM, body.heightAboveGround);
  const flaps = controls.flaps;
  const cl = liftCoefficient(alpha, flaps, spec) * (1 + spec.groundEffect * 0.5 * nearGround);
  const mach = airspeed / 340;
  const cd = dragCoefficient(cl, alpha, flaps, systems.airframeDamage, spec, 1 - spec.groundEffect * nearGround) + (spec.waveDrag ? spec.waveDrag * smoothstep(0.74, 0.98, mach) : 0);
  const rolling = body.gear.mainOnGround > 0 && controls.throttle < 0.3;
  const liftShare = rolling && spec.groundLiftShare ? spec.groundLiftShare : 1;
  if (spec.dragChute) {
    if (body.chute === 'stowed' && rolling && airspeed > 35) body.chute = 'open';
    // Released once slow, on a go-around (throttle up), or jettisoned if a bounce lifts the jet clear again.
    else if (body.chute === 'open' && (body.groundSpeed < spec.dragChute.releaseMs || controls.throttle > 0.6 || (body.gear.wheelsOnGround === 0 && body.heightAboveGround > 3))) body.chute = 'released';
  }

  setVec(aeroForce, 0, 0, 0);
  if (airspeed > 0.5) {
    setVec(airDir, airVelocity.x / airspeed, airVelocity.y / airspeed, airVelocity.z / airspeed);
    cross(liftDir, axes.right, airDir);
    if (liftDir.x * liftDir.x + liftDir.y * liftDir.y + liftDir.z * liftDir.z < 1e-6) setVec(liftDir, axes.up.x, axes.up.y, axes.up.z);
    normalize(liftDir);
    cross(sideDir, airDir, liftDir);
    const area = dynamicPressure * spec.wingAreaM2;
    addScaled(aeroForce, liftDir, area * cl * liftShare);
    addScaled(aeroForce, airDir, -area * cd);
    if (body.chute === 'open') addScaled(aeroForce, airDir, -dynamicPressure * spec.dragChute.dragAreaM2);
    addScaled(aeroForce, sideDir, -area * spec.sideForceSlope * beta);
  }
  addScaled(aeroForce, axes.forward, systems.thrustN);

  setVec(force, aeroForce.x, aeroForce.y - mass * GRAVITY, aeroForce.z);
  setVec(torque, 0, 0, 0);
  worldAngularVelocity(body, worldRates);
  applyLandingGear(body, axes, worldRates, controls, world, spec, force, torque, body.gear);

  addScaled(body.velocity, force, dt / mass);
  addScaled(body.position, body.velocity, dt);

  // Rotation: control authority grows with airflow; stability terms pull the nose into the relative wind.
  const airAuthority = clamp(dynamicPressure / spec.referenceDynamicPressure, 0, 1);
  const wash = systems.propWash * (1 - clamp(airspeed / 40, 0, 1));
  const elevatorAuthority = clamp(airAuthority + wash, 0, 1);
  const rudderAuthority = clamp(airAuthority + wash * 1.3, 0, 1);
  const stall = stallProximity(alpha, flaps, spec);
  const bank = Math.atan2(-axes.right.y, axes.up.y);
  const airborne = body.gear.wheelsOnGround === 0;
  let trimAlpha = spec.trimAlpha + spec.flapTrimAlpha * flaps;
  if (controls.assist && airborne && dynamicPressure > 150) {
    // Flight-path hold: trim to the angle of attack whose lift balances gravity along the current path, with
    // only part of the extra lift a bank needs, so a level turn still asks for back pressure.
    const climb = Math.asin(clamp(airVelocity.y / Math.max(airspeed, 1), -1, 1));
    const bankShare = 1 + (spec.assistBankShare ?? 0.55) * (1 / Math.max(Math.cos(bank), 0.35) - 1);
    const neededCl = (mass * GRAVITY * Math.cos(climb) * bankShare) / (dynamicPressure * spec.wingAreaM2);
    const neededAlpha = (neededCl - spec.cl0 - spec.flapLift * flaps) / spec.clAlpha;
    const ceiling = spec.stallAlpha + spec.flapStallShift * flaps - 0.05;
    trimAlpha = clamp(neededAlpha, -0.12, ceiling);
  }

  let pitchInput = controls.pitch;
  if (controls.assist && pitchInput > 0) {
    pitchInput *= 1 - 0.6 * stall;
    const pullLimit = spec.assistGLimit ?? spec.gLimit - 0.5;
    if (body.loadFactor > pullLimit - 0.6) pitchInput *= clamp(1 - (body.loadFactor - (pullLimit - 0.6)) / 0.6, 0, 1);
  }
  const wingDrop = stall * airAuthority * 1.2 * valueNoise(body.time * 0.9, 3.3, 77);
  // Past the stall the elevator loses its bite and the nose breaks downward even at low airspeed.
  const deepStall = smoothstep(spec.stallAlpha, spec.stallAlpha + 0.3, Math.abs(alpha));
  const stabilityAuthority = Math.max(airAuthority, 0.45 * deepStall * clamp(airspeed / 12, 0, 1));
  const pitchTarget =
    pitchInput * spec.maxPitchRate * elevatorAuthority * (1 - 0.6 * deepStall) - spec.alphaStability * (alpha - trimAlpha) * stabilityAuthority;
  let rollTarget = controls.roll * spec.maxRollRate * airAuthority * (1 - 0.45 * stall) - spec.dihedralEffect * beta * airAuthority + wingDrop;
  if (controls.assist && airborne && Math.abs(controls.roll) < 0.05) rollTarget -= bank * 0.08 * airAuthority;
  const yawTarget = controls.yaw * spec.maxYawRate * rudderAuthority + spec.weathervane * beta * airAuthority;
  const response = spec.rateResponse * (0.25 + 0.75 * airAuthority);
  body.pitchRate = damp(body.pitchRate, pitchTarget, response, dt);
  body.rollRate = damp(body.rollRate, rollTarget, response, dt);
  body.yawRate = damp(body.yawRate, yawTarget, response * 0.8, dt);

  unrotateVec(bodyTorque, q, torque);
  body.pitchRate += (bodyTorque.x / spec.inertia.pitch) * dt;
  body.yawRate += (-bodyTorque.y / spec.inertia.yaw) * dt;
  body.rollRate += (-bodyTorque.z / spec.inertia.roll) * dt;

  setVec(bodyRates, body.pitchRate, -body.yawRate, -body.rollRate);
  const rate = Math.hypot(bodyRates.x, bodyRates.y, bodyRates.z);
  if (rate > 1e-9) {
    quatFromAxisAngle(delta, bodyRates.x / rate, bodyRates.y / rate, bodyRates.z / rate, rate * dt);
    normalizeQuat(multiplyQuat(q, q, delta));
  }

  body.time += dt;
  body.airspeed = airspeed;
  body.alpha = alpha;
  body.beta = beta;
  body.stall = stall;
  body.loadFactor = dot(aeroForce, axes.up) / (mass * GRAVITY);
  body.windSpeed = Math.hypot(wind.x, wind.z);
  body.windFromDeg = compassHeading(-wind.x, -wind.z);
  updateTelemetry(body, world);
}

/** Recomputes the attitude, speed and height readouts from the body's state. */
export function updateTelemetry(body, world) {
  rotateVec(axes.forward, body.orientation, FORWARD);
  rotateVec(axes.up, body.orientation, UP);
  rotateVec(axes.right, body.orientation, RIGHT);
  body.headingDeg = compassHeading(axes.forward.x, axes.forward.z);
  body.pitchDeg = Math.asin(clamp(axes.forward.y, -1, 1)) / DEG;
  body.bankDeg = Math.atan2(-axes.right.y, axes.up.y) / DEG;
  body.groundSpeed = Math.hypot(body.velocity.x, body.velocity.z);
  body.verticalSpeed = body.velocity.y;
  world.groundAt(body.position.x, body.position.z, groundSample);
  body.groundHeight = Math.max(groundSample.height, 0);
  body.heightAboveGround = body.position.y - body.groundHeight - body.restHeight;
}
