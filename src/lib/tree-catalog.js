import { BASE_ORNAMENT_SIZE } from './tree-config.js';
import data from '../app/tree/catalog.json' with { type: 'json' };

export const styles = Object.freeze(['classic', 'icon', 'gold']);
export const CATALOG = Object.freeze(data.map(item => Object.freeze({
  ...item, scale: BASE_ORNAMENT_SIZE / Math.max(...item.size), modelUrl: item.asset, previewUrl: item.preview,
  loop: Object.freeze(item.loop), size: Object.freeze(item.size),
})));
const byId = new Map(CATALOG.map(item => [item.id, item]));
export const catalogItem = id => byId.get(id) ?? null;
