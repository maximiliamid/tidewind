// The island's ground, built from the same height grid the physics samples (the same two triangles per cell),
// in square chunks so the camera's frustum can skip what is behind it. Normals come straight from the grid, so
// neighbouring chunks shade without seams; the palette (sand, meadow, moss, heath, rock by height and slope)
// rides along as vertex colours for the ground material's grass layer and distant tint.

import * as THREE from 'three';
import { paletteAt } from './island-terrain.js';

/** Each palette entry blends from its first colour to its second by depth (sea floor) or variation. */
const PALETTE = {
  deepSand: ['#c9bb90', '#7d8a7c'],
  shallowSand: ['#eadbab', '#b9b48f'],
  beach: ['#efe0b5', '#dcc898'],
  meadow: ['#a3a862', '#5c8443'],
  moss: ['#667c45', '#4a5f36'],
  heath: ['#8a7a70', '#9a8c7c'],
  cliff: ['#8f8577', '#6a6157'],
  highRock: ['#a8a196', '#cbc5b9'],
};

const colours = Object.fromEntries(Object.entries(PALETTE).map(([key, pair]) => [key, pair.map((hex) => new THREE.Color(hex))]));

/** Grid cells per chunk side. */
export const TERRAIN_CHUNK_CELLS = 64;

/** Builds the terrain as a group of chunk meshes sharing `material`. */
export function createTerrainMesh(field, material) {
  const { heights, row, cells, cell, half } = field;
  const at = (ix, iz) => heights[Math.min(Math.max(iz, 0), cells) * row + Math.min(Math.max(ix, 0), cells)];
  const group = new THREE.Group();
  group.name = 'terrain';
  const mixed = new THREE.Color();
  const n = TERRAIN_CHUNK_CELLS;
  const side = n + 1;
  for (let cz = 0; cz < cells; cz += n) {
    for (let cx = 0; cx < cells; cx += n) {
      const positions = new Float32Array(side * side * 3);
      const normals = new Float32Array(side * side * 3);
      const vertexColours = new Float32Array(side * side * 3);
      for (let j = 0; j < side; j += 1) {
        for (let i = 0; i < side; i += 1) {
          const ix = cx + i;
          const iz = cz + j;
          const k = (j * side + i) * 3;
          const x = -half + ix * cell;
          const z = -half + iz * cell;
          const h = at(ix, iz);
          const dx = (at(ix + 1, iz) - at(ix - 1, iz)) / (2 * cell);
          const dz = (at(ix, iz + 1) - at(ix, iz - 1)) / (2 * cell);
          const inv = 1 / Math.hypot(dx, 1, dz);
          positions[k] = x;
          positions[k + 1] = h;
          positions[k + 2] = z;
          normals[k] = -dx * inv;
          normals[k + 1] = inv;
          normals[k + 2] = -dz * inv;
          const entry = paletteAt(x, z, h, Math.hypot(dx, dz));
          const [a, b] = colours[entry.name];
          mixed.copy(a).lerp(b, entry.name === 'deepSand' || entry.name === 'shallowSand' ? entry.depth : entry.variation);
          vertexColours[k] = mixed.r;
          vertexColours[k + 1] = mixed.g;
          vertexColours[k + 2] = mixed.b;
        }
      }
      const index = new Uint16Array(n * n * 6);
      let k = 0;
      for (let j = 0; j < n; j += 1) {
        for (let i = 0; i < n; i += 1) {
          const a = j * side + i;
          const b = a + 1;
          const d = a + side;
          const c = d + 1;
          // The same diagonal sampleGround() uses: triangles (a, d, c) and (a, c, b).
          index.set([a, d, c, a, c, b], k);
          k += 6;
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(vertexColours, 3));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.name = `terrain ${cx / n},${cz / n}`;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
  return group;
}
