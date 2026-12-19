// The round bauble's ball, and the numbers every shape shares: the page the art goes on and the gold cap and loop.
// Units are the ball's radius; y points up.
import * as THREE from 'three';

/** The printed page the art goes on: a square, with the ball's face in the middle. `toPage` maps ball units onto it. */
export const PAGE = [1200, 1200];
export const UNIT = 540;
export const toPage = (x, y) => [PAGE[0] / 2 + UNIT * x, PAGE[1] / 2 - UNIT * y];

/** The ball's face on the page: where art may go. */
export const FACE = { x: PAGE[0] / 2, y: PAGE[1] / 2, r: UNIT };

/** The cap's side as [radius, height]. It starts just above the ball's surface so the cap seats on it. */
export const CAP = [[0, 0.98], [0.21, 0.98], [0.22, 1.0], [0.17, 1.04], [0.17, 1.12], [0.2, 1.14], [0.2, 1.17], [0, 1.17]];
export const LOOP = { y: 1.28, radius: 0.12, tube: 0.027 };
export const GOLD = '#d9a441';

/** The ball, in two halves so each side's pictures stay on their own page: the front takes the art as seen from the front, the back is the plain colour. */
export function ball(segs = 64, rings = 48) {
  const pos = [], uv = [], idx = [];
  for (const front of [true, false]) {
    const base = pos.length / 3;
    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * Math.PI, r = Math.sin(a), y = Math.cos(a);
      for (let j = 0; j <= segs; j++) {
        const phi = (front ? -Math.PI / 2 : Math.PI / 2) + (j / segs) * Math.PI, x = r * Math.sin(phi), z = r * Math.cos(phi);
        pos.push(x, y, z);
        // The page's v runs up, as the ball's y does.
        if (front) uv.push((PAGE[0] / 2 + UNIT * x) / PAGE[0], (PAGE[1] / 2 + UNIT * y) / PAGE[1]); else uv.push(0.02, 0.02);
      }
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const a = base + i * (segs + 1) + j, b = a + 1, c = a + segs + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // A unit sphere's normal is its position.
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
