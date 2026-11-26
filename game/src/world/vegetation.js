// The island's woods: conifers on the hills and broadleaf trees on the plain, grown in clumps where noise says
// forest, kept off the runway and its approach lanes, the beaches, cliffs and summits, and clear of every
// mission leg that runs low over land. Trees are instanced per 800 m chunk, so the camera's frustum skips the
// chunks behind it and update() hides those beyond the preset's draw distance.
//
// A tree kind is a list of parts ({ geometry, material }); every part of a kind shares one set of instance
// matrices. The built-in kinds are low-poly stand-ins; createVegetation takes glTF kinds in their place.

import * as THREE from 'three';
import { createRandom, fractalNoise } from '../core/seeded-noise.js';
import { CALDER_FIELD, LIGHTHOUSE, WORLD_SEED } from './island-layout.js';
import { sampleGround } from './island-terrain.js';

const CHUNK = 800;

/**
 * Bakes [geometry, colour] parts into one indexed geometry with per-vertex colours. Vertices at the same place
 * with the same colour are welded (to 0.1 mm), so the normals computed afterwards average across faces and a
 * crown shades as one soft mass instead of facets. The parts' own geometries are disposed.
 */
function bakeParts(parts) {
  const slots = new Map();
  const positions = [];
  const colours = [];
  const index = [];
  for (const [geometry, colour] of parts) {
    const p = geometry.attributes.position;
    const order = geometry.index;
    const tint = colour.getHexString();
    const count = order ? order.count : p.count;
    for (let n = 0; n < count; n += 1) {
      const i = order ? order.getX(n) : n;
      const key = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)},${tint}`;
      let slot = slots.get(key);
      if (slot === undefined) {
        slot = positions.length / 3;
        slots.set(key, slot);
        positions.push(p.getX(i), p.getY(i), p.getZ(i));
        colours.push(colour.r, colour.g, colour.b);
      }
      index.push(slot);
    }
    geometry.dispose();
  }
  const baked = new THREE.BufferGeometry();
  baked.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  baked.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  baked.setIndex(index);
  baked.computeVertexNormals();
  return baked;
}

/**
 * A stand-in tree as one smooth-shaded geometry, its crown tinted per instance: conifers as three stacked cones,
 * broadleaf trees as a cluster of three rounded crowns, both on a short trunk.
 */
function standInGeometry(kind) {
  const parts = [[new THREE.CylinderGeometry(0.2, 0.32, 2.6, 6, 1, true).translate(0, 1.3, 0), new THREE.Color('#5f4a3a')]];
  if (kind === 'conifer') {
    parts.push([new THREE.ConeGeometry(2.4, 3.8, 8, 1, true).translate(0, 3.6, 0), new THREE.Color('#ffffff')]);
    parts.push([new THREE.ConeGeometry(1.9, 3.3, 8, 1, true).translate(0, 5.3, 0), new THREE.Color('#f2f2f2')]);
    parts.push([new THREE.ConeGeometry(1.25, 2.8, 8, 1, true).translate(0, 6.9, 0), new THREE.Color('#e6e6e6')]);
  } else {
    parts.push([new THREE.IcosahedronGeometry(2.2, 1).scale(1, 0.82, 1).translate(0, 4.3, 0), new THREE.Color('#ffffff')]);
    parts.push([new THREE.IcosahedronGeometry(1.6, 0).scale(1, 0.85, 1).translate(1.3, 3.7, 0.6), new THREE.Color('#ececec')]);
    parts.push([new THREE.IcosahedronGeometry(1.5, 0).scale(1, 0.85, 1).translate(-1.1, 3.9, -0.8), new THREE.Color('#f4f4f4')]);
  }
  return bakeParts(parts);
}

/** The low-poly stand-in kinds: { conifer, broadleaf }, each { parts, tints, scale }. Owned by the woods. */
export function standInKinds() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  return {
    conifer: { parts: [{ geometry: standInGeometry('conifer'), material }], tints: ['#3f5d36', '#2f4a2d'], scale: [0.75, 1.6], owned: true },
    broadleaf: { parts: [{ geometry: standInGeometry('broadleaf'), material }], tints: ['#6f8f3e', '#556f34'], scale: [0.75, 1.6], owned: true },
  };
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

/** Whether (x, z) is within 60 m of a mission leg that passes under 70 m above the ground there. */
function nearLowLeg(x, z, groundHeight, legs) {
  for (const leg of legs) {
    const dx = leg.bx - leg.ax;
    const dz = leg.bz - leg.az;
    const t = Math.min(1, Math.max(0, ((x - leg.ax) * dx + (z - leg.az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - (leg.ax + dx * t), z - (leg.az + dz * t));
    if (d < 60 && leg.ay + (leg.by - leg.ay) * t - groundHeight < 70) return true;
  }
  return false;
}

/** The stand-ins' heights, so a detailed tree replaces one at the same size. */
const STAND_IN_HEIGHT = { conifer: 8.3, broadleaf: 6.1 };
const NEAR_CELL = 200;

/**
 * Hides stand-in instances inside the near circle, where detailed trees stand instead: their vertices are moved
 * outside the clip volume, in the colour pass and (through the same patch on a depth material) the shadow pass.
 */
function hideInsideNear(material, near) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.nearCentre = near.centre;
    shader.uniforms.nearRadius = near.radius;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 nearCentre;\nuniform float nearRadius;')
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_INSTANCING
  vec4 treeOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  if (distance(treeOrigin.xz, nearCentre.xz) < nearRadius) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif`);
  };
  material.customProgramCacheKey = () => 'tree-near-hide';
  return material;
}

/**
 * Plants the island's trees. `density` scales the count (graphics preset); `legs` are the mission legs to keep
 * clear ({ ax, ay, az, bx, by, bz }); `kinds` replaces the stand-ins. With `detail` (kind -> { variants: [[parts]],
 * tints }) and `detailRadius` > 0, trees within that radius of the camera are drawn as detailed models and the
 * stand-ins beyond it. Returns a group with update(camera).
 */
export function createVegetation(field, density = 1, { legs = [], kinds = standInKinds(), drawDistance = 3600, detail = null, detailRadius = 0 } = {}) {
  const random = createRandom(WORLD_SEED + 505);
  const ground = {};
  const spots = new Map();
  const cells = new Map();
  const spacing = 19 / Math.sqrt(Math.max(density, 0.2));
  for (let z = -field.half + 40; z < field.half - 40; z += spacing) {
    for (let x = -field.half + 40; x < field.half - 40; x += spacing) {
      const px = x + (random() - 0.5) * spacing * 0.9;
      const pz = z + (random() - 0.5) * spacing * 0.9;
      const forest = fractalNoise(px * 0.0017, pz * 0.0017, WORLD_SEED + 300, 3);
      if (forest < 0.12 && random() > 0.025) continue;
      sampleGround(field, px, pz, ground);
      if (ground.height < 5 || ground.height > 300 || ground.slope > 0.62) continue;
      if (!clearOfFacilities(px, pz) || nearLowLeg(px, pz, ground.height, legs)) continue;
      const kind = ground.height > 70 || ground.slope > 0.3 ? 'conifer' : random() < 0.65 ? 'broadleaf' : 'conifer';
      const key = `${kind}:${Math.floor((px + field.half) / CHUNK)}:${Math.floor((pz + field.half) / CHUNK)}`;
      if (!spots.has(key)) spots.set(key, { kind, list: [] });
      const tree = { kind, x: px, y: ground.height - 0.3, z: pz, scale: random(), turn: random() * Math.PI * 2, tint: random() };
      spots.get(key).list.push(tree);
      const cell = `${Math.floor(px / NEAR_CELL)}:${Math.floor(pz / NEAR_CELL)}`;
      if (!cells.has(cell)) cells.set(cell, []);
      cells.get(cell).push(tree);
    }
  }

  const useDetail = Boolean(detail && detailRadius > 0);
  const near = { centre: { value: new THREE.Vector3(1e9, 0, 1e9) }, radius: { value: 0 } };
  const depthMaterial = useDetail ? hideInsideNear(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), near) : null;
  if (useDetail) for (const def of Object.values(kinds)) for (const part of def.parts) if (!part.material.userData.nearHide) { hideInsideNear(part.material, near); part.material.userData.nearHide = true; }

  const group = new THREE.Group();
  group.name = 'trees';
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const colour = new THREE.Color();
  const chunks = [];
  let count = 0;
  const sizeOf = (def, t) => def.scale[0] + (def.scale[1] - def.scale[0]) * t.scale;
  for (const { kind, list } of spots.values()) {
    const def = kinds[kind];
    if (!def) continue;
    const tints = def.tints.map((hex) => new THREE.Color(hex));
    const chunk = new THREE.Group();
    const centre = new THREE.Vector3();
    for (const part of def.parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      list.forEach((t, i) => {
        rotation.setFromAxisAngle(up, t.turn);
        const s = sizeOf(def, t);
        matrix.compose(place.set(t.x, t.y, t.z), rotation, size.set(s, s * (0.9 + t.tint * 0.3), s));
        mesh.setMatrixAt(i, matrix);
        if (part.tinted !== false) mesh.setColorAt(i, colour.copy(tints[0]).lerp(tints[1], t.tint));
      });
      mesh.castShadow = true;
      if (depthMaterial) mesh.customDepthMaterial = depthMaterial;
      mesh.computeBoundingSphere();
      centre.copy(mesh.boundingSphere.center);
      chunk.add(mesh);
    }
    chunk.userData.centre = centre;
    chunks.push(chunk);
    group.add(chunk);
    count += list.length;
  }

  // The near set: one instanced mesh per detailed variant and part, refilled as the camera moves.
  const nearSets = [];
  if (useDetail) {
    for (const [kind, def] of Object.entries(detail)) {
      if (!kinds[kind]) continue;
      const tints = (def.tints ?? ['#ffffff', '#ffffff']).map((hex) => new THREE.Color(hex));
      def.variants.forEach((parts) => {
        const meshes = parts.map((part) => {
          const mesh = new THREE.InstancedMesh(part.geometry, part.material, 2000);
          mesh.count = 0;
          mesh.frustumCulled = false;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.tinted = part.tinted !== false;
          group.add(mesh);
          return mesh;
        });
        nearSets.push({ kind, meshes, tints, used: 0 });
      });
    }
  }
  const variantsOf = {};
  for (const set of nearSets) (variantsOf[set.kind] ??= []).push(set);
  const lastCentre = new THREE.Vector3(1e9, 0, 1e9);
  const refreshNear = (at) => {
    for (const set of nearSets) set.used = 0;
    const r = detailRadius;
    const c0 = Math.floor((at.x - r) / NEAR_CELL), c1 = Math.floor((at.x + r) / NEAR_CELL);
    const r0 = Math.floor((at.z - r) / NEAR_CELL), r1 = Math.floor((at.z + r) / NEAR_CELL);
    for (let cx = c0; cx <= c1; cx += 1) {
      for (let cz = r0; cz <= r1; cz += 1) {
        for (const t of cells.get(`${cx}:${cz}`) ?? []) {
          if (Math.hypot(t.x - at.x, t.z - at.z) >= r) continue;
          const options = variantsOf[t.kind];
          if (!options) continue;
          const set = options[Math.floor(t.tint * 997) % options.length];
          if (set.used >= 2000) continue;
          const h = STAND_IN_HEIGHT[t.kind] * sizeOf(kinds[t.kind], t) * (0.9 + t.tint * 0.3);
          rotation.setFromAxisAngle(up, t.turn);
          matrix.compose(place.set(t.x, t.y, t.z), rotation, size.set(h, h, h));
          for (const mesh of set.meshes) {
            mesh.setMatrixAt(set.used, matrix);
            if (mesh.userData.tinted) mesh.setColorAt(set.used, colour.copy(set.tints[0]).lerp(set.tints[1], (t.scale * 7.3) % 1));
          }
          set.used += 1;
        }
      }
    }
    for (const set of nearSets) {
      for (const mesh of set.meshes) {
        mesh.count = set.used;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    near.centre.value.copy(at);
    near.radius.value = r;
    lastCentre.copy(at);
  };

  group.userData = { count, kinds, chunks, drawDistance, nearSets, depthMaterial };
  /** Hides chunks beyond the draw distance and keeps the detailed trees around the camera. */
  group.userData.update = (camera) => {
    const far = group.userData.drawDistance + CHUNK * 0.7;
    for (const chunk of chunks) chunk.visible = chunk.userData.centre.distanceTo(camera.position) < far;
    if (nearSets.length && Math.hypot(camera.position.x - lastCentre.x, camera.position.z - lastCentre.z) > 25) refreshNear(camera.position);
  };
  return group;
}

/** Frees the instance buffers of a woods group and, for kinds it owns, their geometry and material. */
export function disposeVegetation(group) {
  const materials = new Set();
  const geometries = new Set();
  for (const chunk of group.userData.chunks ?? []) {
    for (const mesh of chunk.children) {
      mesh.dispose();
      geometries.add(mesh.geometry);
      materials.add(mesh.material);
    }
  }
  // The detailed models are loaded once and shared between plantings: only their instance buffers go.
  for (const set of group.userData.nearSets ?? []) for (const mesh of set.meshes) mesh.dispose();
  group.userData.depthMaterial?.dispose();
  const owned = Object.values(group.userData.kinds ?? {}).some((k) => k.owned);
  if (owned) {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  }
}
