// Low-poly woods: conifers on the hills and rounded broadleaf trees on the plain, grown in clumps where noise
// says forest, kept off the runway, its approach paths, beaches, cliffs and the summits. Two instanced meshes,
// so thousands of trees cost two draw calls.

import * as THREE from 'three';
import { createRandom, fractalNoise } from '../core/seeded-noise.js';
import { CALDER_FIELD, LIGHTHOUSE, WORLD_SEED } from './island-layout.js';
import { sampleGround } from './island-terrain.js';

/** Bakes a trunk and crown into one geometry with per-vertex colours (crown tinted later per instance). */
function treeGeometry(kind) {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.22, 0.34, 2.4, 5).translate(0, 1.2, 0);
  parts.push([trunk, new THREE.Color('#6b5240')]);
  if (kind === 'conifer') {
    parts.push([new THREE.ConeGeometry(2.3, 4.6, 6).translate(0, 4.2, 0), new THREE.Color('#ffffff')]);
    parts.push([new THREE.ConeGeometry(1.6, 3.6, 6).translate(0, 6.6, 0), new THREE.Color('#ffffff')]);
  } else {
    parts.push([new THREE.IcosahedronGeometry(2.6, 0).scale(1, 0.85, 1).translate(0, 4.4, 0), new THREE.Color('#ffffff')]);
  }
  const geometries = parts.map(([g, colour]) => {
    const flat = g.index ? g.toNonIndexed() : g;
    const count = flat.attributes.position.count;
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) colours.set([colour.r, colour.g, colour.b], i * 3);
    flat.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    flat.deleteAttribute('uv');
    return flat;
  });
  const merged = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arrays = geometries.map((g) => g.attributes[name].array);
    const total = arrays.reduce((n, a) => n + a.length, 0);
    const joined = new Float32Array(total);
    let offset = 0;
    for (const a of arrays) {
      joined.set(a, offset);
      offset += a.length;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(joined, 3));
  }
  return merged;
}

/** Whether a tree may stand at (x, z): not on the airfield or its approach lanes, nor at the lighthouse. */
function clearOfFacilities(x, z) {
  const f = CALDER_FIELD;
  const u = Math.abs(x - f.centerX);
  const v = Math.abs(z - f.centerZ);
  if (u < f.length / 2 + 160 && v < 190) return false;
  if (v < 230 && u < f.length / 2 + 1600) return false;
  return Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) > 60;
}

/** Plants the island's trees. `density` scales the count (graphics preset). */
export function createVegetation(field, density = 1) {
  const random = createRandom(WORLD_SEED + 505);
  const ground = {};
  const spots = { conifer: [], broadleaf: [] };
  const spacing = 19 / Math.sqrt(Math.max(density, 0.2));
  for (let z = -field.half + 40; z < field.half - 40; z += spacing) {
    for (let x = -field.half + 40; x < field.half - 40; x += spacing) {
      const px = x + (random() - 0.5) * spacing * 0.9;
      const pz = z + (random() - 0.5) * spacing * 0.9;
      const forest = fractalNoise(px * 0.0017, pz * 0.0017, WORLD_SEED + 300, 3);
      if (forest < 0.12 && random() > 0.025) continue;
      sampleGround(field, px, pz, ground);
      if (ground.height < 5 || ground.height > 300 || ground.slope > 0.62) continue;
      if (!clearOfFacilities(px, pz)) continue;
      const kind = ground.height > 70 || ground.slope > 0.3 ? 'conifer' : random() < 0.65 ? 'broadleaf' : 'conifer';
      spots[kind].push({ x: px, y: ground.height - 0.3, z: pz, scale: 0.75 + random() * 0.85, turn: random() * Math.PI * 2, tint: random() });
    }
  }
  const group = new THREE.Group();
  group.name = 'trees';
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tints = {
    conifer: [new THREE.Color('#3f5d36'), new THREE.Color('#2f4a2d')],
    broadleaf: [new THREE.Color('#6f8f3e'), new THREE.Color('#556f34')],
  };
  const colour = new THREE.Color();
  for (const kind of ['conifer', 'broadleaf']) {
    const list = spots[kind];
    if (list.length === 0) continue;
    const mesh = new THREE.InstancedMesh(treeGeometry(kind), material, list.length);
    list.forEach((t, i) => {
      rotation.setFromAxisAngle(up, t.turn);
      matrix.compose(new THREE.Vector3(t.x, t.y, t.z), rotation, new THREE.Vector3(t.scale, t.scale * (0.9 + t.tint * 0.3), t.scale));
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, colour.copy(tints[kind][0]).lerp(tints[kind][1], t.tint));
    });
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  group.userData.count = spots.conifer.length + spots.broadleaf.length;
  return group;
}
