import test from 'node:test';
import assert from 'node:assert/strict';
import { createDraftStore } from '../../src/lib/tree-draft.js';
import { createComposition } from '../../src/lib/tree-composition.js';

// Transaction fixture commits only at completion; rejected writes leave the stored record intact.
function memoryIDB(initial, failWrites = false) {
  let record = initial;
  const api = { get record() { return record; }, open() {
    const request = {};
    queueMicrotask(() => {
      request.result = { close() {}, transaction(_name, mode) {
        let pending = record, aborted = false;
        const tx = { abort() { aborted = true; queueMicrotask(() => tx.onabort?.()); }, objectStore() {
          return { get() { const req = {}; queueMicrotask(() => { req.result = structuredClone(record); req.onsuccess?.(); }); return req; },
            put(value) { pending = structuredClone(value); return {}; } };
        } };
        setTimeout(() => { if (aborted) return; if (failWrites && mode === 'readwrite') { tx.error = new Error('quota'); tx.onerror?.(); return; }
          record = pending; tx.oncomplete?.(); }, 0);
        return tx;
      } };
      request.onsuccess?.();
    });
    return request;
  } };
  return api;
}
const snapshot = () => ({ ...createComposition(), customAssets: [] });
test('absent storage fails explicitly without a saved claim', async () => {
  const store = createDraftStore({ indexedDB: null });
  await assert.rejects(store.save(snapshot()), /unavailable/);
  assert.equal(store.state, 'failed');
});
test('snapshot round trip includes custom assets and clones input at submission', async () => {
  const idb = memoryIDB(), store = createDraftStore({ indexedDB: idb });
  assert.equal(await store.load(), null);
  const value = snapshot();
  value.customAssets.push({ id: 'art', name: 'Noel', data: { svgText: '<svg/>', shape: 'bauble', color: '#ffffff', shiny: true } });
  const pending = store.save(value);
  value.customAssets[0].name = 'Changed later';
  assert.equal(store.state, 'saving'); await pending;
  assert.equal(store.state, 'saved');
  assert.equal((await store.load()).customAssets[0].name, 'Noel');
});
test('unknown stored schema cannot be overwritten even without calling load first', async () => {
  const future = { version: 7, treeId: 'future', instances: [] }, idb = memoryIDB(future);
  const store = createDraftStore({ indexedDB: idb });
  await assert.rejects(store.save(snapshot()), /version/);
  assert.deepEqual(idb.record, future);
  await assert.rejects(store.save(snapshot()), /cannot be replaced/);
});
test('failed transaction preserves prior record and reports failure', async () => {
  const original = snapshot(), idb = memoryIDB(original, true), store = createDraftStore({ indexedDB: idb });
  await assert.rejects(store.save(snapshot()), /quota/);
  assert.equal(store.state, 'failed'); assert.deepEqual(idb.record, original);
});
