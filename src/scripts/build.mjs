// Builds the page into dist/: one HTML file, one script, one stylesheet, the two fonts, the sample drawings, the showcase pictures and the footer's pictures. Every path is relative,
// so the folder works at any address.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../lib/tree-catalog.js';

const root = fileURLToPath(new URL('../../', import.meta.url)), dist = `${root}dist`;
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(`${root}src/app/index.html`, `${dist}/index.html`);
for (const folder of ['samples', 'made', 'site']) cpSync(`${root}src/app/${folder}`, `${dist}/${folder}`, { recursive: true });
// Only runtime models and their rendered previews enter the public build.
for (const item of CATALOG) {
  const source = `${root}src/assets/tree/catalog/${item.style}`;
  mkdirSync(`${dist}/tree/catalog/${item.style}`, { recursive: true });
  cpSync(`${source}/${item.file}.glb`, `${dist}/${item.asset}`);
  cpSync(`${source}/${item.file}.png`, `${dist}/${item.preview}`);
}
await build({
  entryPoints: [`${root}src/app/main.js`, `${root}src/app/style.css`], outdir: dist, bundle: true, splitting: true, chunkNames: 'chunks/[name]-[hash]', minify: true, format: 'esm', target: 'es2022',
  loader: { '.svg': 'text', '.woff2': 'file' }, assetNames: '[name]', legalComments: 'linked', logLevel: 'info',
});
