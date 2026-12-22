import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree } from '../../src/lib/tree-geometry.js';
import { CATALOG } from '../../src/lib/tree-catalog.js';
import { createComposition, validateComposition, validateCustomAsset, ANCHOR_IDS, addInstance, moveInstance, removeInstance } from '../../src/lib/tree-composition.js';
const item = () => ({ id: 'one', source: { catalogId: 'classic/ball' }, anchorId: 'branch-0-0', transform: { position: [0, 1, 2], rotation: [0, 0, 0], scale: 1 } });
test('165 distinct catalog records have finite hangers and relative runtime assets', () => {
  assert.equal(CATALOG.length, 165); assert.equal(new Set(CATALOG.map(i => i.id)).size, 165);
  for (const row of CATALOG) {
    assert.ok(row.loop.every(Number.isFinite)); assert.ok(row.scale > 0);
    assert.match(row.asset, /^tree\/catalog\/(classic|gold|icon)\/[\w-]+\.glb$/);
  }
});
test('schema anchor contract matches actual versioned tree geometry', () => {
  const { root, anchors } = createTree();
  assert.deepEqual(ANCHOR_IDS, anchors.map(a => a.id));
  root.traverse(node => { node.geometry?.dispose(); if (node.material) node.material.dispose(); });
});
test('place move remove preserve source, identity and original immutable snapshot', () => {
  const empty = createComposition(), placed = addInstance(empty, item());
  assert.equal(empty.instances.length, 0);
  const moved = moveInstance(placed, 'one', 'branch-3-4', { position: [1, 2, 3], rotation: [0, 2, 0], scale: .5 });
  assert.equal(placed.instances[0].anchorId, 'branch-0-0');
  assert.deepEqual(moved.instances[0].source, item().source);
  assert.equal(removeInstance(moved, 'one').instances.length, 0);
});
test('corrupt schema, identity, source, branch and numeric state are rejected', () => {
  const cases = [
    { ...createComposition(), version: 2 }, { ...createComposition(), treeId: 'other' },
    { ...createComposition(), instances: [item(), item()] },
  ];
  for (const change of [ { source: { catalogId: 'unknown' } }, { source: { catalogId: 'classic/ball', customId: 'x' } },
    { anchorId: 'branch-99-0' }, { transform: { position: [Infinity, 0, 0], rotation: [0, 0, 0], scale: 1 } },
    { transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 0 } } ]) cases.push({ ...createComposition(), instances: [{ ...item(), ...change }] });
  for (const value of cases) assert.throws(() => validateComposition(value));
});
test('custom sources require durable complete representation; URL-only data is rejected', () => {
  const asset = { id: 'custom-1', name: 'My art', data: { svgText: '<svg xmlns="http://www.w3.org/2000/svg"/>', shape: 'star', color: '#ff0000', shiny: false } };
  const value = { ...createComposition(), instances: [{ ...item(), source: { customId: asset.id } }] };
  assert.throws(() => validateComposition(value));
  assert.equal(validateComposition(value, [asset]).instances.length, 1);
  assert.throws(() => validateCustomAsset({ ...asset, data: { url: 'blob:temporary' } }));
});
