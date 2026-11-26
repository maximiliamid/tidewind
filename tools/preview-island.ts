// Top-down preview of the island height field (Node 22+, standard library only), for checking the layout
// before flying it:  node tools/preview-island.ts [out/island-preview.png]
// Shaded relief with 50 m contours; landmarks and the course gates (when a course module is given) as dots.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { buildHeightField, sampleGround, TERRAIN_SIZE } from '../game/src/world/island-terrain.js';
import { CALDER_FIELD, HERON_ARCH, LIGHTHOUSE, SEA_STACKS, TURBINES } from '../game/src/world/island-layout.js';
import { MISSIONS } from '../game/src/mission/mission-catalog.js';

const target = process.argv[2] ?? 'out/island-preview.png';
const SIZE = 640;
const field = buildHeightField();
const pixels = Buffer.alloc(SIZE * SIZE * 3);
const ground: Record<string, number> = {};
const metresPerPixel = TERRAIN_SIZE / SIZE;

/** Paints one pixel. */
function put(px: number, py: number, rgb: [number, number, number]): void {
  if (px < 0 || py < 0 || px >= SIZE || py >= SIZE) return;
  pixels.set(rgb, (py * SIZE + px) * 3);
}

/** World (x, z) to pixel. */
const toPixel = (x: number, z: number): [number, number] => [Math.round((x + TERRAIN_SIZE / 2) / metresPerPixel), Math.round((z + TERRAIN_SIZE / 2) / metresPerPixel)];

/** A filled dot of radius r pixels. */
function dot(x: number, z: number, r: number, rgb: [number, number, number]): void {
  const [cx, cy] = toPixel(x, z);
  for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) if (dx * dx + dy * dy <= r * r) put(cx + dx, cy + dy, rgb);
}

for (let py = 0; py < SIZE; py += 1) {
  for (let px = 0; px < SIZE; px += 1) {
    const x = -TERRAIN_SIZE / 2 + (px + 0.5) * metresPerPixel;
    const z = -TERRAIN_SIZE / 2 + (py + 0.5) * metresPerPixel;
    const g = sampleGround(field, x, z, ground);
    const h = g.height;
    let rgb: [number, number, number];
    if (h < 0) {
      const d = Math.min(1, -h / 45);
      rgb = [40 + 40 * (1 - d), 120 + 80 * (1 - d), 160 + 60 * (1 - d)];
    } else if (h < 2.6) rgb = [232, 214, 160];
    else if (h < 150) rgb = [110 - h * 0.2, 160 - h * 0.25, 80];
    else if (h < 330) rgb = [125, 120, 80];
    else rgb = [150, 140, 130];
    const shade = Math.max(0.35, Math.min(1.25, 0.55 + 0.9 * (-g.nx * 0.6 + g.ny * 0.5 - g.nz * 0.6)));
    const contour = h > 0 && Math.abs(((h + 25) % 50) - 25) < 1.4 ? 0.7 : 1;
    put(px, py, rgb.map((c) => Math.max(0, Math.min(255, Math.round(c * shade * contour)))) as [number, number, number]);
  }
}

for (let x = CALDER_FIELD.centerX - CALDER_FIELD.length / 2; x <= CALDER_FIELD.centerX + CALDER_FIELD.length / 2; x += metresPerPixel / 2) {
  dot(x, CALDER_FIELD.centerZ, 1, [50, 50, 55]);
}
for (const s of SEA_STACKS) dot(s.x, s.z, 2, [120, 90, 70]);
dot(HERON_ARCH.x, HERON_ARCH.z, 3, [160, 100, 60]);
dot(LIGHTHOUSE.x, LIGHTHOUSE.z, 3, [255, 255, 255]);
for (const t of TURBINES) dot(t.x, t.z, 2, [240, 240, 250]);
const colours: [number, number, number][] = [[230, 60, 40], [250, 190, 40], [200, 80, 220]];
MISSIONS.forEach((mission: { gates?: { x: number; z: number }[] }, i: number) => {
  for (const gate of mission.gates ?? []) dot(gate.x, gate.z, 3, colours[i % colours.length]!);
});

/** Wraps a PNG chunk. */
function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE);
for (let y = 0; y < SIZE; y += 1) pixels.copy(raw, y * (SIZE * 3 + 1) + 1, y * SIZE * 3, (y + 1) * SIZE * 3);
const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8;
header[9] = 2;
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`wrote ${target}`);
