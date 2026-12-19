import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../src/', import.meta.url);
const files = ['app/index.html', 'app/main.js', 'app/style.css', ...readdirSync(new URL('lib/', root)).map((f) => `lib/${f}`)];

test('the page and its code speak only of ornaments', () => {
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /flag|heart|balloon|bunting/i, f);
});
