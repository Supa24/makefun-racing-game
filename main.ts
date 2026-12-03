// Dusklight Harbour GP — make.fun entrypoint.
//
// This script stages the entry for scoring: it mirrors the repo's `game/`
// and `screenshots/` trees into the output directory, then asks the vendored
// dossier builder to describe that staged copy as `dossier.json`.
// Node 22 standard library only — run it with `node main.ts`, no build
// step and no install step.

import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// Where the staged entry lands. A directory passed on the command line wins,
// then MAKEFUN_OUTPUT_DIR (which the scorer sets), then the platform's
// conventional /output.
function pickOutputDir(): string {
  const fromArgs = (process.argv[2] ?? '').trim();
  const fromEnv = (process.env.MAKEFUN_OUTPUT_DIR ?? '').trim();
  const chosen = fromArgs !== '' ? fromArgs : fromEnv !== '' ? fromEnv : '/output';
  return resolve(chosen);
}

// The caps the bounty gate hands to the dossier builder (reference/gate.json):
// text_max_bytes shapes the bytes; the others refuse an entry that breaks them.
const dossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// The trees an entry hands in, relative to the repo root.
const handedInTrees = ['game', 'screenshots'];

// Mirror one directory tree into another, creating folders as needed, and
// report how many files were copied. Anything that is neither a plain file
// nor a directory stops the run: the scorer only accepts plain trees.
function mirrorTree(sourceDir: string, destDir: string): number {
  mkdirSync(destDir, { recursive: true });
  let copied = 0;
  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    const from = join(sourceDir, entry.name);
    const to = join(destDir, entry.name);
    if (entry.isDirectory()) {
      copied += mirrorTree(from, to);
    } else if (entry.isFile()) {
      copyFileSync(from, to);
      copied += 1;
    } else {
      throw new Error(`cannot stage ${from}: not a plain file or directory`);
    }
  }
  return copied;
}

// Stage one handed-in tree, skipping screenshots when a checkout has none
// yet; game/ is mandatory and its absence is a hard failure.
function stageTree(repoRoot: string, outDir: string, tree: string): number {
  const source = join(repoRoot, tree);
  if (!existsSync(source)) {
    if (tree === 'screenshots') {
      console.log('no screenshots/ to stage, skipping it');
      return 0;
    }
    throw new Error(`missing ${tree}/ in ${repoRoot}: a game directory is required`);
  }
  const copied = mirrorTree(source, join(outDir, tree));
  console.log(`staged ${tree}/: ${copied} file(s)`);
  return copied;
}

function main(): void {
  // Locate the repo relative to this file, not the working directory: the
  // scorer may run the program from anywhere, and game/ lives next to main.ts.
  const repoRoot = fileURLToPath(new URL('.', import.meta.url));
  const outDir = pickOutputDir();
  mkdirSync(outDir, { recursive: true });

  let stagedFiles = 0;
  for (const tree of handedInTrees) {
    stagedFiles += stageTree(repoRoot, outDir, tree);
  }
  console.log(`staged ${stagedFiles} file(s) into ${outDir}`);

  const dossier = buildDossier(outDir, dossierCaps);
  const dossierPath = join(outDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  console.log(`wrote ${dossierPath} (${dossier.length} bytes)`);
}

main();
