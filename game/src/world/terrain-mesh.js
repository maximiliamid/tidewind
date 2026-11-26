// The island as one flat-shaded, vertex-coloured mesh, built from the same height grid the physics samples.
// Colours follow height and slope: sea-floor sand, beaches, meadow, moss, heath and rock.

import * as THREE from 'three';
import { paletteAt } from './island-terrain.js';

/** Each palette entry blends from its first colour to its second by depth (sea floor) or variation. */
const PALETTE = {
  deepSand: ['#c9bb90', '#24505d'],
  shallowSand: ['#eadbab', '#9fc4ad'],
  beach: ['#efe0b5', '#dcc898'],
  meadow: ['#aeb069', '#5c8443'],
  moss: ['#72844a', '#4d6237'],
  heath: ['#836b63', '#968470'],
  cliff: ['#8f8577', '#6a6157'],
  highRock: ['#a8a196', '#cbc5b9'],
};

const colours = Object.fromEntries(Object.entries(PALETTE).map(([key, pair]) => [key, pair.map((hex) => new THREE.Color(hex))]));

/** Builds the terrain mesh for a height field. */
export function createTerrainMesh(field) {
  const { heights, row, cells, cell, half } = field;
  const positions = new Float32Array(row * row * 3);
  const vertexColours = new Float32Array(row * row * 3);
  const mixed = new THREE.Color();
  for (let iz = 0; iz < row; iz += 1) {
    for (let ix = 0; ix < row; ix += 1) {
      const i = iz * row + ix;
      const x = -half + ix * cell;
      const z = -half + iz * cell;
      const h = heights[i];
      const east = heights[iz * row + Math.min(ix + 1, cells)] - heights[iz * row + Math.max(ix - 1, 0)];
      const south = heights[Math.min(iz + 1, cells) * row + ix] - heights[Math.max(iz - 1, 0) * row + ix];
      const slope = Math.hypot(east, south) / (2 * cell);
      const entry = paletteAt(x, z, h, slope);
      const [a, b] = colours[entry.name];
      mixed.copy(a).lerp(b, entry.name === 'deepSand' || entry.name === 'shallowSand' ? entry.depth : entry.variation);
      positions.set([x, h, z], i * 3);
      vertexColours.set([mixed.r, mixed.g, mixed.b], i * 3);
    }
  }
  const index = new Uint32Array(cells * cells * 6);
  let k = 0;
  for (let iz = 0; iz < cells; iz += 1) {
    for (let ix = 0; ix < cells; ix += 1) {
      const a = iz * row + ix;
      const b = a + 1;
      const d = a + row;
      const c = d + 1;
      index.set([a, d, c, a, c, b], k);
      k += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(vertexColours, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
