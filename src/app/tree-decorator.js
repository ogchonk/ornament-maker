import { createTreeScene } from '../lib/tree-scene.js';
import { CATALOG, catalogItem, styles } from '../lib/tree-catalog.js';
import { createComposition, validateComposition } from '../lib/tree-composition.js';
import { createDraftStore } from '../lib/tree-draft.js';
import { MAX_ORNAMENTS, MIN_ZOOM, MAX_ZOOM } from '../lib/tree-config.js';

export function setupDecorator({ getCustom, showMaker }) {
  const $ = id => document.getElementById(id), container = $('tree-tool');
  const store = createDraftStore();
  let scene, initialized = false, composition = createComposition(), assets = [];
  let pending = null, selected = '', anchor = null, ticket = 0, busy = false, history = [], saveRevision = 0, draftBlocked = false;
  let style = 'classic', restored = false, renderFailed = false;
  const nameOf = source => source.catalogId ? catalogItem(source.catalogId).label : assets.find(asset => asset.id === source.customId)?.name || 'Your ornament';
  const snapshot = () => ({ ...structuredClone(composition), customAssets: structuredClone(assets) });
  const message = text => { $('tree-message').textContent = text; };
  function controls() {
    const placing = !!pending || busy;
    scene?.lockCamera(placing || restored || renderFailed);
    if (scene) {
      $('tree-zoom-in').disabled = placing || restored || renderFailed || scene.zoom >= MAX_ZOOM;
      $('tree-zoom-out').disabled = placing || restored || renderFailed || scene.zoom <= MIN_ZOOM;
      $('tree-fit').disabled = placing || restored || renderFailed;
    }
    container.classList.toggle('placing', placing);
    $('tree-placement').hidden = !placing;
    $('tree-hang').disabled = busy || !pending || !anchor;
    $('tree-cancel').disabled = !placing;
    for (const id of ['tree-move', 'tree-remove', 'tree-reveal']) $(id).disabled = placing || !selected || restored;
    $('tree-undo').disabled = placing || !history.length || restored;
    $('tree-custom').disabled = busy || restored;
    $('tree-left').disabled = $('tree-right').disabled = placing || restored;
    $('tree-placed').disabled = placing || restored;
    $('tree-view').disabled = placing || restored;
    container.dataset.mode = placing ? 'place' : selected ? 'edit' : 'orbit';
  }
  function list() {
    $('tree-placed').replaceChildren(new Option('Select an ornament', ''), ...composition.instances.map(instance => new Option(`${nameOf(instance.source)} · ${scene.anchorMap.get(instance.anchorId).label}`, instance.id)));
    $('tree-placed').value = selected;
    $('tree-count').textContent = `${composition.instances.length} ${composition.instances.length === 1 ? 'ornament' : 'ornaments'}`;
    controls();
  }
  async function save() {
    const revision = ++saveRevision;
    if (draftBlocked) { $('tree-save-status').textContent = 'Not saved — your earlier draft is protected.'; return; }
    $('tree-save-status').textContent = 'Saving on this device…';
    try {
      const used = new Set(composition.instances.map(instance => instance.source.customId).filter(Boolean));
      await store.save({ ...structuredClone(composition), customAssets: assets.filter(asset => used.has(asset.id)) });
      if (revision === saveRevision) $('tree-save-status').textContent = 'Saved on this device';
    } catch { if (revision === saveRevision) $('tree-save-status').textContent = 'Not saved — keep this tab open. Your tree is still editable.'; }
  }
  function remember() { history.push(snapshot()); if (history.length > 20) history.shift(); }
  function cancel(announce = true) {
    ticket++; busy = false; pending = null; anchor = null;
    scene?.clearPreview(); controls();
    if (announce) message('Placement cancelled. Your tree is unchanged.');
  }
  function setAnchor(next) {
    anchor = next; if (!next) return;
    $('tree-anchor').value = next.id; scene.movePreview(next);
    $('tree-stage').setAttribute('aria-label', `Place ornament on ${next.label}. Arrow up and down choose a branch; Enter hangs; Escape cancels.`);
    controls();
  }
  function availableOptions(preferred) {
    const occupied = new Set(composition.instances.filter(value => value.id !== pending?.moveId).map(value => value.anchorId));
    const options = scene.available().filter(value => !occupied.has(value.id));
    $('tree-anchor').replaceChildren(...options.map(value => new Option(value.label, value.id)));
    const middle = [...options].sort((a, b) => Math.abs(a.position[1] - 2.8) + Math.abs(Math.sin(a.angle + scene.yaw)) - Math.abs(b.position[1] - 2.8) - Math.abs(Math.sin(b.angle + scene.yaw)))[0];
    setAnchor(options.find(value => value.id === preferred) || middle);
    return options;
  }
  async function prepare(source, moveId = null) {
    if (restored || renderFailed || !scene) return;
    if (!moveId && composition.instances.length >= MAX_ORNAMENTS) { message('This tree already has 20 or more ornaments. Remove one before adding another.'); return; }
    cancel(false); busy = true; const token = ++ticket; controls();
    message(`Loading ${nameOf(source)}…`);
    try {
      const item = source.catalogId ? catalogItem(source.catalogId) : null;
      const custom = source.customId ? assets.find(asset => asset.id === source.customId) : null;
      const object = await scene.prepare(source.catalogId || source.customId, item, custom);
      if (token !== ticket) { scene.prune(); return; }
      const original = composition.instances.find(value => value.id === moveId);
      if (moveId && !original) { cancel(); return; }
      busy = false; pending = { source, moveId, object, scale: original?.transform.scale ?? 1 };
      const allowed = availableOptions(original?.anchorId);
      if (!anchor) { cancel(false); message('No free branches on this side. Turn the tree to find a free spot.'); return; }
      scene.preview(object, source.catalogId || source.customId, anchor, allowed, pending.scale);
      message(`Place ${nameOf(source)}. Tap a gold branch point or choose a branch below.`);
      controls();
    } catch {
      if (token !== ticket) return;
      cancel(false); message('This ornament could not load. Choose it again to retry, or try another.');
    }
  }
  function commit() {
    if (!pending || busy || renderFailed || !anchor) return;
    if (composition.instances.some(value => value.id !== pending.moveId && value.anchorId === anchor.id)) { cancel(); return; }
    if (pending.moveId && !composition.instances.some(value => value.id === pending.moveId)) { cancel(); return; }
    remember();
    const id = pending.moveId || crypto.randomUUID();
    const instance = { id, source: pending.source, anchorId: anchor.id, transform: { position: [...anchor.position], rotation: [0, anchor.angle, 0], scale: pending.scale } };
    const object = pending.object, key = pending.source.catalogId || pending.source.customId;
    composition = { ...composition, instances: [...composition.instances.filter(value => value.id !== id), instance] };
    scene.clearPreview(); pending = null; anchor = null; selected = id;
    scene.setInstance(instance, object, key, true); scene.prune(); list(); save();
    message(`${nameOf(instance.source)} hung. You can move it, remove it or undo.`);
    $('tree-stage').setAttribute('aria-label', 'Decorated tree. Drag empty space or use arrow keys to turn. Tap an ornament to select it. Plus and minus zoom; zero fits the tree.');
  }
  function chooseInstance(id) { selected = id; $('tree-placed').value = id; controls(); }
  function catalog() {
    const fragment = document.createDocumentFragment();
    for (const item of CATALOG.filter(value => value.style === style)) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.catalogId = item.id;
      button.setAttribute('aria-label', `Hang ${item.label}`); button.draggable = true;
      const image = new Image(); image.loading = 'lazy'; image.decoding = 'async'; image.src = item.preview; image.alt = '';
      const label = document.createElement('span'); label.textContent = item.label;
      button.append(image, label); button.addEventListener('click', () => prepare({ catalogId: item.id }));
      button.addEventListener('dragstart', event => { event.dataTransfer.setData('text/plain', item.id); prepare({ catalogId: item.id }); });
      button.addEventListener('dragend', () => { if (pending || busy) cancel(); });
      fragment.append(button);
    }
    $('tree-catalog').replaceChildren(fragment);
    for (const button of $('tree-styles').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.style === style));
  }
  async function applySnapshot(value) {
    restored = true; controls();
    // Load before replacing visible state so one failed model never destroys the tree.
    try {
      const next = validateComposition(value, value.customAssets || []), loaded = [];
      for (const instance of next.instances) {
        const source = instance.source;
        loaded.push(await scene.prepare(source.catalogId || source.customId, catalogItem(source.catalogId), (value.customAssets || []).find(asset => asset.id === source.customId)));
      }
      for (const instance of composition.instances) scene.remove(instance.id);
      composition = next; assets = value.customAssets || []; selected = '';
      next.instances.forEach((instance, index) => scene.setInstance(instance, loaded[index], instance.source.catalogId || instance.source.customId));
      scene.prune(); list();
    } finally { restored = false; controls(); }
  }
  async function init() {
    scene = createTreeScene($('tree-stage'), {
      onZoom(value) { $('tree-zoom-level').textContent = `${Math.round(value * 100)}%`; $('tree-stage').dataset.zoom = String(value); controls(); },
      onTurn(yaw) { const angle = ((Math.round(yaw * 180 / Math.PI) % 360) + 360) % 360; $('tree-orientation').textContent = `${['Front', 'Left', 'Back', 'Right'][Math.round(angle / 90) % 4]} · ${angle}°`; },
      onContext(ready) { renderFailed = !ready; if (!ready) cancel(false); controls(); message(ready ? 'Tree view restored.' : 'The 3D view paused. Your tree is retained; wait for it to recover or return to the maker.'); }
    });
    renderFailed = false;
    for (const value of styles) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.style = value;
      button.textContent = value[0].toUpperCase() + value.slice(1);
      button.onclick = () => { style = value; catalog(); }; $('tree-styles').append(button);
    }
    catalog();
    $('tree-anchor').onchange = () => setAnchor(scene.anchorMap.get($('tree-anchor').value));
    $('tree-hang').onclick = commit; $('tree-cancel').onclick = () => cancel();
    $('tree-zoom-in').onclick = () => scene.zoomTo(scene.zoom + .25);
    $('tree-zoom-out').onclick = () => scene.zoomTo(scene.zoom - .25);
    $('tree-fit').onclick = () => scene.zoomTo(1);
    $('tree-left').onclick = () => scene.turn(-Math.PI / 4); $('tree-right').onclick = () => scene.turn(Math.PI / 4);
    $('tree-placed').onchange = () => chooseInstance($('tree-placed').value);
    $('tree-move').onclick = () => { const instance = composition.instances.find(value => value.id === selected); if (instance) prepare(instance.source, instance.id); };
    $('tree-remove').onclick = () => {
      if (pending || busy || !selected || restored) return;
      remember(); scene.remove(selected); composition = { ...composition, instances: composition.instances.filter(value => value.id !== selected) }; selected = ''; scene.prune(); list(); save(); message('Ornament removed. Undo brings it back.');
    };
    $('tree-reveal').onclick = () => { const instance = composition.instances.find(value => value.id === selected); if (instance) scene.reveal(instance.anchorId); };
    $('tree-undo').onclick = async () => {
      if (busy || pending || !history.length || restored) return;
      const value = history.at(-1); message('Restoring your previous edit…');
      try { await applySnapshot(value); history.pop(); controls(); save(); message('Last edit undone.'); }
      catch { message('Could not restore that edit. Your current tree is unchanged. Try Undo again.'); }
    };
    $('tree-view').onclick = () => { const viewing = container.classList.toggle('view-only'); $('tree-view').textContent = viewing ? 'Back to decorating' : 'View tree'; scene.draw(); };
    $('tree-custom').onclick = async () => {
      const custom = getCustom();
      if (!custom) { message('Create an ornament in the maker first, then hang it here.'); return; }
      custom.id = crypto.randomUUID(); assets.push(custom); await prepare({ customId: custom.id });
    };
    $('tree-maker').onclick = () => { cancel(false); container.hidden = true; scene.setVisible(false); showMaker(); };
    const stage = $('tree-stage'); let pointer = null;
    stage.dataset.zoom = '1';
    const touches = new Map(); let pinch = null;
    const touchDistance = () => { const [a, b] = [...touches.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    stage.addEventListener('wheel', event => {
      event.preventDefault();
      if (!busy && !pending && !restored && !renderFailed) scene.zoomTo(scene.zoom * Math.exp(-event.deltaY * .0015));
    }, { passive: false });
    stage.onpointerdown = event => {
      if (event.pointerType === 'touch') {
        touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (touches.size >= 2) {
          pointer = null;
          pinch = { distance: touchDistance(), zoom: scene.zoom };
          stage.setPointerCapture(event.pointerId);
          return;
        }
      }
      if (renderFailed || restored || busy || event.button) return;
      pointer = { x: event.clientX, y: event.clientY, last: event.clientX, moved: false, instanceId: pending ? null : scene.pickInstance(event.clientX, event.clientY), moving: false };
      stage.setPointerCapture(event.pointerId);
    };
    stage.onpointermove = event => {
      if (touches.has(event.pointerId)) touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size >= 2) {
        if (pinch?.distance && !busy && !pending && !restored && !renderFailed) scene.zoomTo(pinch.zoom * touchDistance() / pinch.distance);
        return;
      }
      if (renderFailed || restored || busy) return;
      if (pending) { const value = scene.pickAnchor(event.clientX, event.clientY); if (value) setAnchor(value); return; }
      if (pointer) {
        pointer.moved ||= Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 6;
        if (pointer.instanceId) {
          if (pointer.moved && !pointer.moving) {
            pointer.moving = true;
            const instance = composition.instances.find(value => value.id === pointer.instanceId);
            if (instance) { chooseInstance(instance.id); prepare(instance.source, instance.id); }
          }
          return;
        }
        scene.turn((event.clientX - pointer.last) * .008); pointer.last = event.clientX;
      }
    };
    stage.onpointerup = event => {
      touches.delete(event.pointerId);
      if (pinch) { if (!touches.size) pinch = null; pointer = null; return; }
      if (!pointer) return;
      if (busy && pointer.moving) { cancel(); pointer = null; return; }
      if (pending) { const value = scene.pickAnchor(event.clientX, event.clientY); if (value) { setAnchor(value); commit(); } else cancel(); }
      else if (!pointer.moved) chooseInstance(scene.pickInstance(event.clientX, event.clientY) || '');
      pointer = null;
    };
    stage.onpointercancel = event => { touches.delete(event.pointerId); pinch = null; pointer = null; if (pending) cancel(); };
    stage.ondragover = event => { event.preventDefault(); if (pending) { const value = scene.pickAnchor(event.clientX, event.clientY); if (value) setAnchor(value); } };
    stage.ondrop = event => { event.preventDefault(); const value = scene.pickAnchor(event.clientX, event.clientY); if (!busy && pending && value) { setAnchor(value); commit(); } else cancel(); };
    stage.onkeydown = event => {
      if (event.key === 'Escape') { cancel(); return; }
      if (busy || restored || renderFailed) return;
      if (pending) {
        if (event.key === 'Enter') { event.preventDefault(); commit(); }
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
          event.preventDefault(); const options = [...$('tree-anchor').options], index = options.findIndex(value => value.value === anchor?.id);
          setAnchor(scene.anchorMap.get(options[(index + (['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1) + options.length) % options.length].value));
        }
      } else if (['+', '=', '-', '0'].includes(event.key)) { event.preventDefault(); scene.zoomTo(event.key === '0' ? 1 : scene.zoom + (event.key === '-' ? -.25 : .25));
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); scene.turn(event.key === 'ArrowLeft' ? -.2 : .2); }
    };
    initialized = true; restored = true; list();
    message('Choose an ornament, then tap a branch to hang it.');
    try {
      const saved = await store.load();
      if (saved) { message('Opening your saved tree…'); await applySnapshot(saved); $('tree-save-status').textContent = 'Saved tree restored on this device'; message('Your tree is ready to decorate.'); }
      else $('tree-save-status').textContent = 'Your tree will save on this device';
    } catch {
      draftBlocked = true; $('tree-save-status').textContent = 'Saved tree could not open. It has not been overwritten.';
      message('You can decorate here, but keep this tab open. The earlier saved tree is protected.');
    } finally { restored = false; controls(); }
  }
  return {
    async open() {
      container.hidden = false;
      try { if (!initialized) await init(); else scene.setVisible(true); }
      catch { renderFailed = true; for (const button of container.querySelectorAll('button')) if (button.id !== 'tree-maker') button.disabled = true; message('This browser cannot show the 3D tree. Return to the maker to create and download ornaments.'); $('tree-maker').onclick = () => { container.hidden = true; showMaker(); }; }
      container.scrollIntoView({ block: 'start' });
    }
  };
}
