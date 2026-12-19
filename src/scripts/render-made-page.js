// The page the showcase pictures are made on: it draws an ornament with the app's own code on a clear background and gives
// back a trimmed WebP. Driven by render-made.mjs.
import * as THREE from 'three';
import { readArt } from '../lib/art.js';
import { dispose, ornament, SHAPES } from '../lib/shapes.js';
import { camera, light, POSE, surface } from '../lib/studio.js';

const SIZE = 800, TALL = 240;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(SIZE, SIZE, false); renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene(), eye = camera();
light(renderer, scene);
document.body.append(renderer.domElement);

/** The picture of `text` on `shape` in `color`, or its own colour when none is given: { color, webp } with webp a data URL. */
window.shoot = async (text, name, key, color) => {
  const art = await readArt(new File([text], `${name}.svg`, { type: 'image/svg+xml' })), shape = SHAPES[key], e = shape.extent;
  const fill = color ?? art.color, holder = new THREE.Group(), model = ornament(shape, surface(art, fill, 'shiny', shape));
  model.rotation.set(...POSE); holder.position.y = -(e.y + e.h / 2); holder.add(model); scene.add(holder);
  eye.position.z = 2.64 * Math.max(e.h, e.w); eye.updateProjectionMatrix();
  renderer.render(scene, eye);
  const shot = new Image(); shot.src = renderer.domElement.toDataURL('image/png'); await shot.decode();
  scene.remove(holder); dispose(model);
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(shot, 0, 0);
  const a = g.getImageData(0, 0, SIZE, SIZE).data;
  let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (a[(y * SIZE + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(1, TALL / h), out = document.createElement('canvas');
  out.width = Math.round(w * k); out.height = Math.round(h * k);
  out.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, out.width, out.height);
  return { color: fill, light: art.color === '#b3202f', webp: out.toDataURL('image/webp', 0.86) };
};
document.title = 'ready';
