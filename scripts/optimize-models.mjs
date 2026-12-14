// Item 22 of docs/next-steps.md: shrinks 3D models before they ship. Put the source model in models-src/ (kept out of
// the site) and run:
//
//   npm run models:optimize                 every .glb/.gltf in models-src/ -> public/models/<name>.glb
//   npm run models:optimize -- tractor.glb  one file
//
// glTF-Transform's optimize: deduplicates, joins and welds meshes, compresses geometry with meshopt and textures to
// WebP. Load the result with drei's useGLTF('/models/<name>.glb'), which decodes meshopt itself (no extra decoder
// file to host). KTX2 textures would also save GPU memory but need the `toktx` program installed; not used yet.
//
// No model is loaded by the app today: the three polyhouse-era .glb files were never used and were removed
// (2026-12-14; they are in git history before that date).

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const sourceDir = join(root, 'models-src');
const outDir = join(root, 'public', 'models');
const cli = join(root, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');

const wanted = process.argv.slice(2);
const files = wanted.length
  ? wanted
  : existsSync(sourceDir)
    ? readdirSync(sourceDir).filter((file) => ['.glb', '.gltf'].includes(extname(file).toLowerCase()))
    : [];
if (!files.length) {
  console.log(`No models in ${sourceDir}. Put .glb or .gltf files there, or name one.`);
  process.exit(0);
}

mkdirSync(outDir, { recursive: true });
for (const file of files) {
  const input = existsSync(file) ? resolve(file) : join(sourceDir, file);
  const output = join(outDir, `${basename(file, extname(file))}.glb`);
  execFileSync(process.execPath, [cli, 'optimize', input, output, '--compress', 'meshopt', '--texture-compress', 'webp'], { stdio: 'inherit' });
  const kb = (path) => Math.round(statSync(path).size / 1024);
  console.log(`${basename(input)}: ${kb(input)} KB -> ${kb(output)} KB (${output})`);
}
