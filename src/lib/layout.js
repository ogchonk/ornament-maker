// Decides how a picture goes onto the bauble. Plain numbers in and out, so it can be tested without a browser.
import { FACE, PAGE } from './bauble.js';

/** The size an SVG declares: { box: [x, y, w, h] }, or null when it declares none. */
export function declaredSize({ viewBox, width, height }) {
  const box = (viewBox ?? '').trim().split(/[\s,]+/).map(Number);
  if (box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) return { box };
  const unit = { '': 1, px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };
  const [w, h] = [width, height].map((v) => {
    const m = /^\s*([\d.]+(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(v ?? '');
    return m && m[2].toLowerCase() in unit ? m[1] * unit[m[2].toLowerCase()] : 0;
  });
  return w > 0 && h > 0 ? { box: [0, 0, w, h] } : null;
}

/** Where anything is painted, in pixels, or null for a blank picture. `alpha` has one value per pixel. */
export function painted(alpha, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 24) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const AIR = 0.9;   // the art's corners reach this far out from the middle of the face

/** Where the painted box goes on the page: { x, y, w, h }, centred on the face with its corners inside it. */
export function place(box) {
  const s = (FACE.r * AIR) / (Math.hypot(box.w, box.h) / 2), w = box.w * s, h = box.h * s;
  return { x: FACE.x - w / 2, y: FACE.y - h / 2, w, h };
}

/** The colour behind the art as #rrggbb: cranberry behind light art, cream behind the rest. `rgba` is the picture's pixels. */
export function backing(rgba, w, box) {
  let light = 0, seen = 0;
  const step = Math.max(1, Math.floor(Math.min(box.w, box.h) / 160));
  for (let y = box.y; y < box.y + box.h; y += step) for (let x = box.x; x < box.x + box.w; x += step) {
    const i = (y * w + x) * 4;
    if (rgba[i + 3] < 250) continue;
    light += (rgba[i] * .299 + rgba[i + 1] * .587 + rgba[i + 2] * .114) / 255; seen++;
  }
  return seen && light / seen > 0.72 ? '#b3202f' : '#f6efe0';
}

/** True when (x, y) is inside the polygon `points` ([x, y] pairs). */
export function inside(points, x, y) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/**
 * The largest placement of the painted box, centred across the middle of a shape drawn as `points` on the page, with
 * `air` (a share of the box) round it all inside the shape. The height it sits at is the best of a sweep up and down the shape.
 */
export function fitInside(points, box, air = 1.12) {
  const ys = points.map((p) => p[1]), top = Math.min(...ys), bottom = Math.max(...ys), mid = points.reduce((t, p) => t + p[0], 0) / points.length;
  const fits = (s, cy) => {
    const w = box.w * s * air / 2, h = box.h * s * air / 2;
    for (let i = 0; i <= 12; i++) { const k = i / 6 - 1; for (const [x, y] of [[k * w, -h], [k * w, h], [-w, k * h], [w, k * h]]) if (!inside(points, mid + x, cy + y)) return false; }
    return true;
  };
  let best = { s: 0, y: (top + bottom) / 2 };
  for (let cy = top; cy <= bottom; cy += 6) {
    let lo = 0, hi = (PAGE[0] * 2) / Math.max(box.w, box.h);
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; fits(m, cy) ? lo = m : hi = m; }
    if (lo > best.s * 1.0005) best = { s: lo, y: cy };
  }
  const w = box.w * best.s, h = box.h * best.s;
  return { x: mid - w / 2, y: best.y - h / 2, w, h };
}
