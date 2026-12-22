import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
mkdirSync(`${root}tests/results/tree-assets`, { recursive: true });
await build({ entryPoints: [`${root}tests/e2e/tree-assets.js`], outfile: `${root}tests/results/tree-assets/harness.js`, bundle: true, format: 'esm', target: 'es2022', logLevel: 'info' });
