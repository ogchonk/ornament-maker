import { CATALOG } from '../../src/lib/tree-catalog.js';
import { createTreeScene } from '../../src/lib/tree-scene.js';

const host = document.getElementById('stage');
const status = document.getElementById('status');
const output = document.getElementById('results');
const start = document.getElementById('start');
const result = { done: false, passed: 0, failed: 0, total: CATALOG.length, models: [], errors: [] };
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
let scene;
window.addEventListener('error', event => result.errors.push(String(event.message)));
window.addEventListener('unhandledrejection', event => result.errors.push(String(event.reason)));
function report() { output.textContent = JSON.stringify(result, null, 2); }

// Capture rendered pixels synchronously after draw; no preserved drawing buffer is assumed.
function pixels() {
  scene.draw();
  const source = host.querySelector('canvas');
  const target = document.createElement('canvas');
  target.width = 240; target.height = 150;
  const context = target.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, target.width, target.height);
  return context.getImageData(0, 0, target.width, target.height).data;
}
function changedPixels(a, b) {
  let count = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) count++;
  return count;
}
async function run() {
  start.disabled = true;
  try {
    scene = createTreeScene(host, { onContext: available => { if (!available) result.errors.push('WebGL context lost'); } });
    await frame(); await frame();
    const anchor = scene.anchors.find(value => value.id === 'branch-6-0');
    scene.reveal(anchor.id);
    const baseline = pixels(), baselineTriangles = scene.stats.triangles;
    result.baselineTriangles = baselineTriangles;
    for (const entry of CATALOG) {
      const begin = performance.now();
      status.textContent = `${result.models.length + 1}/${CATALOG.length}: ${entry.style} ${entry.label}`;
      const row = { id: entry.id, ok: false };
      try {
        const asset = new URL(`../../dist/${entry.asset}`, location.href).href;
        const model = await scene.prepare(entry.id, { ...entry, asset });
        let meshes = 0, vertices = 0;
        model.traverse(node => {
          if (!node.isMesh) return;
          meshes++;
          const position = node.geometry.getAttribute('position');
          vertices += position?.count ?? 0;
          if (!position?.count || !Array.from(node.matrix.elements).every(Number.isFinite)) throw new Error('Invalid prepared mesh');
          if (!node.material) throw new Error('Prepared mesh has no material');
        });
        if (!meshes || !vertices) throw new Error('No prepared geometry');
        scene.setInstance({ id: 'audit', transform: { position: anchor.position, rotation: [0, anchor.angle, 0], scale: 1 } }, model, entry.id, false);
        await frame();
        const rendered = pixels();
        row.meshes = meshes;
        row.vertices = vertices;
        row.triangles = scene.stats.triangles;
        row.changedPixels = changedPixels(baseline, rendered);
        if (row.triangles <= baselineTriangles) throw new Error('Render submitted no additional model triangles');
        if (row.changedPixels < 3) throw new Error('No visible model pixels compared with empty tree');
        row.ok = true;
      } catch (error) { row.error = String(error?.stack ?? error); }
      row.ms = Math.round(performance.now() - begin);
      result.models.push(row);
      if (row.ok) result.passed++; else result.failed++;
      scene.remove('audit'); scene.prune();
      row.cachedModels = scene.stats.models;
      report();
      await frame();
    }
    // Leave one representative ornament on stage for an honest final screenshot.
    const finalItem = CATALOG.find(item => item.id === 'classic/ball');
    const model = await scene.prepare(finalItem.id, { ...finalItem, asset: new URL(`../../dist/${finalItem.asset}`, location.href).href });
    scene.setInstance({ id: 'representative', transform: { position: anchor.position, rotation: [0, anchor.angle, 0], scale: 1 } }, model, finalItem.id, false);
    result.representative = finalItem.id;
  } catch (error) { result.errors.push(String(error?.stack ?? error)); }
  result.done = true;
  result.finishedAt = new Date().toISOString();
  status.textContent = `${result.passed}/${result.total} rendered; ${result.failed} failed; ${result.errors.length} runtime errors`;
  document.body.dataset.done = 'true';
  report();
}
start.addEventListener('click', run, { once: true });
if (new URLSearchParams(location.search).has('autorun')) run();
