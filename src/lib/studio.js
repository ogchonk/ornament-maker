// The studio the bauble sits in, and the two finishes it can have.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mask, wrap } from './art.js';

export function texture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return t;
}

/** The studio the bauble reflects. Gives back its one lamp. */
export function light(renderer, scene) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  const make = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  scene.environment = make.fromScene(room, 0.03).texture; scene.environmentIntensity = 0.85;
  room.dispose(); make.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-4, 7, 9); scene.add(key);
  return key;
}

export const camera = () => { const c = new THREE.PerspectiveCamera(24, 1, 0.1, 50); c.position.z = 6.2; return c; };
export const POSE = [0.06, -0.3, 0.05];

/** The ornament before any art is on it. */
export const blank = () => new THREE.MeshPhysicalMaterial({ color: 0xb3202f, roughness: 0.22, metalness: 0.85, clearcoat: 1, clearcoatRoughness: 0.08 });

/** Glass-bright: the bare bauble is metal and the printed art is not, so the art keeps its colours. */
function shiny(map, where) {
  const metal = new THREE.CanvasTexture(where); metal.anisotropy = 16;
  return new THREE.MeshPhysicalMaterial({ name: 'Ornament surface', map, metalnessMap: metal, metalness: 0.85, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
}
/** Soft light and no mirror. */
const matte = (map) => new THREE.MeshPhysicalMaterial({ name: 'Ornament surface', map, roughness: 0.62, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.5, sheen: 0.3, sheenRoughness: 0.6 });

/** The body's material for `art` on `color` in `finish` ('shiny' or 'matte') on `shape`. The preview and the GLB both make theirs here. */
export function surface(art, color, finish, shape) {
  const map = texture(wrap(art, color, shape));
  return finish === 'matte' ? matte(map) : shiny(map, mask(art, shape));
}
