// A mission's gates in the world: glowing rings that face the way they should be flown, a faint line along
// the next legs, and the geometry that decides whether a gate was flown through, missed, or not reached yet.
// Signal orange marks only the next gate; flown gates fade to sea glass; later gates stay quiet chalk.

import * as THREE from 'three';
import { DEG } from '../core/math-utils.js';
import { RUNWAY_09_START } from './mission-catalog.js';

const NEXT = new THREE.Color('#ff7a2e');
const DONE = new THREE.Color('#8fd3c7');
const LATER = new THREE.Color('#f2efe6');

/** Gate frames: centre, unit normal (the direction to fly through), radius, label. */
export function gateFrames(mission) {
  let previous = { x: RUNWAY_09_START.x, y: 20, z: RUNWAY_09_START.z };
  return mission.gates.map((gate) => {
    const normal = new THREE.Vector3();
    if (gate.headingDeg !== undefined) normal.set(Math.sin(gate.headingDeg * DEG), 0, -Math.cos(gate.headingDeg * DEG));
    else normal.set(gate.x - previous.x, (gate.y - previous.y) * 0.6, gate.z - previous.z).normalize();
    previous = gate;
    return { centre: new THREE.Vector3(gate.x, gate.y, gate.z), normal, radius: gate.radius, label: gate.label, entry: gate.entry ?? 0 };
  });
}

/** Builds the ring meshes and course line for a mission. */
export function createGateCourse(mission) {
  const frames = gateFrames(mission);
  const group = new THREE.Group();
  group.name = `gates: ${mission.id}`;
  const rings = frames.map((frame) => {
    const material = new THREE.MeshBasicMaterial({ color: LATER, transparent: true, opacity: 0.5, fog: true });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(frame.radius, Math.max(1.1, frame.radius * 0.055), 8, 56), material);
    ring.position.copy(frame.centre);
    ring.lookAt(frame.centre.clone().add(frame.normal));
    group.add(ring);
    return ring;
  });
  const lineMaterial = new THREE.LineDashedMaterial({ color: NEXT, dashSize: 14, gapSize: 10, transparent: true, opacity: 0.55 });
  const line = new THREE.Line(new THREE.BufferGeometry(), lineMaterial);
  line.frustumCulled = false;
  group.add(line);

  let pulse = 0;
  return {
    group,
    frames,
    /** Colours the rings for the current progress and draws the dashed line through the next two gates. */
    show(nextIndex, aircraftPosition, dt, reduceMotion) {
      pulse += dt;
      rings.forEach((ring, i) => {
        const material = ring.material;
        if (i < nextIndex) {
          material.color.copy(DONE);
          material.opacity = 0.28;
          ring.scale.setScalar(1);
        } else if (i === nextIndex) {
          material.color.copy(NEXT);
          material.opacity = 0.95;
          ring.scale.setScalar(reduceMotion ? 1 : 1 + 0.035 * Math.sin(pulse * 4));
        } else {
          material.color.copy(LATER);
          material.opacity = i === nextIndex + 1 ? 0.55 : 0.3;
          ring.scale.setScalar(1);
        }
      });
      const points = [];
      if (nextIndex < frames.length && aircraftPosition) {
        points.push(aircraftPosition.clone());
        for (let i = nextIndex; i < Math.min(frames.length, nextIndex + 2); i += 1) {
          const f = frames[i];
          if (f.entry > 0) points.push(f.centre.clone().addScaledVector(f.normal, -f.entry));
          points.push(f.centre.clone());
        }
      }
      line.visible = points.length > 1;
      if (line.visible) {
        // A buffer sized for a different number of points cannot be refilled in place: rebuild it.
        const position = line.geometry.getAttribute('position');
        if (!position || position.count !== points.length) {
          line.geometry.dispose();
          line.geometry = new THREE.BufferGeometry();
        }
        line.geometry.setFromPoints(points);
        writeLineDistances(line.geometry, points);
      }
    },
  };
}

/** Fills the dashed line's distance attribute in place (one buffer per point count, not one per frame). */
function writeLineDistances(geometry, points) {
  let distances = geometry.getAttribute('lineDistance');
  if (!distances || distances.count !== points.length) {
    distances = new THREE.BufferAttribute(new Float32Array(points.length), 1);
    geometry.setAttribute('lineDistance', distances);
  }
  let sum = 0;
  distances.array[0] = 0;
  for (let i = 1; i < points.length; i += 1) {
    sum += points[i].distanceTo(points[i - 1]);
    distances.array[i] = sum;
  }
  distances.needsUpdate = true;
}

/** Frees the GPU buffers of every mesh and line under `root`. */
export function disposeObject(root) {
  root.traverse((node) => {
    if (node.geometry) node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value && value.isTexture) value.dispose();
      material.dispose();
    }
  });
}

/**
 * Whether the move from `from` to `to` crossed gate `frame`'s plane in the flying direction: 'passed' when
 * it went through the ring, 'missed' when it crossed the plane outside it (close enough to matter), else ''.
 */
export function gateCrossing(frame, from, to) {
  const a = (from.x - frame.centre.x) * frame.normal.x + (from.y - frame.centre.y) * frame.normal.y + (from.z - frame.centre.z) * frame.normal.z;
  const b = (to.x - frame.centre.x) * frame.normal.x + (to.y - frame.centre.y) * frame.normal.y + (to.z - frame.centre.z) * frame.normal.z;
  if (!(a < 0 && b >= 0)) return '';
  const t = a / (a - b);
  const x = from.x + (to.x - from.x) * t - frame.centre.x;
  const y = from.y + (to.y - from.y) * t - frame.centre.y;
  const z = from.z + (to.z - from.z) * t - frame.centre.z;
  const miss = Math.hypot(x, y, z);
  if (miss <= frame.radius) return 'passed';
  return miss < frame.radius * 6 ? 'missed' : '';
}
