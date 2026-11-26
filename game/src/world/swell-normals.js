// A tiling normal map of small swells, built from sines with whole-number frequencies so it repeats cleanly.
// The ocean uses three.js's waternormals.jpg; this stands in for it if that file cannot load.

import * as THREE from 'three';

export function swellNormalMap(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const waves = [[3, 1, 0.9], [1, 4, 0.7], [5, 3, 0.45], [7, -2, 0.35], [-4, 6, 0.3], [11, 5, 0.18]];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let dx = 0;
      let dy = 0;
      for (const [fx, fy, a] of waves) {
        const phase = ((fx * x + fy * y) / size) * Math.PI * 2;
        dx += Math.cos(phase) * fx * a;
        dy += Math.cos(phase) * fy * a;
      }
      const nx = -dx * 0.06;
      const ny = -dy * 0.06;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx / l * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
