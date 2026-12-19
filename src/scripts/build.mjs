// Builds the page into dist/: one HTML file, one script, one stylesheet, the two fonts, the sample drawings, the showcase pictures and the footer's pictures. Every path is relative,
// so the folder works at any address.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url)), dist = `${root}dist`;
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(`${root}src/app/index.html`, `${dist}/index.html`);
for (const folder of ['samples', 'made', 'site']) cpSync(`${root}src/app/${folder}`, `${dist}/${folder}`, { recursive: true });
await build({
  entryPoints: [`${root}src/app/main.js`, `${root}src/app/style.css`], outdir: dist, bundle: true, minify: true, format: 'esm', target: 'es2022',
  loader: { '.svg': 'text', '.woff2': 'file' }, assetNames: '[name]', legalComments: 'linked', logLevel: 'info',
});
