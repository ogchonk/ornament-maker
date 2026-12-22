import * as THREE from 'three';
import { warmRenderer } from '../lib/renderer-warmup.js';
import { ArtError, readArt } from '../lib/art.js';
import { downloadLine, fileName, title } from '../lib/names.js';
import { dispose, ornament, reskin, SHAPES } from '../lib/shapes.js';
import { blank, camera as makeCamera, light, POSE, surface } from '../lib/studio.js';
import { vector } from '../lib/vector.js';
import snowflake from './samples/snowflake.svg';
import holly from './samples/holly.svg';
import candyCane from './samples/candy-cane.svg';
import gift from './samples/gift.svg';
import bell from './samples/bell.svg';
import stocking from './samples/stocking.svg';
import snowman from './samples/snowman.svg';
import wreath from './samples/wreath.svg';
import pool from './made/pool.json';
import spots from './site/tree-spots.json';

const $ = (id) => document.getElementById(id), stage = $('stage');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const chosen = (name) => document.querySelector(`[name=${name}]:checked`).value;
const shape = () => SHAPES[chosen('make')];
const named = (s) => `${s.label} ornament. Arrow keys turn it, Home resets it.`;

// ---- the view. It draws only when something changed, and only while it is on screen ----
let renderer, scene, camera, model, built, holder, frame = 0, seen = true, lost = false;
const speed = { x: 0, y: 0 };
let held = false, renderReady = false;
let preparation = null, compiling = false, pendingDress = false;
let warmupAbort = new AbortController();
const flat = Object.assign(document.createElement('img'), { id: 'flat', alt: 'Front view of the ornament', hidden: true });
const why = document.createElement('p'); why.hidden = true;
stage.append(flat, why);

function setUp() {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) throw new Error('WebGL 2 is not available');
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  // Production shader diagnostics force synchronous driver readbacks.
  renderer.debug.checkShaderErrors = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.setAttribute('aria-hidden', 'true');
  stage.prepend(renderer.domElement);
  scene = new THREE.Scene(); camera = makeCamera(); light(renderer, scene);
  // The group turns about the middle of the ball; the holder lifts the whole ornament into the middle of the view.
  holder = new THREE.Group();
  model = ornament(SHAPES.bauble, blank()); built = SHAPES.bauble; model.rotation.set(...POSE); holder.add(model); scene.add(holder); lift();
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; renderReady = false; warmupAbort.abort(); showFlat('The 3D view paused. It comes back by itself. The flat front view is shown meanwhile.'); });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    // The studio's lighting lives on the graphics card and has to be made again.
    scene.clear(); light(renderer, scene); scene.add(holder);
    lost = false; warmupAbort = new AbortController(); hideFlat();
    if (art) void (preparation ?? Promise.resolve()).then(() => { dress(); return prepareView(); });
  });
  new ResizeObserver(fitView).observe(stage);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; redraw(); }).observe(stage);
}
function fitView() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h;
  // Far enough back for the whole ornament, with air round it, in a tall view or a wide one.
  const e = shape().extent;
  camera.position.z = 2.64 * Math.max(e.h, e.w / camera.aspect); camera.updateProjectionMatrix();
  redraw();
}
const redraw = () => { if (renderer && seen && !lost) frame ||= requestAnimationFrame(draw); };
function draw() {
  frame = 0;
  if (!seen || lost || !art || !renderReady) return;
  let more = false;
  if (!held && (Math.abs(speed.x) > 1e-4 || Math.abs(speed.y) > 1e-4)) { turn(speed.x, speed.y); speed.x *= 0.94; speed.y *= 0.94; more = true; }
  renderer.render(scene, camera);
  if (more) redraw();
}
function turn(y, x) { const r = model.rotation; r.y += y; r.x = Math.max(-1.2, Math.min(1.2, r.x + x)); }
const reset = () => { speed.x = speed.y = 0; model.rotation.set(...POSE); redraw(); };
const live = () => renderer && !lost;
calm.addEventListener('change', () => redraw());

let last, movedAt = 0;
stage.addEventListener('pointerdown', (e) => { if (!live() || e.button) return; held = true; last = [e.clientX, e.clientY]; movedAt = e.timeStamp; speed.x = speed.y = 0; stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', (e) => {
  if (!held) return;
  speed.x = (e.clientX - last[0]) * 0.009; speed.y = (e.clientY - last[1]) * 0.006; last = [e.clientX, e.clientY]; movedAt = e.timeStamp;
  turn(speed.x, speed.y); redraw();
});
// Let go after holding still and it stays; the spin of a flick carries on.
for (const end of ['pointerup', 'pointercancel']) stage.addEventListener(end, (e) => { held = false; if (calm.matches || e.timeStamp - movedAt > 80) speed.x = speed.y = 0; redraw(); });
stage.addEventListener('keydown', (e) => {
  const way = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
  if (!live() || (!way && e.key !== 'Home')) return;
  e.preventDefault();
  if (way) { turn(...way); redraw(); } else reset();
});
$('turn').addEventListener('click', (e) => { if (live() && e.target.closest('[data-turn]')?.dataset.turn === '0') reset(); });

/** The ornament is lifted so the middle of what is drawn sits in the middle of the view. */
const lift = () => { const e = shape().extent; holder.position.y = -(e.y + e.h / 2); };

// ---- the flat view, for when 3D cannot be drawn ----
let flatUrl = '', flatOn = false;
function showFlat(message) {
  flatOn = true; why.textContent = message; why.hidden = false; stage.classList.add('flatmode');
  stage.removeAttribute('tabindex'); stage.setAttribute('role', 'img'); stage.setAttribute('aria-label', 'Front view of the ornament. 3D is not showing.');
  $('turn').hidden = true; refreshFlat();
}
function hideFlat() {
  flatOn = false; flat.hidden = true; why.hidden = true; stage.classList.remove('flatmode');
  stage.tabIndex = 0; stage.setAttribute('role', 'application'); stage.setAttribute('aria-label', named(shape()));
  $('turn').hidden = false;
}
function refreshFlat() {
  if (!flatOn || !art) return;
  const next = URL.createObjectURL(new Blob([vector(art, shade, shape())], { type: 'image/svg+xml' }));
  flat.src = next; flat.hidden = false;
  if (flatUrl) URL.revokeObjectURL(flatUrl);
  flatUrl = next;
}

// ---- the art ----
let art = null, shade = '#ffffff', latest = 0, loading = false, exporting = false;
const color = $('color');

function dress() {
  // Three's async compiler retains the current materials until it resolves.
  // Queue the newest choice rather than disposing materials underneath it.
  if (compiling) { pendingDress = true; refreshFlat(); words(); return; }
  if (model) {
    if (built === shape()) reskin(model, surface(art, shade, chosen('finish'), shape()));
    else {
      // A new body for the shape, keeping the way it is turned.
      const turned = model.rotation.clone(), old = model;
      model = ornament(shape(), surface(art, shade, chosen('finish'), shape())); built = shape();
      model.rotation.copy(turned); holder.remove(old); dispose(old); holder.add(model);
      lift(); fitView();
      if (!flatOn) stage.setAttribute('aria-label', named(shape()));
    }
  }
  refreshFlat(); words(); redraw();
}

/** Compile current materials without blocking first draw on driver status reads. */
function prepareView() {
  if (preparation) return preparation;
  preparation = (async () => {
    do {
      pendingDress = false; compiling = true;
      let ready = false;
      try { ready = await warmRenderer(renderer, scene, camera, warmupAbort.signal); }
      catch (error) { console.warn('Shader warmup failed; using normal rendering.', error); ready = !lost; }
      finally { compiling = false; }
      if (!ready) return;
      if (pendingDress) dress();
    } while (pendingDress);
    renderReady = true; redraw();
    // The scheduled draw runs before this callback. Readiness is not just a
    // resolved compiler promise; visible artwork has had its first frame.
    await new Promise(requestAnimationFrame);
  })().finally(() => { preparation = null; });
  return preparation;
}

/** Everything on the page that depends on what is being made. */
function words() {
  if (!art) return;
  color.value = shade;
  $('status').textContent = `${title(art.name) || art.name}: your art is whole, on a color that fills the rest.${note()}`;
  $('dl-name').textContent = downloadLine(title(art.name), shape().noun, chosen('finish'));
}
const note = () => (art.left ? ' Parts that load from outside the file were left out.' : '');
const lock = () => { $('svg').disabled = $('glb').disabled = !art || loading || exporting; };

async function load(file, starter = null) {
  const mine = ++latest;
  loading = true; lock(); $('error').textContent = '';
  try {
    const next = await readArt(file);
    if (mine !== latest) return;
    art = next; shade = art.color;
    for (const b of starters) b.setAttribute('aria-pressed', String(b.dataset.svg === starter));
    $('made').hidden = false;
    dress();
    if (renderer && !renderReady) {
      await prepareView();
      if (mine !== latest) return;
    }
  } catch (e) {
    if (mine !== latest) return;
    $('error').textContent = e instanceof ArtError ? e.message : 'Something went wrong with this file. Try another SVG.';
    if (!(e instanceof ArtError)) console.error(e);
  } finally { if (mine === latest) { loading = false; lock(); } }
}

$('file').addEventListener('change', (e) => { const [f] = e.target.files; if (f) load(f); e.target.value = ''; });
document.querySelectorAll('[name=finish], [name=make]').forEach((k) => k.addEventListener('change', () => { if (art) dress(); }));
color.addEventListener('input', () => { shade = color.value; if (art) dress(); });

let over = 0;
const files = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', (e) => { if (files(e)) { e.preventDefault(); over++; $('drop').classList.add('on'); } });
addEventListener('dragover', (e) => { if (files(e)) e.preventDefault(); });
addEventListener('dragleave', (e) => { if (files(e) && --over <= 0) { over = 0; $('drop').classList.remove('on'); } });
addEventListener('drop', (e) => {
  if (!files(e)) return;
  e.preventDefault(); over = 0; $('drop').classList.remove('on');
  const list = e.dataTransfer.files;
  if (list.length > 1) { $('error').textContent = 'Drop one SVG at a time.'; return; }
  if (list[0]) load(list[0]);
});

// ---- the files to keep ----
const save = (blob, name) => {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
const state = () => [art, shade, chosen('finish'), shape()];
// A download must be what is on screen: if the art, color or finish changed while it was made, it is dropped.
const keep = (button, ext, make) => button.addEventListener('click', async () => {
  if (!art || loading || exporting) return;
  const before = state();
  exporting = true; lock(); $('error').textContent = '';
  try {
    const blob = await make(art, shade, before[2], before[3]), name = fileName(art.name, before[3].noun, ext);
    if (loading || state().some((v, i) => v !== before[i])) $('status').textContent = 'The download was skipped because the ornament changed while it was being made. Download again.';
    else { save(blob, name); $('status').textContent = `Downloaded ${name}.${note()}`; }
  } catch (e) { $('error').textContent = 'The file could not be made. Close other tabs and try again.'; console.error(e); }
  exporting = false; lock();
  // The button was disabled while the file was made; give focus back only if it has not gone anywhere else since.
  if (document.activeElement === document.body || document.activeElement === button) button.focus();
});
keep($('svg'), 'svg', async (a, c, f, s) => new Blob([vector(a, c, s)], { type: 'image/svg+xml' }));
keep($('glb'), 'glb', async (...args) => (await import('../lib/export.js')).glb(...args));

try { setUp(); } catch (e) {
  console.warn(e);
  showFlat('3D is not available here, so the flat front view is shown. Both downloads still work.');
}
// The samples to start from. Each loads like a file the visitor chose.
const SAMPLES = { snowflake, holly, 'candy-cane': candyCane, gift, bell, stocking, snowman, wreath };
const starters = [...document.querySelectorAll('[data-svg]')];
const start = (id) => load(new File([SAMPLES[id]], `${id}.svg`, { type: 'image/svg+xml' }), id);
for (const b of starters) b.addEventListener('click', () => start(b.dataset.svg));

// The "Merry Christmas" showcase: ornaments made with the tool, a different set on every load, hung on a Christmas tree. Their
// pictures load only when the section is near. Where motion is welcome and the screen is tall enough the section pins
// and the ornaments fall from the top of the tree onto their branches as the page scrolls (back up, they lift off again);
// otherwise, or if the tree or script fails, the page shows the finished tree with the ornaments already hung.
const made = document.querySelector('.show'), box = made.querySelector('.pinbox'), fir = made.querySelector('.fir'), sky = made.querySelector('.sky');
const PILE = { x: 0.5, y: 0.03, spread: 0.2 }, LAND = 0.7, SPAN = 0.3;
const phone = matchMedia('(max-width: 700px)'), welcome = matchMedia('(prefers-reduced-motion: no-preference)');
/**
 * Whether the section should pin. Phones in portrait pin from about 600px tall; the limit is lower once pinned, so a
 * browser toolbar showing or hiding mid-scroll never switches the mode back and forth.
 */
const wantsPin = (pinned) => {
  if (!welcome.matches) return false;
  if (innerWidth <= 700) return innerHeight > innerWidth && innerHeight >= (pinned ? 520 : 600);
  return innerHeight >= (pinned ? 600 : 640);
};
const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
let hung = [], noPicture = 0, treeW = 0, treeH = 0;

function fill() {
  const count = phone.matches ? 16 : spots.length, big = phone.matches ? 1.2 : 1;
  // Red, silver and gold stand out from the green; no two of one drawing side by side.
  const picks = shuffle(pool.filter((p) => p.tone !== 'pine'));
  const places = spots.slice(0, count).sort((a, b) => a.y - b.y);
  noPicture = 0;
  hung = places.map((spot, i) => {
    const p = picks[i % picks.length], li = document.createElement('li'), img = new Image();
    li.style.cssText = `--x:${spot.x};--y:${spot.y};--w:${(spot.w * big).toFixed(4)}`;
    img.src = `made/${p.file}`; img.alt = `${p.name} ${p.shape} ornament`; img.decoding = 'async';
    img.addEventListener('error', () => { li.hidden = true; if (++noPicture === hung.length) { failed = true; pin(); } });
    li.append(img);
    return { li, spot, order: i / Math.max(1, places.length - 1), from: [(Math.random() - 0.5) * 2, Math.random()], swing: (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.5) };
  });
  sky.replaceChildren(...hung.map((h) => h.li));
  measure(); paint();
}
const easeBack = (q) => { const c = 1.9; return 1 + (c + 1) * (q - 1) ** 3 + c * (q - 1) ** 2; };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
function measure() { const r = fir.getBoundingClientRect(); treeW = r.width; treeH = r.height; }
/** Puts every ornament where `p` (0 to 1 through the pinned scroll) says: gathered at the top, falling, or hung. */
function paint() {
  const pinned = made.classList.contains('pin');
  const p = pinned ? clamp01(-made.getBoundingClientRect().top / (made.offsetHeight - box.offsetHeight)) : 1;
  for (const h of hung) {
    const q = clamp01((p / LAND - h.order * (1 - SPAN)) / SPAN);
    if (q >= 1 || !pinned) { h.li.style.transform = ''; continue; }
    const e = easeBack(q), dx = (PILE.x + h.from[0] * PILE.spread - h.spot.x) * treeW, dy = (PILE.y + h.from[1] * 0.04 - h.spot.y) * treeH;
    h.li.style.transform = `translate3d(${(dx * (1 - e)).toFixed(1)}px,${(dy * (1 - e)).toFixed(1)}px,0) rotate(${(h.swing * Math.sin(q * Math.PI * 3) * (1 - q) * 0.35).toFixed(3)}rad) scale(${(0.55 + 0.45 * e).toFixed(3)})`;
  }
}
let queued = false;
const soon = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } };
function pin() {
  const on = !failed && wantsPin(made.classList.contains('pin'));
  made.classList.toggle('pin', on);
  measure(); paint();
}
let failed = false;
const treeArt = made.querySelector('.fir-art');
const broken = () => { failed = true; pin(); };
if (treeArt.complete && !treeArt.naturalWidth) broken(); else treeArt.addEventListener('error', broken);
welcome.addEventListener('change', pin);
addEventListener('resize', () => { if (made.classList.contains('pin') !== (!failed && wantsPin(made.classList.contains('pin')))) pin(); });
phone.addEventListener('change', () => { if (hung.length) fill(); });
new ResizeObserver(() => { measure(); soon(); }).observe(fir);
addEventListener('scroll', soon, { passive: true });
pin();
new IntersectionObserver(([near], watch) => { if (near.isIntersecting) { fill(); watch.disconnect(); } }, { rootMargin: '1600px 0px' }).observe(made);

// The footer: its title turns over when it comes into view, and its forms check their fields. They are not
// connected to a mail or newsletter service yet, so nothing is sent, and they say so.
const foot = document.querySelector('.foot');
new IntersectionObserver(([seen]) => foot.classList.toggle('over', seen.isIntersecting), { threshold: 0.6 }).observe(foot.querySelector('.flip-h'));
for (const form of foot.querySelectorAll('form[data-connect]')) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const said = form.querySelector('.said'), fields = [...form.elements].filter((f) => f.willValidate);
    for (const f of fields) f.setAttribute('aria-invalid', String(!f.checkValidity()));
    const wrong = fields.find((f) => !f.checkValidity());
    if (wrong) { said.textContent = wrong.type === 'email' && wrong.value ? 'Please enter a valid email address.' : 'Please fill in every field.'; wrong.focus(); return; }
    said.textContent = 'This form isn’t connected yet, so nothing was sent.';
  });
}

// The page opens on the snowflake.
start('snowflake');

// The maker keeps its art/export state while the independent tree workspace is open.
let decorator, openingTree = false;
const decoratorOptions = {
  getCustom: () => art && !loading ? { name: title(art.name) || 'Your ornament', data: { svgText: art.svgText, shape: chosen('make'), color: shade, shiny: chosen('finish') === 'shiny' } } : null,
  showMaker: () => { $('maker-tool').hidden = false; $('tree-open').hidden = false; if (renderer) fitView(); $('maker-tool').scrollIntoView({ block: 'start' }); }
};
$('tree-open').addEventListener('click', async () => {
  if (openingTree) return;
  openingTree = true; $('tree-open').disabled = true; $('tree-open').setAttribute('aria-busy', 'true');
  try {
    decorator ??= (await import('./tree-decorator.js')).setupDecorator(decoratorOptions);
    $('maker-tool').hidden = true; $('tree-open').hidden = true; decorator.open();
  } catch (error) {
    $('error').textContent = 'The tree could not open. Check your connection and try again.';
    console.error(error);
  } finally {
    openingTree = false; $('tree-open').disabled = false; $('tree-open').removeAttribute('aria-busy');
  }
});
