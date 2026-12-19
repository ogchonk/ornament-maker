// Independent GLB check: parses the binary container, JSON and PNG by hand (no three.js,
// no exporter code) and verifies structure and where the artwork lands on the model.
// Usage: node tests/e2e/glb-inspect.mjs <file.glb> [outDir]
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

export function readGlb(path) {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB (bad magic)');
  if (buf.readUInt32LE(4) !== 2) throw new Error('not glTF 2');
  if (buf.readUInt32LE(8) !== buf.length) throw new Error('GLB length field does not match file size');
  let off = 12, json = null, bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  return { json, bin };
}

export function accessor({ json, bin }, index) {
  const a = json.accessors[index], v = json.bufferViews[a.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const size = { 5126: 4, 5123: 2, 5125: 4, 5121: 1 }[a.componentType];
  const stride = v.byteStride || comps * size;
  const base = (v.byteOffset || 0) + (a.byteOffset || 0);
  const read = { 5126: (o) => bin.readFloatLE(o), 5123: (o) => bin.readUInt16LE(o), 5125: (o) => bin.readUInt32LE(o), 5121: (o) => bin.readUInt8(o) }[a.componentType];
  const out = [];
  for (let i = 0; i < a.count; i++) out.push(Array.from({ length: comps }, (_, c) => read(base + i * stride + c * size)));
  return out;
}

export function decodePng(png) {
  if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('image is not a PNG');
  let off = 8, w, h, depth, ctype, interlace;
  const idat = [];
  while (off < png.length) {
    const len = png.readUInt32BE(off), type = png.toString('ascii', off + 4, off + 8), d = png.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ctype = d[9]; interlace = d[12]; }
    if (type === 'IDAT') idat.push(d);
    if (type === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || ![2, 6].includes(ctype)) throw new Error(`unsupported PNG (depth ${depth}, type ${ctype})`);
  const bpp = ctype === 6 ? 4 : 3, stride = w * bpp, raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      px[y * stride + x] = (raw[src + x] + pred) & 255;
    }
  }
  return { w, h, at: (x, y) => { const o = y * stride + x * bpp; return [px[o], px[o + 1], px[o + 2], bpp === 4 ? px[o + 3] : 255]; } };
}

/**
 * Structure of a GLB plus the texture colour found at four points of a square piece of art that fills its box, found by
 * following the model's own coordinates and texture coordinates (glTF uv rule: uv 0,0 is the image top-left), so a flipped
 * or mirrored picture shows. `rect` is the art's middle and half width in ball units: { cx, cy, half }.
 */
export function inspectGlb(path, outDir, rect = { cx: 0, cy: 0, half: 0.6364 }) {
  const glb = readGlb(path);
  const { json } = glb;
  const bodyNode = json.nodes.find((n) => n.mesh !== undefined && /body$/.test(n.name));
  const report = {
    parts: json.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name),
    materials: json.materials.map((m) => ({ name: m.name, alphaMode: m.alphaMode, hasMap: Boolean(m.pbrMetallicRoughness?.baseColorTexture) })),
    images: (json.images ?? []).map((i) => ({ mime: i.mimeType, embedded: i.bufferView !== undefined, uri: i.uri })),
    buffersExternal: json.buffers.filter((b) => b.uri).length,
  };
  const prim = json.meshes[bodyNode.mesh].primitives[0];
  const mat = json.materials[prim.material];
  const img = json.images[json.textures[mat.pbrMetallicRoughness.baseColorTexture.index].source];
  const view = json.bufferViews[img.bufferView];
  const png = glb.bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  if (outDir) writeFileSync(`${outDir}/glb-texture.png`, png);
  const image = decodePng(png);
  const pos = accessor(glb, prim.attributes.POSITION), uv = accessor(glb, prim.attributes.TEXCOORD_0);
  const index = prim.indices === undefined ? pos.map((_, i) => i) : accessor(glb, prim.indices).map((v) => v[0]);
  // The front-facing triangle over (x, y), with the picture's coordinates worked out between its corners.
  const uvAt = (x, y) => {
    let best = null;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]], p = [pos[a], pos[b], pos[c]];
      if (p.some((q) => q[2] <= 0)) continue;
      const d = (p[1][1] - p[2][1]) * (p[0][0] - p[2][0]) + (p[2][0] - p[1][0]) * (p[0][1] - p[2][1]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((p[1][1] - p[2][1]) * (x - p[2][0]) + (p[2][0] - p[1][0]) * (y - p[2][1])) / d, l2 = ((p[2][1] - p[0][1]) * (x - p[2][0]) + (p[0][0] - p[2][0]) * (y - p[2][1])) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      const z = l1 * p[0][2] + l2 * p[1][2] + l3 * p[2][2];
      if (!best || z > best.z) best = { z, uv: [0, 1].map((k) => l1 * uv[a][k] + l2 * uv[b][k] + l3 * uv[c][k]) };
    }
    if (!best) throw new Error(`no front face at ${x}, ${y}`);
    return best.uv;
  };
  const probe = (fx, fy) => {
    const [u, v] = uvAt(rect.cx - rect.half + 2 * rect.half * fx, rect.cy + rect.half - 2 * rect.half * fy);
    return { uv: [u, v].map((n) => +n.toFixed(3)), rgba: image.at(Math.round(u * (image.w - 1)), Math.round(v * (image.h - 1))) };
  };
  // How many pixels along the texture's middle row are neither dark nor light: a soft edge shows as many, a crisp one as few.
  let grey = 0;
  for (let x = 0, y = image.h >> 1; x < image.w; x++) { const [r, g, b] = image.at(x, y), lum = 0.299 * r + 0.587 * g + 0.114 * b; if (lum > 48 && lum < 208) grey++; }
  return { ...report, grey, texture: { w: image.w, h: image.h }, corners: { tl: probe(0.09, 0.09), tr: probe(0.91, 0.09), bl: probe(0.09, 0.91), br: probe(0.91, 0.91) } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify(inspectGlb(process.argv[2], process.argv[3]), null, 1));
}
