// The detailed trees: four models from Quaternius's Ultimate Stylized Nature pack (CC0; see
// game/assets/CREDITS.txt), packed into one file with each model grounded at y = 0 and scaled to a height of
// 1, so an instance's scale is its height in metres. Birches stand in for the hill trees and maples for the
// lowland ones; world/vegetation.js draws them near the camera and its low-poly stand-ins beyond. Leaves are cut
// out with alpha testing, not blended, so hundreds of instances need no sorting.

import * as THREE from 'three';

const TREES_URL = './assets/trees/trees.glb';
/** Woods kind -> the packed models that are its variants, and the range the leaves are tinted across. */
const KINDS = Object.freeze({
  conifer: { nodes: ['birch-1', 'birch-4'], tints: ['#dbe5c8', '#ffffff'] },
  broadleaf: { nodes: ['maple-1', 'maple-4'], tints: ['#d6e2c2', '#ffffff'] },
});

/**
 * Alpha-tested leaves vanish with distance: smaller mipmaps average the cut-out alpha below the threshold. This
 * scales alpha up by the mip level being sampled (a quarter per level) before the test, so crowns keep their
 * coverage at range.
 */
function keepLeavesAtDistance(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `#ifdef USE_MAP
  vec2 leafTexel = vMapUv * vec2(textureSize(map, 0));
  vec2 leafDx = dFdx(leafTexel), leafDy = dFdy(leafTexel);
  float leafMip = max(0.0, 0.5 * log2(max(dot(leafDx, leafDx), dot(leafDy, leafDy))));
  diffuseColor.a *= 1.0 + leafMip * 0.25;
#endif
#include <alphatest_fragment>`);
  };
  material.customProgramCacheKey = () => 'leaves-mip-alpha';
}

/** Resolves to { [kind]: { variants: [[{ geometry, material, tinted }]], tints } }, or null if loading fails. */
export async function loadNatureKinds(manager) {
  try {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader(manager).loadAsync(TREES_URL);
    const kinds = {};
    for (const [kind, def] of Object.entries(KINDS)) {
      const variants = [];
      for (const name of def.nodes) {
        const model = gltf.scene.getObjectByName(`tree-${name}`);
        if (!model) continue;
        const parts = [];
        model.traverse((mesh) => {
          if (!mesh.isMesh) return;
          const material = mesh.material;
          const leaves = /leaves/i.test(material.name);
          material.metalness = 0;
          material.roughness = Math.max(material.roughness ?? 0.9, 0.85);
          if (leaves && !material.userData.leafPatch) {
            material.transparent = false;
            material.alphaTest = 0.5;
            material.side = THREE.DoubleSide;
            keepLeavesAtDistance(material);
            material.userData.leafPatch = true;
          }
          parts.push({ geometry: mesh.geometry, material, tinted: leaves });
        });
        variants.push(parts);
      }
      if (variants.length) kinds[kind] = { variants, tints: def.tints };
    }
    return Object.keys(kinds).length ? kinds : null;
  } catch (error) {
    console.warn('Tidewind: the detailed trees did not load; the low-poly trees stand everywhere.', error);
    return null;
  }
}
