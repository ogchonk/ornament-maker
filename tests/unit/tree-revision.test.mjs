import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree } from '../../src/lib/tree-geometry.js';
import { ACTIVE_ANCHOR_IDS, LEGACY_ANCHOR_IDS, MAX_ORNAMENTS, BASE_ORNAMENT_SIZE, clampZoom } from '../../src/lib/tree-config.js';
import { createComposition, validateComposition } from '../../src/lib/tree-composition.js';

test('20 active contacts cover five usable height bands and full circle; legacy geometry remains intact', () => {
  const { root, anchors, activeAnchors } = createTree();
  assert.equal(MAX_ORNAMENTS, 20);
  assert.deepEqual(anchors.map(a => a.id), LEGACY_ANCHOR_IDS);
  assert.equal(anchors.length, 66);
  assert.deepEqual(activeAnchors.map(a => a.id), ACTIVE_ANCHOR_IDS);
  assert.equal(new Set(ACTIVE_ANCHOR_IDS).size, 20);
  assert.ok(activeAnchors.every(anchor => anchor.position[1] > 1.3));
  assert.ok(activeAnchors.some(anchor => anchor.id.startsWith('branch-15-')));
  assert.equal(new Set(activeAnchors.map(a => a.id.split('-')[1])).size, 5);
  const quadrants = new Set(activeAnchors.map(a => Math.floor(((a.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2))));
  assert.equal(quadrants.size, 4);
  root.traverse(n => { n.geometry?.dispose(); n.material?.dispose(); });
});

test('old 66-point draft including more than20 ornaments round trips without loss or transform changes', () => {
  const old = { ...createComposition(), instances: LEGACY_ANCHOR_IDS.map((anchorId, i) => ({
    id: `legacy-${i}`, source: { catalogId: 'classic/ball' }, anchorId,
    transform: { position: [i / 10, 2, -1], rotation: [0, i / 20, 0], scale: .8 + i / 100 }
  })) };
  assert.deepEqual(validateComposition(JSON.parse(JSON.stringify(old))), old);
  assert.ok(old.instances.some(i => !ACTIVE_ANCHOR_IDS.includes(i.anchorId)));
});

test('shared ornament size increases for all source templates and zoom is finite and bounded', () => {
  assert.equal(BASE_ORNAMENT_SIZE, .95);
  assert.ok(BASE_ORNAMENT_SIZE / .65 > 1.45);
  assert.equal(clampZoom(.1), 1); assert.equal(clampZoom(9), 2.5);
  assert.equal(clampZoom(1.75), 1.75); assert.equal(clampZoom(1), 1);
  assert.equal(clampZoom(NaN), 1); assert.equal(clampZoom(Infinity), 1);
});
