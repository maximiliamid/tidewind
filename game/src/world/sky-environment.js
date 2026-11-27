// The sky: Poly Haven's kloppenheim_06_puresky (CC0) at 2K, shown as the background and turned into image-based
// light for every physically based material. The HDR's sun sits at u = 0.613 of the image, 4.7 degrees up; both
// the background and the environment are turned about the vertical so that sun lies along sunDirection().
// 2K rather than 1K: at 1280 px across a 60 degree view the 1K sky is magnified about five times and its clouds
// blur; the 2K file is 4.4 MB and costs one texture fetch per sky pixel either way.

import * as THREE from 'three';
import { loadHdrTexture } from './hdr-texture.js';

// The Radiance file, unchanged, with a .bin name: make.fun's hosted site leaves out files of types it does not
// serve, and .hdr is not one of them (.bin is). hdr-texture.js reads the bytes whatever the name.
const HDR_URL = './assets/sky/kloppenheim_06_puresky_2k.hdr.bin';
/** Where the HDR's sun is in the image: u across (0..1). */
const HDR_SUN_U = 0.613;

/** Background and light intensities: the fog table in render/horizon-fog.js is scaled by the same sky value. */
export const SKY_LEVELS = Object.freeze({ background: 1, environment: 0.55 });

/**
 * Rotation about +Y (radians) that brings the HDR's sun to `sunDir`. three.js samples an equirect map at
 * u = atan(z, x) / 2pi + 0.5 and negates scene.backgroundRotation / environmentRotation before use, so the angle
 * passed is the HDR's sun angle minus the game's.
 */
export function hdrRotationFor(sunDir) {
  const hdrAngle = (HDR_SUN_U - 0.5) * Math.PI * 2;
  const gameAngle = Math.atan2(sunDir.z, sunDir.x);
  return hdrAngle - gameAngle;
}

/**
 * Loads the HDR and applies it to `scene`. Resolves to true when the sky is in place, false when it could not
 * load (the caller then keeps the procedural dome). `manager` reports progress to the loading screen.
 */
export async function applySkyEnvironment(renderer, scene, sunDir, manager) {
  let hdr;
  try {
    hdr = await loadHdrTexture(HDR_URL, manager);
  } catch (error) {
    console.warn('Tidewind: the HDR sky did not load, keeping the fallback sky.', error);
    return false;
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(hdr).texture;
  pmrem.dispose();
  const turn = hdrRotationFor(sunDir);
  scene.background = hdr;
  scene.backgroundIntensity = SKY_LEVELS.background;
  scene.backgroundRotation.set(0, turn, 0);
  scene.environment = environment;
  scene.environmentIntensity = SKY_LEVELS.environment;
  scene.environmentRotation.set(0, turn, 0);
  return true;
}
