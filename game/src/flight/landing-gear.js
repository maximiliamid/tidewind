// Tricycle landing gear: a spring-damper per wheel, rolling resistance, brakes on the mains, a steerable nose
// wheel and sideways grip that depends on the surface (runway, grass, sand, rock).

import { clamp } from '../core/math-utils.js';
import { addScaled, cross, dot, normalize, rotateVec, setVec, vec3 } from '../core/vector-math.js';

const offset = vec3();
const lever = vec3();
const pointVelocity = vec3();
const spin = vec3();
const normal = vec3();
const rollDir = vec3();
const sideDir = vec3();
const left = vec3();
const wheelForce = vec3();
const wheelTorque = vec3();
const ground = {};

/**
 * Adds the wheels' contact forces to `force` and their torques about the centre of gravity to `torque`
 * (both world frame) and fills `report` with what touched: wheel counts, the hardest sink rate at a wheel
 * this step, the surface under the main gear and whether a wheel is in the sea.
 */
export function applyLandingGear(body, axes, angularVelocity, controls, world, spec, force, torque, report) {
  report.wheelsOnGround = 0;
  report.mainOnGround = 0;
  report.maxSinkRate = 0;
  report.surface = null;
  report.wheelInWater = false;
  const groundSpeed = Math.hypot(body.velocity.x, body.velocity.z);
  const steer = controls.yaw * spec.noseSteerMax * (1 - 0.75 * clamp(groundSpeed / 35, 0, 1));

  for (let i = 0; i < spec.gear.length; i += 1) {
    const wheel = spec.gear[i];
    rotateVec(offset, body.orientation, setVec(offset, wheel.offset[0], wheel.offset[1], wheel.offset[2]));
    const cx = body.position.x + offset.x;
    const cy = body.position.y + offset.y;
    const cz = body.position.z + offset.z;
    world.groundAt(cx, cz, ground);
    const bottom = cy - wheel.radius;
    if (ground.surface.kind === 'water') {
      if (bottom < 0) report.wheelInWater = true;
      continue;
    }
    const penetration = ground.height - bottom;
    if (penetration <= 0) continue;

    setVec(lever, offset.x, offset.y - wheel.radius, offset.z);
    cross(spin, angularVelocity, lever);
    setVec(pointVelocity, body.velocity.x + spin.x, body.velocity.y + spin.y, body.velocity.z + spin.z);
    setVec(normal, ground.nx, ground.ny, ground.nz);
    const sinkRate = -dot(pointVelocity, normal);

    let push = wheel.stiffness * Math.min(penetration, wheel.travel) + wheel.damping * sinkRate;
    if (penetration > wheel.travel) push += wheel.stiffness * 12 * (penetration - wheel.travel);
    push = Math.max(0, push);

    // Rolling direction: the aircraft's nose, turned by the nose-wheel steering, laid flat on the ground.
    setVec(rollDir, axes.forward.x, axes.forward.y, axes.forward.z);
    if (wheel.steers && steer !== 0) {
      cross(left, axes.up, axes.forward);
      const c = Math.cos(steer);
      const s = Math.sin(steer);
      setVec(rollDir, rollDir.x * c - left.x * s, rollDir.y * c - left.y * s, rollDir.z * c - left.z * s);
    }
    addScaled(rollDir, normal, -dot(rollDir, normal));
    normalize(rollDir);
    cross(sideDir, normal, rollDir);

    const surface = ground.surface;
    const rollingCoefficient = surface.rolling + (wheel.brakes ? controls.brake * surface.brake : 0);
    const rollingForce = -rollingCoefficient * push * clamp(dot(pointVelocity, rollDir) / 0.7, -1, 1);
    const sideForce = -surface.side * push * clamp(dot(pointVelocity, sideDir) / 0.35, -1, 1);

    setVec(wheelForce, 0, 0, 0);
    addScaled(wheelForce, normal, push);
    addScaled(wheelForce, rollDir, rollingForce);
    addScaled(wheelForce, sideDir, sideForce);
    addScaled(force, wheelForce, 1);
    addScaled(torque, cross(wheelTorque, lever, wheelForce), 1);

    report.wheelsOnGround += 1;
    if (wheel.brakes) {
      report.mainOnGround += 1;
      report.surface = surface;
    }
    report.maxSinkRate = Math.max(report.maxSinkRate, sinkRate);
  }
}
