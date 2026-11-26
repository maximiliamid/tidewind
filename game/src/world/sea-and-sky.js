// Ocean, sky dome and the late-afternoon light. The sky shader and the fog share one horizon colour so the
// island fades into the haze instead of ending at an edge.

import * as THREE from 'three';

export const SKY = Object.freeze({
  zenith: new THREE.Color('#3b7cc4'),
  horizon: new THREE.Color('#f0d8b4'),
  below: new THREE.Color('#7fa0aa'),
  sunColour: new THREE.Color('#ffd7a0'),
  /** Sun from the west-south-west, low enough to rake the hills and warm everything it touches. */
  sunAzimuthDeg: 245,
  sunElevationDeg: 19,
});

/** Unit vector toward the sun. */
export function sunDirection(out = new THREE.Vector3()) {
  const az = (SKY.sunAzimuthDeg * Math.PI) / 180;
  const el = (SKY.sunElevationDeg * Math.PI) / 180;
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

/** A tiling normal map of small swells, built from sines with whole-number frequencies so it repeats cleanly. */
function swellNormalMap(size = 256) {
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
  texture.repeat.set(900, 900);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** A large translucent ocean: the turquoise shelves are the sea floor seen through it, swells catch the sun. */
export function createOcean() {
  const geometry = new THREE.PlaneGeometry(80000, 80000, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const normalMap = swellNormalMap();
  const material = new THREE.MeshStandardMaterial({
    color: '#16627a',
    roughness: 0.3,
    metalness: 0.02,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  const ocean = new THREE.Mesh(geometry, material);
  ocean.name = 'ocean';
  ocean.renderOrder = 1;
  ocean.userData.drift = (dt) => {
    normalMap.offset.x += dt * 0.0045;
    normalMap.offset.y += dt * 0.0021;
  };
  return ocean;
}

/** A sky dome that follows the camera: zenith-to-horizon gradient, warm haze and the sun's glow. */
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
  dome.name = 'sky';
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  dome.onBeforeRender = (renderer, scene, camera) => dome.position.copy(camera.position);
  return dome;
}

/** Sun, sky fill and the fog that ties them to the horizon. */
export function createSunAndFog(scene) {
  scene.fog = new THREE.Fog(SKY.horizon.clone(), 1300, 9000);
  const hemisphere = new THREE.HemisphereLight('#b4cde8', '#5d4c38', 0.95);
  const sun = new THREE.DirectionalLight(SKY.sunColour, 3.0);
  sun.castShadow = true;
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -45;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 600;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(hemisphere, sun, sun.target);
  return { sun, hemisphere };
}

/** Keeps the sun's shadow box centred on what the player is looking at. */
export function followWithShadow(sun, focus) {
  const dir = sunDirection(scratch);
  sun.position.set(focus.x + dir.x * 300, focus.y + dir.y * 300, focus.z + dir.z * 300);
  sun.target.position.set(focus.x, focus.y, focus.z);
  sun.target.updateMatrixWorld();
}

const scratch = new THREE.Vector3();
