// Renders the pictures for the "Merry Christmas" showcase with the app's own code: every sample drawing on each of the three
// shapes, in its own color and in one other, trimmed on a clear background and saved as WebP in src/app/made/, with
// src/app/made/pool.json listing them with the color's tone (red, silver, gold or pine). The page shows a random set on every load.
// Run: node src/scripts/render-made.mjs   (needs agent-browser; builds nothing in dist/)
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { title } from '../lib/names.js';

const ROOT = path.resolve(import.meta.dirname, '../..'), OUT = path.join(ROOT, 'src/app/made'), SAMPLES = path.join(ROOT, 'src/app/samples');
const session = `ornament-made-${process.pid}`, scratch = mkdtempSync(path.join(tmpdir(), 'ornament-made-'));
const ab = (args, input) => execFileSync('agent-browser', args, { env: { ...process.env, AGENT_BROWSER_SESSION: session }, input, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
// A second color beside the art's own: pine behind light art, gold behind the rest.
const OTHER = { light: '#1f5a3a', dark: '#e0b24c' };

await build({ entryPoints: [path.join(ROOT, 'src/scripts/render-made-page.js')], bundle: true, format: 'esm', outfile: path.join(scratch, 'page.js'), logLevel: 'error' });
writeFileSync(path.join(scratch, 'index.html'), '<!doctype html><meta charset=utf-8><title>made</title><body style="margin:0"><script type=module src=page.js></script>');
const server = spawn('node', [path.join(ROOT, 'src/scripts/serve.mjs'), '0', scratch], { stdio: ['ignore', 'pipe', 'inherit'] });
const url = await new Promise((ok) => server.stdout.once('data', (d) => ok(String(d).trim())));
// Pictures are made in the scratch folder and replace src/app/made/ only when every one has been drawn.
const STAGE = path.join(scratch, 'made'); mkdirSync(STAGE);
const pool = [];
try {
  ab(['open', url]);
  ab(['wait', '--fn', "document.title === 'ready'"]);
  for (const file of readdirSync(SAMPLES).filter((f) => f.endsWith('.svg')).sort()) {
    const slug = file.slice(0, -4), text = readFileSync(path.join(SAMPLES, file), 'utf8');
    for (const shape of ['bauble', 'star', 'tree']) {
      let colors = [undefined];
      for (let i = 0; i < colors.length; i++) {
        const out = JSON.parse(JSON.parse(ab(['eval', '--stdin'], `(async () => JSON.stringify(await window.shoot(${JSON.stringify(text)}, ${JSON.stringify(slug)}, ${JSON.stringify(shape)}, ${JSON.stringify(colors[i] ?? null)})))()`)));
        if (i === 0) colors = [undefined, out.light ? OTHER.light : OTHER.dark];
        const name = `${slug}-${shape}-${i + 1}.webp`;
        writeFileSync(path.join(STAGE, name), Buffer.from(out.webp.split(',')[1], 'base64'));
        pool.push({ slug, name: title(slug), shape, tone: i === 0 ? (out.light ? 'red' : 'silver') : (out.light ? 'pine' : 'gold'), file: name });
      }
    }
    console.log(slug);
  }
  writeFileSync(path.join(STAGE, 'pool.json'), `${JSON.stringify(pool)}\n`);
  rmSync(OUT, { recursive: true, force: true }); cpSync(STAGE, OUT, { recursive: true });
} finally {
  try { ab(['close']); } catch { /* gone */ }
  server.kill(); rmSync(scratch, { recursive: true, force: true });
}
