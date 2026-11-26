// The MiG-23 MLD in the scene: "Mig-23 MLD" by Tim Samedov (CC BY 4.0; author, source, licence and the
// changes are in game/assets/CREDITS.txt). The file was prepared offline: fitted to the flight model's body
// axes (forward -Z, up +Y, origin at the centre of gravity, 16.70 m long), its missiles removed, the fixed
// airframe merged per material, and each moving part kept as a node named `part-<name>` whose local X axis is
// its hinge. This module moves those parts from the flight state (wing sweep, flaps, tailplanes, rudder, gear,
// gear doors, ventral fin) and adds what the model does not carry: a restrained afterburner flame and nozzle
// glow, and the drag chute that opens on landing. The source file has no animation clips.

import * as THREE from 'three';

/** Where the effects sit on the prepared model (body axes, metres), measured when it was prepared. */
const FIT = Object.freeze({
  url: './assets/aircraft/mig-23-mld.glb',
  nozzle: [0, -0.3, 6.4],
  nozzleRadius: 0.5,
  tailCone: [0, 0.52, 6.75],
});
const DEG = Math.PI / 180;
/** The model's wings are at 72 degrees of sweep; spreading them to 16 turns each panel 56 degrees. */
const SPREAD = 56 * DEG;
/** The cockpit's interior parts: drawn, but they cast no shadow (the canopy frame and fuselage do). */
const COCKPIT = new THREE.Box3(new THREE.Vector3(-0.8, -0.2, -6.6), new THREE.Vector3(0.8, 1.6, -3.3));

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

/** The model's moving parts by name, each with its rest orientation. Missing parts are simply absent. */
function collectParts(model) {
  const parts = {};
  model.traverse((node) => {
    if (node.name.startsWith('part-')) parts[node.name.slice(5)] = { node, rest: node.quaternion.clone() };
  });
  return parts;
}

const hinge = new THREE.Quaternion();
const X_AXIS = new THREE.Vector3(1, 0, 0);
/** Turns a part about its hinge (its local X axis) by `angle` from its rest pose. */
function turn(part, angle) {
  if (part) part.node.quaternion.copy(part.rest).multiply(hinge.setFromAxisAngle(X_AXIS, angle));
}
const ease = (t) => t * t * (3 - 2 * t);
const phase = (value, from, to) => ease(Math.min(1, Math.max(0, (value - from) / (to - from))));

/** Wraps a fitted model with its moving parts and effects; returns { root, parts, update(body, controls, systems, dt) }. */
export function wrapJetModel(model, maxAnisotropy) {
  const root = new THREE.Group();
  root.name = 'MiG-23 MLD';
  root.add(model);
  model.updateMatrixWorld(true);
  const sphere = new THREE.Sphere();
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.receiveShadow = true;
    if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    sphere.copy(node.geometry.boundingSphere).applyMatrix4(node.matrixWorld);
    node.castShadow = !(COCKPIT.containsPoint(sphere.center) && sphere.radius < 1.6);
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of materials) {
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (m[key]) m[key].anisotropy = Math.min(8, maxAnisotropy);
      if (m.transparent) {
        // Glass: drawn after the airframe, without writing depth, so it never hides the cockpit behind it.
        m.depthWrite = false;
        node.renderOrder = 2;
        node.castShadow = false;
      }
    }
  });
  const parts = collectParts(model);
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
  let flapAngle = 0;
  return {
    root,
    parts,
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

      // Wings, flaps (they follow their lever over about a second), tailplanes and rudder.
      flapAngle += (35 * DEG * (controls.flaps ?? 0) - flapAngle) * Math.min(1, dt * 2.5);
      const spread = SPREAD * (1 - (systems.wingSweep ?? 0));
      const pitch = controls.pitch ?? 0;
      const roll = controls.roll ?? 0;
      for (const [side, s] of [['left', -1], ['right', 1]]) {
        turn(parts[`wing-${side}`], spread);
        turn(parts[`flap-${side}`], flapAngle);
        // Tailplanes: trailing edge up to pull; differentially for roll (the right one up to roll right).
        turn(parts[`stab-${side}`], (-pitch * 14 - s * roll * 7) * DEG);
      }
      turn(parts.rudder, (controls.yaw ?? 0) * 25 * DEG);

      // Gear: the legs swing up and out of sight, then the doors close; the ventral fin unfolds as they do.
      const gear = systems.gear ?? 0;
      const legs = 100 * DEG * phase(gear, 0, 0.8);
      const stowed = gear >= 0.85;
      for (const side of ['left', 'right']) {
        const leg = parts[`gear-main-${side}`];
        turn(leg, legs);
        if (leg) leg.node.visible = !stowed;
        turn(parts[`door-main-${side}`], 90 * DEG * phase(gear, 0.6, 1));
        turn(parts[`door-nose-${side}`], 90 * DEG * phase(gear, 0.6, 1));
      }
      turn(parts['gear-nose'], 105 * DEG * phase(gear, 0, 0.8));
      if (parts['gear-nose']) parts['gear-nose'].node.visible = !stowed;
      turn(parts['ventral-fin'], 90 * DEG * phase(gear, 0.5, 1));
    },
  };
}

/**
 * Loads the MiG-23 model, or resolves to null if it fails to load (the Skerry stays flyable). The glTF loader
 * is imported only here, so a session that never loads the jet never fetches it.
 */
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
