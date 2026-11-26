// Aerial perspective that matches the sky behind it. Three.js fog has one colour; at golden hour the horizon is
// orange toward the sun and blue-grey away from it, so a single colour leaves distant hills in the wrong tint.
// This replaces the fog shader chunks once, before any material compiles: every lit, basic and shader material
// that uses fog (the ocean's included) mixes toward the sky colour in its own view direction.
//
// The colours are the horizon of the kloppenheim_06_puresky HDR measured in 15 degree steps of azimuth away from
// its sun (0.5 to 2.5 degrees up, and 6 to 10 degrees up), averaged left and right, in linear light.

import * as THREE from 'three';

const HORIZON = [
  [4.03, 1.76, 0.67], [2.78, 1.55, 0.79], [1.61, 1.09, 0.73], [1.31, 1.0, 0.74], [0.97, 0.8, 0.66], [0.63, 0.58, 0.56], [0.5, 0.5, 0.55],
  [0.51, 0.53, 0.58], [0.43, 0.48, 0.59], [0.52, 0.57, 0.67], [0.59, 0.64, 0.73], [0.77, 0.78, 0.82], [0.83, 0.82, 0.84],
];
const LOW_SKY = [
  [4.13, 2.84, 1.66], [1.5, 1.37, 1.22], [1.57, 1.42, 1.25], [0.95, 0.94, 0.91], [0.75, 0.81, 0.9], [0.67, 0.73, 0.81], [0.75, 0.8, 0.86],
  [0.64, 0.75, 0.87], [0.62, 0.72, 0.87], [0.86, 1.0, 1.15], [0.95, 1.17, 1.33], [1.05, 1.32, 1.49], [1.09, 1.39, 1.61],
];

const glslTable = (name, rows) => `const vec3 ${name}[13] = vec3[13](${rows.map((c) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`).join(', ')});`;

let installed = false;
/** three.js's own fog chunks, kept so the fallback sky can go back to plain one-colour fog. */
const ORIGINAL = Object.freeze({
  fog_pars_vertex: THREE.ShaderChunk.fog_pars_vertex,
  fog_vertex: THREE.ShaderChunk.fog_vertex,
  fog_pars_fragment: THREE.ShaderChunk.fog_pars_fragment,
  fog_fragment: THREE.ShaderChunk.fog_fragment,
});

/**
 * Installs the direction-aware fog. `sunDirection` is the unit vector toward the sun; `skyIntensity` scales the
 * table the way the renderer scales the HDR background, so fogged land meets the sky at the same brightness.
 * Call once at boot, before the first frame.
 */
export function installHorizonFog(sunDirection, skyIntensity = 1) {
  if (installed) return;
  installed = true;
  const sun = new THREE.Vector2(sunDirection.x, sunDirection.z).normalize();
  const k = skyIntensity.toFixed(4);
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorldDir;
#endif`;
  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorldDir = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorldDir;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${glslTable('tidewindHorizon', HORIZON)}
  ${glslTable('tidewindLowSky', LOW_SKY)}
  vec3 tidewindSkyAt( vec3 dir ) {
    vec2 flat2 = dir.xz;
    float len = length( flat2 );
    float cosAway = len > 1e-4 ? dot( flat2 / len, vec2( ${sun.x.toFixed(5)}, ${sun.y.toFixed(5)} ) ) : 0.0;
    float steps = acos( clamp( cosAway, -1.0, 1.0 ) ) * ( 12.0 / 3.14159265 );
    int i = int( min( floor( steps ), 11.0 ) );
    float f = clamp( steps - float( i ), 0.0, 1.0 );
    vec3 horizon = mix( tidewindHorizon[ i ], tidewindHorizon[ i + 1 ], f );
    vec3 lowSky = mix( tidewindLowSky[ i ], tidewindLowSky[ i + 1 ], f );
    float up = smoothstep( 0.0, 0.14, dir.y );
    return mix( horizon, lowSky, up ) * ${k};
  }
#endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  vec3 fogSky = tidewindSkyAt( normalize( vFogWorldDir ) );
  #ifdef TONE_MAPPING
    fogSky = toneMapping( fogSky );
  #endif
  fogSky = linearToOutputTexel( vec4( fogSky, 1.0 ) ).rgb;
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogSky, fogFactor );
#endif`;
}

/**
 * Goes back to three.js's one-colour fog, for the fallback sky (the HDR did not load). Call before the first
 * frame, while no material has compiled yet.
 */
export function restorePlainFog(fog, colour) {
  Object.assign(THREE.ShaderChunk, ORIGINAL);
  installed = false;
  fog.color.copy(colour);
}
