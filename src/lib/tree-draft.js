import { validateComposition, validateCustomAsset } from './tree-composition.js';

const KEY = 'current';
function validatedSnapshot(snapshot) {
  const customAssets = snapshot.customAssets ?? [];
  const composition = validateComposition(snapshot, customAssets);
  return { ...composition, customAssets: customAssets.map(validateCustomAsset) };
}

/** One atomic record keeps custom artwork and its composition inseparable. */
export function createDraftStore({ indexedDB = globalThis.indexedDB, name = 'ornament-tree-drafts' } = {}) {
  let database, state = 'dirty', blocked = false, queue = Promise.resolve();
  const open = () => {
    if (database) return Promise.resolve(database);
    if (!indexedDB) return Promise.reject(new Error('Local saving is unavailable in this browser'));
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('drafts')) request.result.createObjectStore('drafts');
      };
      request.onerror = () => reject(request.error ?? new Error('Cannot open saved tree'));
      request.onblocked = () => reject(new Error('Close other tree tabs to enable saving'));
      request.onsuccess = () => {
        database = request.result;
        database.onversionchange = () => { database.close(); database = undefined; blocked = true; state = 'failed'; };
        resolve(database);
      };
    });
  };
  const transaction = async (mode, action) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Tree could not be saved'));
      try {
        const request = action(tx.objectStore('drafts'));
        request.onsuccess = () => { result = request.result; };
      } catch (error) { tx.abort(); reject(error); }
    });
  };
  const load = async () => {
    try {
      const value = await transaction('readonly', store => store.get(KEY));
      if (value === undefined) return null;
      try { const snapshot = validatedSnapshot(value); state = 'saved'; return snapshot; }
      catch (error) { blocked = true; throw error; }
    } catch (error) { state = 'failed'; throw error; }
  };
  const save = snapshot => {
    // Clone now, not after a queued write: later UI edits must not change this write.
    let value;
    try { value = validatedSnapshot(snapshot); } catch (error) { state = 'failed'; return Promise.reject(error); }
    state = 'saving';
    const work = queue.catch(() => {}).then(async () => {
      if (blocked) throw new Error('Existing saved tree cannot be replaced by this version');
      const db = await open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('drafts', 'readwrite'), store = tx.objectStore('drafts');
        let reason;
        tx.oncomplete = resolve;
        tx.onerror = tx.onabort = () => reject(reason ?? tx.error ?? new Error('Tree could not be saved'));
        const check = store.get(KEY);
        check.onsuccess = () => {
          try {
            if (check.result !== undefined) validatedSnapshot(check.result);
            store.put(value, KEY);
          } catch (error) { reason = error; blocked = true; tx.abort(); }
        };
      });
      state = 'saved';
    }).catch(error => { state = 'failed'; throw error; });
    queue = work;
    return work;
  };
  return { load, save, get state() { return state; }, close() { database?.close(); database = undefined; } };
}
