// Tidewind hand-in program for make.fun's "Make the best flight game" bounty (Node 22+, standard library only).
//
// The game itself is plain static files under game/ (index.html, ES modules, the vendored Three.js build):
// no build step and no network request. This program hands it in: it copies game/ and the gameplay
// screenshots in screenshots/ to the output directory and writes dossier.json with the kit's vendored
// library, byte for byte what the gate rebuilds from the same files.
//
//   Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//   Play:       node serve.ts   then open http://localhost:8080 in desktop Chrome

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The scorer's caps (kit RULES.txt, "The gate"), so buildDossier refuses exactly what the gate would refuse. */
const GATE_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copies one top-level folder of the repository (game/ or screenshots/) into the output directory. */
function handInFolder(name: string): void {
  const source = join(repoDir, name);
  const target = join(outputDir, name);
  mkdirSync(target, { recursive: true });
  if (existsSync(source)) cpSync(source, target, { recursive: true });
}

/**
 * Leaves everything this program wrote readable by any user (files 0644, folders 0755): make.fun collects
 * the outputs as another user. The output root itself belongs to the platform and is left alone.
 */
function openPermissions(dir: string): void {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const isFolder = statSync(path).isDirectory();
    try {
      chmodSync(path, isFolder ? 0o755 : 0o644);
    } catch {
      // A file system that keeps no POSIX modes (a Windows checkout) has nothing to fix.
    }
    if (isFolder) openPermissions(path);
  }
}

mkdirSync(outputDir, { recursive: true });
handInFolder('game');
handInFolder('screenshots');
writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, GATE_CAPS));
openPermissions(outputDir);
