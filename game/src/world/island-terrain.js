// Calder Isle's height field: built once from the layout and seeded noise, then sampled by physics and the
// renderer alike. Samples use the same two triangles per cell the mesh draws, so wheels and wingtips meet the
// ground exactly where the player sees it. Pure data: no Three.js here.

import { clamp, lerp, smoothstep } from '../core/math-utils.js';
import { fractalNoise, ridgedNoise } from '../core/seeded-noise.js';
import { BAYS, CALDER_FIELD, HERON_ARCH, LANDMASSES, RIDGES, SEA_LEVEL, VALLEYS, WORLD_SEED } from './island-layout.js';

export const TERRAIN_SIZE = 6400;
/** 12.5 m cells: fine enough for crisp ridgelines and coves; the grid builds in about a fifth of a second. */
export const TERRAIN_CELLS = 512;
export const TERRAIN_CELL = TERRAIN_SIZE / TERRAIN_CELLS;
const HALF = TERRAIN_SIZE / 2;
const ROW = TERRAIN_CELLS + 1;

/** Surface kinds and how a wheel rolls on each. */
export const SURFACES = Object.freeze({
  runway: { kind: 'runway', label: 'the runway', rolling: 0.018, brake: 0.62, side: 0.95 },
  grass: { kind: 'grass', label: 'the grass', rolling: 0.07, brake: 0.42, side: 0.75 },
  sand: { kind: 'sand', label: 'the beach', rolling: 0.14, brake: 0.3, side: 0.55 },
  rock: { kind: 'rock', label: 'the rocks', rolling: 0.11, brake: 0.45, side: 0.8 },
  water: { kind: 'water', label: 'the sea', rolling: 0, brake: 0, side: 0 },
});

/** Distance from (px, pz) to the segment a-b, and where along it (0..1) the nearest point lies. */
function segmentDistance(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return { distance: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), t };
}

/** A ridge cross-section: a sharp crest at t = 0 falling to 0 at t = 1, with a soft foot. */
const ridgeProfile = (t) => (t >= 1 ? 0 : Math.pow(1 - t, 1.7) * (1 - 0.25 * t * t));

/** How far inside land a point is (> 0) or out to sea (< 0), and how high that land's plains rise. */
function landPotential(x, z) {
  // Two warps: the broad one shapes the island, the finer one cuts coves and pushes out headlands. The finer one
  // fades out around Calder Field, so the runway, its approaches and the southern plain keep their shape, and
  // around Heron Arch, so Heron Rock stays clear of the arch and its gate stays over open water.
  const nearField = smoothstep(900, 1600, Math.hypot((x - CALDER_FIELD.centerX) * 0.55, z - CALDER_FIELD.centerZ));
  const nearArch = smoothstep(380, 900, Math.hypot(x - HERON_ARCH.x, z - HERON_ARCH.z));
  const cove = 150 * nearField * nearArch;
  const wx = x + 330 * fractalNoise(x * 0.0007, z * 0.0007, WORLD_SEED, 4) + cove * fractalNoise(x * 0.0026, z * 0.0026, WORLD_SEED + 3, 3);
  const wz = z + 330 * fractalNoise(x * 0.0007 + 9.1, z * 0.0007 - 4.7, WORLD_SEED + 5, 4) + cove * fractalNoise(x * 0.0026 - 3.3, z * 0.0026 + 6.1, WORLD_SEED + 8, 3);
  let potential = -1;
  let lift = 0;
  for (const mass of LANDMASSES) {
    const p = 1 - Math.hypot((wx - mass.x) / mass.rx, (wz - mass.z) / mass.rz);
    if (p > potential) {
      potential = p;
      lift = mass.lift;
    }
  }
  for (const bay of BAYS) potential = Math.min(potential, Math.hypot(wx - bay.x, wz - bay.z) / bay.radius - 1);
  return { potential, lift };
}

/** The height of the ground (or sea floor) at a point, before the runway is levelled. */
function naturalHeight(x, z) {
  const { potential, lift } = landPotential(x, z);
  let h;
  if (potential < 0) {
    // A shallow sandy shelf, then the sea floor falls away.
    h = potential > -0.05 ? (potential / 0.05) * 3.5 : -3.5 + (potential + 0.05) * 160;
    h = Math.max(h, -48);
  } else {
    h = 0.6 + 2.4 * smoothstep(0, 0.035, potential) + 24 * lift * smoothstep(0.05, 0.75, potential);
    // The north shore faces the open ocean: it rises in cliffs instead of beaches.
    const northShore = smoothstep(-700, -1250, z);
    h += northShore * 34 * smoothstep(0.004, 0.03, potential);
  }
  const inland = smoothstep(0.0, 0.14, potential);
  let relief = 0;
  const wobble = fractalNoise(x * 0.003, z * 0.003, WORLD_SEED + 13, 3);
  for (const ridge of RIDGES) {
    const { distance, t } = segmentDistance(x, z, ridge.ax, ridge.az, ridge.bx, ridge.bz);
    const crest = 0.82 + 0.3 * fractalNoise(t * 3.1, ridge.ax * 0.001, WORLD_SEED + 11, 2);
    const spread = distance + wobble * ridge.halfWidth * 0.28;
    relief = Math.max(relief, ridge.height * crest * ridgeProfile(Math.max(0, spread) / ridge.halfWidth));
  }
  const sculpt = 0.7 + 0.55 * ridgedNoise(x * 0.0038, z * 0.0038, WORLD_SEED + 40, 4);
  h += relief * sculpt * inland;
  const hills = Math.pow(0.5 + 0.5 * fractalNoise(x * 0.0014, z * 0.0014, WORLD_SEED + 20, 4), 1.6);
  h += hills * 62 * smoothstep(0.07, 0.4, potential);
  h += fractalNoise(x * 0.0045, z * 0.0045, WORLD_SEED + 70, 4) * 8 * smoothstep(0.02, 0.2, potential);
  for (const valley of VALLEYS) h = carveValley(h, x, z, valley);
  return h;
}

/** Lowers the ground toward a valley's floor near its polyline, with parabolic walls. */
function carveValley(h, x, z, valley) {
  let best = { distance: Infinity, floor: 0 };
  for (let i = 0; i < valley.points.length - 1; i += 1) {
    const [ax, az] = valley.points[i];
    const [bx, bz] = valley.points[i + 1];
    const hit = segmentDistance(x, z, ax, az, bx, bz);
    if (hit.distance < best.distance) best = { distance: hit.distance, floor: lerp(valley.floors[i], valley.floors[i + 1], hit.t) };
  }
  const meander = best.distance + 45 * fractalNoise(x * 0.0035, z * 0.0035, WORLD_SEED + 17, 3);
  const distance = Math.max(0, meander);
  const weight = 1 - smoothstep(valley.halfWidth * 0.5, valley.halfWidth * 1.9, distance);
  const wall = best.floor + 0.0024 * distance * distance;
  return lerp(h, Math.min(h, wall), weight);
}

/** Levels Calder Field and keeps its approach paths clear. */
function levelAirfield(h, x, z) {
  const f = CALDER_FIELD;
  const u = Math.abs(x - f.centerX);
  const v = Math.abs(z - f.centerZ);
  const outside = Math.hypot(Math.max(0, u - (f.length / 2 + 60)), Math.max(0, v - (f.width / 2 + 55)));
  let level = lerp(h, f.elevation, 1 - smoothstep(0, 150, outside));
  if (v < 260 && u > f.length / 2) {
    // Approach and departure paths: a 150 m overrun, then ground kept under a 1.5 % slope (about 0.9 degrees).
    const clearance = f.elevation + Math.max(0, u - f.length / 2 - 150) * 0.015 + (v / 260) * 22;
    level = Math.min(level, clearance);
  }
  return level;
}

/** Builds the height grid: (TERRAIN_CELLS + 1)^2 samples, row by row from the north-west corner. */
export function buildHeightField() {
  const heights = new Float32Array(ROW * ROW);
  for (let iz = 0; iz < ROW; iz += 1) {
    const z = -HALF + iz * TERRAIN_CELL;
    for (let ix = 0; ix < ROW; ix += 1) {
      const x = -HALF + ix * TERRAIN_CELL;
      heights[iz * ROW + ix] = levelAirfield(naturalHeight(x, z), x, z);
    }
  }
  return { heights, size: TERRAIN_SIZE, cells: TERRAIN_CELLS, cell: TERRAIN_CELL, half: HALF, row: ROW };
}

/** Whether a point lies on Calder Field's paved runway. */
export function isOnRunway(x, z) {
  const f = CALDER_FIELD;
  return Math.abs(x - f.centerX) <= f.length / 2 && Math.abs(z - f.centerZ) <= f.width / 2;
}

/**
 * Samples the field at (x, z): the height of the same triangle the mesh draws there, its upward normal and
 * the surface kind. `out` is reused to avoid allocation in the physics loop.
 */
export function sampleGround(field, x, z, out = {}) {
  const gx = clamp((x + HALF) / TERRAIN_CELL, 0, TERRAIN_CELLS - 1e-6);
  const gz = clamp((z + HALF) / TERRAIN_CELL, 0, TERRAIN_CELLS - 1e-6);
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const h = field.heights;
  const h00 = h[iz * ROW + ix];
  const h10 = h[iz * ROW + ix + 1];
  const h01 = h[(iz + 1) * ROW + ix];
  const h11 = h[(iz + 1) * ROW + ix + 1];
  let dhdx;
  let dhdz;
  if (fx >= fz) {
    out.height = h00 + (h10 - h00) * fx + (h11 - h10) * fz;
    dhdx = (h10 - h00) / TERRAIN_CELL;
    dhdz = (h11 - h10) / TERRAIN_CELL;
  } else {
    out.height = h00 + (h11 - h01) * fx + (h01 - h00) * fz;
    dhdx = (h11 - h01) / TERRAIN_CELL;
    dhdz = (h01 - h00) / TERRAIN_CELL;
  }
  const inv = 1 / Math.hypot(dhdx, 1, dhdz);
  out.nx = -dhdx * inv;
  out.ny = inv;
  out.nz = -dhdz * inv;
  out.slope = Math.hypot(dhdx, dhdz);
  if (out.height < SEA_LEVEL - 0.3) out.surface = SURFACES.water;
  else if (isOnRunway(x, z)) out.surface = SURFACES.runway;
  else if (out.slope > 0.65) out.surface = SURFACES.rock;
  else if (out.height < 2.6) out.surface = SURFACES.sand;
  else out.surface = SURFACES.grass;
  return out;
}

/** The terrain palette entry for a mesh vertex: a name the mesh maps to colours, and a 0..1 variation. */
export function paletteAt(x, z, height, slope) {
  const fields = fractalNoise(x * 0.0055, z * 0.0055, WORLD_SEED + 91, 2);
  const variation = Math.min(1, Math.max(0, 0.5 + 0.35 * fractalNoise(x * 0.011, z * 0.011, WORLD_SEED + 90, 2) + 0.45 * Math.sign(fields) * Math.pow(Math.abs(fields), 0.6)));
  if (height < -6) return { name: 'deepSand', variation, depth: clamp(-height / 48, 0, 1) };
  if (height < 0.4) return { name: 'shallowSand', variation, depth: clamp(-height / 6, 0, 1) };
  if (height < 2.6 && slope < 0.5) return { name: 'beach', variation, depth: 0 };
  if (slope > 0.75) return { name: height > 260 ? 'highRock' : 'cliff', variation, depth: 0 };
  if (height > 330) return { name: 'heath', variation, depth: 0 };
  if (height > 150 || slope > 0.45) return { name: 'moss', variation, depth: 0 };
  return { name: 'meadow', variation, depth: 0 };
}
