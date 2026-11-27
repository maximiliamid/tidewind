// Pre-submission check for the Tidewind entry (Node 22+, standard library plus the kit's vendored library).
//
//   node tools/check-entry.ts
//
// It runs main.ts twice, each into a fresh temporary directory, and checks that both runs wrote the same bytes
// within the time budget. Then it checks the first run's output the way make.fun's gate reads it (kit RULES.txt,
// "The gate"): game/ plain files within its caps, every reference resolving inside game/, 3 or 4 screenshots of
// the right size and dimensions, dossier.json under its cap, every source module parsing. It also checks that
// vendor/makefun-game.ts is still the kit's copy and that LICENSE names an OSI licence. Exit code 1 on any FAIL.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  htmlFacts,
  importMapOf,
  isRelativeSpecifier,
  isSourcePath,
  mappedSpecifier,
  resolveGamePath,
  sourceImports,
} from '../vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('..', import.meta.url));
const KIT_LIBRARY_SHA256 = 'dc67187521b24025ff952f8c231485a6eb92d6d71d29edd2a08154ffb4376129';
const RUN_BUDGET_MS = 10_000;
const failures: string[] = [];

/** Prints one verdict line and remembers a failure. */
function report(ok: boolean, label: string, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures.push(label);
}

interface Entry {
  path: string;
  isDirectory: boolean;
  isSymlink: boolean;
  bytes: number;
}

/** Every entry under `root`, POSIX paths relative to it, sorted. */
function listTree(root: string, prefix = ''): Entry[] {
  const entries: Entry[] = [];
  for (const name of readdirSync(join(root, prefix)).sort()) {
    const path = prefix === '' ? name : `${prefix}/${name}`;
    const stats = lstatSync(join(root, path));
    const entry = { path, isDirectory: stats.isDirectory(), isSymlink: stats.isSymbolicLink(), bytes: stats.isFile() ? stats.size : 0 };
    entries.push(entry);
    if (entry.isDirectory) entries.push(...listTree(root, path));
  }
  return entries;
}

const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

/** A digest of every file's path and content under `root`, to compare two hand-in runs byte for byte. */
function treeDigest(root: string): string {
  const lines = listTree(root).map((e) => (e.isDirectory ? `${e.path}/` : `${e.path} ${sha256(readFileSync(join(root, e.path)))}`));
  return sha256(lines.join('\n'));
}

/** Runs main.ts once into a new temporary directory, the way the grader runs it (TZ=UTC, its own output dir). */
function runHandIn(): { dir: string; ms: number; status: number | null; stderr: string } {
  const dir = mkdtempSync(join(tmpdir(), 'tidewind-out-'));
  const started = performance.now();
  const run = spawnSync(process.execPath, ['main.ts'], {
    cwd: repoDir,
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: dir, TZ: 'UTC', LANG: 'C.UTF-8' },
    encoding: 'utf8',
    timeout: 30_000,
  });
  return { dir, ms: performance.now() - started, status: run.status, stderr: run.stderr };
}

/** Width and height of a whole PNG or JPEG file, or null when it is neither. */
function imageSize(bytes: Buffer): { kind: string; width: number; height: number } | null {
  const png = bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a;
  if (png) {
    const whole = bytes.subarray(bytes.length - 8).toString('latin1').startsWith('IEND');
    return whole ? { kind: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) } : null;
  }
  const jpeg = bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
  if (!jpeg || bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const length = bytes.readUInt16BE(at + 2);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return { kind: 'jpeg', width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    at += 2 + length;
  }
  return null;
}

/** The path under game/ a page or module reference names ('' for a data: URI), or null when it leaves game/. */
function referenceTarget(ref: string, from: string): string | null {
  if (ref.startsWith('data:')) return '';
  if (ref.startsWith('/') && !ref.startsWith('//')) return resolveGamePath(`.${ref}`, 'index.html');
  return resolveGamePath(ref, from);
}

/** Checks every reference the page and its reachable modules make; returns the reachable module paths. */
function checkReferences(gameDir: string): string[] {
  const isFile = (path: string): boolean => existsSync(join(gameDir, path)) && lstatSync(join(gameDir, path)).isFile();
  const problems: string[] = [];
  const html = readFileSync(join(gameDir, 'index.html'), 'utf8');
  const facts = htmlFacts(html);
  const mapRead = importMapOf(facts);
  report(mapRead.error === null, 'references: import map usable', mapRead.error ?? 'ok');
  const queue: string[] = [];
  const inlineModules: string[] = [];
  const pageRef = (ref: string, what: string): string | null => {
    const target = referenceTarget(ref, 'index.html');
    if (target === null || (target !== '' && !isFile(target))) problems.push(`${what} ${ref}`);
    return target;
  };
  for (const script of facts.scripts) {
    if (script.type === 'importmap') continue;
    if (script.src !== null) {
      const target = pageRef(script.src, 'script');
      if (target && script.type === 'module') queue.push(target);
    } else if (script.type === 'module') {
      inlineModules.push(script.text);
    }
  }
  for (const link of facts.links) pageRef(link.href, `link[${link.rel}]`);
  for (const resource of facts.resources) pageRef(resource.src, resource.tag);
  const seen = new Set<string>();
  const resolveImport = (specifier: string, from: string): string | null => {
    if (specifier.startsWith('data:')) return '';
    if (isRelativeSpecifier(specifier)) return resolveGamePath(specifier, from);
    const mapped = mappedSpecifier(mapRead.map, specifier, from);
    return mapped === null ? null : referenceTarget(mapped, 'index.html');
  };
  const visit = (text: string, from: string): void => {
    for (const specifier of sourceImports(text)) {
      const target = resolveImport(specifier, from);
      if (target === null || (target !== '' && !isFile(target))) problems.push(`import '${specifier}' in ${from}`);
      else if (target !== '' && !seen.has(target)) queue.push(target);
    }
  };
  for (const text of inlineModules) visit(text, 'index.html');
  while (queue.length > 0) {
    const path = queue.shift()!;
    if (seen.has(path)) continue;
    seen.add(path);
    const text = readFileSync(join(gameDir, path), 'utf8');
    if (isSourcePath(path) && /\bhttps?:\/\//.test(text)) problems.push(`network URL text in ${path}`);
    visit(text, path);
  }
  report(problems.length === 0, 'references: everything resolves inside game/', problems.slice(0, 6).join('; ') || `${seen.size} modules reached`);
  return [...seen];
}

/** Parses every own source module as an ES module with `node --check` on a temporary .mjs copy. */
function checkModulesParse(gameDir: string, files: string[]): void {
  const scratch = mkdtempSync(join(tmpdir(), 'tidewind-parse-'));
  const broken: string[] = [];
  for (const path of files.filter((p) => /\.(m?js)$/.test(p) && isSourcePath(p))) {
    const copy = join(scratch, 'module.mjs');
    copyFileSync(join(gameDir, path), copy);
    const run = spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
    if (run.status !== 0) broken.push(`${path}: ${(run.stderr.split('\n').find((l) => l.includes('Error')) ?? 'parse error').trim()}`);
  }
  rmSync(scratch, { recursive: true, force: true });
  report(broken.length === 0, 'js_parses: every source module parses', broken.slice(0, 3).join('; ') || 'ok');
}

// ------------------------------------------------------------------------------------------------ the checks

const first = runHandIn();
const second = runHandIn();
report(first.status === 0 && second.status === 0, 'main.ts exits 0', first.status === 0 ? '' : first.stderr.trim().split('\n').slice(-3).join(' | '));
report(Math.max(first.ms, second.ms) < RUN_BUDGET_MS, 'main.ts within the 10 s budget', `${Math.round(first.ms)} ms, ${Math.round(second.ms)} ms`);

if (first.status === 0 && second.status === 0) {
  const digestA = treeDigest(first.dir);
  const digestB = treeDigest(second.dir);
  report(digestA === digestB, 'two hand-in runs are byte-identical', digestA.slice(0, 16));

  const out = listTree(first.dir);
  const outBytes = out.reduce((sum, e) => sum + e.bytes, 0);
  report(out.length <= 1000 && outBytes <= 64 * 1024 * 1024, 'output within 1,000 entries and 64 MiB', `${out.length} entries, ${(outBytes / 1048576).toFixed(2)} MiB`);

  const gameDir = join(first.dir, 'game');
  const game = listTree(gameDir);
  const gameBytes = game.reduce((sum, e) => sum + e.bytes, 0);
  const longPath = game.find((e) => Buffer.byteLength(e.path, 'utf8') > 1000);
  const symlink = game.find((e) => e.isSymlink);
  report(game.length <= 993 && gameBytes <= 48 * 1024 * 1024 && !longPath && !symlink, 'game_files: within caps, no symlinks', `${game.length} entries, ${(gameBytes / 1048576).toFixed(2)} MiB`);
  const index = game.find((e) => e.path === 'index.html' && !e.isDirectory);
  report(index !== undefined && index.bytes <= 1024 * 1024, 'game_files: index.html is a file under 1 MiB');
  // The hosted site (top 10 only) leaves out files of types it does not serve: the kit CLI's HOSTED_EXTENSIONS.
  const HOSTED = new Set('.html .htm .css .js .mjs .json .map .txt .md .xml .csv .svg .png .jpg .jpeg .gif .webp .avif .ico .woff .woff2 .ttf .otf .wasm .mp3 .ogg .wav .m4a .mp4 .webm .glb .gltf .bin'.split(' '));
  const unhosted = game.filter((e) => !e.isDirectory).filter((e) => { const name = e.path.slice(e.path.lastIndexOf('/') + 1); const dot = name.lastIndexOf('.'); return !HOSTED.has(dot > 0 ? name.slice(dot).toLowerCase() : ''); });
  report(unhosted.length === 0, 'game_files: every file is a type the hosted site serves', unhosted.slice(0, 4).map((e) => e.path).join(', ') || 'ok');

  if (index) {
    checkReferences(gameDir);
    checkModulesParse(gameDir, game.filter((e) => !e.isDirectory).map((e) => e.path));
  }

  const shotDir = join(first.dir, 'screenshots');
  const shots = readdirSync(shotDir).filter((name) => !name.startsWith('.')).sort();
  const shotProblems: string[] = [];
  for (const name of shots) {
    const bytes = readFileSync(join(shotDir, name));
    const size = imageSize(bytes);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) shotProblems.push(`${name}: name`);
    if (bytes.length > 262144) shotProblems.push(`${name}: ${bytes.length} bytes`);
    if (size === null) shotProblems.push(`${name}: not a whole PNG or JPEG`);
    else if (Math.max(size.width, size.height) > 1280 || Math.min(size.width, size.height) < 480) shotProblems.push(`${name}: ${size.width}x${size.height}`);
    else console.log(`      ${name}: ${size.kind} ${size.width}x${size.height}, ${(bytes.length / 1024).toFixed(1)} KiB`);
  }
  report(shots.length >= 3 && shots.length <= 4 && shotProblems.length === 0, 'screenshots: 3-4 valid images', shotProblems.join('; ') || `${shots.length} images, cover ${shots[0] ?? 'none'}`);

  const dossierBytes = lstatSync(join(first.dir, 'dossier.json')).size;
  report(dossierBytes <= 1.5 * 1024 * 1024, 'dossier_matches: dossier.json under 1.5 MiB', `${(dossierBytes / 1024).toFixed(1)} KiB`);
}

report(sha256(readFileSync(join(repoDir, 'vendor/makefun-game.ts'))) === KIT_LIBRARY_SHA256, 'vendor/makefun-game.ts is the kit copy');
report(/SPDX-License-Identifier:\s*MIT/.test(readFileSync(join(repoDir, 'LICENSE'), 'utf8')), 'LICENSE names MIT (OSI)');

for (const run of [first, second]) rmSync(run.dir, { recursive: true, force: true });
console.log(failures.length === 0 ? '\nAll checks passed.' : `\n${failures.length} check(s) failed.`);
process.exit(failures.length === 0 ? 0 : 1);
