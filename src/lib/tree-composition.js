import { catalogItem } from './tree-catalog.js';
import { LEGACY_ANCHOR_IDS } from './tree-config.js';

export const TREE_ID = 'fir-v1';
export const ANCHOR_IDS = LEGACY_ANCHOR_IDS;
const anchors = new Set(ANCHOR_IDS);
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 200;
const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
export const createComposition = () => ({ version: 1, treeId: TREE_ID, instances: [] });

/** Validate persisted data as data only. Re-read SVG through readArt before rendering. */
export function validateCustomAsset(asset) {
  requireValue(plain(asset) && validId(asset.id), 'Invalid custom ornament identity');
  requireValue(typeof asset.name === 'string' && asset.name.length <= 300, 'Invalid custom ornament name');
  const data = asset.data;
  requireValue(plain(data), 'Missing custom ornament data');
  requireValue(['bauble', 'star', 'tree'].includes(data.shape), 'Unknown custom ornament shape');
  requireValue(/^#[0-9a-f]{6}$/i.test(data.color) && typeof data.shiny === 'boolean', 'Invalid custom ornament finish');
  requireValue(typeof data.svgText === 'string' && data.svgText.length > 0 &&
    new TextEncoder().encode(data.svgText).length <= 10 * 1024 * 1024, 'Invalid custom ornament drawing');
  // SVG is never trusted markup: the maker sanitizer is required when reconstructing it.
  return structuredClone(asset);
}

export function validateComposition(value, customAssets = []) {
  requireValue(plain(value) && value.version === 1, 'Unsupported tree draft version');
  requireValue(value.treeId === TREE_ID, 'Unknown tree');
  requireValue(Array.isArray(value.instances) && Array.isArray(customAssets), 'Invalid tree draft');
  const customIds = new Set();
  for (const asset of customAssets) {
    validateCustomAsset(asset);
    requireValue(!customIds.has(asset.id), 'Duplicate custom ornament identity');
    customIds.add(asset.id);
  }
  const ids = new Set();
  for (const item of value.instances) {
    requireValue(plain(item) && validId(item.id) && !ids.has(item.id), 'Invalid or duplicate placed ornament identity');
    ids.add(item.id);
    requireValue(anchors.has(item.anchorId), 'Unknown branch');
    requireValue(plain(item.source) && Object.keys(item.source).length === 1, 'Choose exactly one ornament source');
    requireValue((typeof item.source.catalogId === 'string' && !!catalogItem(item.source.catalogId)) ||
      (typeof item.source.customId === 'string' && customIds.has(item.source.customId)), 'Missing ornament source');
    const transform = item.transform;
    requireValue(plain(transform) && vector(transform.position) && vector(transform.rotation) &&
      Number.isFinite(transform.scale) && transform.scale > 0, 'Invalid ornament transform');
  }
  return structuredClone({ version: value.version, treeId: value.treeId, instances: value.instances });
}

export function addInstance(composition, instance, customAssets = []) {
  return validateComposition({ ...composition, instances: [...composition.instances, instance] }, customAssets);
}
export function moveInstance(composition, id, anchorId, transform, customAssets = []) {
  requireValue(composition.instances.some(item => item.id === id), 'Ornament not found');
  return validateComposition({ ...composition, instances: composition.instances.map(item =>
    item.id === id ? { ...item, anchorId, transform } : item) }, customAssets);
}
export function removeInstance(composition, id, customAssets = []) {
  requireValue(composition.instances.some(item => item.id === id), 'Ornament not found');
  return validateComposition({ ...composition, instances: composition.instances.filter(item => item.id !== id) }, customAssets);
}
