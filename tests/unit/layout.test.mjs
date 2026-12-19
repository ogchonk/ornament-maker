import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FACE, PAGE } from '../../src/lib/bauble.js';
import { backing, declaredSize, painted, place } from '../../src/lib/layout.js';

test('size comes from the viewBox, then from width and height', () => {
  assert.deepEqual(declaredSize({ viewBox: '0 0 30 20', width: '100%' }).box, [0, 0, 30, 20]);
  assert.deepEqual(declaredSize({ viewBox: '-5,-5,10,10' }).box, [-5, -5, 10, 10]);
  assert.deepEqual(declaredSize({ viewBox: '0 0 512 512', width: '1em', height: '1em' }).box, [0, 0, 512, 512]);
  assert.deepEqual(declaredSize({ width: '1in', height: '48px' }).box, [0, 0, 96, 48]);
  assert.deepEqual(declaredSize({ width: '25.4mm', height: '50.8mm' }).box.map((v) => Math.round(v)), [0, 0, 96, 192]);
  for (const bad of [{}, { width: '100%', height: '50%' }, { width: '1em', height: '1em' }, { viewBox: '0 0 0 0' }, { viewBox: 'a b c d' }]) assert.equal(declaredSize(bad), null);
});
test('a blank picture has no painted box', () => assert.equal(painted(new Uint8Array(100), 10, 10), null));
test('the painted box is the smallest one round everything painted', () => {
  const a = new Uint8Array(100); a[2 * 10 + 3] = 255; a[6 * 10 + 8] = 255; a[4 * 10 + 5] = 10;
  assert.deepEqual(painted(a, 10, 10), { x: 3, y: 2, w: 6, h: 5 });
});
test('art is centred, keeps its proportions and has its corners inside the face', () => {
  for (const [w, h] of [[300, 300], [300, 60], [60, 300], [1000, 10], [7, 7]]) {
    const p = place({ x: 4, y: 9, w, h });
    assert.ok(Math.abs(p.w / p.h - w / h) < 1e-9);
    assert.ok(Math.abs(p.x + p.w / 2 - FACE.x) < 1e-9 && Math.abs(p.y + p.h / 2 - FACE.y) < 1e-9);
    for (const [x, y] of [[p.x, p.y], [p.x + p.w, p.y], [p.x, p.y + p.h], [p.x + p.w, p.y + p.h]]) assert.ok(Math.hypot(x - FACE.x, y - FACE.y) < FACE.r);
  }
  assert.ok(FACE.x + FACE.r <= PAGE[0] && FACE.y + FACE.r <= PAGE[1]);
});
test('light art gets cranberry behind it, other art cream', () => {
  const fill = (v) => new Uint8ClampedArray(40 * 40 * 4).map((_, i) => (i % 4 === 3 ? 255 : v)), box = { x: 0, y: 0, w: 40, h: 40 };
  assert.equal(backing(fill(250), 40, box), '#b3202f');
  assert.equal(backing(fill(10), 40, box), '#f6efe0');
  assert.equal(backing(new Uint8ClampedArray(40 * 40 * 4), 40, box), '#f6efe0', 'clear art');
});
