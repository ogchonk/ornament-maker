import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FACE, PAGE, toPage } from '../../src/lib/bauble.js';
import { inside } from '../../src/lib/layout.js';
import { capEdge, ornament, reskin, SHAPES, trim } from '../../src/lib/shapes.js';

const make = (shape) => ornament(shape, new THREE.MeshBasicMaterial());

test('the page puts the middle of the ball in the middle, y pointing down', () => {
  assert.deepEqual(toPage(0, 0), [FACE.x, FACE.y]);
  assert.ok(toPage(0, 1)[1] < toPage(0, 0)[1]);
  assert.ok(toPage(1, 0)[0] > toPage(0, 0)[0]);
});
test('every shape is a body, a gold cap and a hanging loop, with names a 3D app shows', () => {
  assert.deepEqual(Object.keys(SHAPES), ['bauble', 'star', 'tree']);
  for (const s of Object.values(SHAPES)) assert.deepEqual(make(s).children.map((c) => c.name), [s.part, 'Cap', 'Hanging loop']);
});
test('everything drawn sits inside the shape\'s extent, and the loop is above the body', () => {
  for (const s of Object.values(SHAPES)) {
    const box = new THREE.Box3().setFromObject(make(s)), e = s.extent;
    assert.ok(box.min.x >= e.x && box.max.x <= e.x + e.w && box.min.y >= e.y && box.max.y <= e.y + e.h, `${s.key} ${box.min.toArray()} ${box.max.toArray()}`);
    assert.ok(box.max.y > e.y + e.h - 0.2, `${s.key} fills the extent`);
    const body = new THREE.Box3().setFromObject(make(s).children[0]), loop = trim(s).loop;
    assert.ok(loop.y - loop.radius > body.max.y - 0.2 && loop.y > body.max.y, `${s.key} loop hangs above the body`);
  }
});
test('the cap sits on the top of its shape and the loop on the cap', () => {
  for (const s of Object.values(SHAPES)) {
    const { cap, loop } = trim(s), capTop = Math.max(...cap.map((p) => p[1]));
    assert.ok(Math.min(...cap.map((p) => p[1])) <= s.top && capTop > s.top);
    assert.ok(loop.y - loop.radius - loop.tube < capTop);
    assert.equal(capEdge(s).length, 2 * (cap.length - 2));
  }
});
test('the pictures on every face are laid on as seen from the front', () => {
  for (const s of Object.values(SHAPES)) {
    const g = make(s).children[0].geometry, p = g.attributes.position, uv = g.attributes.uv;
    let front = 0;
    const zmax = Math.max(...Array.from({ length: p.count }, (_, i) => p.getZ(i)));
    for (let i = 0; i < p.count; i++) {
      if (s.key !== 'bauble' || p.getZ(i) > 1e-6) {
        const [x, y] = toPage(p.getX(i), p.getY(i));
        assert.ok(Math.abs(uv.getX(i) - x / PAGE[0]) < 1e-5 && Math.abs(uv.getY(i) - (1 - y / PAGE[1])) < 1e-5, `${s.key} vertex ${i}`);
      }
      if (p.getZ(i) > zmax - 1e-6) front++;
    }
    assert.ok(front > 0);
  }
});
test('art is whole, centred across the shape and inside its outline, in every shape', () => {
  for (const s of Object.values(SHAPES)) for (const [w, h] of [[300, 300], [300, 120], [120, 300], [1000, 20]]) {
    const r = s.place({ x: 3, y: 5, w, h });
    assert.ok(Math.abs(r.w / r.h - w / h) < 1e-6, `${s.key} keeps proportions`);
    assert.ok(Math.abs(r.x + r.w / 2 - FACE.x) < 2, `${s.key} is centred across`);
    for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) {
      assert.ok(s.outline ? inside(s.outline.flat, x, y) : Math.hypot(x - FACE.x, y - FACE.y) < FACE.r, `${s.key} ${w}x${h} corner ${x},${y}`);
    }
    assert.ok(r.w > 60 || r.h > 60, `${s.key} ${w}x${h} is not tiny`);
  }
});
test('the star has five points and the tree three tiers on a trunk', () => {
  assert.equal(SHAPES.star.outline.points.length, 10);
  const xs = SHAPES.tree.outline.points;
  assert.ok(Math.min(...xs.map((p) => p[1])) < -0.9 && Math.max(...xs.map((p) => p[1])) === 1);
  assert.ok(inside(SHAPES.tree.outline.flat, ...toPage(0, -0.8)) && !inside(SHAPES.tree.outline.flat, ...toPage(0.5, -0.8)));
});
test('a new colour or finish swaps the body\'s surface and frees the old one, keeping the geometry', () => {
  const tex = (t) => { let freed = false; t.dispose = () => { freed = true; }; return () => freed; };
  const first = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), metalnessMap: new THREE.Texture() }), group = ornament(SHAPES.star, first);
  const mapFreed = tex(first.map), metalFreed = tex(first.metalnessMap), body = group.children[0], geometry = body.geometry;
  let materialFreed = false; first.dispose = () => { materialFreed = true; };
  const next = new THREE.MeshStandardMaterial();
  reskin(group, next);
  assert.equal(body.material, next); assert.equal(body.geometry, geometry);
  assert.ok(mapFreed() && metalFreed() && materialFreed, 'the old surface is freed');
  assert.deepEqual(group.children.map((c) => c.name), ['Star body', 'Cap', 'Hanging loop']);
});
test('placing art of the same size twice gives the same answer without a second search', () => {
  const a = SHAPES.tree.place({ x: 1, y: 2, w: 300, h: 200 }), b = SHAPES.tree.place({ x: 9, y: 9, w: 300, h: 200 });
  assert.equal(a, b);
});
