// The three ornaments. One entry per shape holds everything that makes it: its 3D body, where art may go, its outline for the
// flat SVG and where the gold cap and loop sit, so the preview, the SVG and the GLB cannot disagree. Units are the bauble's
// radius; y points up. A shape is added by adding an entry.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ball, CAP, GOLD, LOOP, PAGE, toPage, UNIT } from './bauble.js';
import { fitInside, place as placeOnBall } from './layout.js';

export const BEVEL = { size: 0.05, thick: 0.1, depth: 0.14 };

/** A five-point star, one point up. */
const STAR = Array.from({ length: 10 }, (_, i) => {
  const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.46 : 1;
  return [r * Math.cos(a), r * Math.sin(a)];
});
/** A tree of three tiers on a trunk, as the right half from the top down, then mirrored. */
const HALF = [[0, 1], [0.42, 0.4], [0.22, 0.4], [0.66, -0.12], [0.3, -0.12], [0.92, -0.66], [0.17, -0.66], [0.17, -0.96]];
const TREE = [...HALF, ...HALF.slice(1).reverse().map(([x, y]) => [-x, y])];

/** The polygon pushed outward by `d` at every edge, its sharpest corners cut back to `limit` times `d`.  */
function grow(points, d = BEVEL.size, limit = 2.5) {
  const area = points.reduce((t, [x, y], i) => t + x * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * y, 0), turn = area < 0 ? -1 : 1;
  return points.map(([x, y], i) => {
    const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length];
    const unit = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
    const [t1x, t1y] = unit(a, [x, y]), [t2x, t2y] = unit([x, y], b);
    // Outward normals of the two edges (to the right of the way of travel when the points run anticlockwise).
    const n1 = [turn * t1y, -turn * t1x], n2 = [turn * t2y, -turn * t2x], k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    let mx = ((n1[0] + n2[0]) / k) * d, my = ((n1[1] + n2[1]) / k) * d;
    const len = Math.hypot(mx, my);
    if (len > limit * d) { mx *= (limit * d) / len; my *= (limit * d) / len; }
    return [x + mx, y + my];
  });
}

/**
 * A solid with a flat face and a rounded edge. `edge` is the silhouette from the front; the face is the same shape drawn in by the
 * width of the rounding. Its pictures are laid on as seen from the front.
 */
function slab(points) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: BEVEL.depth, bevelEnabled: true, bevelSize: BEVEL.size, bevelOffset: -BEVEL.size, bevelThickness: BEVEL.thick, bevelSegments: 6, curveSegments: 1 });
  g.translate(0, 0, -BEVEL.depth / 2);
  const p = g.attributes.position, uv = [];
  for (let i = 0; i < p.count; i++) uv.push((PAGE[0] / 2 + UNIT * p.getX(i)) / PAGE[0], (PAGE[1] / 2 + UNIT * p.getY(i)) / PAGE[1]);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.deleteAttribute('normal');
  return toCreasedNormals(g, Math.PI / 4);
}

const page = (points) => points.map(([x, y]) => toPage(x, y));
const outlineOf = (points) => {
  const flat = page(points), edge = grow(points), fit = (box) => fitInside(flat, box);
  return { points, flat, edge, edgeFlat: page(edge), fit };
};
const star = outlineOf(STAR), tree = outlineOf(TREE);

/** `place` remembered by the size of the art's box, which is all it depends on: the search for the biggest fit is slow. */
function remember(fit) {
  const seen = new Map();
  return (box) => {
    const key = `${box.w}x${box.h}`;
    if (!seen.has(key)) { if (seen.size > 24) seen.clear(); seen.set(key, fit(box)); }
    return seen.get(key);
  };
}

export const SHAPES = {
  bauble: {
    key: 'bauble', label: 'Round bauble', noun: 'bauble', part: 'Bauble body',
    top: 1, scale: 1, extent: { x: -1.06, y: -1.06, w: 2.12, h: 2.56 },
    geometry: () => ball(), place: placeOnBall, outline: null,
  },
  star: {
    key: 'star', label: 'Star', noun: 'star', part: 'Star body',
    top: 1.09, scale: 0.7, extent: { x: -1.1, y: -0.95, w: 2.2, h: 2.45 },
    geometry: () => slab(star.edge), place: remember(star.fit), outline: star,
  },
  tree: {
    key: 'tree', label: 'Christmas tree', noun: 'tree', part: 'Tree body',
    top: 1.06, scale: 0.7, extent: { x: -1.1, y: -1.06, w: 2.2, h: 2.54 },
    geometry: () => slab(tree.edge), place: remember(tree.fit), outline: tree,
  },
};
export const DEFAULT_SHAPE = 'bauble';

/** The gold cap's side and the loop for a shape: the bauble's, scaled to sit on the shape's top. */
export function trim({ top, scale }) {
  return {
    cap: CAP.map(([x, y]) => [x * scale, top + (y - 1) * scale]),
    loop: { y: top + (LOOP.y - 1) * scale, radius: LOOP.radius * scale, tube: Math.max(LOOP.tube * scale, 0.022) },
  };
}

/** The cap as front-view points. */
export function capEdge(shape) {
  const right = trim(shape).cap.slice(1, -1);
  return [...right, ...right.slice().reverse().map(([x, y]) => [-x, y])];
}

/** The ornament: body, cap and loop in one group. `surface` dresses the body; the gold is the same everywhere. */
export function ornament(shape, surface) {
  const { cap: side, loop: ring } = trim(shape), group = new THREE.Group();
  group.name = `${shape.label} ornament`;
  const body = new THREE.Mesh(shape.geometry(), surface);
  body.name = shape.part;
  const gold = new THREE.MeshStandardMaterial({ name: 'Gold', color: GOLD, roughness: 0.34, metalness: 0.55 });
  const cap = new THREE.Mesh(new THREE.LatheGeometry(side.map(([x, y]) => new THREE.Vector2(x, y)), 64), gold);
  cap.name = 'Cap';
  const loop = new THREE.Mesh(new THREE.TorusGeometry(ring.radius, ring.tube, 16, 64), gold);
  loop.name = 'Hanging loop';
  loop.position.y = ring.y;
  group.add(body, cap, loop);
  group.traverse((o) => o.geometry?.normalizeNormals());
  return group;
}

/** Swaps the body's surface for another (a new colour or finish) and frees the old one, keeping the geometry. */
export function reskin(group, surface) {
  const body = group.children[0], old = body.material;
  body.material = surface;
  old.map?.dispose(); old.metalnessMap?.dispose(); old.dispose();
}

/** Frees the geometry, materials and textures of a group made above. */
export function dispose(group) {
  group?.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material ?? [])) { m.map?.dispose(); m.metalnessMap?.dispose(); m.dispose(); }
  });
}
