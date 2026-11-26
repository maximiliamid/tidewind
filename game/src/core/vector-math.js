// Allocation-free vector and quaternion helpers on plain {x, y, z} / {x, y, z, w} objects, so the flight
// simulation runs without Three.js (and can be exercised headless in Node).

export const vec3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const quaternion = () => ({ x: 0, y: 0, z: 0, w: 1 });

export function setVec(out, x, y, z) {
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export function copyVec(out, a) {
  out.x = a.x;
  out.y = a.y;
  out.z = a.z;
  return out;
}

export function addScaled(out, a, scale) {
  out.x += a.x * scale;
  out.y += a.y * scale;
  out.z += a.z * scale;
  return out;
}

export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const length = (a) => Math.hypot(a.x, a.y, a.z);

export function cross(out, a, b) {
  const x = a.y * b.z - a.z * b.y;
  const y = a.z * b.x - a.x * b.z;
  const z = a.x * b.y - a.y * b.x;
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export function normalize(out) {
  const l = Math.hypot(out.x, out.y, out.z);
  if (l > 1e-9) {
    out.x /= l;
    out.y /= l;
    out.z /= l;
  }
  return out;
}

/** out = v rotated by unit quaternion q (the same formula Three.js uses for applyQuaternion). */
export function rotateVec(out, q, v) {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  const x = v.x + q.w * tx + q.y * tz - q.z * ty;
  const y = v.y + q.w * ty + q.z * tx - q.x * tz;
  const z = v.z + q.w * tz + q.x * ty - q.y * tx;
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

/** out = v rotated by the inverse of unit quaternion q (world to body). */
export function unrotateVec(out, q, v) {
  const inverse = INVERSE;
  inverse.x = -q.x;
  inverse.y = -q.y;
  inverse.z = -q.z;
  inverse.w = q.w;
  return rotateVec(out, inverse, v);
}
const INVERSE = { x: 0, y: 0, z: 0, w: 1 };

/** out = a * b (apply b, then a). */
export function multiplyQuat(out, a, b) {
  const x = a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y;
  const y = a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z;
  const z = a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x;
  const w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  out.x = x;
  out.y = y;
  out.z = z;
  out.w = w;
  return out;
}

export function quatFromAxisAngle(out, ax, ay, az, angle) {
  const s = Math.sin(angle / 2);
  out.x = ax * s;
  out.y = ay * s;
  out.z = az * s;
  out.w = Math.cos(angle / 2);
  return out;
}

export function normalizeQuat(q) {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  q.x /= l;
  q.y /= l;
  q.z /= l;
  q.w /= l;
  return q;
}

export function copyQuat(out, q) {
  out.x = q.x;
  out.y = q.y;
  out.z = q.z;
  out.w = q.w;
  return out;
}
