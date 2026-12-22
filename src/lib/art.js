// Reads an SVG file and paints it onto the picture the bauble wears.
import { cleanDocument } from './clean.js';
import { PAGE } from './bauble.js';
import { starterMetadata } from './starter-metadata.js';
import { backing, declaredSize, painted } from './layout.js';

export const MAX_BYTES = 10 * 1024 * 1024;
const LONG = 2048, WIDE = 2048, DRAW_MS = 15000;

/** A problem the visitor can act on. The message is shown as it is. */
export class ArtError extends Error {}

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** The SVG's drawing, checked and with nothing in it that could run or reach outside the file. */
function parse(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement;
  if (svg.localName !== 'svg' || doc.querySelector('parsererror')) throw new ArtError('This file is not a working SVG. Open it in your drawing app and export it as SVG again.');
  if (!svg.namespaceURI) throw new ArtError('This SVG is missing its xmlns line, so browsers cannot draw it. Export it again from your drawing app.');
  const { visible } = cleanDocument(doc);
  return { doc, svg, left: visible, size: declaredSize({ viewBox: svg.getAttribute('viewBox'), width: svg.getAttribute('width'), height: svg.getAttribute('height') }) };
}

/** One part of the drawing on a canvas, its long side `long` pixels. An image element never runs an SVG's scripts or loads the files it points to. */
async function render(doc, box, long = LONG) {
  const svg = doc.documentElement, k = long / Math.max(box[2], box[3]);
  const w = Math.max(1, Math.round(box[2] * k)), h = Math.max(1, Math.round(box[3] * k));
  svg.setAttribute('viewBox', box.join(' ')); svg.setAttribute('width', w); svg.setAttribute('height', h);
  svg.style.removeProperty('width'); svg.style.removeProperty('height');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }));
  let timer;
  try {
    const img = new Image(); img.src = url;
    await Promise.race([img.decode(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), DRAW_MS); })]);
    const c = canvas(w, h); c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, w, h);
    return c;
  } catch { throw new ArtError('Your browser cannot draw this SVG. Export it again as a plain SVG.'); } finally { clearTimeout(timer); URL.revokeObjectURL(url); }
}

/** The colour a style rule or attribute gives the page behind the drawing, as { color, opacity }, or null for none: the drawing with its shapes taken out, seen at one pixel. */
async function background(doc, view) {
  const bare = doc.cloneNode(true), root = bare.documentElement;
  for (const child of [...root.children]) if (child.localName.toLowerCase() !== 'style') child.remove();
  const c = await render(bare, view, 4), [r, g, b, a] = c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data;
  return a ? { color: `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`, opacity: a / 255 } : null;
}

/** Everything the page needs to know about a file: its picture, where the picture sits, and the colour behind it. */
export async function readArt(file) {
  if (file.size > MAX_BYTES) throw new ArtError('This file is over 10 MB. Simplify it in your drawing app and try again.');
  if (!/\.svg$/i.test(file.name ?? '') && file.type !== 'image/svg+xml') throw new ArtError('Only SVG files work here. PNG and JPG are pictures; choose a file that ends in .svg.');
  const text = await file.text();
  const { doc, size, left } = parse(text), view = size?.box ?? [0, 0, LONG, LONG];
  // The cleaned drawing, kept for the SVG download.
  const svgText = new XMLSerializer().serializeToString(doc.documentElement);
  const pic = await render(doc, view);
  // Only an exact bundled source match can use prepared pixel metadata. Other uploads
  // and changed samples retain the full inspection path and output resolution.
  const prepared = starterMetadata(text, pic.width, pic.height);
  let rgba;
  try { if (!prepared) rgba = pic.getContext('2d').getImageData(0, 0, pic.width, pic.height).data; } catch { throw new ArtError('Your browser will not let this page read the SVG. Export it again as a plain SVG.'); }
  let box = prepared ? { ...prepared.box } : null;
  if (!prepared) {
    const alpha = new Uint8Array(pic.width * pic.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
    box = painted(alpha, pic.width, pic.height);
  }
  if (!box) throw new ArtError('This SVG draws nothing. It may be empty, or its pictures may be linked files that are not inside it.');
  // Small art on a big page is drawn again on its own, so the picture is sharp however little of the page it takes.
  const kx = view[2] / pic.width, ky = view[3] / pic.height;
  const crop = box.w < pic.width * 0.9 && box.h < pic.height * 0.9 ? await render(doc, [view[0] + box.x * kx, view[1] + box.y * ky, box.w * kx, box.h * ky]) : null;
  return { name: (file.name ?? 'art').replace(/\.svg$/i, ''), pic, crop, box, color: prepared?.color ?? backing(rgba, pic.width, box), svgText, view, left, bg: prepared ? prepared.bg : await background(doc, view) };
}

/** The painted part of the picture, as drawImage's picture and source rectangle: the full-size redraw when there is one. */
const source = (art) => (art.crop ? [art.crop, 0, 0, art.crop.width, art.crop.height] : [art.pic, art.box.x, art.box.y, art.box.w, art.box.h]);

/** The picture wrapped onto the ornament's page, with the colour behind it. */
export function wrap(art, color, shape) {
  const s = WIDE / PAGE[0], c = canvas(WIDE, Math.round(PAGE[1] * s)), g = c.getContext('2d');
  const to = shape.place(art.box);
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(...source(art), to.x * s, to.y * s, to.w * s, to.h * s);
  return c;
}

/** Where the art sits on the page: black under the art, white on the bare ornament. Used so only the bare ornament is metal. */
export function mask(art, shape) {
  const s = WIDE / PAGE[0], c = canvas(WIDE, Math.round(PAGE[1] * s)), g = c.getContext('2d');
  const to = shape.place(art.box);
  g.drawImage(...source(art), to.x * s, to.y * s, to.w * s, to.h * s);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  return c;
}
