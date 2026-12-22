import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createTree } from './tree-geometry.js';
import { light, surface } from './studio.js';
import { readArt } from './art.js';
import { BASE_ORNAMENT_SIZE, clampZoom } from './tree-config.js';
import { ornament, SHAPES } from './shapes.js';

function disposeObject(object) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  object.traverse(node => {
    if (node.geometry) geometries.add(node.geometry);
    for (const material of node.material ? [].concat(node.material) : []) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  geometries.forEach(value => value.dispose());
  materials.forEach(value => value.dispose());
  textures.forEach(value => value.dispose());
}

// Bake static meshes into material groups. Models contain hundreds of tiny parts;
// sharing these merged templates keeps repeated ornaments inexpensive to draw.
function mergeStatic(model) {
  model.updateMatrixWorld(true);
  const groups = new Map(), originalGeometry = new Set();
  model.traverse(node => {
    if (!node.isMesh || Array.isArray(node.material) || node.isSkinnedMesh) return;
    const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld);
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    // Some constituent meshes omit UVs; standardize without changing materials.
    if (!flat.attributes.uv) flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count * 2), 2));
    for (const key of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv'].includes(key)) flat.deleteAttribute(key);
    if (!flat.attributes.normal) flat.computeVertexNormals();
    if (!groups.has(node.material)) groups.set(node.material, []);
    groups.get(node.material).push(flat);
    originalGeometry.add(node.geometry);
  });
  const combined = new THREE.Group();
  for (const [material, geometries] of groups) {
    const geometry = mergeGeometries(geometries);
    if (!geometry) throw new Error('This ornament could not be prepared.');
    // Restore indexing after material grouping: identical position/normal/UV
    // tuples share vertices, retaining hard edges and texture seams.
    const indexed = mergeVertices(geometry, 1e-7);
    geometry.dispose();
    combined.add(new THREE.Mesh(indexed, material));
    geometries.forEach(value => value.dispose());
  }
  originalGeometry.forEach(value => value.dispose());
  return combined;
}

export function createTreeScene(host, { onTurn = () => {}, onZoom = () => {}, onContext = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  light(renderer, scene);
  const fill = new THREE.HemisphereLight(0xd9e9d8, 0x263b22, 2);
  scene.add(fill);
  const camera = new THREE.PerspectiveCamera(33, 1, .1, 60);
  camera.position.set(0, 3.4, 12.2);
  camera.lookAt(0, 2.85, 0);
  const { root, anchors, activeAnchors } = createTree();
  scene.add(root);
  // Only authored tree meshes occlude selection; anchor markers and previews do not.
  const treeOccluders = [...root.children];
  const anchorMap = new Map(anchors.map(anchor => [anchor.id, anchor]));
  const loader = new GLTFLoader(), templates = new Map(), objects = new Map();
  let yaw = 0, ghost = null, ghostKey = null, markersOn = false, selected = null, lost = false;
  let visible = true, animation = 0;
  const markerGeometry = new THREE.SphereGeometry(.06, 10, 8);
  const markerMaterial = new THREE.MeshBasicMaterial({ color: 0xf5d989 });
  let allowedIds = null, cameraLocked = false;
  const markers = activeAnchors.map(anchor => {
    const mesh = new THREE.Mesh(markerGeometry, markerMaterial);
    mesh.position.fromArray(anchor.position); mesh.visible = false; root.add(mesh);
    return { mesh, anchor };
  });
  function draw() { if (!lost && visible) renderer.render(scene, camera); }
  function resize() {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height;
    camera.position.z = Math.max(14.5, 10.2 / camera.aspect); camera.updateProjectionMatrix(); draw();
  }
  const observer = new ResizeObserver(resize); observer.observe(host);
  function available() {
    root.updateMatrixWorld(true);
    return activeAnchors.filter(anchor => new THREE.Vector3(...anchor.position).applyMatrix4(root.matrixWorld).z > .08);
  }
  function showMarkers(on) {
    markersOn = on;
    const current = new Set(available().map(anchor => anchor.id));
    markers.forEach(({ mesh, anchor }) => { mesh.visible = on && current.has(anchor.id) && (!allowedIds || allowedIds.has(anchor.id)); });
    draw();
  }
  function turn(delta) {
    if (markersOn || cameraLocked || lost) return;
    yaw += delta; root.rotation.y = yaw; onTurn(yaw); draw();
  }
  function reveal(anchorId) {
    if (markersOn || cameraLocked) return;
    yaw = -anchorMap.get(anchorId).angle; root.rotation.y = yaw; onTurn(yaw); draw();
  }
  function transform(object, value) {
    object.position.fromArray(value.position); object.rotation.fromArray([...value.rotation, 'XYZ']); object.scale.setScalar(value.scale);
  }
  async function template(key, item, custom) {
    if (templates.has(key)) return templates.get(key).promise;
    const entry = { used: Date.now(), promise: null, model: null };
    entry.promise = (async () => {
      let model, contact;
      if (custom) {
        const art = await readArt(new File([custom.data.svgText], `${custom.name || 'Your ornament'}.svg`, { type: 'image/svg+xml' }));
        model = ornament(SHAPES[custom.data.shape], surface(art, custom.data.color, custom.data.shiny ? 'shiny' : 'matte', SHAPES[custom.data.shape]));
      } else model = (await loader.loadAsync(item.asset)).scene;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
      if (item?.loop) contact = new THREE.Vector3(...item.loop);
      else {
        model.traverse(node => { if (node.isMesh && /hanging[ _](loop|ring)/i.test(node.name)) contact = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3()); });
        contact ||= new THREE.Vector3(0, box.max.y, 0);
      }
      const merged = mergeStatic(model), scale = BASE_ORNAMENT_SIZE / Math.max(size.x, size.y, size.z);
      merged.scale.setScalar(scale); merged.position.copy(contact).multiplyScalar(-scale);
      const container = new THREE.Group(); container.add(merged);
      entry.model = container; return container;
    })().catch(error => { templates.delete(key); throw error; });
    templates.set(key, entry);
    return entry.promise;
  }
  function prune() {
    const needed = new Set([...objects.values()].map(value => value.key));
    if (ghostKey) needed.add(ghostKey);
    const unused = [...templates.entries()].filter(([key, value]) => value.model && !needed.has(key)).sort((a, b) => a[1].used - b[1].used);
    while (unused.length > 3) { const [key, value] = unused.shift(); disposeObject(value.model); templates.delete(key); }
  }
  async function prepare(key, item, custom) {
    const base = await template(key, item, custom);
    templates.get(key).used = Date.now();
    return base.clone(true);
  }
  function preview(object, key, anchor, allowed = available(), scale = 1) {
    clearPreview(); allowedIds = new Set(allowed.map(value => value.id)); ghost = object; ghostKey = key; ghost.scale.setScalar(scale); root.add(ghost); movePreview(anchor); showMarkers(true);
  }
  function movePreview(anchor) {
    if (!ghost || !anchor) return;
    ghost.position.fromArray(anchor.position); ghost.rotation.set(0, anchor.angle, 0);
    markers.forEach(value => value.mesh.scale.setScalar(value.anchor.id === anchor.id ? 1.6 : 1));
    draw();
  }
  function clearPreview() { if (ghost) root.remove(ghost); ghost = null; ghostKey = null; allowedIds = null; showMarkers(false); }
  function setInstance(instance, object, key, settle = false) {
    remove(instance.id); transform(object, instance.transform); root.add(object); objects.set(instance.id, { object, key });
    if (settle && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const start = performance.now();
      function frame(now) {
        const t = now - start;
        object.rotation.z = instance.transform.rotation[2] + Math.sin(t * .024) * .1 * Math.max(0, 1 - t / 320);
        draw();
        if (t < 320 && objects.get(instance.id)?.object === object) animation = requestAnimationFrame(frame);
        else { object.rotation.z = instance.transform.rotation[2]; draw(); }
      }
      animation = requestAnimationFrame(frame);
    } else draw();
  }
  function zoomTo(value) {
    if (markersOn || cameraLocked || lost) return;
    camera.zoom = clampZoom(value); camera.updateProjectionMatrix(); onZoom(camera.zoom); draw();
  }
  function remove(id) { const value = objects.get(id); if (value) root.remove(value.object); objects.delete(id); draw(); }
  function pickAnchor(clientX, clientY) {
    const rect = host.getBoundingClientRect(); root.updateMatrixWorld(true); camera.updateMatrixWorld();
    let best = null, distance = 32;
    for (const anchor of available().filter(value => !allowedIds || allowedIds.has(value.id))) {
      const projected = new THREE.Vector3(...anchor.position).applyMatrix4(root.matrixWorld).project(camera);
      const d = Math.hypot(clientX - rect.left - (projected.x + 1) * rect.width / 2, clientY - rect.top - (1 - projected.y) * rect.height / 2);
      if (d < distance) { best = anchor; distance = d; }
    }
    return best;
  }
  function pickInstance(clientX, clientY) {
    const rect = host.getBoundingClientRect(), ray = new THREE.Raycaster();
    root.updateMatrixWorld(true); camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2), camera);
    const hit = ray.intersectObjects([...objects.values()].map(value => value.object), true)[0];
    if (!hit) return null;
    ray.far = hit.distance;
    const occluder = ray.intersectObjects(treeOccluders, true)[0];
    if (occluder && occluder.distance < hit.distance - 1e-5) return null;
    for (const [id, value] of objects) { let current = hit.object; while (current) { if (current === value.object) return id; current = current.parent; } }
    return null;
  }
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; onContext(false); });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    scene.environment?.dispose(); light(renderer, scene); lost = false; onContext(true); draw();
  });
  resize();
  return { anchors: activeAnchors, legacyAnchors: anchors, anchorMap, available, prepare, preview, movePreview, clearPreview, setInstance, remove, pickAnchor, pickInstance, turn, reveal, prune, draw, zoomTo,
    lockCamera(value) { cameraLocked = value; },
    get zoom() { return camera.zoom; },
    setVisible(value) { visible = value; if (value) resize(); },
    get yaw() { return yaw; }, get stats() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, models: templates.size }; },
    dispose() { observer.disconnect(); cancelAnimationFrame(animation); templates.forEach(value => { if (value.model) disposeObject(value.model); }); disposeObject(root); scene.environment?.dispose(); renderer.dispose(); renderer.domElement.remove(); }
  };
}
