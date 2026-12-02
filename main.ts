// APEX DRIFT's hand-in program (Node 22, standard library only). The game
// is the plain static files under game/; this program copies game/ and
// screenshots/ from beside itself into the output directory and writes
// /output/dossier.json with the vendored make.fun library, which is what
// the judge reads. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//   MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: text is capped at 160 KiB, at most 4 screenshots of
// 256 KiB each, game/ at most 993 entries and 48 MiB, paths at most 1000
// bytes. The program's own output shares a 1000-entry / 64 MiB cap with
// the dossier, so the game stays well inside them.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier written to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; list every one so a local run
  // shows the whole problem before the entry is submitted.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of listRefusals(out, caps)) console.error(`  ${line}`);
  process.exitCode = 1;
}

// Walk game/ and screenshots/ the way buildDossier does and report every
// rule a file breaks, one line each. Only directory listings and each
// screenshot's first bytes are read here.
function listRefusals(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const fmt = (v: number): string => v.toLocaleString('en-US');

  const entriesOf = (path: string): string[] => {
    try {
      return readdirSync(path, { withFileTypes: true }).map((e) => e.name);
    } catch {
      problems.push(`dossier: ${path} cannot be read`);
      return [];
    }
  };

  // game/: every path under it, its total size, and index.html's size.
  const gameRoot = join(dir, 'game');
  if (!existsSync(gameRoot)) {
    problems.push('dossier: game/ is missing (it holds the static game files)');
  } else {
    const stack: string[] = [''];
    let count = 0;
    let bytes = 0;
    let indexBytes: number | null = null;
    while (stack.length > 0) {
      const rel = stack.pop()!;
      const abs = rel === '' ? gameRoot : join(gameRoot, rel);
      for (const name of entriesOf(abs)) {
        const childRel = rel === '' ? name : `${rel}/${name}`;
        if (Buffer.byteLength(childRel) > GAME_PATH_MAX_BYTES) {
          problems.push(`dossier cap: game/${childRel} is a path over ${fmt(GAME_PATH_MAX_BYTES)} bytes`);
        }
        count++;
        const st = lstatSync(join(gameRoot, childRel));
        if (st.isDirectory()) stack.push(childRel);
        else if (st.isFile()) {
          bytes += st.size;
          if (childRel === 'index.html') indexBytes = st.size;
        } else {
          problems.push(`dossier: game/${childRel} is not a plain file`);
        }
      }
    }
    if (count > caps.game_max_files) {
      problems.push(`dossier cap: game/ has ${fmt(count)} entries (max ${fmt(caps.game_max_files)})`);
    }
    if (bytes > caps.game_max_bytes) {
      problems.push(`dossier cap: game/ files total ${fmt(bytes)} bytes (max ${fmt(caps.game_max_bytes)})`);
    }
    if (indexBytes === null) problems.push('dossier: game/index.html is missing');
    else if (indexBytes > INDEX_HTML_MAX_BYTES) {
      problems.push(`dossier cap: game/index.html is ${fmt(indexBytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  // screenshots/: count, size and image type of each file.
  const shotsRoot = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotsRoot)) {
    problems.push('dossier: screenshots/ is missing');
  } else {
    const shots = entriesOf(shotsRoot)
      .filter((name) => !name.startsWith('.'))
      .sort();
    if (shots.length === 0) problems.push('dossier: screenshots/ holds no image');
    if (shots.length > maxShots) {
      problems.push(`dossier cap: screenshots/ has ${shots.length} files (max ${maxShots})`);
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsRoot, name);
      const size = lstatSync(path).size;
      if (size > maxShotBytes) {
        problems.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }
  return problems;
}
