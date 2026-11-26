// Meshes for the obstacles the colliders describe: weathered sea stacks, Heron Arch, the Lantern Head
// lighthouse with its turning lamp, and the ridge's wind turbines with blades that really turn.

import * as THREE from 'three';
import { createRandom } from '../core/seeded-noise.js';
import { HERON_ARCH, LIGHTHOUSE, SEA_STACKS } from './island-layout.js';
import { ROTOR_SPEED, archFrame } from './obstacle-colliders.js';

const rockMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#8a7f72', flatShading: true });
const grassCapMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#7a9a50', flatShading: true });
const turbineMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#eeeae2', flatShading: true });

/** Jitters a geometry's vertices with a seeded generator so rock reads as rock. */
function roughen(geometry, amount, seed, keepBase = true) {
  const random = createRandom(seed);
  const p = geometry.attributes.position;
  const shared = new Map();
  for (let i = 0; i < p.count; i += 1) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    if (!shared.has(key)) shared.set(key, [(random() - 0.5) * amount, (random() - 0.5) * amount * 0.6, (random() - 0.5) * amount]);
    const [dx, dy, dz] = shared.get(key);
    if (keepBase && p.getY(i) < -1) continue;
    p.setXYZ(i, p.getX(i) + dx, p.getY(i) + dy, p.getZ(i) + dz);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function createSeaStack(stack, index) {
  const group = new THREE.Group();
  const height = stack.height + 25;
  const body = new THREE.Mesh(roughen(new THREE.CylinderGeometry(stack.radius * 0.62, stack.radius, height, 7, 5), stack.radius * 0.35, 31 + index), rockMaterial);
  body.position.y = height / 2 - 25;
  const cap = new THREE.Mesh(roughen(new THREE.ConeGeometry(stack.radius * 0.7, stack.radius * 0.5, 7), stack.radius * 0.2, 71 + index, false), grassCapMaterial);
  cap.position.y = stack.height + stack.radius * 0.15;
  group.add(body, cap);
  group.position.set(stack.x, 0, stack.z);
  group.rotation.y = index * 1.3;
  return group;
}

function createHeronArch() {
  const frame = archFrame();
  const curve = new THREE.CatmullRomCurve3(frame.points.slice(1, -1).map((p) => new THREE.Vector3(p.x, p.y, p.z)));
  const arch = new THREE.Mesh(roughen(new THREE.TubeGeometry(curve, 26, HERON_ARCH.thickness * 0.55, 7, false), 3.2, 901, false), rockMaterial);
  const legs = new THREE.Group();
  for (const end of [frame.points[0], frame.points[frame.points.length - 1]]) {
    const leg = new THREE.Mesh(roughen(new THREE.CylinderGeometry(HERON_ARCH.thickness * 0.55, HERON_ARCH.thickness * 0.8, 30, 7, 3), 3, 911), rockMaterial);
    leg.position.set(end.x, -10, end.z);
    legs.add(leg);
  }
  const group = new THREE.Group();
  group.add(arch, legs);
  return group;
}

function createLighthouse(baseY) {
  const group = new THREE.Group();
  const bands = 6;
  for (let i = 0; i < bands; i += 1) {
    const h = LIGHTHOUSE.height / bands;
    const r0 = LIGHTHOUSE.radius * (1 - (i / bands) * 0.32);
    const r1 = LIGHTHOUSE.radius * (1 - ((i + 1) / bands) * 0.32);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 12), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: i % 2 === 0 ? '#f1ede4' : '#c8402f', flatShading: true }));
    band.position.y = h * i + h / 2;
    group.add(band);
  }
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(LIGHTHOUSE.radius * 0.95, LIGHTHOUSE.radius * 0.95, 0.6, 12), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#2f3438' }));
  gallery.position.y = LIGHTHOUSE.height + 0.3;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(LIGHTHOUSE.radius * 0.55, LIGHTHOUSE.radius * 0.55, 2.6, 10), new THREE.MeshBasicMaterial({ color: '#ffe7a3' }));
  lantern.position.y = LIGHTHOUSE.height + 1.9;
  const cupola = new THREE.Mesh(new THREE.ConeGeometry(LIGHTHOUSE.radius * 0.7, 1.8, 10), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#2f3438', flatShading: true }));
  cupola.position.y = LIGHTHOUSE.height + 4.1;
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(5, 70, 16, 1, true).rotateZ(Math.PI / 2).translate(35, 0, 0),
    new THREE.MeshBasicMaterial({ color: '#fff0c2', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, fog: true }),
  );
  beam.position.y = LIGHTHOUSE.height + 1.9;
  const cottage = new THREE.Mesh(new THREE.BoxGeometry(9, 4.5, 6), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#e8e2d6', flatShading: true }));
  cottage.position.set(9, 2.25, 4);
  const cottageRoof = new THREE.Mesh(new THREE.ConeGeometry(6.4, 3, 4).rotateY(Math.PI / 4), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, color: '#4a5560', flatShading: true }));
  cottageRoof.scale.set(1.05, 1, 0.75);
  cottageRoof.position.set(9, 6, 4);
  group.add(gallery, lantern, cupola, beam, cottage, cottageRoof);
  group.traverse((o) => { if (o.isMesh && o !== beam) o.castShadow = true; });
  group.position.set(LIGHTHOUSE.x, baseY, LIGHTHOUSE.z);
  return { group, beam };
}

function createTurbine(rotor) {
  const group = new THREE.Group();
  const towerHeight = rotor.hub.y - rotor.base.y;
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.0, towerHeight, 10), turbineMaterial);
  tower.position.y = towerHeight / 2;
  group.add(tower);
  group.position.set(rotor.base.x, rotor.base.y, rotor.base.z);
  const head = new THREE.Group();
  head.position.set(0, towerHeight, 0);
  head.rotation.y = Math.atan2(rotor.axis.x, rotor.axis.z);
  const nacelle = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 8), turbineMaterial);
  nacelle.position.z = -0.8;
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.6, 10).rotateX(Math.PI / 2), turbineMaterial);
  spinner.position.z = 3.6;
  const blades = new THREE.Group();
  blades.position.z = 3.2;
  for (let i = 0; i < 3; i += 1) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.5, rotor.bladeLength, 0.35).translate(0, rotor.bladeLength / 2, 0), turbineMaterial);
    blade.geometry.attributes.position.array.forEach((v, k, a) => { if (k % 3 === 0 && a[k + 1] > rotor.bladeLength * 0.5) a[k] = v * 0.45; });
    blade.geometry.attributes.position.needsUpdate = true;
    blade.geometry.computeVertexNormals();
    blade.rotation.z = (i * Math.PI * 2) / 3;
    blades.add(blade);
  }
  head.add(nacelle, spinner, blades);
  group.add(head);
  group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group, blades, phase: rotor.phase };
}

/** Builds every obstacle mesh; `update(t)` turns the rotors and the lighthouse lamp. */
export function createObstacleMeshes(colliders) {
  const group = new THREE.Group();
  group.name = 'obstacles';
  SEA_STACKS.forEach((stack, i) => group.add(createSeaStack(stack, i)));
  group.add(createHeronArch());
  const lighthouse = createLighthouse(colliders.lighthouseBase);
  group.add(lighthouse.group);
  const turbines = colliders.rotors.map(createTurbine);
  for (const turbine of turbines) group.add(turbine.group);
  return {
    group,
    update(t) {
      // Same angle as the colliders' bladeTip (measured from straight up), so a blade you see is a blade you hit.
      for (const turbine of turbines) turbine.blades.rotation.z = turbine.phase + t * ROTOR_SPEED;
      lighthouse.beam.rotation.y = t * 0.9;
    },
  };
}
