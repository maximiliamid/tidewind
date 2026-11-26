// The golden-hour light: one sun direction shared by the HDR sky, the directional light and its shadows, the fog
// and the ocean's glint. The sun's height and colour are measured from the kloppenheim_06_puresky HDR (a low sun,
// 4.7 degrees up); its compass direction is the one the island was laid out for (west-south-west), and the HDR
// is turned to put its sun there. The procedural dome below is the fallback sky when the HDR cannot load.

import * as THREE from 'three';

export const SKY = Object.freeze({
  zenith: new THREE.Color().setRGB(0.243, 0.377, 0.633),
  horizon: new THREE.Color().setRGB(0.83, 0.74, 0.66),
  below: new THREE.Color().setRGB(0.48, 0.52, 0.6),
  /** The HDR's sun disc is (1, 0.58, 0.24); the light is a little paler so lit grass does not turn orange. */
  sunColour: new THREE.Color().setRGB(1, 0.68, 0.42),
  /** Sun from the west-south-west, as low as the HDR's: it rakes the hills and lays a long glint on the sea. */
  sunAzimuthDeg: 245,
  sunElevationDeg: 4.7,
});

/** Unit vector toward the sun. */
export function sunDirection(out = new THREE.Vector3()) {
  const az = (SKY.sunAzimuthDeg * Math.PI) / 180;
  const el = (SKY.sunElevationDeg * Math.PI) / 180;
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

/** The fallback sky dome: zenith-to-horizon gradient and the sun's glow, used only when the HDR is missing. */
export function createSkyDome() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: SKY.zenith.clone() },
      horizon: { value: SKY.horizon.clone() },
      below: { value: SKY.below.clone() },
      sunColour: { value: SKY.sunColour.clone() },
      sunDir: { value: sunDirection() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 below;
      uniform vec3 sunColour;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        vec3 sky = h >= 0.0 ? mix(horizon, zenith, pow(smoothstep(0.0, 0.62, h), 0.8)) : mix(horizon, below, smoothstep(0.0, -0.12, h));
        float s = max(dot(dir, normalize(sunDir)), 0.0);
        sky += sunColour * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.42 + pow(s, 4.0) * 0.12);
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 16), material);
  dome.name = 'sky (fallback)';
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  dome.onBeforeRender = (renderer, scene, camera) => dome.position.copy(camera.position);
  return dome;
}

/**
 * The sun and the fog. Ambient light comes from the HDR through scene.environment; the hemisphere light is only
 * switched on for the fallback sky. Returns { sun, hemisphere }.
 */
export function createSunAndFog(scene) {
  scene.fog = new THREE.Fog(SKY.horizon.clone(), 900, 9000);
  const hemisphere = new THREE.HemisphereLight('#a9c4e6', '#5d5040', 0.9);
  hemisphere.visible = false;
  const sun = new THREE.DirectionalLight(SKY.sunColour, 5.2);
  sun.castShadow = true;
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -45;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 900;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(hemisphere, sun, sun.target);
  return { sun, hemisphere };
}

/** Keeps the sun's shadow box centred on what the player is looking at. */
export function followWithShadow(sun, focus) {
  const dir = sunDirection(scratch);
  sun.position.set(focus.x + dir.x * 400, focus.y + dir.y * 400, focus.z + dir.z * 400);
  sun.target.position.set(focus.x, focus.y, focus.z);
  sun.target.updateMatrixWorld();
}

const scratch = new THREE.Vector3();
