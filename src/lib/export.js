// The 3D file a visitor can keep. It needs no renderer, so it works when the preview cannot.
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { dispose, ornament } from './shapes.js';
import { surface } from './studio.js';

/** The ornament as a self-contained GLB (texture inside), at rest facing front. */
export async function glb(art, color, finish, shape) {
  const group = ornament(shape, surface(art, color, finish, shape));
  try {
    return new Blob([await new GLTFExporter().parseAsync(group, { binary: true, maxTextureSize: 2048 })], { type: 'model/gltf-binary' });
  } finally { dispose(group); }
}
