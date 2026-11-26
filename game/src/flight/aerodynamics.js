// Lift and drag coefficients for the Skerry's wing: a linear lift curve that breaks at the stall, flaps that
// add lift and drag, and a flat-plate regime for very high angles (tail slides, spins, tumbles after a crash).

import { lerp, smoothstep } from '../core/math-utils.js';

/** Lift coefficient at angle of attack `alpha` (rad) with flaps 0..1. */
export function liftCoefficient(alpha, flaps, spec) {
  const stall = spec.stallAlpha + spec.flapStallShift * flaps;
  const cl0 = spec.cl0 + spec.flapLift * flaps;
  let attached;
  if (alpha > stall) {
    const peak = cl0 + spec.clAlpha * stall;
    attached = peak * (1 - 0.42 * smoothstep(0, 0.16, alpha - stall));
  } else if (alpha < -spec.negativeStallAlpha) {
    const trough = cl0 - spec.clAlpha * spec.negativeStallAlpha;
    attached = trough * (1 - 0.42 * smoothstep(0, 0.16, -spec.negativeStallAlpha - alpha));
  } else {
    attached = cl0 + spec.clAlpha * alpha;
  }
  const flatPlate = 1.15 * Math.sin(2 * alpha);
  return lerp(attached, flatPlate, smoothstep(0.42, 0.75, Math.abs(alpha)));
}

/** Drag coefficient: profile drag (flaps, damage), induced drag, and separated flow past the stall. */
export function dragCoefficient(cl, alpha, flaps, airframeDamage, spec, groundEffect = 1) {
  const profile = spec.cd0 + spec.flapDrag * flaps * flaps + spec.damageDrag * airframeDamage;
  const induced = spec.inducedK * cl * cl * groundEffect;
  const a = Math.abs(alpha);
  const separated = 1.25 * Math.sin(a) * Math.sin(a) * smoothstep(spec.stallAlpha * 0.9, spec.stallAlpha + 0.35, a);
  return profile + induced + separated;
}

/** How close the wing is to stalling: 0 well below, 1 at or past the critical angle. */
export function stallProximity(alpha, flaps, spec) {
  const stall = spec.stallAlpha + spec.flapStallShift * flaps;
  return smoothstep(stall - 0.07, stall, alpha);
}
