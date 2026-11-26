// Small numeric helpers shared by the simulation, the camera and the HUD.

export const DEG = Math.PI / 180;
export const GRAVITY = 9.80665;
export const MS_TO_KNOTS = 1.943844;
export const M_TO_FEET = 3.28084;
export const MS_TO_FPM = 196.8504;

export const clamp = (value, low, high) => (value < low ? low : value > high ? high : value);
export const lerp = (a, b, t) => a + (b - a) * t;

/** Hermite step from 0 at `edge0` to 1 at `edge1`. */
export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Frame-rate independent exponential approach of `current` toward `target` at `rate` per second. */
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

/** An angle in radians wrapped to [-PI, PI). */
export function wrapRadians(angle) {
  const turn = Math.PI * 2;
  let a = (angle + Math.PI) % turn;
  if (a < 0) a += turn;
  return a - Math.PI;
}

/** Degrees wrapped to [0, 360). */
export const wrapDegrees = (degrees) => ((degrees % 360) + 360) % 360;

/** Compass heading in degrees (0 = north = -Z, 90 = east = +X) of a direction's horizontal part. */
export function compassHeading(x, z) {
  return wrapDegrees(Math.atan2(x, -z) / DEG);
}

/** Shortest signed difference `to - from` between two compass headings, in degrees. */
export function headingDelta(from, to) {
  return wrapDegrees(to - from + 180) - 180;
}

/** "01:42.3" from seconds. */
export function formatClock(seconds) {
  const s = Math.max(0, seconds);
  const minutes = Math.floor(s / 60);
  const rest = s - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}
