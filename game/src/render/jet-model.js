// The MiG-23 MLD in the scene: the glTF model (see game/assets/CREDITS.txt for its author, licence and the
// changes made) fitted to the flight model's body axes, plus what the model does not carry: a restrained
// afterburner flame and nozzle glow that follow the engine, and the drag chute that opens on landing.
// Moving parts are animated only where the model has them as separate nodes (FIT.parts); a merged mesh is
// left still rather than pretending.

import * as THREE from 'three';

/**
 * How the file maps onto the body axes (forward -Z, up +Y, origin at the centre of gravity), measured when the
 * model was prepared. `url` is null until a model is installed, so a missing model costs no failed request.
 * Installing one also means vendoring three.js r170's examples/jsm/loaders/GLTFLoader.js, unchanged, under
 * vendor/three-addons/loaders/: the loader is imported only when there is a model to load.
 */
const FIT = Object.freeze({
  url: null,
  rotation: [0, 0, 0],
  scale: 1,
  offset: [0, 0, 0],
  nozzle: [0, -0.05, 7.4],
  nozzleRadius: 0.48,
  tailCone: [0, 0.35, 7.9],
  parts: Object.freeze({}),
});

function flameMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { intensity: { value: 0 }, time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float intensity;
      uniform float time;
      varying vec3 vLocal;
      void main() {
        // vLocal.y runs 0 at the nozzle to 1 at the tip (the cone is built that way); r is the radius share.
        float along = clamp(vLocal.y, 0.0, 1.0);
        float r = clamp(length(vLocal.xz) / max(0.001, 1.0 - along * 0.85), 0.0, 1.0);
        float diamonds = 0.75 + 0.25 * sin(along * 26.0 - time * 30.0);
        float core = (1.0 - smoothstep(0.0, 0.55, r)) * (1.0 - smoothstep(0.1, 0.55, along));
        vec3 colour = mix(vec3(1.0, 0.45, 0.12), vec3(0.75, 0.85, 1.0), core);
        float alpha = intensity * (1.0 - along) * (1.0 - r * r) * diamonds;
        gl_FragColor = vec4(colour * alpha, alpha);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/** A unit flame cone along +Y: its wide, open base at y = 0 (the nozzle), its tip at y = 1. */
function flameGeometry() {
  return new THREE.ConeGeometry(1, 1, 18, 6, true).translate(0, 0.5, 0);
}

function createChute() {
  const group = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1.8, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#e9e1cf', roughness: 0.9, side: THREE.DoubleSide }),
  );
  canopy.position.z = 11;
  const lines = new THREE.Mesh(new THREE.ConeGeometry(1.7, 9.5, 8, 1, true).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#b9b2a2', wireframe: true }));
  lines.position.z = 6.3;
  group.add(canopy, lines);
  group.visible = false;
  return { group, canopy };
}

/** Wraps a fitted model with the effects; returns { root, update(body, controls, systems, dt) }. */
export function wrapJetModel(model, maxAnisotropy) {
  const root = new THREE.Group();
  root.name = 'MiG-23 MLD';
  const fitted = new THREE.Group();
  fitted.rotation.set(...FIT.rotation);
  fitted.scale.setScalar(FIT.scale);
  fitted.position.set(...FIT.offset);
  fitted.add(model);
  root.add(fitted);
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of materials) {
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (m[key]) m[key].anisotropy = Math.min(8, maxAnisotropy);
      if (m.transparent) {
        // Glass: drawn after the airframe, without writing depth, so it never hides the cockpit behind it.
        m.depthWrite = false;
        node.renderOrder = 2;
      }
    }
  });
  const flame = new THREE.Mesh(flameGeometry(), flameMaterial());
  flame.position.set(...FIT.nozzle);
  flame.rotation.x = Math.PI / 2;
  flame.frustumCulled = false;
  root.add(flame);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(FIT.nozzleRadius, 20), new THREE.MeshBasicMaterial({ color: '#ff8a3c', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  glow.position.set(FIT.nozzle[0], FIT.nozzle[1], FIT.nozzle[2] - 0.05);
  root.add(glow);
  const chute = createChute();
  chute.group.position.set(...FIT.tailCone);
  root.add(chute.group);
  let time = 0;
  return {
    root,
    update(body, controls, systems, dt) {
      time += dt;
      root.position.set(body.position.x, body.position.y, body.position.z);
      root.quaternion.set(body.orientation.x, body.orientation.y, body.orientation.z, body.orientation.w);
      const reheat = systems.reheat ?? 0;
      const dry = THREE.MathUtils.smoothstep(systems.rpm, 0.75, 1);
      flame.material.uniforms.intensity.value = reheat * 0.9;
      flame.material.uniforms.time.value = time;
      const length = 1.2 + reheat * 3.4;
      flame.scale.set(FIT.nozzleRadius * 0.95, length, FIT.nozzleRadius * 0.95);
      flame.visible = reheat > 0.02;
      glow.material.opacity = 0.12 * dry + 0.55 * reheat;
      chute.group.visible = body.chute === 'open';
      if (chute.group.visible) chute.canopy.rotation.z = Math.sin(time * 9) * 0.05;
      for (const part of Object.values(FIT.parts)) part.update?.(body, controls, systems);
    },
  };
}

/** Loads the installed MiG-23 model, or resolves to null when none is installed or it fails to load. */
export async function loadJetModel(manager, maxAnisotropy) {
  if (!FIT.url) return null;
  try {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader(manager).loadAsync(FIT.url);
    return wrapJetModel(gltf.scene, maxAnisotropy);
  } catch (error) {
    console.warn('Tidewind: the MiG-23 model did not load; the Skerry is available.', error);
    return null;
  }
}
