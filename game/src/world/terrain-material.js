// The island's ground material: three.js's standard (physically based) material with a splat added to its
// shader. Three layers from two 1K Poly Haven texture sets (CC0) and the island palette:
//   rock  wherever the ground is steep or high: rocky_terrain_02's brightness as grey-brown rock, projected from
//         three axes so cliffs do not stretch it, normals blended with Ben Golus's "whiteout" triplanar formula;
//   sand  (coast_sand_01) along the waterline and on the sea floor, darker and glossier where it is wet;
//   grass rocky_terrain_02 again, from above: its stones and grain under the height-and-slope palette the mesh
//         carries as vertex colours (meadow low down, moss, heath on the tops).
// Every texture is read at two scales mixed by low-frequency noise, which hides the 1K tiles' repeat. The low
// preset skips the triplanar rock and the second scale.

import * as THREE from 'three';

const SETS = Object.freeze({
  sand: 'coast_sand_01',
  rock: 'rocky_terrain_02',
});

/** Loads the six terrain textures. Resolves to { sand: {map, normal, rough}, rock: {...} } or null on failure. */
export async function loadTerrainTextures(manager, maxAnisotropy) {
  const loader = new THREE.TextureLoader(manager);
  const load = async (name, srgb) => {
    const texture = await loader.loadAsync(`./assets/terrain/${name}_1k.jpg`);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, maxAnisotropy);
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return texture;
  };
  try {
    const out = {};
    for (const [layer, set] of Object.entries(SETS)) {
      const [map, normal, rough] = await Promise.all([load(`${set}_diff`, true), load(`${set}_nor_gl`, false), load(`${set}_rough`, false)]);
      out[layer] = { map, normal, rough };
    }
    return out;
  } catch (error) {
    console.warn('Tidewind: terrain textures did not load, using the plain palette.', error);
    return null;
  }
}

const VERTEX_PARS = /* glsl */ `
varying vec3 vGroundPos;
varying vec3 vGroundNormal;`;

const VERTEX_MAIN = /* glsl */ `
vGroundPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vGroundNormal = normalize( mat3( modelMatrix ) * objectNormal );`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vGroundPos;
varying vec3 vGroundNormal;
uniform sampler2D sandMap;
uniform sampler2D sandNormalMap;
uniform sampler2D sandRoughMap;
uniform sampler2D rockMap;
uniform sampler2D rockNormalMap;
uniform sampler2D rockRoughMap;

float groundHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float groundNoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( groundHash( i ), groundHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( groundHash( i + vec2( 0.0, 1.0 ) ), groundHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

// One texture read at two scales, the second turned 37 degrees, mixed by noise so neither tile repeats visibly.
vec4 twoScale( sampler2D t, vec2 p, float scale, float mixer ) {
  vec4 a = texture2D( t, p / scale );
  #if GROUND_DETAIL > 0
    vec2 q = mat2( 0.7986, -0.6018, 0.6018, 0.7986 ) * p;
    vec4 b = texture2D( t, q / ( scale * 3.7 ) + 0.37 );
    return mix( a, b, mixer );
  #else
    return a;
  #endif
}

vec3 unpackNormal( vec4 c ) { return c.xyz * 2.0 - 1.0; }

struct GroundSample { vec3 albedo; float rough; vec3 normal; };

GroundSample sampleGroundLayers( vec3 pos, vec3 n, vec3 palette ) {
  GroundSample g;
  float mixer = 0.25 + 0.5 * groundNoise( pos.xz * 0.011 );
  float macro = groundNoise( pos.xz * 0.0045 + 7.3 );

  // Weights: rock by slope and altitude, sand by height above the sea, grass the rest.
  float steep = 1.0 - n.y;
  float rockW = smoothstep( 0.1, 0.22, steep + 0.06 * ( macro - 0.5 ) );
  rockW = max( rockW, smoothstep( 260.0, 380.0, pos.y + 40.0 * macro ) * smoothstep( 0.02, 0.08, steep ) );
  float sandW = ( 1.0 - smoothstep( 1.6, 4.2, pos.y + 1.6 * ( macro - 0.5 ) ) ) * ( 1.0 - rockW );
  float grassW = max( 1.0 - rockW - sandW, 0.0 );

  // Sand: planar from above.
  vec3 sandAlbedo = twoScale( sandMap, pos.xz, 6.0, mixer ).rgb;
  float sandRough = twoScale( sandRoughMap, pos.xz, 6.0, mixer ).g;
  vec3 tnSand = unpackNormal( twoScale( sandNormalMap, pos.xz, 6.0, mixer ) );
  vec3 sandNormal = normalize( vec3( tnSand.x + n.x, abs( tnSand.z ) * n.y, tnSand.y + n.z ) );
  float wet = 1.0 - smoothstep( 0.15, 1.4, pos.y );
  sandAlbedo *= mix( 1.0, 0.6, wet );
  sandRough = mix( sandRough, 0.32, wet );

  // Rock: triplanar.
  vec3 rockAlbedo;
  float rockRough;
  vec3 rockNormal;
  #if GROUND_DETAIL > 0
    vec3 w = pow( abs( n ), vec3( 4.0 ) );
    w /= ( w.x + w.y + w.z );
    vec2 px = pos.zy, py = pos.xz, pz = pos.xy;
    rockAlbedo = twoScale( rockMap, px, 9.0, mixer ).rgb * w.x + twoScale( rockMap, py, 9.0, mixer ).rgb * w.y + twoScale( rockMap, pz, 9.0, mixer ).rgb * w.z;
    rockRough = twoScale( rockRoughMap, px, 9.0, mixer ).g * w.x + twoScale( rockRoughMap, py, 9.0, mixer ).g * w.y + twoScale( rockRoughMap, pz, 9.0, mixer ).g * w.z;
    vec3 tx = unpackNormal( twoScale( rockNormalMap, px, 9.0, mixer ) );
    vec3 ty = unpackNormal( twoScale( rockNormalMap, py, 9.0, mixer ) );
    vec3 tz = unpackNormal( twoScale( rockNormalMap, pz, 9.0, mixer ) );
    tx = vec3( tx.xy + n.zy, abs( tx.z ) * n.x );
    ty = vec3( ty.xy + n.xz, abs( ty.z ) * n.y );
    tz = vec3( tz.xy + n.xy, abs( tz.z ) * n.z );
    rockNormal = normalize( tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z );
  #else
    rockAlbedo = twoScale( rockMap, pos.xz, 9.0, mixer ).rgb;
    rockRough = twoScale( rockRoughMap, pos.xz, 9.0, mixer ).g;
    rockNormal = n;
  #endif
  // rocky_terrain_02 is grassland strewn with stones (mean linear colour 0.083, 0.078, 0.013; luminance 0.074).
  // On steep ground its brightness becomes grey-brown rock; on gentle ground it gives the grass its grain and
  // stones while the island palette (meadow, moss, heath by height) sets the hue.
  float rockLum = dot( rockAlbedo, vec3( 0.2126, 0.7152, 0.0722 ) ) / 0.074;
  // Bands and blotches at 50 m and 250 m, so a cliff seen from a few hundred metres is not one flat grey.
  float strata = groundNoise( vec2( pos.x + pos.z, pos.y * 3.0 ) * 0.02 ) * 0.6 + groundNoise( pos.xz * 0.004 + pos.y * 0.01 ) * 0.4;
  rockAlbedo = vec3( 0.19, 0.178, 0.16 ) * mix( 1.0, rockLum, 0.8 ) * mix( 0.68, 1.22, strata ) * mix( vec3( 1.0 ), vec3( 1.08, 1.0, 0.9 ), groundNoise( pos.xz * 0.009 + 3.1 ) );

  vec4 meadow = twoScale( rockMap, pos.xz * 1.6, 9.0, mixer );
  float meadowLum = dot( meadow.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / 0.074;
  vec3 grassAlbedo = palette * mix( 1.0, meadowLum, 0.7 ) * mix( 0.92, 1.08, macro );
  grassAlbedo = mix( grassAlbedo, meadow.rgb * 2.6, 0.15 );
  vec3 tnGrass = unpackNormal( twoScale( rockNormalMap, pos.xz * 1.6, 9.0, mixer ) ) * vec3( 0.6, 0.6, 1.0 );
  vec3 grassNormal = normalize( vec3( tnGrass.x + n.x, abs( tnGrass.z ) * n.y, tnGrass.y + n.z ) );

  g.albedo = grassAlbedo * grassW + sandAlbedo * sandW + rockAlbedo * rockW;
  g.rough = 0.93 * grassW + sandRough * sandW + clamp( rockRough, 0.55, 1.0 ) * rockW;
  g.normal = normalize( grassNormal * grassW + sandNormal * sandW + rockNormal * rockW );
  return g;
}`;

const FRAGMENT_SPLAT = /* glsl */ `
GroundSample groundSample = sampleGroundLayers( vGroundPos, normalize( vGroundNormal ), vColor.rgb );
diffuseColor.rgb = groundSample.albedo;`;

/**
 * The ground material. `textures` comes from loadTerrainTextures (null: palette only, no splat). `detail` is 0
 * for the low preset (single scale, no triplanar) and 1 otherwise; changing it recompiles the shader.
 */
export function createTerrainMaterial(textures) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  material.name = 'ground';
  if (!textures) return { material, setDetail() {} };
  let detail = 1;
  material.onBeforeCompile = (shader) => {
    shader.defines = { ...shader.defines, GROUND_DETAIL: detail };
    Object.assign(shader.uniforms, {
      sandMap: { value: textures.sand.map },
      sandNormalMap: { value: textures.sand.normal },
      sandRoughMap: { value: textures.sand.rough },
      rockMap: { value: textures.rock.map },
      rockNormalMap: { value: textures.rock.normal },
      rockRoughMap: { value: textures.rock.rough },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${VERTEX_PARS}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>${VERTEX_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', FRAGMENT_SPLAT)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = groundSample.rough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( groundSample.normal, 0.0 ) ).xyz );');
  };
  material.customProgramCacheKey = () => `ground-${detail}`;
  return {
    material,
    /** 0: low preset, 1: full detail. */
    setDetail(value) {
      if (value === detail) return;
      detail = value;
      material.needsUpdate = true;
    },
  };
}
