// Focused startup regressions against an already-built, dist-only local server.
// Usage: node tests/e2e/startup.mjs http://127.0.0.1:PORT/
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const url = process.argv[2];
if (!url || !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) throw new Error('Supply the allocated local dist-server URL');
const session = `startup-regression-${process.pid}`;
const evidence = fileURLToPath(new URL('../results/startup-performance/', import.meta.url));
mkdirSync(evidence, { recursive: true });
const ab = (...args) => execFileSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8', maxBuffer: 1 << 25 });
const read = code => { let v = JSON.parse(ab('eval', code)); return typeof v === 'string' ? JSON.parse(v) : v; };
const wait = code => ab('wait', '--fn', code);
try {
  ab('open', url); wait('!document.querySelector("#glb").disabled');
  assert.ok(read('!performance.getEntriesByType("resource").some(e => (e.name.includes("/chunks/tree-decorator-") || e.name.includes("/chunks/export-")))'));
  console.log('PASS optional tree/export chunks are absent from initial load');
  ab('network', 'route', '**/chunks/tree-decorator-*.js', '--abort');
  ab('click', '#tree-open'); wait('document.querySelector("#error").textContent.includes("tree could not open")');
  assert.ok(read('!document.querySelector("#maker-tool").hidden && !document.querySelector("#tree-open").disabled'));
  ab('network', 'unroute', '**/chunks/tree-decorator-*.js');
  ab('click', '#tree-open'); wait('!document.querySelector("#tree-tool").hidden && document.querySelector("#tree-catalog [data-catalog-id]")');
  console.log('PASS failed tree import leaves maker usable and next click retries');
  ab('open', url); wait('!document.querySelector("#glb").disabled');
  ab('network', 'route', '**/chunks/export-*.js', '--abort');
  ab('click', '#glb'); wait('document.querySelector("#error").textContent.includes("file could not be made")');
  assert.ok(read('!document.querySelector("#glb").disabled'));
  ab('network', 'unroute', '**/chunks/export-*.js');
  const path = `${evidence}retry.glb`; ab('download', '#glb', path);
  assert.equal(readFileSync(path).subarray(0, 4).toString(), 'glTF');
  console.log('PASS failed exporter import unlocks controls and next click downloads valid GLB');
} finally { ab('close'); }
