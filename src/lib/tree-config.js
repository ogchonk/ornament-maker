/** Shared tree identity: legacy points remain valid for saved compositions. */
export const LEGACY_ANCHOR_IDS = Object.freeze([0, 3, 6, 9, 12, 15].flatMap(tier =>
  Array.from({ length: 11 }, (_, branch) => `branch-${tier}-${branch}`)));
// Five usable height bands keep enlarged ornaments above the base.
// The tier twist staggers them instead of making straight vertical columns.
export const ACTIVE_ANCHOR_IDS = Object.freeze([3, 6, 9, 12, 15].flatMap(tier =>
  [0, 3, 5, 8].map(branch => `branch-${tier}-${branch}`)));
export const MAX_ORNAMENTS = ACTIVE_ANCHOR_IDS.length;
export const BASE_ORNAMENT_SIZE = .95;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 2.5;
export function clampZoom(value) {
  return Number.isFinite(value) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) : MIN_ZOOM;
}
