import test from 'node:test';
import assert from 'node:assert/strict';
import { warmRenderer } from '../../src/lib/renderer-warmup.js';
test('warmup yields and waits for all captured programs before readiness', async () => {
  let waits = 0, compiled = 0;
  const renderer = { compile() { compiled++; }, info: { programs: [{ isReady: () => waits >= 2 }] } };
  assert.equal(await warmRenderer(renderer, {}, {}, new AbortController().signal, async () => { waits++; }), true);
  assert.equal(compiled, 1); assert.equal(waits, 2);
});
test('context cancellation settles without touching invalidated programs', async () => {
  const controller = new AbortController();
  const renderer = { compile() {}, info: { programs: [{ isReady() { throw new Error('disposed program'); } }] } };
  assert.equal(await warmRenderer(renderer, {}, {}, controller.signal, async () => { controller.abort(); }), false);
  assert.equal(await warmRenderer({ compile() { throw new Error('must not compile'); } }, {}, {}, controller.signal), false);
});
test('abort wakes pending driver wait even without animation frames', async () => {
  const controller = new AbortController();
  const renderer = { compile() {}, info: { programs: [{ isReady: () => false }] } };
  const pending = warmRenderer(renderer, {}, {}, controller.signal);
  controller.abort(); assert.equal(await pending, false);
});
