// The sea: three.js r170's Water (vendored unchanged under vendor/three-addons) gives the mirror reflection, the
// four-scale animated normals of waternormals.jpg and the sun's glint. This module adds what an island needs,
// patched into the shader text of each instance: a seabed map baked from the height field turns the water
// turquoise over the shallow shelves, dims the mirror there, and lays a moving band of foam along the waterline.
//
// The reflection pass renders the scene a second time, so its size follows the graphics preset. Each size gets
// one Water of its own, made the first time it is asked for and kept: switching presets back and forth reuses
// them instead of allocating render targets that three.js gives no way to free. Low draws no reflection pass;
// a flat sky colour stands in for the mirror.

import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { clamp } from '../core/math-utils.js';
import { sampleGround } from './island-terrain.js';

/** Mirror texture size per graphics preset (0: no reflection pass). */
export const OCEAN_MIRROR = Object.freeze({ low: 0, medium: 256, high: 512, ultra: 1024 });

const OCEAN_SIZE = 60000;
const SEABED = Object.freeze({ min: -40, max: 10, texels: 256 });
const LOOK = Object.freeze({ deep: '#0d5570', shallow: '#2fa39c', foam: '#eef2ec', reflectSky: [0.42, 0.47, 0.55] });

/** Bakes the ground height under the water into a texture: 0..1 maps SEABED.min..max metres. */
function seabedTexture(field) {
  const n = SEABED.texels;
  const data = new Uint8Array(n * n * 4);
  const ground = {};
  const span = field.size / n;
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      sampleGround(field, -field.half + (i + 0.5) * span, -field.half + (j + 0.5) * span, ground);
      const v = Math.round(clamp((ground.height - SEABED.min) / (SEABED.max - SEABED.min), 0, 1) * 255);
      data.set([v, v, v, 255], (j * n + i) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Adds the seabed tint, shoreline foam and a dimmer mirror over shallows to a Water material's shader. */
function patchShader(material, seabed, field) {
  const u = material.uniforms;
  u.seabedMap = { value: seabed };
  u.seabedBounds = { value: new THREE.Vector4(-field.half, -field.half, field.size, field.size) };
  u.seabedRange = { value: new THREE.Vector2(SEABED.min, SEABED.max) };
  u.shallowColor = { value: new THREE.Color(LOOK.shallow) };
  u.foamColor = { value: new THREE.Color(LOOK.foam) };
  const declarations = /* glsl */ `uniform vec3 waterColor;
    uniform sampler2D seabedMap;
    uniform vec4 seabedBounds;
    uniform vec2 seabedRange;
    uniform vec3 shallowColor;
    uniform vec3 foamColor;`;
  const shading = /* glsl */ `
    vec2 seabedUv = ( worldPosition.xz - seabedBounds.xy ) / seabedBounds.zw;
    bool onMap = seabedUv.x >= 0.0 && seabedUv.y >= 0.0 && seabedUv.x <= 1.0 && seabedUv.y <= 1.0;
    float bedHeight = onMap ? mix( seabedRange.x, seabedRange.y, texture2D( seabedMap, seabedUv ).r ) : seabedRange.x;
    float depth = max( - bedHeight, 0.0 );
    float shallow = exp( - depth / 7.0 );
    vec3 bodyColour = mix( waterColor, shallowColor, shallow * 0.85 );
    // Light scattered back out of the water body: some from every angle, more looking straight down.
    vec3 scatter = ( 0.3 + 0.7 * max( 0.0, dot( surfaceNormal, eyeDirection ) ) ) * bodyColour;
    // Water reflects about 2 % head-on (the original uses 30 %), and the sun's glint is added on its own instead
    // of being multiplied by the mirror image, so the sea keeps its colour and the low sun lays a bright path.
    float fresnel = 0.02 + 0.98 * pow( 1.0 - theta, 5.0 );
    vec3 waterTerm = ( sunColor * diffuseLight * 0.3 + scatter ) * getShadowMask();
    vec3 albedo = mix( waterTerm, reflectionSample * 0.92, fresnel * mix( 1.0, 0.55, shallow ) ) + specularLight * getShadowMask() * 0.7;
    float swirl = 0.5 + 0.5 * sin( worldPosition.x * 0.23 + time * 1.1 + noise.x * 4.0 ) * sin( worldPosition.z * 0.19 - time * 0.8 + noise.z * 4.0 );
    float band = 1.0 - smoothstep( 0.0, 1.4, depth - 0.35 * noise.x );
    float foam = clamp( band * smoothstep( 0.3, 0.8, swirl + 0.3 * band ), 0.0, 0.75 );
    albedo = mix( albedo, foamColor * ( 0.45 + diffuseLight * 0.6 ), foam );`;
  const scatterLine = 'vec3 scatter = max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor;';
  const albedoLine = 'vec3 albedo = mix( ( sunColor * diffuseLight * 0.3 + scatter ) * getShadowMask(), ( vec3( 0.1 ) + reflectionSample * 0.9 + reflectionSample * specularLight ), reflectance);';
  let fragment = material.fragmentShader;
  for (const needle of ['uniform vec3 waterColor;', scatterLine, albedoLine]) {
    if (!fragment.includes(needle)) throw new Error(`Water shader changed: "${needle.slice(0, 40)}" not found`);
  }
  fragment = fragment.replace('uniform vec3 waterColor;', declarations).replace(scatterLine, '').replace(albedoLine, shading);
  material.fragmentShader = fragment;
  material.needsUpdate = true;
}

/**
 * Creates the sea. `hideInReflection` lists objects left out of the mirror pass (the woods: thousands of
 * instances for a reflection the ripples blur anyway). Returns { group, setQuality(name), update(dt) }.
 */
export function createOceanSurface({ field, sunDir, sunColour, normals, hideInReflection = () => [] }) {
  normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
  const geometry = new THREE.PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE, 1, 1);
  const seabed = seabedTexture(field);
  const skyStandIn = new THREE.DataTexture(new Uint8Array([...LOOK.reflectSky.map((c) => Math.round(c * 255)), 255]), 1, 1, THREE.RGBAFormat);
  skyStandIn.needsUpdate = true;
  const group = new THREE.Group();
  group.name = 'ocean';
  const instances = new Map();
  let time = 0;

  function instance(mirrorSize) {
    if (instances.has(mirrorSize)) return instances.get(mirrorSize);
    const water = new Water(geometry, {
      textureWidth: Math.max(mirrorSize, 1),
      textureHeight: Math.max(mirrorSize, 1),
      waterNormals: normals,
      sunDirection: sunDir.clone().normalize(),
      sunColor: sunColour.clone(),
      waterColor: new THREE.Color(LOOK.deep),
      distortionScale: 3.6,
      fog: true,
    });
    water.material.uniforms.size.value = 0.55;
    patchShader(water.material, seabed, field);
    water.rotation.x = -Math.PI / 2;
    water.receiveShadow = true;
    water.renderOrder = 1;
    water.name = mirrorSize ? `ocean (mirror ${mirrorSize})` : 'ocean (no mirror)';
    if (mirrorSize === 0) {
      water.material.uniforms.mirrorSampler.value = skyStandIn;
      water.onBeforeRender = (renderer, scene, camera) => water.material.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld);
    } else {
      const mirror = water.onBeforeRender;
      water.onBeforeRender = function onBeforeRender(...args) {
        const hidden = hideInReflection().filter((o) => o && o.visible);
        for (const o of hidden) o.visible = false;
        try {
          mirror.apply(this, args);
        } finally {
          for (const o of hidden) o.visible = true;
        }
      };
    }
    instances.set(mirrorSize, water);
    group.add(water);
    return water;
  }

  return {
    group,
    /** Shows the sea for a graphics preset name. */
    setQuality(name) {
      const active = instance(OCEAN_MIRROR[name] ?? OCEAN_MIRROR.high);
      for (const water of instances.values()) water.visible = water === active;
    },
    update(dt) {
      time += dt;
      for (const water of instances.values()) water.material.uniforms.time.value = time * 0.6;
    },
  };
}
