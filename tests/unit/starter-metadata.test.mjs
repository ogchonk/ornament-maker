import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { starterMetadata } from '../../src/lib/starter-metadata.js';
const source = readFileSync(new URL('../../src/app/samples/snowflake.svg', import.meta.url), 'utf8');
test('starter metadata requires exact source and raster size; changed drawings use inspection', () => {
  assert.ok(starterMetadata(source, 2048, 2048));
  assert.equal(starterMetadata(`${source}\n`, 2048, 2048), null);
  assert.equal(starterMetadata(source.replace('#9cc4ec', '#000000'), 2048, 2048), null);
  assert.equal(starterMetadata(source, 1024, 2048), null);
});
test('mutating returned starter bounds does not corrupt future art', () => {
  const first = starterMetadata(source, 2048, 2048), expected = structuredClone(first);
  first.box.x = -100; first.color = '#000000';
  assert.deepEqual(starterMetadata(source, 2048, 2048), expected);
});
