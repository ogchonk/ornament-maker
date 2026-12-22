// Repeatable end-to-end gate: builds, serves dist on a free 127.0.0.1 port, drives the page with
// agent-browser in its own named session, and cleans up (servers, session, temp files) on exit.
// Usage: npm run test:e2e
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { inspectGlb } from './glb-inspect.mjs';
import { title } from '../../src/lib/names.js';
import { SHAPES } from '../../src/lib/shapes.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const results = join(root, 'tests/results');
const downloads = join(results, 'downloads');
const session = `ornament-e2e-${process.pid}`;
const scratch = mkdtempSync(join(tmpdir(), 'ornament-e2e-'));
const NS = 'xmlns="http://www.w3.org/2000/svg"';

const ab = (args, input) => execFileSync('agent-browser', args, { env: { ...process.env, AGENT_BROWSER_SESSION: session }, input, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const page = (js) => {
  const out = ab(['eval', '--stdin'], js);
  let v = JSON.parse(out);
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* plain string result */ } }
  return v;
};
const waitFn = (js, label) => {
  try { ab(['wait', '--fn', js]); } catch (e) { throw new Error(`timed out waiting for: ${label ?? js}\n${e.stderr ?? e.message}`); }
};
const upload = (file) => ab(['upload', '#file', join(scratch, file)]);
const shown = (file, shape = 'bauble') => `${title(file)} ${shape} ornament`;
/** The named file is on show, nothing is loading, and both downloads are ready. */
const ready = (file, shape) => waitFn(`document.getElementById('dl-name').textContent.startsWith(${JSON.stringify(shown(file, shape))}) && !document.getElementById('svg').disabled && !document.getElementById('glb').disabled`, `${file} shown and ready`);
const urlsRequested = () => ab(['network', 'requests']).split('\n').map((l) => /(?:GET|POST|PUT|HEAD)\s+(\S+)/.exec(l)?.[1]).filter(Boolean);

/** Requests that did not come back with a success, other than the page's own in-memory pictures. */
const failedRequests = () => ab(['network', 'requests']).split('\n').filter((l) => /\sGET\s|\sPOST\s/.test(l) && !/\s(blob|data):/.test(l) && !/\s(200|204|304)$/.test(l));
const pickShape = (shape) => {
  page(`(() => { document.querySelector('[name=make][value=${shape}]').click(); return 1; })()`);
  waitFn(`document.getElementById('dl-name').textContent.includes(' ${shape} ornament')`, `${shape} chosen`);
};
/** Where a square piece of art that fills its box lands on a shape, in ball units. */
const artRect = (shape) => { const r = SHAPES[shape].place({ x: 0, y: 0, w: 100, h: 100 }); return { cx: (r.x + r.w / 2 - 600) / 540, cy: (600 - (r.y + r.h / 2)) / 540, half: r.w / 2 / 540 }; };
/** Saves a download from the page; the button is scrolled into view first, as the browser clicks where it is on screen. */
const grab = (button, path) => {
  page(`(() => { document.querySelector(${JSON.stringify(button)}).scrollIntoView({ block: 'center' }); return 1; })()`);
  ab(['download', button, path]);
};
const outcomes = [];
let home = () => {};
async function check(name, fn) {
  try { await fn(); outcomes.push([name, true]); console.log(`PASS  ${name}`); } catch (e) { outcomes.push([name, false, e]); console.log(`FAIL  ${name}\n      ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n      ')}`); }
}

// Servers run in child processes: the synchronous browser calls below would otherwise block an in-process server.
function startServer(folder) {
  const port = execFileSync('ports', ['next'], { cwd: root, encoding: 'utf8' }).trim();
  assert.match(port, /^\d+$/, 'ports next must return a port number');
  assert.ok(Number(port) >= 1 && Number(port) <= 65535, 'allocated port must be valid');
  const child = spawn('node', [join(root, 'src/scripts/serve.mjs'), port, folder], { stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise((ok, fail) => {
    child.once('error', fail);
    child.stdout.once('data', (d) => ok({ url: String(d).trim(), close: async () => { child.kill(); } }));
  });
}

const SPREAD = ['orientation-f', 'wide', 'tall', 'square', 'ring-logo', 'half-clear', 'plain-flag', 'swallowtail', 'other-heart', 'no-size', 'iconify', 'style-classes', 'style-bleed', 'use-symbol', 'text', 'mask', 'filter', 'mm-size', 'mismatch', 'bg-root', 'hostile', 'hostile-more'];
const servers = [];
let exitCode = 0;
try {
  execFileSync('node', ['src/scripts/build.mjs'], { cwd: root, stdio: 'ignore' });
  rmSync(results, { recursive: true, force: true });
  mkdirSync(downloads, { recursive: true });

  // Inputs the browser can read (it cannot read the project volume directly).
  for (const f of readdirSync(join(root, 'tests/fixtures'))) copyFileSync(join(root, 'tests/fixtures', f), join(scratch, f));
  const circle = (fill) => `<svg ${NS} viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="${fill}"/></svg>`;
  writeFileSync(join(scratch, 'slow-one.svg'), circle('#aa0000'));
  writeFileSync(join(scratch, 'quick-two.svg'), circle('#0000aa'));
  writeFileSync(join(scratch, 'oversized.svg'), `<svg ${NS} viewBox="0 0 10 10"><rect width="5" height="5"/>${' '.repeat(11 * 1024 * 1024)}</svg>`);
  writeFileSync(join(scratch, 'notsvg.txt'), 'hello');
  writeFileSync(join(scratch, 'no-xmlns.svg'), '<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>');
  writeFileSync(join(scratch, 'while-lost.svg'), `<svg ${NS} viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>`);

  const app = await startServer(join(root, 'dist'));
  servers.push(app);
  const harnessDir = join(scratch, 'harness');
  mkdirSync(harnessDir);
  await build({ entryPoints: [join(root, 'tests/e2e/glb-render.js')], bundle: true, format: 'esm', outfile: join(harnessDir, 'harness.js'), logLevel: 'error' });
  copyFileSync(join(root, 'tests/e2e/glb-render.html'), join(harnessDir, 'index.html'));
  const harness = await startServer(harnessDir);
  servers.push(harness);
  const origin = new URL(app.url).origin;

  ab(['set', 'viewport', '1440', '900']);
  ab(['set', 'media', 'light', 'reduced-motion']);
  ab(['network', 'requests', '--clear']);
  ab(['console', '--clear']);
  ab(['open', app.url]);

  home = () => {
    ab(['open', app.url]);
    waitFn("document.getElementById('dl-name').textContent === 'Snowflake bauble ornament, shiny' && !document.getElementById('svg').disabled", 'example ready');
  };
  await check('the example loads on start with both downloads ready', async () => {
    waitFn("document.getElementById('dl-name').textContent === 'Snowflake bauble ornament, shiny' && !document.getElementById('svg').disabled", 'example ready');
    assert.equal(page("document.getElementById('error').textContent"), '');
    ab(['screenshot', join(results, 'desktop-1440-example.png')]);
  });

  await check('SVG and GLB downloads: structure, safety, ids and artwork orientation (independent parse)', async () => {
    upload('orientation-f.svg');
    ready('orientation-f.svg');
    ab(['screenshot', join(results, 'desktop-1440-orientation-f.png')]);
    grab('#svg', join(downloads, 'orientation-f.svg'));
    grab('#glb', join(downloads, 'orientation-f.glb'));
    const svg = readFileSync(join(downloads, 'orientation-f.svg'), 'utf8');
    assert.doesNotMatch(svg.replaceAll('xmlns="http://www.w3.org/2000/svg"', ''), /<image|<script|foreignObject|https?:|javascript:|\son\w+=/i);
    const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), `reference ${ref} resolves`);
    for (const id of ['orn-body', 'orn-cap', 'orn-loop', 'orn-art']) assert.ok(ids.includes(id), id);
    assert.ok((svg.match(/<(rect|path)\b/g) ?? []).length >= 5, 'the art is still vector shapes');
    const g = inspectGlb(join(downloads, 'orientation-f.glb'), results, artRect('bauble'));
    assert.deepEqual(g.parts, ['Bauble body', 'Cap', 'Hanging loop']);
    assert.equal(g.buffersExternal, 0);
    assert.ok(g.images.length >= 1 && g.images.every((i) => i.embedded && i.mime === 'image/png' && !i.uri), 'every texture is a PNG inside the file');
    const near = (a, b) => a.every((c, i) => Math.abs(c - b[i]) < 8);
    assert.ok(near(g.corners.tl.rgba.slice(0, 3), [227, 32, 46]), `top-left is red ${g.corners.tl.rgba}`);
    assert.ok(near(g.corners.tr.rgba.slice(0, 3), [26, 80, 216]), `top-right is blue ${g.corners.tr.rgba}`);
    assert.ok(near(g.corners.bl.rgba.slice(0, 3), [242, 183, 0]), `bottom-left is yellow ${g.corners.bl.rgba}`);
    assert.ok(near(g.corners.br.rgba.slice(0, 3), [17, 17, 17]), `bottom-right is black ${g.corners.br.rgba}`);
  });

  const compare = (fixture, shape) => check(`the 3D model matches the downloaded SVG (${fixture}, ${shape}), under 1% differing pixels`, async () => {
    const tag = shape === 'bauble' ? fixture : `${fixture}-${shape}`;
    // Each comparison starts from a fresh page, so one failing never leaves the next on the wrong one.
    if (shape !== 'bauble' || fixture !== 'orientation-f') home();
    if (shape !== 'bauble' || fixture !== 'orientation-f') {
      upload(`${fixture}.svg`);
      ready(`${fixture}.svg`);
      if (shape !== 'bauble') pickShape(shape);
      grab('#svg', join(downloads, `${tag}.svg`));
      grab('#glb', join(downloads, `${tag}.glb`));
    }
    if (fixture === 'orientation-f' && shape !== 'bauble') {
      const g = inspectGlb(join(downloads, `${tag}.glb`), undefined, artRect(shape));
      const near = (a, b) => a.every((c, i) => Math.abs(c - b[i]) < 8);
      assert.deepEqual(g.parts, [SHAPES[shape].part, 'Cap', 'Hanging loop']);
      assert.ok(near(g.corners.tl.rgba.slice(0, 3), [227, 32, 46]), `${shape} top-left is red ${g.corners.tl.rgba}`);
      assert.ok(near(g.corners.tr.rgba.slice(0, 3), [26, 80, 216]), `${shape} top-right is blue ${g.corners.tr.rgba}`);
      assert.ok(near(g.corners.bl.rgba.slice(0, 3), [242, 183, 0]), `${shape} bottom-left is yellow ${g.corners.bl.rgba}`);
      assert.ok(near(g.corners.br.rgba.slice(0, 3), [17, 17, 17]), `${shape} bottom-right is black ${g.corners.br.rgba}`);
    }
    copyFileSync(join(downloads, `${tag}.glb`), join(harnessDir, 'm.glb'));
    copyFileSync(join(downloads, `${tag}.svg`), join(harnessDir, 'm.svg'));
    ab(['open', `${harness.url}?glb=m.glb&svg=m.svg&shape=${shape}&v=${tag}`]);
    waitFn("document.title === 'done'", 'harness finished');
    const r = page('JSON.stringify(window.__result)');
    assert.ok(r.fraction < 0.01, `${tag}: ${(r.fraction * 100).toFixed(2)}% differ`);
    assert.deepEqual(r.parts.map((p) => p.name), [SHAPES[shape].part.replace(' ', '_'), 'Cap', 'Hanging_loop']);
    if (fixture === 'orientation-f') ab(['screenshot', join(results, `glb-vs-svg-orientation-f-${shape}.png`)]);
    home();
  });
  for (const fixture of SPREAD) await compare(fixture, 'bauble');
  for (const shape of ['star', 'tree']) for (const fixture of ['orientation-f', 'wide', 'tall', 'square', 'iconify', 'text', 'hostile-more']) await compare(fixture, shape);

  await check('art that sets its size in em, mm or a mismatched width, and art with no size, draws', async () => {
    for (const f of ['iconify.svg', 'mm-size.svg', 'mismatch.svg', 'no-size.svg']) {
      upload(f);
      ready(f);
      assert.equal(page("document.getElementById('error').textContent"), '', f);
    }
    const star = readFileSync(join(downloads, 'iconify.svg'), 'utf8');
    assert.match(star, /currentColor/, 'currentColor kept as the file wrote it');
  });

  await check('refused files: a plain message, the last ornament kept, downloads still ready', async () => {
    home();
    upload('orientation-f.svg');
    ready('orientation-f.svg');
    const before = page("document.getElementById('dl-name').textContent");
    for (const f of ['blank.svg', 'broken.svg', 'photo.png', 'notsvg.txt', 'oversized.svg', 'no-xmlns.svg']) {
      upload(f);
      waitFn("document.getElementById('error').textContent.length > 0 && !document.getElementById('svg').disabled", `error for ${f}`);
      const s = page("JSON.stringify({ err: document.getElementById('error').textContent, now: document.getElementById('dl-name').textContent, glb: !document.getElementById('glb').disabled })");
      assert.equal(s.now, before, `${f}: last ornament kept`);
      assert.ok(s.glb, `${f}: downloads available`);
      assert.ok(s.err.length > 30 && !/undefined|\[object|Error:/.test(s.err), `${f}: message is plain: ${s.err}`);
    }
    ab(['screenshot', join(results, 'desktop-1440-error.png')]);
  });

  await check('hostile files load cleaned: the page makes no outside request and runs nothing', async () => {
    home();
    ab(['open', app.url]);
    waitFn("document.getElementById('dl-name').textContent === 'Snowflake bauble ornament, shiny'", 'example');
    ab(['network', 'requests', '--clear']);
    for (const f of ['hostile.svg', 'hostile-more.svg', 'hostile-ns.svg', 'hostile-css.svg']) {
      upload(f);
      ready(f);
      assert.equal(page("document.getElementById('error').textContent"), '', f);
      const say = page("document.getElementById('status').textContent");
      assert.match(say, /left out/i, `${f}: says what was left out`);
      grab('#svg', join(downloads, f));
    }
    assert.equal(page('String(window.__hit)'), 'undefined');
    const urls = urlsRequested();
    assert.ok(urls.length > 0);
    for (const u of urls) assert.ok(u.startsWith(origin) || u.startsWith(`blob:${origin}`), `unexpected request: ${u}`);
    ab(['screenshot', join(results, 'desktop-1440-hostile.png')]);
  });

  await check('a downloaded hostile SVG, opened as its own page, runs nothing and requests nothing', async () => {
    for (const f of ['hostile.svg', 'hostile-more.svg', 'hostile-ns.svg', 'hostile-css.svg']) {
      const text = readFileSync(join(downloads, f), 'utf8');
      assert.doesNotMatch(text, /4299|javascript:|@import|<script|foreignObject|iframe|<meta[ />]|<object|<embed|leak|\son[a-z]+=/i, f);
      copyFileSync(join(downloads, f), join(harnessDir, 'own.svg'));
      ab(['open', `${harness.url}own.svg`]);
      ab(['network', 'requests', '--clear']);
      ab(['open', `${harness.url}own.svg`]);
      page('new Promise((r) => setTimeout(() => r(true), 700))');
      const r = page(`JSON.stringify({ hit: String(window.__hit), bad: document.querySelectorAll('script, foreignObject, iframe, object, embed, meta').length, handlers: [...document.querySelectorAll('*')].filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name))).length,
        outside: [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes]).filter((a) => /href$/i.test(a.name) && !/^(#|data:image\\/)/.test(a.value)).length, shapes: document.querySelectorAll('#orn-art rect, #orn-art circle').length })`);
      assert.deepEqual({ hit: r.hit, bad: r.bad, handlers: r.handlers, outside: r.outside }, { hit: 'undefined', bad: 0, handlers: 0, outside: 0 }, f);
      assert.ok(r.shapes > 0, `${f}: the drawing survived`);
      const urls = urlsRequested().filter((u) => !u.startsWith(harness.url) && !u.startsWith('data:image/'));
      assert.deepEqual(urls, [], `${f}: requests outside the page`);
      assert.ok(!urlsRequested().some((u) => /4299|leak/.test(u)));
    }
    ab(['open', app.url]);
    waitFn("document.getElementById('dl-name').textContent === 'Snowflake bauble ornament, shiny'", 'example back');
  });

  await check('art ids and style rules stay apart from the ornament, in the SVG download', async () => {
    home();
    for (const f of ['use-symbol', 'style-bleed']) {
      upload(`${f}.svg`);
      ready(`${f}.svg`);
      grab('#svg', join(downloads, `${f}.svg`));
    }
    const sym = readFileSync(join(downloads, 'use-symbol.svg'), 'utf8');
    assert.match(sym, /id="art-dot"/); assert.match(sym, /href="#art-dot"/); assert.match(sym, /url\(#art-fade\)/);
    assert.doesNotMatch(sym, /id="dot"|href="#dot"|url\(#fade\)/);
    const bleed = readFileSync(join(downloads, 'style-bleed.svg'), 'utf8');
    for (const rule of bleed.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1].split('}').filter((r) => r.trim())) assert.ok(rule.trim().startsWith('#orn-art'), `unscoped rule: ${rule}`);
    copyFileSync(join(downloads, 'style-bleed.svg'), join(harnessDir, 'own.svg'));
    ab(['open', `${harness.url}own.svg`]);
    const r = page(`JSON.stringify({ body: getComputedStyle(document.getElementById('orn-body')).fill, cap: getComputedStyle(document.getElementById('orn-cap')).fill, loop: getComputedStyle(document.getElementById('orn-loop')).stroke, root: getComputedStyle(document.documentElement).opacity,
      art: getComputedStyle(document.querySelector('#orn-art circle')).fill })`);
    assert.doesNotMatch(r.body, /0, 255, 0/); assert.equal(r.cap, 'rgb(217, 164, 65)'); assert.equal(r.loop, 'rgb(217, 164, 65)'); assert.equal(r.root, '1');
    assert.equal(r.art, 'rgb(0, 255, 0)', 'the art keeps its own rules');
    ab(['open', app.url]);
    waitFn("document.getElementById('dl-name').textContent === 'Snowflake bauble ornament, shiny'", 'example back');
  });

  await check('switching shape keeps the art, color and finish; names follow the shape', async () => {
    home();
    upload('orientation-f.svg');
    ready('orientation-f.svg');
    page(`(() => { document.querySelector('[name=finish][value=matte]').click(); const c = document.getElementById('color'); c.value = '#2244aa'; c.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    waitFn("document.getElementById('dl-name').textContent === 'Orientation F bauble ornament, matte'", 'matte and blue set');
    for (const shape of ['star', 'tree', 'bauble']) {
      pickShape(shape);
      const r = page(`(async () => {
        const saved = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { saved.push(this.download); };
        const until = async (cond) => { const t0 = performance.now(); while (!cond()) { if (performance.now() - t0 > 20000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 10)); } };
        document.getElementById('svg').click(); await until(() => saved.length === 1);
        document.getElementById('glb').click(); await until(() => saved.length === 2);
        HTMLAnchorElement.prototype.click = click;
        return JSON.stringify({ saved, color: document.getElementById('color').value, finish: document.querySelector('[name=finish]:checked').value, line: document.getElementById('dl-name').textContent,
          label: document.getElementById('stage').getAttribute('aria-label'), error: document.getElementById('error').textContent, status: document.getElementById('status').textContent });
      })()`);
      assert.deepEqual(r.saved, [`orientation-f-${shape}-ornament.svg`, `orientation-f-${shape}-ornament.glb`]);
      assert.equal(r.color, '#2244aa'); assert.equal(r.finish, 'matte'); assert.equal(r.error, '');
      assert.equal(r.line, `Orientation F ${shape} ornament, matte`);
      assert.ok(r.label.startsWith(SHAPES[shape].label), r.label);
      ab(['screenshot', join(results, `desktop-1440-shape-${shape}.png`)]);
    }
  });

  await check('every sample loads, marks itself pressed and clears the error', async () => {
    home();
    const ids = page("JSON.stringify([...document.querySelectorAll('[data-svg]')].map((b) => b.dataset.svg))");
    assert.equal(ids.length, 8);
    for (const id of ids) {
      page(`(() => { document.querySelector('[data-svg=${id}]').click(); return 1; })()`);
      waitFn(`document.getElementById('dl-name').textContent.startsWith(${JSON.stringify(title(id))} + ' ') && document.querySelector('[data-svg=${id}]').getAttribute('aria-pressed') === 'true' && !document.getElementById('svg').disabled`, `sample ${id}`);
      assert.equal(page("document.getElementById('error').textContent"), '', id);
      assert.equal(page("JSON.stringify(document.querySelectorAll('[data-svg][aria-pressed=true]').length)"), 1);
    }
    for (const shape of ['star', 'tree', 'bauble']) { pickShape(shape); ab(['screenshot', join(results, `desktop-1440-sample-${shape}.png`)]); }
  });

  await check('every section is present, in order, and loads its pictures without a failed request', async () => {
    home();
    ab(['network', 'requests', '--clear']);
    page(`(async () => { document.querySelector('.show').scrollIntoView(); const t0 = performance.now(); while (!document.querySelectorAll('.sky img').length) { if (performance.now() - t0 > 10000) throw new Error('no showcase'); await new Promise((r) => setTimeout(r, 20)); } return 1; })()`);
    waitFn("[...document.querySelectorAll('.sky img')].every((i) => i.complete && i.naturalWidth > 0)", 'showcase pictures loaded');
    ab(['screenshot', join(results, 'desktop-1440-showcase.png')]);
    const r = page(`(() => {
      const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
      const order = ['.garland', '.head', '.tool', '.show', '.open', '.foot'].map((s) => q(s).getBoundingClientRect().top + scrollY);
      const li = q('.garland li');
      return JSON.stringify({ order, sorted: order.every((v, i) => !i || v > order[i - 1]),
        garland: { hidden: q('.garland').getAttribute('aria-hidden'), count: all('.garland li').length, anim: getComputedStyle(li).animationName, size: li.getBoundingClientRect().width },
        samples: all('.samples button').length, pressed: all('.samples [aria-pressed]').length, showcase: all('.sky li').length, h2: [q('.show h2 img').alt, q('.open h2').textContent],
        github: q('.gh').href, lines: all('.open li').length, foot: { face: !!q('.foot .face'), flip: !!q('.flip-h'), forms: all('.foot form').length, bni: !!q('.bni img'), pills: all('.pill').length, legal: !!q('.legal'), lead: !!q('.lead') },
        shapes: all('#shapes input').map((i) => i.value), shapesHidden: q('#shapes').hidden, imgsAlt: all('.sky img').every((i) => i.alt.length > 5), reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        skyShown: all('.sky li').every((e) => getComputedStyle(e).translate === '0px' || getComputedStyle(e).translate === '0px 0px' || getComputedStyle(e).translate === 'none') });
    })()`);
    assert.ok(r.sorted, `sections out of order: ${r.order}`);
    assert.equal(r.garland.hidden, 'true'); assert.ok(r.garland.count >= 20 && r.garland.size > 10);
    assert.equal(r.garland.anim, 'none', 'the garland is still under reduced motion');
    assert.equal(r.samples, 8); assert.equal(r.pressed, 8);
    assert.ok(r.showcase >= 12 && r.imgsAlt && r.skyShown, 'showcase hangs, still, with described pictures');
    assert.deepEqual(r.h2, ['Merry Christmas', 'Free. Private. Open.']);
    assert.equal(r.github, 'https://github.com/ogchonk/ornament-maker'); assert.equal(r.lines, 3);
    assert.deepEqual(r.foot, { face: true, flip: true, forms: 2, bni: true, pills: 2, legal: true, lead: true });
    assert.deepEqual(r.shapes, ['bauble', 'star', 'tree']); assert.equal(r.shapesHidden, false);
    for (const [name, sel] of [['open', '.open'], ['footer', '.foot']]) {
      page(`(() => { document.querySelector('${sel}').scrollIntoView(); return 1; })()`);
      page('new Promise((r) => setTimeout(() => r(true), 1100))');
      ab(['screenshot', join(results, `desktop-1440-${name}.png`)]);
    }
    assert.deepEqual(failedRequests(), []);
  });

  await check('the footer forms check their fields, say nothing was sent, and make no request', async () => {
    home();
    ab(['network', 'requests', '--clear']);
    const r = page(`(async () => {
      const out = [];
      for (const form of document.querySelectorAll('.foot form')) {
        const said = form.querySelector('.said');
        form.requestSubmit(); out.push(said.textContent);
        for (const f of form.elements) if (f.willValidate) f.value = f.type === 'email' ? 'a@example.com' : 'hello';
        form.requestSubmit(); out.push(said.textContent);
      }
      await new Promise((r) => setTimeout(r, 400));
      return JSON.stringify({ out, url: location.href });
    })()`);
    assert.deepEqual(r.out.filter((_, i) => i % 2 === 0), ['Please fill in every field.', 'Please fill in every field.']);
    assert.deepEqual(r.out.filter((_, i) => i % 2 === 1), ['This form isn’t connected yet, so nothing was sent.', 'This form isn’t connected yet, so nothing was sent.']);
    assert.ok(r.url.startsWith(origin) && !r.url.includes('?'), 'the page did not navigate');
    assert.deepEqual(urlsRequested(), [], 'no request was made');
  });

  await check('overlapping selections: downloads locked while loading, and a stale result never replaces the latest', async () => {
    home();
    const r = page(`(async () => {
      const input = document.getElementById('file');
      const line = () => document.getElementById('dl-name').textContent;
      const disabled = () => document.getElementById('svg').disabled || document.getElementById('glb').disabled;
      const until = async (cond, ms = 15000) => { const t0 = performance.now(); while (!cond()) { if (performance.now() - t0 > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 10)); } };
      const names = []; new MutationObserver(() => names.push(line())).observe(document.getElementById('dl-name'), { childList: true, characterData: true, subtree: true });
      const readText = File.prototype.text; let slowReadAt = 0;
      File.prototype.text = function () { const p = readText.call(this); return this.name.startsWith('slow') ? new Promise((res) => setTimeout(() => p.then((t) => { slowReadAt = performance.now(); res(t); }), 1200)) : p; };
      const pick = (name, text) => { const dt = new DataTransfer(); dt.items.add(new File([text], name, { type: 'image/svg+xml' })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
      const c = (f) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="' + f + '"/></svg>';
      pick('slow-one.svg', c('#aa0000')); const afterFirst = disabled();
      pick('quick-two.svg', c('#0000aa')); const afterSecond = disabled();
      await until(() => line().startsWith('Quick Two') && !disabled());
      const quickShownAt = performance.now();
      await until(() => slowReadAt > 0);
      await new Promise((r) => setTimeout(r, 400));
      File.prototype.text = readText;
      return JSON.stringify({ afterFirst, afterSecond, slowFinishedAfterQuick: slowReadAt > quickShownAt, names, final: line(), enabled: !disabled() });
    })()`);
    assert.ok(r.afterFirst && r.afterSecond, 'downloads disabled while loading');
    assert.ok(r.slowFinishedAfterQuick, 'the stale file really finished after the latest was shown');
    assert.ok(!r.names.some((n) => n.startsWith('Slow One')), `stale art was never shown: ${r.names}`);
    assert.match(r.final, /^Quick Two bauble ornament/);
    assert.ok(r.enabled);
  });

  await check('overlapping export: a GLB started for the old look is dropped when the color changes', async () => {
    home();
    upload('quick-two.svg');
    ready('quick-two.svg');
    const r = page(`(async () => {
      const disabled = () => document.getElementById('svg').disabled || document.getElementById('glb').disabled;
      const until = async (cond, ms = 20000) => { const t0 = performance.now(); while (!cond()) { if (performance.now() - t0 > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 10)); } };
      const saved = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { saved.push(this.download); };
      const toBlob = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (...a) { setTimeout(() => toBlob.apply(this, a), 1000); };
      const status = () => document.getElementById('status').textContent;
      document.getElementById('glb').click();
      const duringExport = disabled();
      const color = document.getElementById('color'); color.value = '#00aa00'; color.dispatchEvent(new Event('input', { bubbles: true }));
      await until(() => status().startsWith('The download was skipped'));
      const out = { duringExport, savedAfterSkip: saved.slice(), enabled: !disabled() };
      document.getElementById('glb').click();
      await until(() => saved.length === 1 && status().startsWith('Downloaded'));
      HTMLAnchorElement.prototype.click = click; HTMLCanvasElement.prototype.toBlob = toBlob;
      return JSON.stringify({ ...out, savedLater: saved, finalStatus: status() });
    })()`);
    assert.ok(r.duringExport, 'downloads disabled during export');
    assert.deepEqual(r.savedAfterSkip, [], 'nothing was saved for the old look');
    assert.ok(r.enabled, 'buttons usable again after the skip');
    assert.deepEqual(r.savedLater, ['quick-two-bauble-ornament.glb']);
  });

  await check('a file dropped on the page is loaded', async () => {
    home();
    const r = page(`(async () => {
      const dt = new DataTransfer(); dt.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#118833"/></svg>'], 'dropped.svg', { type: 'image/svg+xml' }));
      window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
      const overlay = document.getElementById('drop').classList.contains('on');
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      const t0 = performance.now(); while (!document.getElementById('dl-name').textContent.startsWith('Dropped')) { if (performance.now() - t0 > 10000) throw new Error('not loaded'); await new Promise((r) => setTimeout(r, 20)); }
      return JSON.stringify({ overlay, after: document.getElementById('drop').classList.contains('on') });
    })()`);
    assert.ok(r.overlay && !r.after);
  });

  await check('WebGL context loss: message and flat view, downloads work, art can change, 3D returns on restore', async () => {
    home();
    upload('orientation-f.svg');
    ready('orientation-f.svg');
    const lost = page(`(async () => {
      const until = async (cond, ms = 15000) => { const t0 = performance.now(); while (!cond()) { if (performance.now() - t0 > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 10)); } };
      const canvas = document.querySelector('#stage canvas');
      const ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
      const flat = document.getElementById('flat');
      ext.loseContext();
      await until(() => !flat.hidden);
      window.__ext = ext; window.__flatBefore = flat.src;
      return JSON.stringify({ message: document.querySelector('#stage p').textContent, flatShown: flat.src.startsWith('blob:'), canvasShown: getComputedStyle(canvas).visibility, enabled: !document.getElementById('svg').disabled && !document.getElementById('glb').disabled });
    })()`);
    assert.match(lost.message, /paused/);
    assert.ok(lost.flatShown && lost.enabled);
    ab(['screenshot', join(results, 'desktop-1440-context-lost.png')]);

    upload('while-lost.svg');
    ready('while-lost.svg');
    const during = page(`(async () => {
      const flat = document.getElementById('flat');
      await flat.decode();
      const c = document.createElement('canvas'); c.width = flat.naturalWidth; c.height = flat.naturalHeight;
      const ctx = c.getContext('2d'); ctx.drawImage(flat, 0, 0);
      const px = Array.from(ctx.getImageData(Math.round(c.width / 2), Math.round(c.height * 0.586), 1, 1).data);
      return JSON.stringify({ changed: flat.src !== window.__flatBefore, centre: px, stillLost: !document.querySelector('#stage p').hidden });
    })()`);
    assert.ok(during.changed && during.stillLost, 'the flat view follows a new file while lost');
    assert.deepEqual(during.centre.slice(0, 3), [18, 52, 86], 'the flat view shows the new art');
    grab('#glb', join(downloads, 'while-lost.glb'));
    grab('#svg', join(downloads, 'while-lost.svg'));
    const g = inspectGlb(join(downloads, 'while-lost.glb'));
    assert.ok(g.corners.tl.rgba.slice(0, 3).every((c, i) => Math.abs(c - [18, 52, 86][i]) < 6), 'a GLB made while lost holds the new art');
    assert.match(readFileSync(join(downloads, 'while-lost.svg'), 'utf8'), /#123456/);

    page(`(async () => { window.__ext.restoreContext(); const t0 = performance.now(); while (!document.querySelector('#stage p').hidden) { if (performance.now() - t0 > 15000) throw new Error('not restored'); await new Promise((r) => setTimeout(r, 10)); } return 'ok'; })()`);
    const back = page("JSON.stringify({ flatHidden: document.getElementById('flat').hidden, enabled: !document.getElementById('svg').disabled })");
    assert.ok(back.flatHidden && back.enabled);
    page('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    ab(['screenshot', join(results, 'desktop-1440-context-restored.png')]);
  });

  await check('mobile 390x844: no sideways scroll, keys turn the ornament, Home resets', async () => {
    ab(['set', 'viewport', '390', '844']);
    ab(['open', app.url]);
    waitFn("document.getElementById('dl-name').textContent === 'Snowflake bauble ornament, shiny'", 'example');
    assert.equal(page('JSON.stringify(document.documentElement.scrollWidth > document.documentElement.clientWidth)'), false, 'no horizontal overflow at 390px');
    ab(['screenshot', join(results, 'mobile-390-example.png')]);
    ab(['focus', '#stage']);
    for (let i = 0; i < 5; i++) ab(['press', 'ArrowRight']);
    ab(['screenshot', join(results, 'mobile-390-rotated.png')]);
    ab(['press', 'Home']);
    ab(['screenshot', join(results, 'mobile-390-reset.png')]);
    ab(['scroll', 'down', '700']);
    ab(['screenshot', join(results, 'mobile-390-controls.png')]);
    ab(['set', 'viewport', '1440', '900']);
  });

  await check('mobile 390x844: every section fits the width, all three shapes show', async () => {
    ab(['set', 'viewport', '390', '844']);
    home();
    for (const shape of ['star', 'tree']) { pickShape(shape); ab(['screenshot', join(results, `mobile-390-shape-${shape}.png`)]); }
    page(`(async () => { document.querySelector('.show').scrollIntoView(); const t0 = performance.now(); while (![...document.querySelectorAll('.sky img')].length || ![...document.querySelectorAll('.sky img')].every((i) => i.complete && i.naturalWidth)) { if (performance.now() - t0 > 10000) throw new Error('no showcase'); await new Promise((r) => setTimeout(r, 20)); } return 1; })()`);
    for (const [name, sel] of [['showcase', '.show'], ['open', '.open'], ['footer', '.foot']]) {
      page(`(() => { document.querySelector('${sel}').scrollIntoView(); return 1; })()`);
      page('new Promise((r) => setTimeout(() => r(true), 1100))');
      ab(['screenshot', join(results, `mobile-390-${name}.png`)]);
    }
    const fits = page(`JSON.stringify({ doc: document.documentElement.scrollWidth <= innerWidth, wide: ['.garland', '.head', '.tool', '.panel', '.samples', '.show', '.open', '.foot', '.ways', '.legal', '.keep'].filter((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }) })`);
    assert.ok(fits.doc, 'no sideways scroll'); assert.deepEqual(fits.wide, []);
    ab(['set', 'viewport', '1440', '900']);
  });

  // The tree section. The browser runs with reduced motion on for the rest of the suite, so these switch it as needed.
  const treeOpen = (w, h, motion) => {
    ab(['set', 'viewport', String(w), String(h)]);
    ab(['set', 'media', 'light', motion ? 'no-preference' : 'reduced-motion']);
    ab(['open', app.url]);
    ab(['set', 'viewport', String(w), String(h)]);
    page(`(() => { document.querySelector('.show').scrollIntoView(); return 1; })()`);
    waitFn("document.querySelectorAll('.sky li').length > 0 && [...document.querySelectorAll('.sky img')].every((i) => i.complete && i.naturalWidth > 0)", 'tree ornaments loaded');
  };
  /** Scrolls to `f` (0 to 1) through the pinned stretch and reports where everything is. */
  const treeAt = (f) => page(`(async () => {
    const s = document.querySelector('.show'), box = s.querySelector('.pinbox'), run = s.offsetHeight - box.offsetHeight, top = s.getBoundingClientRect().top + scrollY;
    scrollTo(0, top + run * ${f});
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120))));
    const rect = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const lis = [...s.querySelectorAll('.sky li')].filter((l) => !l.hidden);
    return JSON.stringify({ pin: s.classList.contains('pin'), run, vh: innerHeight, vw: innerWidth, scrollW: document.documentElement.scrollWidth,
      h2: rect(s.querySelector('h2')), fir: rect(s.querySelector('.fir')),
      moved: lis.filter((l) => l.style.transform !== '').length, orn: lis.map((l) => rect(l)) });
  })()`);
  const hits = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  const finished = (st, label) => {
    const slack = 2;
    for (const [i, o] of st.orn.entries()) {
      assert.ok(!hits(o, st.h2), `${label}: ornament ${i} covers the heading`);
      assert.ok(o.l >= st.fir.l - slack && o.r <= st.fir.r + slack && o.t >= st.fir.t - slack && o.b <= st.fir.b + slack, `${label}: ornament ${i} is off the tree`);
    }
    assert.ok(st.scrollW <= st.vw, `${label}: sideways scroll`);
  };
  for (const [w, h] of [[1440, 900], [390, 844], [390, 664], [375, 600]]) {
    await check(`tree ${w}x${h}: pinned; ornaments gather, fall and hang clear of the text; scrolling back lifts them`, async () => {
      treeOpen(w, h, true);
      const start = treeAt(0);
      const lettering = page(`(() => { const i = document.querySelector('.show h2 img'), r = i.getBoundingClientRect(); return JSON.stringify({ ok: i.complete && i.naturalWidth > 0, w: r.width, ratio: r.width / r.height }); })()`);
      assert.ok(lettering.ok && lettering.w >= Math.min(w * 0.85, 600) && Math.abs(lettering.ratio - 1240 / 610) < 0.05, `Merry Christmas is large and undistorted: ${JSON.stringify(lettering)}`);
      assert.ok(start.pin, 'section pins');
      assert.ok(start.run <= start.vh, `extra scroll ${start.run}px is over one screen`);
      assert.ok(start.h2.t >= 0 && start.h2.b <= start.vh && start.fir.t >= start.h2.b - 1 && start.fir.b <= start.vh + 1, 'heading and whole tree on screen at the start');
      assert.ok(start.moved > 0 && start.orn.every((o) => o.t < start.fir.t + 0.2 * (start.fir.b - start.fir.t)), 'ornaments start gathered at the top of the tree');
      assert.ok(start.orn.every((o) => !hits(o, start.h2)), 'the gathered ornaments do not cover the text');
      ab(['screenshot', join(results, `tree-${w}-start.png`)]);
      const mid = treeAt(0.3);
      assert.ok(mid.moved > 0 && mid.moved < mid.orn.length, `partway: ${mid.moved} of ${mid.orn.length} still falling`);
      ab(['screenshot', join(results, `tree-${w}-middle.png`)]);
      const end = treeAt(1);
      assert.equal(end.moved, 0, 'every ornament has landed');
      assert.ok(end.orn.length >= (w < 700 ? 16 : 24), `${end.orn.length} ornaments`);
      assert.ok(end.h2.t >= 0 && end.h2.b <= end.vh && end.fir.t >= end.h2.b - 1 && end.fir.b <= end.vh + 1, 'heading and whole tree on screen at the end');
      finished(end, `${w}px end`);
      ab(['screenshot', join(results, `tree-${w}-end.png`)]);
      const held = treeAt(0.8);
      assert.equal(held.moved, 0, 'the finished state is held for part of the scroll');
      finished(held, `${w}px hold`);
      const back = treeAt(0);
      assert.ok(back.moved > 0 && back.orn.every((o, i) => Math.abs(o.t - start.orn[i].t) < 1.5 && Math.abs(o.l - start.orn[i].l) < 1.5), 'scrolling back up returns them to the top');
      home();
    });
  }
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    await check(`tree ${w}x${h}, reduced motion: the finished tree shows at once, with no pin`, async () => {
      treeOpen(w, h, false);
      page(`(() => { document.querySelector('.fir').scrollIntoView({ block: 'center' }); return 1; })()`);
      const st = page(`(() => { const s = document.querySelector('.show'), rect = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
        return JSON.stringify({ pin: s.classList.contains('pin'), vw: innerWidth, scrollW: document.documentElement.scrollWidth, h2: rect(s.querySelector('h2')), fir: rect(s.querySelector('.fir')),
          moved: [...s.querySelectorAll('.sky li')].filter((l) => l.style.transform !== '').length, orn: [...s.querySelectorAll('.sky li')].filter((l) => !l.hidden).map(rect), tall: s.offsetHeight }); })()`);
      assert.equal(st.pin, false); assert.equal(st.moved, 0);
      assert.ok(st.orn.length >= (w < 700 ? 16 : 24));
      finished(st, `${w}px reduced`);
      ab(['screenshot', join(results, `tree-${w}-reduced.png`)]);
    });
  }
  await check('tree on a phone: a toolbar showing or hiding (height 560 to 760) does not switch the pin off', async () => {
    treeOpen(390, 664, true);
    assert.equal(treeAt(0).pin, true);
    for (const h of [560, 760, 664]) {
      ab(['set', 'viewport', '390', String(h)]);
      page('new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(true), 150)))');
      assert.equal(page("document.querySelector('.show').classList.contains('pin')"), true, `at ${h}px tall`);
    }
    ab(['set', 'viewport', '390', '480']);
    waitFn("!document.querySelector('.show').classList.contains('pin')", 'too short to pin');
  });
  await check('tree on a short landscape screen (844x390): no pin, nothing cut off or trapped', async () => {
    treeOpen(844, 390, true);
    const st = treeAt(0);
    assert.equal(st.pin, false);
    const all = page(`(() => { const s = document.querySelector('.show'); return JSON.stringify({ pin: s.classList.contains('pin'), sticky: getComputedStyle(s.querySelector('.pinbox')).position, h: s.offsetHeight, fir: s.querySelector('.fir').getBoundingClientRect().height }); })()`);
    assert.equal(all.sticky, 'static'); assert.ok(all.h >= all.fir, 'the whole tree is in the flow, reachable by scrolling');
    finished(st, 'landscape');
    ab(['screenshot', join(results, 'tree-844x390-landscape.png')]);
  });
  await check('tree: if the tree picture or every ornament picture fails, the finished state shows with no pin; a missing heading picture leaves its words', async () => {
    for (const [blocked, wantOrnaments] of [['**/site/tree.svg', true], ['**/made/*', false]]) {
      ab(['network', 'route', blocked, '--abort']);
      ab(['set', 'viewport', '1440', '900']);
      ab(['set', 'media', 'light', 'no-preference']);
      ab(['open', app.url]);
      ab(['set', 'viewport', '1440', '900']);
      page(`(() => { document.querySelector('.show').scrollIntoView(); return 1; })()`);
      waitFn(wantOrnaments ? "document.querySelectorAll('.sky li').length > 0 && !document.querySelector('.show').classList.contains('pin')" : "document.querySelectorAll('.sky li').length > 0 && [...document.querySelectorAll('.sky li')].every((l) => l.hidden)", `${blocked} blocked`);
      waitFn("!document.querySelector('.show').classList.contains('pin')", 'no pin');
      const st = page(`(() => { const s = document.querySelector('.show'), h = s.querySelector('h2').getBoundingClientRect(); return JSON.stringify({ h: s.offsetHeight, text: s.querySelector('h2 img').alt, hh: h.height, vis: getComputedStyle(s.querySelector('h2')).visibility }); })()`);
      assert.ok(st.hh > 20 && st.vis === 'visible' && st.text.includes('Merry Christmas'), 'the text reads');
      ab(['network', 'unroute']);
    }
    ab(['network', 'route', '**/site/merry-christmas.svg', '--abort']);
    ab(['open', app.url]);
    waitFn("(() => { const i = document.querySelector('.show h2 img'); return i.complete && !i.naturalWidth; })()", 'heading picture blocked');
    const words = page("(() => { const i = document.querySelector('.show h2 img'); return JSON.stringify({ alt: i.alt, h: i.getBoundingClientRect().height }); })()");
    assert.ok(words.alt === 'Merry Christmas' && words.h > 20, 'the words stand in for the picture');
    ab(['network', 'unroute']);
    ab(['set', 'media', 'light', 'reduced-motion']);
  });
  await check('nothing decorative covers text: garland over the header, the footer face over its title', async () => {
    treeOpen(1440, 900, false);
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      ab(['set', 'viewport', String(w), String(h)]);
      const r = page(`(() => { const box = (s) => document.querySelector(s).getBoundingClientRect(), hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const g = box('.garland'); return JSON.stringify({ garlandTitle: hit(g, box('.big')) || hit(g, box('.tag')), face: hit(box('.foot .face'), box('.flip-h')) }); })()`);
      assert.deepEqual(r, { garlandTitle: false, face: false }, `${w}px`);
    }
    ab(['set', 'viewport', '1440', '900']);
  });

  await check('each sample picture sits inside its button, at 1440 and 390 wide', async () => {
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      ab(['set', 'viewport', String(w), String(h)]);
      home();
      waitFn("[...document.querySelectorAll('.samples img')].every((i) => i.complete && i.naturalWidth > 0)", 'sample pictures loaded');
      const bad = page(`JSON.stringify([...document.querySelectorAll('.samples button')].map((b) => { const r = b.getBoundingClientRect(), i = b.querySelector('img').getBoundingClientRect(), f = getComputedStyle(b);
        const inner = { l: r.left + parseFloat(f.borderLeftWidth), r: r.right - parseFloat(f.borderRightWidth), t: r.top + parseFloat(f.borderTopWidth), b: r.bottom - parseFloat(f.borderBottomWidth) };
        const ok = i.left >= inner.l - 0.5 && i.right <= inner.r + 0.5 && i.top >= inner.t - 0.5 && i.bottom <= inner.b + 0.5 && Math.abs((i.left + i.right) / 2 - (r.left + r.right) / 2) < 1 && Math.abs((i.top + i.bottom) / 2 - (r.top + r.bottom) / 2) < 1;
        return ok ? null : b.dataset.svg; }).filter(Boolean))`);
      assert.deepEqual(bad, [], `${w}px: pictures outside or off-centre in their buttons`);
      ab(['screenshot', join(results, `samples-${w}.png`)]);
    }
    ab(['set', 'viewport', '1440', '900']);
  });
  await check('spacing: the tagline clears the title and its shadow; Free, Private and Open clear their lines', async () => {
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      ab(['set', 'viewport', String(w), String(h)]);
      home();
      const r = page(`(() => { const big = document.querySelector('.big').getBoundingClientRect(), tag = document.querySelector('.tag').getBoundingClientRect();
        const b = document.querySelector('.open b'), line = b.nextSibling, rng = document.createRange(); rng.selectNode(line);
        return JSON.stringify({ title: tag.top - big.bottom, open: rng.getBoundingClientRect().top - b.getBoundingClientRect().bottom }); })()`);
      assert.ok(r.title >= 8, `${w}px: ${r.title}px between title and tagline (shadow is 4px)`);
      assert.ok(r.open >= 10, `${w}px: ${r.open}px under the word`);
    }
    ab(['set', 'viewport', '1440', '900']);
  });

  await check('art on a page background keeps it in the SVG download; small art on a big page stays sharp', async () => {
    home();
    upload('bg-root.svg'); ready('bg-root.svg');
    grab('#svg', join(downloads, 'bg-root-check.svg'));
    assert.match(readFileSync(join(downloads, 'bg-root-check.svg'), 'utf8'), /<rect id="orn-page"[^>]*fill="#2a7fd4"/, 'the page colour is drawn as a rectangle');
    upload('small-art.svg'); ready('small-art.svg');
    grab('#glb', join(downloads, 'small-art-check.glb'));
    const g = inspectGlb(join(downloads, 'small-art-check.glb'), undefined, artRect('bauble'));
    assert.ok(g.grey < 250, `${g.grey} soft pixels across the middle of the texture: the art is blurry`);
  });

  await check('the stage focus ring shows inside the frame; letting go after holding still keeps it still; a focused field keeps focus after a download', async () => {
    ab(['set', 'media', 'light', 'no-preference']);
    home();
    // Focus ring: reached by keyboard, drawn inside the stage.
    page('(() => { document.activeElement?.blur(); return 1; })()');
    for (let i = 0; i < 8 && page("document.activeElement.id") !== 'stage'; i++) ab(['press', 'Tab']);
    const ring = page(`(() => { const s = document.getElementById('stage'), f = getComputedStyle(s), a = s.getBoundingClientRect(), b = s.parentElement.getBoundingClientRect();
      return JSON.stringify({ on: document.activeElement === s, style: f.outlineStyle, width: parseFloat(f.outlineWidth), offset: parseFloat(f.outlineOffset), inside: a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom }); })()`);
    assert.ok(ring.on, 'the stage takes keyboard focus');
    assert.ok(ring.style === 'solid' && ring.width >= 2 && ring.offset <= -ring.width, `outline ${ring.style} ${ring.width}px at offset ${ring.offset}: it must sit inside the stage`);
    assert.ok(ring.inside);
    ab(['screenshot', join(results, 'desktop-1440-stage-focus.png')]);
    // Drag, hold still, let go: no spinning on.
    const c = page(`(() => { const r = document.getElementById('stage').getBoundingClientRect(); return JSON.stringify([Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]); })()`);
    page('(() => { window.__raf = 0; const o = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => { window.__raf++; return o(f); }; return 1; })()');
    ab(['mouse', 'move', String(c[0]), String(c[1])]); ab(['mouse', 'down']);
    ab(['mouse', 'move', String(c[0] + 150), String(c[1]), '--steps', '5']);
    page('new Promise((r) => setTimeout(() => r(true), 250))');
    page('(() => { window.__raf = 0; return 1; })()');
    ab(['mouse', 'up']);
    page('new Promise((r) => setTimeout(() => r(true), 600))');
    const frames = page('String(window.__raf)');
    assert.ok(Number(frames) <= 4, `${frames} frames drawn after letting go: it kept spinning`);
    // Focus after a download stays where the visitor put it.
    const kept = page(`(async () => {
      const saved = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { saved.push(this.download); };
      const done = async (b) => { const t0 = performance.now(); while (b.disabled || !saved.length) { if (performance.now() - t0 > 20000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 10)); } };
      const b = document.getElementById('svg'); b.focus(); b.click(); document.getElementById('color').focus(); await done(b);
      const moved = document.activeElement.id; saved.length = 0;
      b.focus(); b.click(); await done(b);
      const stayed = document.activeElement.id;
      HTMLAnchorElement.prototype.click = click;
      return JSON.stringify({ moved, stayed });
    })()`);
    assert.deepEqual(kept, { moved: 'color', stayed: 'svg' });
    ab(['set', 'media', 'light', 'reduced-motion']);
  });

  await check('console and page errors stayed empty for the whole run', async () => {
    // three.js itself logs the deliberate context loss and restore; anything else is a failure.
    const lines = ab(['console']).split('\n').filter((l) => l.trim() && !/THREE\.WebGLRenderer: Context (Lost|Restored)\.|THREE\.GLTFExporter: Merged metalnessMap and roughnessMap textures\./.test(l));
    assert.deepEqual(lines, []);
    assert.equal(ab(['errors']), '');
  });

  await check('no WebGL: the flat view shows the art, uploads and both downloads work', async () => {
    // One browser at a time: two busy browsers starve each other of the graphics memory these exports need.
    ab(['close']);
    const initScript = join(scratch, 'no-webgl.js');
    writeFileSync(initScript, 'const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/i.test(t) ? null : g.call(this, t, ...a); };');
    const env = { ...process.env, AGENT_BROWSER_SESSION: `${session}-nogl` };
    const x = (args, input) => execFileSync('agent-browser', args, { env, input, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
    try {
      x(['open', '--init-script', initScript, app.url]);
      // Opening with an init script starts a fresh browser, so the window size is set after it.
      x(['set', 'viewport', '1440', '900']);
      x(['wait', '--fn', "document.getElementById('dl-name').textContent === 'Snowflake bauble ornament, shiny' && !document.getElementById('svg').disabled"]);
      const read = "JSON.stringify({ msg: !document.querySelector('#stage p').hidden, flatHidden: document.getElementById('flat').hidden, src: document.getElementById('flat').getAttribute('src') })";
      const parse = (out) => { let v = JSON.parse(out); if (typeof v === 'string') v = JSON.parse(v); return v; };
      const r = parse(x(['eval', '--stdin'], read));
      assert.ok(r.msg && !r.flatHidden && r.src.startsWith('blob:'), 'flat view shown with an image');
      x(['screenshot', join(results, 'no-webgl-desktop.png')]);
      x(['upload', '#file', join(scratch, 'text.svg')]);
      x(['wait', '--fn', "document.getElementById('dl-name').textContent.startsWith('Text bauble ornament') && !document.getElementById('glb').disabled"]);
      for (const [button, file] of [['#glb', 'no-webgl.glb'], ['#svg', 'no-webgl.svg']]) {
        x(['eval', `document.querySelector('${button}').scrollIntoView({ block: 'center' }); 1`]);
        x(['download', button, join(downloads, file)]);
      }
      assert.deepEqual(inspectGlb(join(downloads, 'no-webgl.glb')).parts, ['Bauble body', 'Cap', 'Hanging loop']);
      assert.match(readFileSync(join(downloads, 'no-webgl.svg'), 'utf8'), /NOEL/);
      x(['set', 'viewport', '390', '844']);
      x(['screenshot', join(results, 'no-webgl-mobile.png')]);
      assert.equal(x(['errors']), '');
    } finally { try { x(['close']); } catch { /* gone */ } }
  });
} catch (e) {
  console.log(`ABORTED: ${e.stack ?? e}`);
  exitCode = 1;
} finally {
  try { ab(['close']); } catch { /* session already gone */ }
  for (const s of servers) await s.close();
  rmSync(scratch, { recursive: true, force: true });
  // The browser leaves temporary copies of downloads beside the named files.
  if (existsSync(downloads)) for (const f of readdirSync(downloads)) if (!/\.(svg|glb)$/.test(f)) rmSync(join(downloads, f), { force: true });
}

const failed = outcomes.filter(([, ok]) => !ok);
console.log(`\n${outcomes.length - failed.length} passed, ${failed.length} failed`);
if (existsSync(results)) console.log(`evidence: ${results}`);
process.exit(exitCode || (failed.length ? 1 : 0));
