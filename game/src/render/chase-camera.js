// The chase camera. It trails the aircraft along its flight path (not just its nose), leans a little with the
// bank, swings toward the inside of a turn so the player sees where the turn goes, rises and looks further
// ahead on final approach so the runway stays in view, and never dips into the ground. Other modes: a slow
// orbit for menus and results, a crash view that holds still and watches, and right-drag free look.

import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math-utils.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const travel = new THREE.Vector3();
const flat = new THREE.Vector3();
const side = new THREE.Vector3();
const desired = new THREE.Vector3();
const lookAt = new THREE.Vector3();
const offset = new THREE.Vector3();
const quaternion = new THREE.Quaternion();

/** The Skerry's framing; aircraft profiles pass their own (flight/aircraft-profiles.js). Speeds in m/s, metres. */
export const DEFAULT_FRAMING = Object.freeze({ distance: 16, speedFrom: 30, speedSpan: 40, distancePerMs: 0.08, height: 5, lean: 5, ahead: 28, aheadPerMs: 0.25, aheadMax: 80, approachDistance: 3, approachAhead: 45, fovFrom: 45, fovTo: 80 });

export function createChaseCamera(camera) {
  const state = {
    mode: 'orbit',
    position: new THREE.Vector3(0, 400, 2500),
    look: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0),
    fov: 60,
    orbitAngle: 0.6,
    orbitCentre: new THREE.Vector3(),
    orbitRadius: 120,
    orbitHeight: 40,
    orbitShift: 0,
    lookYaw: 0,
    lookPitch: 0,
    shake: 0,
    turnLean: 0,
  };

  function poseFromBody(body) {
    forward.set(0, 0, -1).applyQuaternion(quaternion.set(body.orientation.x, body.orientation.y, body.orientation.z, body.orientation.w));
    up.set(0, 1, 0).applyQuaternion(quaternion);
    const speed = Math.hypot(body.velocity.x, body.velocity.y, body.velocity.z);
    travel.copy(forward);
    if (speed > 8) travel.lerp(offset.set(body.velocity.x / speed, body.velocity.y / speed, body.velocity.z / speed), 0.45).normalize();
    flat.set(travel.x, 0, travel.z);
    if (flat.lengthSq() < 1e-4) flat.set(forward.x, 0, forward.z);
    flat.normalize();
    return speed;
  }

  return {
    state,
    /** Switch modes: 'chase', 'orbit' (around a point) or 'crash' (hold position, watch a point). */
    setMode(mode, centre) {
      state.mode = mode;
      if (centre) state.orbitCentre.copy(centre);
    },
    /** Places the camera directly behind the aircraft (no easing), for spawns and restarts. */
    snapBehind(body, ground, framing = DEFAULT_FRAMING) {
      state.mode = 'chase';
      poseFromBody(body);
      state.position.set(body.position.x, body.position.y, body.position.z).addScaledVector(flat, -framing.distance).addScaledVector(WORLD_UP, framing.height * 0.9);
      state.position.y = Math.max(state.position.y, ground + 3);
      state.look.set(body.position.x, body.position.y + 1, body.position.z).addScaledVector(flat, 30);
      state.up.copy(WORLD_UP);
    },
    addShake(amount) {
      state.shake = Math.min(1, state.shake + amount);
    },
    /** Free look from a right-button drag, in radians; it eases back when released. */
    setLook(yaw, pitch) {
      state.lookYaw = yaw;
      state.lookPitch = pitch;
    },
    /**
     * Moves the camera for this frame. `context.approach` (0..1) says how established the aircraft is on a
     * final approach; `context.groundAt(x, z)` gives terrain height; `context.reduceMotion` disables shake.
     */
    update(dt, body, context) {
      if (state.mode === 'orbit') {
        if (!context.reduceMotion) state.orbitAngle += dt * 0.06;
        desired.set(Math.sin(state.orbitAngle) * state.orbitRadius, state.orbitHeight, Math.cos(state.orbitAngle) * state.orbitRadius).add(state.orbitCentre);
        state.position.lerp(desired, 1 - Math.exp(-dt * 1.5));
        // Shift the aim left of the subject so it sits right of centre, clear of the left-hand panels.
        side.subVectors(state.orbitCentre, state.position).setY(0).normalize().cross(WORLD_UP);
        lookAt.copy(state.orbitCentre).addScaledVector(side, -state.orbitShift);
        state.look.lerp(lookAt, 1 - Math.exp(-dt * 2));
        state.up.lerp(WORLD_UP, 1 - Math.exp(-dt * 3));
        state.fov = damp(state.fov, 50, 2, dt);
      } else if (state.mode === 'crash') {
        state.look.lerp(state.orbitCentre, 1 - Math.exp(-dt * 3));
        state.up.lerp(WORLD_UP, 1 - Math.exp(-dt * 3));
      } else {
        const speed = poseFromBody(body);
        const approach = context.approach ?? 0;
        const fr = context.framing ?? DEFAULT_FRAMING;
        // Lean into the turn: the camera slides toward the inside so the view opens up where the turn goes.
        state.turnLean = damp(state.turnLean, clamp(body.yawRate * 9 * (fr.lean / 5), -fr.lean, fr.lean), 2.5, dt);
        side.crossVectors(flat, WORLD_UP).normalize();
        const far = context.distanceScale ?? 1;
        const distance = (fr.distance + clamp(speed - fr.speedFrom, 0, fr.speedSpan) * fr.distancePerMs + approach * fr.approachDistance) * far;
        // `lift` (0..1) raises the camera over something trailing the aircraft, such as an open drag chute.
        state.lift = damp(state.lift ?? 0, context.lift ?? 0, 1.5, dt);
        const height = (fr.height + approach * fr.height * 0.5 + state.lift * fr.height * 0.25) * far - clamp(travel.y, -0.5, 0.5) * fr.height * 1.2;
        desired.set(body.position.x, body.position.y, body.position.z).addScaledVector(flat, -distance).addScaledVector(WORLD_UP, height).addScaledVector(side, state.turnLean);
        if (state.lookYaw !== 0 || state.lookPitch !== 0) {
          offset.copy(desired).sub(lookAt.set(body.position.x, body.position.y, body.position.z));
          offset.applyAxisAngle(WORLD_UP, state.lookYaw);
          offset.applyAxisAngle(side, -state.lookPitch);
          desired.copy(lookAt).add(offset);
        }
        const ground = context.groundAt(desired.x, desired.z);
        desired.y = Math.max(desired.y, ground + 2.5);
        const stiffness = 5 + clamp(speed / 20, 0, 3);
        state.position.lerp(desired, 1 - Math.exp(-dt * stiffness));
        state.position.y = Math.max(state.position.y, context.groundAt(state.position.x, state.position.z) + 2.2);
        const ahead = fr.ahead + clamp(speed, 0, fr.aheadMax) * fr.aheadPerMs + approach * fr.approachAhead;
        lookAt.set(body.position.x, body.position.y - 0.8, body.position.z).addScaledVector(travel, ahead);
        state.look.lerp(lookAt, 1 - Math.exp(-dt * 9));
        state.up.lerp(offset.copy(WORLD_UP).lerp(up, 0.26).normalize(), 1 - Math.exp(-dt * 4));
        state.fov = damp(state.fov, 58 + 7 * smoothstep(fr.fovFrom, fr.fovTo, speed), 1.5, dt);
      }
      camera.position.copy(state.position);
      if (state.shake > 0 && !context.reduceMotion) {
        const s = state.shake * 0.35;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
      }
      state.shake = Math.max(0, state.shake - dt * 1.8);
      camera.up.copy(state.up);
      camera.lookAt(state.look);
      if (Math.abs(camera.fov - state.fov) > 0.01) {
        camera.fov = state.fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
