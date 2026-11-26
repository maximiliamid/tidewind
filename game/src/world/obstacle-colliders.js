// Collision shapes for everything that sticks out of the height field: sea stacks, Heron Arch, the
// lighthouse and the wind turbines (towers, nacelles and turning blades). Pure data and geometry, shared by
// the physics (what you hit) and the renderer (where the meshes go).

import { DEG } from '../core/math-utils.js';
import { HERON_ARCH, LIGHTHOUSE, PREVAILING_WIND, SEA_STACKS, TURBINES, TURBINE_BLADE_LENGTH, TURBINE_TOWER_HEIGHT } from './island-layout.js';
import { sampleGround } from './island-terrain.js';

export const ROTOR_SPEED = 1.15; // rad/s

/** Builds the static capsules and the turbine rotors for a terrain field. */
export function buildObstacleColliders(field) {
  const ground = {};
  const capsules = [];
  for (const stack of SEA_STACKS) {
    capsules.push({ name: stack.name, ax: stack.x, ay: -25, az: stack.z, bx: stack.x, by: stack.height - stack.radius * 0.6, bz: stack.z, radius: stack.radius * 0.92 });
  }
  const arch = archFrame();
  for (let i = 0; i < arch.points.length - 1; i += 1) {
    const a = arch.points[i];
    const b = arch.points[i + 1];
    capsules.push({ name: HERON_ARCH.name, ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, radius: HERON_ARCH.thickness * 0.5 });
  }
  sampleGround(field, LIGHTHOUSE.x, LIGHTHOUSE.z, ground);
  const lighthouseBase = ground.height;
  capsules.push({ name: 'the lighthouse', ax: LIGHTHOUSE.x, ay: lighthouseBase - 2, az: LIGHTHOUSE.z, bx: LIGHTHOUSE.x, by: lighthouseBase + LIGHTHOUSE.height + 2, bz: LIGHTHOUSE.z, radius: LIGHTHOUSE.radius + 0.6 });

  const rotorAxis = windwardAxis();
  const rotors = TURBINES.map((t, index) => {
    sampleGround(field, t.x, t.z, ground);
    const base = ground.height - 2;
    const hubY = ground.height + TURBINE_TOWER_HEIGHT;
    capsules.push({ name: 'a wind turbine tower', ax: t.x, ay: base, az: t.z, bx: t.x, by: hubY - 2, bz: t.z, radius: 2.1 });
    const hub = { x: t.x + rotorAxis.x * 3.2, y: hubY, z: t.z + rotorAxis.z * 3.2 };
    capsules.push({ name: 'a wind turbine nacelle', ax: t.x - rotorAxis.x * 4, ay: hubY, az: t.z - rotorAxis.z * 4, bx: hub.x, by: hubY, bz: hub.z, radius: 2.2 });
    return { base: { x: t.x, y: base, z: t.z }, hub, axis: rotorAxis, phase: index * 0.9, bladeLength: TURBINE_BLADE_LENGTH };
  });
  return { capsules, rotors, archPoints: arch.points, lighthouseBase };
}

/** The horizontal direction the rotors face: into the prevailing wind. */
export function windwardAxis() {
  const from = PREVAILING_WIND.fromDeg * DEG;
  return { x: Math.sin(from), y: 0, z: -Math.cos(from) };
}

/** Points along the centre line of Heron Arch, from the left foot over the top to the right foot. */
export function archFrame() {
  const h = HERON_ARCH.headingDeg * DEG;
  const across = { x: Math.cos(h), z: Math.sin(h) };
  const centreRadius = HERON_ARCH.innerRadius + HERON_ARCH.thickness * 0.5;
  const points = [];
  points.push({ x: HERON_ARCH.x - across.x * centreRadius, y: -20, z: HERON_ARCH.z - across.z * centreRadius });
  for (let i = 0; i <= 12; i += 1) {
    const angle = Math.PI - (i / 12) * Math.PI;
    points.push({ x: HERON_ARCH.x + across.x * Math.cos(angle) * centreRadius, y: Math.sin(angle) * centreRadius, z: HERON_ARCH.z + across.z * Math.cos(angle) * centreRadius });
  }
  points.push({ x: HERON_ARCH.x + across.x * centreRadius, y: -20, z: HERON_ARCH.z + across.z * centreRadius });
  return { points, across, centreRadius };
}

/** The tip of blade `blade` (0..2) of a rotor at time `t`. */
export function bladeTip(rotor, blade, t, out) {
  const angle = rotor.phase + t * ROTOR_SPEED + (blade * Math.PI * 2) / 3;
  const sideX = -rotor.axis.z;
  const sideZ = rotor.axis.x;
  out.x = rotor.hub.x + sideX * Math.sin(angle) * rotor.bladeLength;
  out.y = rotor.hub.y + Math.cos(angle) * rotor.bladeLength;
  out.z = rotor.hub.z + sideZ * Math.sin(angle) * rotor.bladeLength;
  return out;
}

/** Distance from point p to the segment a-b, writing the nearest point into `near`. */
function segmentNearest(px, py, pz, ax, ay, az, bx, by, bz, near) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const lengthSq = dx * dx + dy * dy + dz * dz;
  let t = lengthSq > 0 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / lengthSq : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  near.x = ax + dx * t;
  near.y = ay + dy * t;
  near.z = az + dz * t;
  return Math.hypot(px - near.x, py - near.y, pz - near.z);
}

const near = { x: 0, y: 0, z: 0 };
const tip = { x: 0, y: 0, z: 0 };

/**
 * Whether point (x, y, z) is inside an obstacle at time t. Fills `hit` with the obstacle's name, the outward
 * normal and the depth, and returns true, or returns false.
 */
export function obstacleContact(colliders, x, y, z, t, hit) {
  for (let i = 0; i < colliders.capsules.length; i += 1) {
    const c = colliders.capsules[i];
    const d = segmentNearest(x, y, z, c.ax, c.ay, c.az, c.bx, c.by, c.bz, near);
    if (d < c.radius) return fillHit(hit, c.name, x, y, z, d, c.radius);
  }
  for (let i = 0; i < colliders.rotors.length; i += 1) {
    const rotor = colliders.rotors[i];
    if (Math.abs(x - rotor.hub.x) > 32 || Math.abs(z - rotor.hub.z) > 32 || Math.abs(y - rotor.hub.y) > 32) continue;
    for (let blade = 0; blade < 3; blade += 1) {
      bladeTip(rotor, blade, t, tip);
      const d = segmentNearest(x, y, z, rotor.hub.x, rotor.hub.y, rotor.hub.z, tip.x, tip.y, tip.z, near);
      if (d < 1.3) return fillHit(hit, 'a turbine blade', x, y, z, d, 1.3);
    }
  }
  return false;
}

function fillHit(hit, name, x, y, z, distance, radius) {
  const inv = distance > 1e-6 ? 1 / distance : 0;
  hit.name = name;
  hit.nx = (x - near.x) * inv;
  hit.ny = distance > 1e-6 ? (y - near.y) * inv : 1;
  hit.nz = (z - near.z) * inv;
  hit.depth = radius - distance;
  return true;
}
