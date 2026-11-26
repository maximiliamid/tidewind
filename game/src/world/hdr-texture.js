// A Radiance .hdr (RGBE) reader for the sky: the header, the resolution line, run-length scanlines, then the
// shared-exponent pixels as half floats in a DataTexture ready for an equirectangular background and PMREM.
// The scale matches three.js's own RGBE conversion (2^(e - 128) / 255), so the sky is lit as it was tuned.

import * as THREE from 'three';

const HALF_MAX = 65504;

function readLine(bytes, at) {
  let end = at;
  while (end < bytes.length && bytes[end] !== 0x0a) {
    end += 1;
    if (end - at > 512) throw new Error('HDR header line is too long');
  }
  let text = '';
  for (let i = at; i < end; i += 1) text += String.fromCharCode(bytes[i]);
  return { text, next: end + 1 };
}

/** Decodes the bytes of an .hdr file into { width, height, data: Uint16Array of RGBA half floats, bottom row first }. */
export function decodeHdr(buffer) {
  const bytes = new Uint8Array(buffer);
  let line = readLine(bytes, 0);
  if (!line.text.startsWith('#?')) throw new Error('not a Radiance HDR file');
  let at = line.next;
  let format = '';
  for (;;) {
    if (at >= bytes.length) throw new Error('HDR header has no end');
    line = readLine(bytes, at);
    at = line.next;
    if (line.text === '') break;
    if (line.text.startsWith('FORMAT=')) format = line.text.slice(7);
  }
  if (format && format !== '32-bit_rle_rgbe') throw new Error(`unsupported HDR format ${format}`);
  line = readLine(bytes, at);
  at = line.next;
  const size = /^-Y (\d+) \+X (\d+)$/.exec(line.text.trim());
  if (!size) throw new Error(`unsupported HDR orientation "${line.text}"`);
  const height = Number(size[1]);
  const width = Number(size[2]);
  if (width < 8 || width > 0x7fff) throw new Error('HDR width outside the run-length range');
  const scaleOf = new Float64Array(256);
  for (let e = 1; e < 256; e += 1) scaleOf[e] = Math.pow(2, e - 128) / 255;
  const one = THREE.DataUtils.toHalfFloat(1);
  const half = (value) => THREE.DataUtils.toHalfFloat(Math.min(value, HALF_MAX));
  const rgbe = new Uint8Array(width * 4);
  const data = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    if (bytes[at] !== 2 || bytes[at + 1] !== 2 || ((bytes[at + 2] << 8) | bytes[at + 3]) !== width) throw new Error('HDR scanline is not run-length encoded');
    at += 4;
    for (let channel = 0; channel < 4; channel += 1) {
      for (let x = 0; x < width; ) {
        let count = bytes[at++];
        const run = count > 128;
        if (run) count -= 128;
        if (count === 0 || x + count > width || at + (run ? 1 : count) > bytes.length) throw new Error('bad HDR scanline');
        if (run) {
          const value = bytes[at++];
          for (let i = 0; i < count; i += 1) rgbe[(x++) * 4 + channel] = value;
        } else {
          for (let i = 0; i < count; i += 1) rgbe[(x++) * 4 + channel] = bytes[at++];
        }
      }
    }
    // The file's first scanline is the top of the image; the texture keeps rows bottom first (flipY stays false).
    const row = (height - 1 - y) * width * 4;
    for (let x = 0; x < width; x += 1) {
      const scale = scaleOf[rgbe[x * 4 + 3]];
      const o = row + x * 4;
      data[o] = half(rgbe[x * 4] * scale);
      data[o + 1] = half(rgbe[x * 4 + 1] * scale);
      data[o + 2] = half(rgbe[x * 4 + 2] * scale);
      data[o + 3] = one;
    }
  }
  return { width, height, data };
}

/** Fetches and decodes an .hdr into an equirectangular DataTexture, reporting to `manager` like a loader. */
export async function loadHdrTexture(url, manager) {
  manager?.itemStart(url);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const { width, height, data } = decodeHdr(await response.arrayBuffer());
    const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.colorSpace = THREE.LinearSRGBColorSpace;
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  } catch (error) {
    manager?.itemError(url);
    throw error;
  } finally {
    manager?.itemEnd(url);
  }
}
