// Draws the Christmas tree for the "Merry Christmas" showcase as one static SVG, plus the places ornaments hang on it.
// Layered, drooping boughs with needle detail, light and shadow between tiers, a gold garland with warm lights, a star
// on top and a barky trunk, in the page's palette. The same seed gives the same tree.
// Run: node src/scripts/make-tree.mjs   -> src/app/site/tree.svg and src/app/site/tree-spots.json
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../app/site');
const W = 600, H = 1020, CX = 300, TOP = 76, TIERS = 8, TRUNK = { top: 792, bottom: 998, half: 44 };
let seed = 20261218;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r = (a, b) => a + (b - a) * rnd();
const n = (v) => Math.round(v);
const pick = (weights) => { let t = rnd() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < weights.length; i++) { t -= weights[i]; if (t < 0) return i; } return weights.length - 1; };

const GREEN = ['#10291f', '#1f5340', '#33745a', '#79b08f'];
const GOLD = '#d9a441', GOLD_LIGHT = '#f2c864', BARK = ['#4a3220', '#6b4a2f', '#8a6540'];

const tiers = Array.from({ length: TIERS }, (_, k) => {
  const y = TOP + k * 80, h = 150 + k * 6, half = 70 + 210 * (k / (TIERS - 1)) ** 0.8;
  return { k, y, h, half, base: y + h, m: Math.max(3, 2 + k) };
});
/** Half width of tier `t` at height `y`: the side curve bulges a little. */
const hwTier = (t, y) => { const u = (y - t.y) / t.h; return u < 0 || u > 1 ? 0 : t.half * (1.24 * u * (1 - u) + u * u); };
const hwAll = (y) => Math.max(0, ...tiers.map((t) => hwTier(t, y)));

/** The outline of a tier, its hem scalloped between drooping tips. */
function hem(t) {
  const pts = [];
  for (let i = 0; i <= t.m; i++) pts.push([CX - t.half + (2 * t.half * i) / t.m, t.base + (i === 0 || i === t.m ? 6 : i % 2 ? 15 : 9) + r(-2, 2)]);
  return pts;
}
function outline(t, tips) {
  let d = `M${CX} ${t.y}Q${n(CX - t.half * 0.62)} ${n(t.y + t.h * 0.5)} ${n(tips[0][0])} ${n(tips[0][1])}`;
  for (let i = 1; i < tips.length; i++) d += `Q${n((tips[i - 1][0] + tips[i][0]) / 2)} ${n(Math.min(tips[i - 1][1], tips[i][1]) - 20)} ${n(tips[i][0])} ${n(tips[i][1])}`;
  return `${d}Q${n(CX + t.half * 0.62)} ${n(t.y + t.h * 0.5)} ${CX} ${t.y}Z`;
}

// Needles are short strokes, gathered into one path per shade.
const needles = tiers.map(() => GREEN.map(() => []));
function needle(k, x, y, angle, len, shade) {
  needles[k][shade].push(`M${n(x)} ${n(y)}l${n(Math.cos(angle) * len)} ${n(Math.sin(angle) * len)}`);
}
const shadeFor = (x, tip) => pick(x < CX ? [0.12, 0.34, 0.34 + tip * 0.2, 0.2 + tip * 0.2] : [0.4, 0.4, 0.16 + tip * 0.1, 0.04 + tip * 0.05]);

function bough(t, side, endY, scale) {
  const endX = CX + side * (hwTier(t, endY) - 5), L = Math.abs(endX - CX), drop = 0.17 * L + 6;
  const x0 = CX + side * 6, y0 = endY - drop, cx = x0 + side * L * 0.55, cy = y0 - 5;
  const at = (u) => [(1 - u) ** 2 * x0 + 2 * (1 - u) * u * cx + u * u * endX, (1 - u) ** 2 * y0 + 2 * (1 - u) * u * cy + u * u * endY];
  const step = 7.5, count = Math.max(4, Math.floor(L / step));
  for (let i = 1; i <= count; i++) {
    const u = i / count, [x, y] = at(u), [x2, y2] = at(Math.min(1, u + 0.02));
    const a = Math.atan2(y2 - y, x2 - x), tip = u;
    needle(t.k, x, y, a + side * r(0.75, 1.2), r(13, 22) * scale, shadeFor(x, tip));
    if (rnd() < 0.55) needle(t.k, x, y, a + side * r(0.35, 0.6), r(10, 17) * scale, shadeFor(x, tip));
    if (rnd() < 0.5) needle(t.k, x, y, a - side * r(0.15, 0.5), r(7, 12) * scale, shadeFor(x, tip));
  }
}

const body = [], defs = [];
const lights = [];
tiers.forEach((t) => {
  const tips = hem(t);
  t.tips = tips; t.path = outline(t, tips);
  defs.push(`<clipPath id="c${t.k}"><path d="${t.path}"/></clipPath>`);
  const scale = 0.8 + 0.4 * (t.k / (TIERS - 1)), rows = 9 + Math.floor(t.k * 0.7);
  for (let j = 0; j < rows; j++) {
    const f = 0.2 + 0.8 * (j / (rows - 1));
    for (const side of [-1, 1]) {
      bough(t, side, t.y + t.h * f - r(0, 5), scale);
      if (j % 2 === 0 && j > 1) bough(t, side, t.y + t.h * Math.max(0.2, f - 0.07) - r(0, 4), scale * 0.9);
    }
  }
  for (let i = 1; i < tips.length; i++) {
    const [ax, ay] = tips[i - 1], [bx, by] = tips[i], mx = (ax + bx) / 2, my = Math.min(ay, by) - 20;
    for (let u = 0.06; u < 1; u += 0.075) {
      const x = (1 - u) ** 2 * ax + 2 * (1 - u) * u * mx + u * u * bx, y = (1 - u) ** 2 * ay + 2 * (1 - u) * u * my + u * u * by;
      needle(t.k, x, y - 3, Math.PI / 2 + r(-0.5, 0.5), r(9, 17) * scale, shadeFor(x, 1));
      if (rnd() < 0.5) needle(t.k, x + r(-2, 2), y - 8, Math.PI / 2 + r(-0.7, 0.7), r(8, 13) * scale, shadeFor(x, 0.5));
    }
  }
  for (let i = 0; i < tips.length; i++) {
    const [x, y] = tips[i];
    for (let a = 0; a < 7; a++) needle(t.k, x + r(-3, 3), y - 4, Math.PI * (0.28 + (a / 6) * 0.44) + r(-0.08, 0.08), r(14, 24) * scale, shadeFor(x, 1));
    if (rnd() < 0.4 && i > 0 && i < tips.length - 1) lights.push({ x: x + r(-4, 4), y: y - 6, tier: t.k });
  }
});

// Painted from the lowest tier up, so each tier's boughs droop over the one below, with its shadow on it.
const trunk = `M${CX - TRUNK.half} ${TRUNK.top}L${CX - TRUNK.half - 2} ${TRUNK.bottom - 14}Q${CX - TRUNK.half - 22} ${TRUNK.bottom - 4} ${CX - TRUNK.half - 34} ${TRUNK.bottom}L${CX + TRUNK.half + 34} ${TRUNK.bottom}Q${CX + TRUNK.half + 22} ${TRUNK.bottom - 4} ${CX + TRUNK.half + 2} ${TRUNK.bottom - 14}L${CX + TRUNK.half} ${TRUNK.top}Z`;
defs.push(`<clipPath id="ct"><path d="${trunk}"/></clipPath>`);
defs.push(`<linearGradient id="gt" x1="0" x2="1"><stop offset="0" stop-color="${BARK[2]}"/><stop offset=".55" stop-color="${BARK[1]}"/><stop offset="1" stop-color="${BARK[0]}"/></linearGradient>`);
defs.push(`<linearGradient id="gb" gradientUnits="userSpaceOnUse" x1="20" x2="580" y1="0" y2="0"><stop offset="0" stop-color="#2a6249"/><stop offset=".5" stop-color="#1d4a39"/><stop offset="1" stop-color="#12302a"/></linearGradient>`);
defs.push(`<linearGradient id="gs" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="${GOLD_LIGHT}"/><stop offset="1" stop-color="#c58d2a"/></linearGradient>`);

body.push(`<ellipse cx="${CX}" cy="${TRUNK.bottom}" rx="170" ry="12" fill="#14352a" fill-opacity=".16"/>`);
body.push(`<path d="${trunk}" fill="url(#gt)"/>`);
let bark = '';
for (let i = 0; i < 15; i++) {
  const x = CX - TRUNK.half + 6 + i * ((TRUNK.half * 2 - 12) / 14) + r(-2, 2);
  for (let y = TRUNK.top + r(0, 20); y < TRUNK.bottom - 20; y += r(50, 85)) bark += `M${n(x + r(-2, 2))} ${n(y)}q${n(r(-6, 6))} 28 ${n(r(-4, 4))} ${n(r(40, 70))}`;
}
body.push(`<g clip-path="url(#ct)"><path d="${bark}" fill="none" stroke="${BARK[0]}" stroke-width="2.4" stroke-linecap="round" stroke-opacity=".6"/><path d="${bark.replace(/M(\d+)/g, (_, x) => `M${+x + 4}`)}" fill="none" stroke="${BARK[2]}" stroke-width="1.6" stroke-linecap="round" stroke-opacity=".5"/><rect x="${CX - 60}" y="${TRUNK.top}" width="120" height="44" fill="#0b2018" fill-opacity=".32"/></g>`);

for (let k = TIERS - 1; k >= 0; k--) {
  const t = tiers[k];
  body.push(`<path d="${t.path}" transform="translate(0 15)" clip-path="url(#c${k + 1 < TIERS ? k + 1 : 't'})" fill="#06150f" fill-opacity=".38"/>`);
  body.push(`<path d="${t.path}" fill="url(#gb)"/>`);
  GREEN.forEach((c, s) => { if (needles[k][s].length) body.push(`<path d="${needles[k][s].join('')}" fill="none" stroke="${c}" stroke-width="${(2.3 + 0.5 * (k / (TIERS - 1))).toFixed(1)}" stroke-linecap="round"/>`); });
}

// The garland: gold swags with beads, drawn over every tier, with warm lights along them.
const swags = [1, 2, 3, 4, 5, 6, 7].map((k) => ({ y: tiers[k].y + tiers[k].h * 0.7 }));
const garland = [];
for (const [i, s] of swags.entries()) {
  const hw = hwAll(s.y) * 0.9, sag = 18 + i * 2, p0 = [CX - hw, s.y - sag * 0.4], p2 = [CX + hw, s.y - sag * 0.4], c = [CX, s.y + sag * 1.6];
  const d = `M${n(p0[0])} ${n(p0[1])}Q${c[0]} ${n(c[1])} ${n(p2[0])} ${n(p2[1])}`;
  garland.push(`<path d="${d}" fill="none" stroke="#06150f" stroke-opacity=".3" stroke-width="5" transform="translate(0 3)"/>`);
  garland.push(`<path d="${d}" fill="none" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/>`);
  garland.push(`<path d="${d}" fill="none" stroke="${GOLD_LIGHT}" stroke-width="7" stroke-linecap="round" stroke-dasharray="0 14"/>`);
  const count = Math.max(4, Math.round((hw * 2) / 42));
  for (let j = 1; j < count; j++) { const u = j / count; lights.push({ x: (1 - u) ** 2 * p0[0] + 2 * (1 - u) * u * c[0] + u * u * p2[0], y: (1 - u) ** 2 * p0[1] + 2 * (1 - u) * u * c[1] + u * u * p2[1] + 3, tier: -1 }); }
}
const BULBS = ['#ffd978', '#ffb35c', '#ff9a7a', '#fff0b8'];
let halo = '', bulbs = '', cores = '';
for (const [i, l] of lights.entries()) {
  const c = BULBS[i % BULBS.length];
  halo += `<circle cx="${n(l.x)}" cy="${n(l.y + 4)}" r="11" fill="${c}" fill-opacity=".3"/>`;
  bulbs += `<circle cx="${n(l.x)}" cy="${n(l.y + 4)}" r="4.4" fill="${c}"/>`;
  cores += `<circle cx="${n(l.x - 1)}" cy="${n(l.y + 3)}" r="1.5" fill="#fffdf0"/>`;
}
garland.push(halo, bulbs, cores);
body.push(...garland);

// The star on top.
const star = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? 17 : 41; return `${n(CX + Math.cos(a) * rad)} ${n(46 + Math.sin(a) * rad)}`; }).join('L');
body.push(`<circle cx="${CX}" cy="46" r="46" fill="#ffd978" fill-opacity=".2"/><circle cx="${CX}" cy="46" r="38" fill="#ffd978" fill-opacity=".22"/>`);
body.push(`<path d="M${star}Z" fill="url(#gs)" stroke="#a8741c" stroke-width="2.4" stroke-linejoin="round"/>`);
body.push(`<path d="M${CX} 12L${CX - 8} 37L${CX - 38} 38L${CX - 12} 52Z" fill="#fff" fill-opacity=".34"/>`);

writeFileSync(path.join(OUT, 'tree.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>${defs.join('')}</defs>${body.join('')}</svg>\n`);

// Where ornaments hang: spread over every tier, larger towards the bottom, each by its loop from a bough. Chosen
// by best candidate, so any first few are spread out too.
const sizeAt = (y) => 44 + 48 * Math.min(1, Math.max(0, (y - 140) / 640));
const fits = (x, y, w) => {
  const bottom = y + w * 1.2;
  return bottom <= 818 && y >= 128 && [[x - w / 2, y], [x + w / 2, y]].every(([px, py]) => Math.abs(px - CX) <= hwAll(py) - 6)
    && [[x - w / 2, bottom - w * 0.3], [x + w / 2, bottom - w * 0.3]].every(([px, py]) => Math.abs(px - CX) <= hwAll(py) + 4);
};
const near = (a, b) => Math.hypot(a.x - b.x, (a.y + a.w * 0.6 - b.y - b.w * 0.6) * 1.05) / ((a.w + b.w) / 2);
const spots = [];
while (spots.length < 34) {
  let best = null;
  for (let tries = 0; tries < 600; tries++) {
    const y = r(128, 800), w = sizeAt(y), x = CX + r(-1, 1) * hwAll(y);
    if (!fits(x, y, w)) continue;
    const c = { x, y, w }, d = spots.length ? Math.min(...spots.map((s) => near(c, s))) : 9;
    if (!best || d > best.d) best = { c, d };
  }
  if (!best || best.d < 0.84) break;
  spots.push(best.c);
}
writeFileSync(path.join(OUT, 'tree-spots.json'), `${JSON.stringify(spots.map((s) => ({ x: +(s.x / W).toFixed(4), y: +(s.y / H).toFixed(4), w: +(s.w / W).toFixed(4) })))}\n`);
console.log(`needles ${needles.flat(2).length}, lights ${lights.length}, spots ${spots.length}`);
