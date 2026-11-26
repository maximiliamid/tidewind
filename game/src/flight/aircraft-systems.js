// Engine, fuel and damage. The engine spools toward the throttle, thrust fades with airspeed, fuel burns
// faster the harder the engine works, and the airframe takes damage from over-G, overspeed, scrapes and hard
// landings. Damage costs drag and power, so a battered Skerry climbs worse and burns more getting home.

import { clamp, damp } from '../core/math-utils.js';

export const IDLE_RPM = 0.22;
const FUEL_IDLE_LPS = 0.03;
const FUEL_FULL_LPS = 0.42;

/** Systems for a sortie starting with `fuelLitres` in the tank, engine idling. */
export function createAircraftSystems(fuelLitres) {
  return {
    throttle: 0,
    rpm: IDLE_RPM,
    reheat: 0,
    engineRunning: true,
    engineStopReason: '',
    fuelLitres,
    fuelStartLitres: fuelLitres,
    thrustN: 0,
    propWash: 0,
    airframeDamage: 0,
    engineDamage: 0,
    gearDamage: 0,
    lastDamageCause: '',
  };
}

/** Fuel left as a fraction of the full tank. */
export const fuelFraction = (systems, spec) => systems.fuelLitres / spec.fuelCapacityLitres;

/** The worst of the three damage tracks, 0..1. */
export const overallDamage = (systems) => Math.max(systems.airframeDamage, systems.engineDamage, systems.gearDamage);

/** Adds damage to one track (airframe, engine or gear) and remembers why. */
export function addDamage(systems, track, amount, cause) {
  const key = `${track}Damage`;
  systems[key] = clamp(systems[key] + amount, 0, 1);
  if (amount > 0.005) systems.lastDamageCause = cause;
}

/**
 * A turbojet: the spool follows the throttle slowly, thrust is nearly constant with airspeed at these speeds,
 * and the last few percent of throttle light the afterburner, which multiplies the fuel burn.
 */
function stepJet(systems, body, spec, running, dt) {
  const dry = Math.min(systems.throttle / spec.reheatFrom, 1);
  const target = running ? IDLE_RPM + (1 - IDLE_RPM) * dry : clamp(body.airspeed / 160, 0, 0.3);
  systems.rpm = damp(systems.rpm, target, running ? spec.spoolRate * (systems.rpm > target ? 1.5 : 1) : 0.5, dt);
  const power = running ? clamp((systems.rpm - IDLE_RPM) / (1 - IDLE_RPM), 0, 1) : 0;
  const wantsReheat = running && systems.throttle > spec.reheatFrom && power > 0.9;
  systems.reheat = damp(systems.reheat, wantsReheat ? 1 : 0, wantsReheat ? 2.2 : 4, dt);
  const dryThrust = spec.dryThrustN * (spec.idleThrustFraction + (1 - spec.idleThrustFraction) * Math.pow(power, 1.4));
  const reheatThrust = (spec.reheatThrustN - spec.dryThrustN) * systems.reheat;
  systems.thrustN = running ? (dryThrust + reheatThrust) * (1 - 0.5 * systems.engineDamage) : 0;
  systems.propWash = 0;
  if (running) {
    const burn = spec.fuelIdleLps + (spec.fuelDryLps - spec.fuelIdleLps) * Math.pow(power, 1.3) + (spec.fuelReheatLps - spec.fuelDryLps) * systems.reheat;
    systems.fuelLitres = Math.max(0, systems.fuelLitres - burn * dt);
  }
}

/** Steps the engine, fuel burn and stress damage by `dt`. */
export function stepSystems(systems, controls, body, spec, dt) {
  systems.throttle = controls.throttle;
  if (systems.engineRunning && systems.fuelLitres <= 0) {
    systems.engineRunning = false;
    systems.engineStopReason = 'Out of fuel';
  }
  const running = systems.engineRunning;
  if (spec.engine === 'jet') {
    stepJet(systems, body, spec, running, dt);
    stepStress(systems, body, spec, dt);
    return;
  }
  const target = running ? IDLE_RPM + (1 - IDLE_RPM) * systems.throttle : clamp(body.airspeed / 75, 0, 0.32);
  systems.rpm = damp(systems.rpm, target, running ? 2.4 : 0.9, dt);
  const power = running ? clamp((systems.rpm - IDLE_RPM) / (1 - IDLE_RPM), 0, 1) : 0;
  const thrustShare = spec.idleThrustFraction + (1 - spec.idleThrustFraction) * power;
  const speedFade = clamp(1 - body.airspeed / spec.propZeroThrustSpeed, 0, 1);
  systems.thrustN = running ? spec.maxThrustN * thrustShare * speedFade * (1 - 0.5 * systems.engineDamage) : 0;
  systems.propWash = running ? 0.45 * power : 0;
  if (running) systems.fuelLitres = Math.max(0, systems.fuelLitres - (FUEL_IDLE_LPS + (FUEL_FULL_LPS - FUEL_IDLE_LPS) * Math.pow(power, 1.3)) * dt);
  stepStress(systems, body, spec, dt);
}

/** Airframe damage from over-G, negative G and overspeed. */
function stepStress(systems, body, spec, dt) {
  const overG = body.loadFactor - spec.gLimit;
  if (overG > 0) addDamage(systems, 'airframe', overG * 0.16 * dt, `Over-stressed at ${body.loadFactor.toFixed(1)} G`);
  const underG = -1.8 - body.loadFactor;
  if (underG > 0) addDamage(systems, 'airframe', underG * 0.2 * dt, `Negative G at ${body.loadFactor.toFixed(1)} G`);
  const overspeed = body.airspeed - spec.vneMs;
  if (overspeed > 0) addDamage(systems, 'airframe', overspeed * 0.012 * dt, 'Over the never-exceed speed');
}
