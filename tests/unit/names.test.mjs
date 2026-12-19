import assert from 'node:assert/strict';
import { test } from 'node:test';
import { downloadLine, fileName, title } from '../../src/lib/names.js';

test('a file name reads as a title', () => {
  assert.equal(title('snow_flake.svg'), 'Snow Flake');
  assert.equal(title('american-football.SVG'), 'American Football');
});
test('the download box and file names speak of the shape of ornament', () => {
  assert.equal(downloadLine('Snowflake', 'star', 'matte'), 'Snowflake star ornament, matte');
  assert.equal(fileName('snowflake', 'tree', 'glb'), 'snowflake-tree-ornament.glb');
  assert.equal(fileName('my art: v2/final', 'bauble', 'svg'), 'my-art-v2-final-bauble-ornament.svg');
  assert.equal(fileName('', 'bauble', 'svg'), 'art-bauble-ornament.svg');
});
