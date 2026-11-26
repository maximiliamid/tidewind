// Fair-weather cumulus above the island: clusters of faceted puffs that drift slowly with the wind and give
// the sky depth without covering the flight paths below 600 m.

import * as THREE from 'three';
import { createRandom } from '../core/seeded-noise.js';
import { WORLD_SEED } from './island-layout.js';

function cloudGeometry(random) {
  const puffs = [];
  const count = 5 + Math.floor(random() * 4);
  for (let i = 0; i < count; i += 1) {
    const r = 28 + random() * 38;
    const puff = new THREE.IcosahedronGeometry(r, 1);
    puff.scale(1, 0.62, 1);
    puff.translate((i - count / 2) * 34 + (random() - 0.5) * 30, (random() - 0.2) * 14, (random() - 0.5) * 50);
    puffs.push(puff);
  }
  const total = puffs.reduce((n, p) => n + p.attributes.position.array.length, 0);
  const positions = new Float32Array(total);
  let offset = 0;
  for (const p of puffs) {
    positions.set(p.attributes.position.array, offset);
    offset += p.attributes.position.array.length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createClouds(count = 26) {
  const random = createRandom(WORLD_SEED + 909);
  const material = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#b9c6d3', emissiveIntensity: 0.55, flatShading: true });
  const group = new THREE.Group();
  group.name = 'clouds';
  const drifting = [];
  for (let i = 0; i < count; i += 1) {
    const cloud = new THREE.Mesh(cloudGeometry(random), material);
    const angle = random() * Math.PI * 2;
    const distance = 900 + random() * 6200;
    cloud.position.set(Math.cos(angle) * distance, 650 + random() * 520, Math.sin(angle) * distance);
    cloud.rotation.y = random() * Math.PI;
    const s = 0.8 + random() * 0.9;
    cloud.scale.set(s, s, s);
    group.add(cloud);
    drifting.push(cloud);
  }
  return {
    group,
    /** Drifts the clouds with the wind (m/s, the direction the air moves), wrapping around the island. */
    update(dt, windX, windZ) {
      for (const cloud of drifting) {
        cloud.position.x += windX * 1.6 * dt;
        cloud.position.z += windZ * 1.6 * dt;
        if (cloud.position.x > 8000) cloud.position.x -= 16000;
        if (cloud.position.x < -8000) cloud.position.x += 16000;
        if (cloud.position.z > 8000) cloud.position.z -= 16000;
        if (cloud.position.z < -8000) cloud.position.z += 16000;
      }
    },
  };
}
