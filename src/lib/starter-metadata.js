import snowflake from '../assets/startup/snowflake.json' with { type: 'json' };

/** Reuse measured bounds only for the exact bundled drawing and raster size. */
export function starterMetadata(source, width, height) {
  if (source !== snowflake.source || width !== snowflake.width || height !== snowflake.height) return null;
  // Callers may edit their art state without changing later reads.
  return { box: { ...snowflake.box }, color: snowflake.color, bg: snowflake.bg && { ...snowflake.bg } };
}
