// The renderer, scene, camera and the graphics presets the settings screen switches between.

import * as THREE from 'three';

/** Graphics presets. Draw distance is the fog's far edge; shadows follow the aircraft only. */
export const GRAPHICS_PRESETS = Object.freeze({
  low: { label: 'Low', pixelRatio: 0.75, shadows: false, shadowSize: 512, drawDistance: 6000, vegetation: 0.35, treeDistance: 1800, treeDetail: 0 },
  medium: { label: 'Medium', pixelRatio: 1, shadows: true, shadowSize: 1024, drawDistance: 8000, vegetation: 0.65, treeDistance: 2600, treeDetail: 260 },
  high: { label: 'High', pixelRatio: 1.25, shadows: true, shadowSize: 2048, drawDistance: 9500, vegetation: 1, treeDistance: 3600, treeDetail: 380 },
  ultra: { label: 'Ultra', pixelRatio: 2, shadows: true, shadowSize: 4096, drawDistance: 11000, vegetation: 1.3, treeDistance: 5200, treeDetail: 520 },
});

/** Creates the WebGL renderer on `canvas`, or throws with a readable reason when WebGL is unavailable. */
export function createSceneRenderer(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    throw new Error('WebGL is not available in this browser.');
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 14000);
  scene.add(camera);

  let preset = GRAPHICS_PRESETS.high;
  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  return {
    renderer,
    scene,
    camera,
    resize,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    /** Applies a preset: pixel ratio, shadow map, fog distance. Returns the preset. */
    applyPreset(name, sun) {
      preset = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS.high;
      renderer.shadowMap.enabled = preset.shadows;
      if (sun) {
        sun.castShadow = preset.shadows;
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
        sun.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
      }
      if (scene.fog) scene.fog.far = preset.drawDistance;
      camera.far = preset.drawDistance + 3000;
      scene.traverse((o) => {
        if (o.material && o.material.needsUpdate !== undefined) o.material.needsUpdate = true;
      });
      resize();
      return preset;
    },
    render() {
      renderer.render(scene, camera);
    },
  };
}
