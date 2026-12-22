// Reproduce the tiny default-art metadata from the full browser inspection path.
// Run after npm run build. The generated pixels remain at the normal 2048 resolution.
import { build } from 'esbuild';
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
const session = `prepare-starter-${process.pid}`;
const page = `${root}dist/__prepare-starter.html`, bundle = `${root}dist/__prepare-starter.js`;
const ab = (...args) => execFileSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8' });
const port = execFileSync('ports', ['next'], { cwd: root, encoding: 'utf8' }).trim();
if (!/^\d+$/.test(port)) throw new Error('ports next did not return a port');
let server;
try {
  await build({ stdin: { contents: `import { readArt } from './src/lib/art.js';
    window.prepare = async () => {
      const source = await (await fetch('samples/snowflake.svg')).text();
      // Harmless trailing whitespace deliberately misses the exact-source cache.
      const art = await readArt(new File([source + '\\n'], 'snowflake.svg', { type: 'image/svg+xml' }));
      return {source, box:art.box, color:art.color, bg:art.bg, width:art.pic.width, height:art.pic.height};
    };`, resolveDir: root }, outfile: bundle, bundle: true, format: 'esm' });
  writeFileSync(page, '<script type="module" src="__prepare-starter.js"></script>');
  server = spawn('node', [`${root}src/scripts/serve.mjs`, port, `${root}dist`], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => { server.once('error', reject); server.stdout.once('data', resolve); });
  ab('open', `http://127.0.0.1:${port}/__prepare-starter.html`);
  ab('wait', '--fn', 'typeof prepare === "function"');
  let result = JSON.parse(ab('eval', 'prepare()'));
  if (typeof result === 'string') result = JSON.parse(result);
  writeFileSync(`${root}src/assets/startup/snowflake.json`, `${JSON.stringify(result, null, 2)}\n`);
  console.log('Prepared snowflake bounds and color from full-resolution inspection.');
} finally {
  try { ab('close'); } catch { /* close even after a failed browser start */ }
  server?.kill(); rmSync(page, { force: true }); rmSync(bundle, { force: true });
}
