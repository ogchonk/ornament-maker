// The SVG download: a flat front view of the ornament, built from the visitor's own drawing, not from a picture of it.
// The art sits where it sits on the 3D: placed by `place`, on the colour behind it, inside the shape's face.
import { namespace } from './clean.js';
import { FACE, GOLD, toPage, UNIT } from './bauble.js';
import { capEdge, trim } from './shapes.js';

const XMLNS = 'http://www.w3.org/2000/svg';
const ROOT = '#orn-art';
const n = (v) => String(Number(v.toPrecision(9)));
const points = (list) => list.map(([x, y]) => toPage(x, y).map(n).join(',')).join(' ');

/** The visitor's cleaned drawing at its own coordinates, its ids and style rules kept apart from the ornament's. */
function drawing(art) {
  const svg = new DOMParser().parseFromString(art.svgText, 'image/svg+xml').documentElement, [vx, vy, vw, vh] = art.view;
  namespace(svg, 'art-', ROOT);
  for (const [k, v] of Object.entries({ x: vx, y: vy, width: vw, height: vh, viewBox: art.view.join(' '), preserveAspectRatio: 'none' })) svg.setAttribute(k, v);
  svg.style.removeProperty('width'); svg.style.removeProperty('height');
  return new XMLSerializer().serializeToString(svg);
}

/** The colour the drawing's own page gives its background, as a rectangle (a nested SVG cannot paint one). */
const backdrop = (art) => (art.bg ? `<rect id="orn-page" x="${art.view[0]}" y="${art.view[1]}" width="${art.view[2]}" height="${art.view[3]}" fill="${art.bg.color}"${art.bg.opacity < 1 ? ` fill-opacity="${n(art.bg.opacity)}"` : ''}/>` : '');

/** The flat front view as SVG text. `color` fills the ornament behind the art. */
export function vector(art, color, shape) {
  const kx = art.view[2] / art.pic.width, ky = art.view[3] / art.pic.height, b = art.box, to = shape.place(b);
  // The painted box, in the drawing's own units, goes to `to` on the page.
  const sx = to.w / (b.w * kx), sy = to.h / (b.h * ky), bx = art.view[0] + b.x * kx, by = art.view[1] + b.y * ky;
  const map = `translate(${n(to.x)} ${n(to.y)}) scale(${n(sx)} ${n(sy)}) translate(${n(-bx)} ${n(-by)})`;
  const e = shape.extent, [vx, vy] = toPage(e.x, e.y + e.h), [ex] = toPage(e.x + e.w, 0), [, ey] = toPage(0, e.y);
  const view = [vx, vy, ex - vx, ey - vy].map(n).join(' '), high = Math.round((800 * (ey - vy)) / (ex - vx));
  const { loop } = trim(shape), [, loopY] = toPage(0, loop.y);
  // A round body is a circle; the others are the silhouette of their rounded edge.
  const edge = shape.outline && `M${shape.outline.edgeFlat.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`;
  const face = edge ? `<path d="${edge}"/>` : `<circle cx="${FACE.x}" cy="${FACE.y}" r="${FACE.r}"/>`;
  const body = edge
    ? `<path id="orn-body" d="${edge}" fill="${color}"/>`
    : `<circle id="orn-body" cx="${FACE.x}" cy="${FACE.y}" r="${FACE.r}" fill="${color}"/>`;
  return [
    `<svg xmlns="${XMLNS}" viewBox="${view}" width="800" height="${high}" role="img" aria-label="Christmas ornament, front view">`,
    '<title>Christmas ornament, front view</title>',
    `<defs><clipPath id="orn-face">${face}</clipPath><clipPath id="orn-box"><rect x="${n(bx)}" y="${n(by)}" width="${n(b.w * kx)}" height="${n(b.h * ky)}"/></clipPath></defs>`,
    `<circle id="orn-loop" cx="${FACE.x}" cy="${n(loopY)}" r="${n(loop.radius * UNIT)}" fill="none" stroke="${GOLD}" stroke-width="${n(loop.tube * 2 * UNIT)}"/>`,
    body,
    `<g id="orn-art" clip-path="url(#orn-face)"><g transform="${map}" clip-path="url(#orn-box)">${backdrop(art)}${drawing(art)}</g></g>`,
    `<polygon id="orn-cap" points="${points(capEdge(shape))}" fill="${GOLD}"/>`,
    '</svg>',
  ].join('\n');
}
