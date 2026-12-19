// Browser harness: loads a downloaded GLB with three's GLTFLoader (the reader, not the exporter),
// renders it flat-shaded from straight ahead in an orthographic camera, and compares the result with
// the downloaded flat SVG drawn at the same extent. Bundle with esbuild next to glb-render.html (as harness.js)
// and serve a folder holding m.glb and m.svg with: node src/scripts/serve.mjs <port> <folder>; open ?glb=m.glb&svg=m.svg.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SHAPES } from '../../src/lib/shapes.js';

const params = new URLSearchParams(location.search), EXTENT = SHAPES[params.get('shape') ?? 'bauble'].extent;
const W = 800, H = Math.round((W * EXTENT.h) / EXTENT.w);
const glbUrl = params.get('glb'), svgUrl = params.get('svg');

const gltf = await new GLTFLoader().loadAsync(glbUrl);
const parts = [];
gltf.scene.traverse((o) => {
  if (!o.isMesh) return;
  parts.push({ name: o.name, material: o.material.name, hasMap: Boolean(o.material.map), transparent: o.material.transparent, verts: o.geometry.attributes.position.count });
  const m = o.material;
  o.material = new THREE.MeshBasicMaterial({ color: m.color, map: m.map, transparent: m.transparent });
});
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setClearColor(0xffffff, 1);
document.getElementById('glb').replaceWith(renderer.domElement);
renderer.domElement.id = 'glb';
const cam = new THREE.OrthographicCamera(EXTENT.x, EXTENT.x + EXTENT.w, EXTENT.y + EXTENT.h, EXTENT.y, 0.1, 20);
cam.position.set(0, 0, 8);
const scene = new THREE.Scene();
scene.add(gltf.scene);
renderer.render(scene, cam);

const img = document.getElementById('svg');
img.src = svgUrl;
await img.decode();
const flat = document.createElement('canvas');
flat.width = W; flat.height = H;
const fctx = flat.getContext('2d');
fctx.fillStyle = '#fff'; fctx.fillRect(0, 0, W, H);
fctx.drawImage(img, 0, 0, W, H);

const gl = renderer.getContext();
const px = new Uint8Array(W * H * 4);
gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
const ref = fctx.getImageData(0, 0, W, H).data;
let far = 0, total = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const a = ((H - 1 - y) * W + x) * 4, b = (y * W + x) * 4;
  total++;
  if (Math.max(Math.abs(px[a] - ref[b]), Math.abs(px[a + 1] - ref[b + 1]), Math.abs(px[a + 2] - ref[b + 2])) > 48) far++;
}
const diff = document.createElement('canvas'); diff.width = W; diff.height = H;
const dctx = diff.getContext('2d'), dimg = dctx.createImageData(W, H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const a = ((H - 1 - y) * W + x) * 4, b = (y * W + x) * 4, bad = Math.max(Math.abs(px[a] - ref[b]), Math.abs(px[a + 1] - ref[b + 1]), Math.abs(px[a + 2] - ref[b + 2])) > 48;
  dimg.data.set(bad ? [255, 0, 0, 255] : [px[a], px[a + 1], px[a + 2], 90], b);
}
dctx.putImageData(dimg, 0, 0);
diff.id = 'diff'; document.body.append(diff);
window.__result = { parts, differingPixels: far, total, fraction: far / total };
document.title = 'done';
