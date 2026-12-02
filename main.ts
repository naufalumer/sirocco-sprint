// Sirocco Sprint — the make.fun best-racing-game entry (Node 22, standard
// library only). The game is this directory's game/ folder: plain static
// files a desktop browser loads offline (game/index.html and its ES
// modules, no library, no network request). This program hands it in: it
// copies game/ and screenshots/ from beside this file to /output and
// writes /output/dossier.json, the summary the judge reads.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// NOTE (provisional, pending kit extraction approval): the kit's own
// vendor/makefun-game.ts is not yet in this repository — the kit tarball
// must not be unpacked until Naufal approves that exact step — so this
// program writes the dossier itself, to the same caps the kit's builder
// enforces (text 160 KiB, at most 4 screenshots of 256 KiB each, game/
// at most 993 files / 48 MiB, paths at most 1000 bytes). Once the kit is
// unpacked, vendor/makefun-game.ts is copied in unchanged and this file
// is rewired to call its buildDossier, exactly as the kit's starter does;
// the game itself does not change.

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const TITLE = 'Sirocco Sprint';
const SUMMARY =
  'A top-down 2D circuit racer at desert dusk: three laps of the Sirocco Ring in the Dune Dart, ' +
  'checkpoint-gated lap counting (cut a corner and the lap is void), off-track sand drag, three AI ' +
  'rivals on the racing line, live lap/sector times, a mini-map, and synthesised WebAudio engine sound.';

// The scorer's caps, as published for this competition's harness.
const CAPS = {
  textMaxBytes: 163840,
  screenshotsMax: 4,
  screenshotMaxBytes: 262144,
  gameMaxFiles: 993,
  gameMaxBytes: 50331648,
  gamePathMaxBytes: 1000,
  indexHtmlMaxBytes: 1048576,
};

function fail(message) {
  console.error(`main.ts: no dossier.json written: ${message}`);
  process.exitCode = 1;
}

// Walk a directory tree the way the scorer does: every file, directory and
// link is an entry; symlinks and special files are refused outright.
function walkTree(root) {
  const files = [];
  const stack = [''];
  while (stack.length > 0) {
    const rel = stack.pop();
    let entries;
    try {
      entries = readdirSync(rel === '' ? root : join(root, rel), { withFileTypes: true });
    } catch {
      return { error: `${root} cannot be read` };
    }
    for (const entry of entries) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (Buffer.byteLength(path) > CAPS.gamePathMaxBytes) {
        return { error: `game/${path} is a path over ${CAPS.gamePathMaxBytes} bytes` };
      }
      const full = join(root, path);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.isFile()) files.push({ path, bytes: statSync(full).size });
      else return { error: `game/${path} is a symbolic link or special file` };
    }
  }
  return { files };
}

function firstCommentLines(full) {
  // The module's own one-line job description: the leading // comment
  // block, so the dossier's source outline reads as a design, not a list.
  try {
    const text = readFileSync(full, 'utf8');
    const lines = text.split('\n');
    const out = [];
    for (const line of lines) {
      if (line.startsWith('// ')) out.push(line.slice(3));
      else if (line.trim() === '//') out.push('');
      else break;
      if (out.length >= 4) break;
    }
    return out.join(' ').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

function buildDossier() {
  // Read the COPIES in /output, not the repo sources, so the dossier
  // describes exactly what is handed in.
  const gameDir = join(out, 'game');
  const shotsDir = join(out, 'screenshots');

  const tree = walkTree(gameDir);
  if (tree.error) return { error: tree.error };
  const files = tree.files.sort((a, b) => (a.path < b.path ? -1 : 1));
  if (files.length > CAPS.gameMaxFiles) {
    return { error: `game/ has ${files.length} files (max ${CAPS.gameMaxFiles})` };
  }
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  if (totalBytes > CAPS.gameMaxBytes) {
    return { error: `game/ files come to ${totalBytes} bytes (max ${CAPS.gameMaxBytes})` };
  }
  const index = files.find((f) => f.path === 'index.html');
  if (!index) return { error: 'game/index.html is missing (the page a browser opens, at game/ root)' };
  if (index.bytes > CAPS.indexHtmlMaxBytes) {
    return { error: `game/index.html is ${index.bytes} bytes (max ${CAPS.indexHtmlMaxBytes})` };
  }

  let shots = [];
  try {
    shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch {
    return { error: 'screenshots/ is missing or not a directory' };
  }
  if (shots.length === 0) return { error: 'screenshots/ holds no image (the first by name is the cover)' };
  if (shots.length > CAPS.screenshotsMax) {
    return { error: `screenshots/ has ${shots.length} files (max ${CAPS.screenshotsMax})` };
  }
  const shotInfo = [];
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      return { error: `screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters` };
    }
    const full = join(shotsDir, name);
    const bytes = statSync(full).size;
    if (bytes > CAPS.screenshotMaxBytes) {
      return { error: `screenshots/${name} is ${bytes} bytes (max ${CAPS.screenshotMaxBytes})` };
    }
    const head = readFileSync(full).subarray(0, 8);
    const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) return { error: `screenshots/${name} is neither a PNG nor a JPEG` };
    shotInfo.push({ name, bytes, format: isPng ? 'png' : 'jpeg' });
  }

  const outline = files.map((f) => {
    const full = join(gameDir, f.path);
    const isText = /\.(html|js|json)$/.test(f.path);
    let lines = null;
    let about = '';
    if (isText) {
      const text = readFileSync(full, 'utf8');
      lines = text.split('\n').length;
      about = firstCommentLines(full);
    }
    return { path: `game/${f.path}`, bytes: f.bytes, ...(lines !== null ? { lines } : {}), ...(about ? { about } : {}) };
  });

  const dossier = {
    format: 'sirocco-sprint-dossier/1 (provisional: kit buildDossier wiring pending extraction approval)',
    title: TITLE,
    competition: 'best-racing-game-20261202-2000',
    summary: SUMMARY,
    howToPlay:
      'Open game/index.html in a desktop browser, or run `node serve.ts` and open http://localhost:8080. ' +
      'Arrows/WASD drive, Space handbrakes, R restarts, P pauses, M mutes. 3 laps; every checkpoint counts.',
    files: outline,
    gameFiles: files.length,
    gameBytes: totalBytes,
    screenshots: shotInfo,
  };
  const text = JSON.stringify(dossier, null, 2);
  if (Buffer.byteLength(text) > CAPS.textMaxBytes) {
    return { error: `dossier text is ${Buffer.byteLength(text)} bytes (max ${CAPS.textMaxBytes})` };
  }
  return { text, bytes: Buffer.byteLength(text), gameFiles: files.length, gameBytes: totalBytes, shots: shotInfo.length };
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}
// The grader reads /output as another user: everything world-readable.
// (Copies from a read-only tree keep their mode, so set it explicitly.)
function makeWorldReadable(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      chmodSync(full, 0o755);
      makeWorldReadable(full);
    } else if (entry.isFile()) chmodSync(full, 0o644);
  }
}
makeWorldReadable(join(out, 'game'));
makeWorldReadable(join(out, 'screenshots'));

const result = buildDossier();
if (result.error) {
  fail(result.error);
} else {
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, result.text);
  chmodSync(dossierPath, 0o644);
  console.log(
    `dossier.json written: ${result.bytes} bytes, ${result.gameFiles} game files ` +
      `(${result.gameBytes} bytes), ${result.shots} screenshots`,
  );
}
