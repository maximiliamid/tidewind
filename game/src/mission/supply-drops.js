// The Supply Drop mission's world pieces: drop marks on the ground with a flag pole and an orange smoke flare
// that shows the wind, and the crates themselves, which fall, open a small parachute and drift with the wind
// until they land and are measured against the mark.

import * as THREE from 'three';
import { sampleGround } from '../world/island-terrain.js';
import { disposeObject } from './gate-course.js';

const CRATE_DRAG = 0.004;
const CANOPY_DRAG = 0.085;
const CANOPY_AFTER = 2.4;

/** The words and points for a landed crate's distance from its mark. */
export function rateDrop(distance) {
  const points = Math.max(0, Math.round(250 * (1 - distance / 120)));
  const verdict = distance < 10 ? 'on the mark' : distance < 30 ? 'close' : distance < 80 ? 'wide' : 'missed';
  return { points, verdict };
}

function createMark(drop, field) {
  const ground = sampleGround(field, drop.x, drop.z, {});
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(drop.radius - 2.5, drop.radius, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff7a2e', side: THREE.DoubleSide }));
  ring.position.y = 0.4;
  const inner = new THREE.Mesh(new THREE.RingGeometry(3, 4.5, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f2efe6', side: THREE.DoubleSide }));
  inner.position.y = 0.45;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 14, 6), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#f2efe6' }));
  pole.position.y = 7;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#ff7a2e', side: THREE.DoubleSide }));
  flag.position.set(1.6, 12.8, 0);
  group.add(ring, inner, pole, flag);
  group.position.set(drop.x, ground.height, drop.z);
  return { group, groundY: ground.height };
}

function createCrateMesh() {
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#9a7350', flatShading: true }));
  const strap = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.16, 1.34), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#2f3438' }));
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(2.7, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#f2efe6', side: THREE.DoubleSide, flatShading: true }),
  );
  canopy.scale.set(1, 0.55, 1);
  canopy.position.y = 6.5;
  canopy.visible = false;
  const lines = new THREE.Mesh(new THREE.ConeGeometry(3.1, 5.6, 8, 1, true), new THREE.MeshBasicMaterial({ color: '#d9d4c8', wireframe: true }));
  lines.position.y = 3.6;
  lines.visible = false;
  group.add(box, strap, canopy, lines);
  return { group, canopy, lines };
}

/** Builds the marks for a drops mission. */
export function createSupplyDrops(mission, field, scene) {
  const group = new THREE.Group();
  group.name = `drops: ${mission.id}`;
  const marks = mission.drops.map((drop) => {
    const mark = createMark(drop, field);
    group.add(mark.group);
    return mark;
  });
  const frames = mission.drops.map((drop, i) => ({
    centre: new THREE.Vector3(drop.x, marks[i].groundY + 3, drop.z),
    normal: new THREE.Vector3(0, 1, 0),
    radius: drop.radius,
    label: drop.label,
    entry: 0,
  }));
  scene.add(group);
  const crates = [];
  let flareClock = 0;
  const air = new THREE.Vector3();
  const ground = {};

  return {
    group,
    frames,
    /** True while a crate is still in the air. */
    get crateFalling() {
      return crates.some((c) => !c.landed);
    },
    /**
     * Where a crate released now would land in still air, flown with the same drag and canopy as a real one:
     * the jet's release sight. The wind's drift stays the pilot's to read from the smoke. Fills `out` with
     * { x, y, z, seconds } and returns it.
     */
    predictStillAir(body, out) {
      let px = body.position.x, py = body.position.y - 1.2, pz = body.position.z;
      let vx = body.velocity.x, vy = body.velocity.y - 1, vz = body.velocity.z;
      const dt = 1 / 60;
      let age = 0;
      for (let i = 0; i < 3600; i += 1) {
        age += dt;
        const drag = age > CANOPY_AFTER ? CANOPY_DRAG : CRATE_DRAG;
        const speed = Math.hypot(vx, vy, vz);
        vx -= drag * speed * vx * dt;
        vy -= drag * speed * vy * dt + 9.81 * dt;
        vz -= drag * speed * vz * dt;
        px += vx * dt;
        py += vy * dt;
        pz += vz * dt;
        sampleGround(field, px, pz, ground);
        const floor = Math.max(ground.height, 0);
        if (py <= floor + 0.55) {
          py = floor;
          break;
        }
      }
      out.x = px;
      out.y = py;
      out.z = pz;
      out.seconds = age;
      return out;
    },
    /** Releases a crate from the aircraft's position with its velocity, aimed at mark `index`. */
    release(body, index) {
      const crate = createCrateMesh();
      crate.group.position.set(body.position.x, body.position.y - 1.2, body.position.z);
      scene.add(crate.group);
      crates.push({ ...crate, index, age: 0, landed: false, velocity: new THREE.Vector3(body.velocity.x, body.velocity.y - 1, body.velocity.z) });
    },
    /**
     * Steps crates and flares. `windAt(position, out)` gives the wind; landings push
     * { kind: 'drop', index, distance, x, y, z } into `events`.
     */
    update(dt, nextIndex, windAt, effects, events) {
      for (const crate of crates) {
        if (crate.landed) continue;
        crate.age += dt;
        const p = crate.group.position;
        windAt(p, air);
        air.subVectors(crate.velocity, air);
        const open = crate.age > CANOPY_AFTER;
        crate.canopy.visible = crate.lines.visible = open;
        const drag = open ? CANOPY_DRAG : CRATE_DRAG;
        const speed = air.length();
        crate.velocity.addScaledVector(air, -drag * speed * dt);
        crate.velocity.y -= 9.81 * dt;
        p.addScaledVector(crate.velocity, dt);
        crate.group.rotation.y += dt * 0.6;
        sampleGround(field, p.x, p.z, ground);
        const floor = Math.max(ground.height, 0);
        if (p.y <= floor + 0.55) {
          p.y = floor + 0.55;
          crate.landed = true;
          crate.canopy.visible = crate.lines.visible = false;
          const mark = mission.drops[crate.index];
          const distance = Math.hypot(p.x - mark.x, p.z - mark.z);
          events.push({ kind: 'drop', index: crate.index, distance, x: p.x, y: p.y, z: p.z, water: ground.height < 0 });
        }
      }
      flareClock += dt;
      if (nextIndex < marks.length && flareClock > 0.12) {
        flareClock = 0;
        const drop = mission.drops[nextIndex];
        windAt({ x: drop.x, y: marks[nextIndex].groundY + 8, z: drop.z }, air);
        effects.emit('flare', drop.x, marks[nextIndex].groundY + 1, drop.z, 2, 0.6, air.x, 0, air.z);
      }
    },
    dispose() {
      scene.remove(group);
      disposeObject(group);
      for (const crate of crates) {
        scene.remove(crate.group);
        disposeObject(crate.group);
      }
    },
  };
}
