// On-device storage. Records live in localStorage; receipt photos in IndexedDB.
(function (root) {
  'use strict';
  const KEY = 'gigtax_v2';
  const TYPES = ['income', 'expense', 'trip', 'payment'];

  const blank = () => ({ version: 2, name: '', started: false, profile: { status: 'single', state: '' }, records: [] });
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function validRecord(r) {
    if (!r || typeof r.id !== 'string' || !TYPES.includes(r.type) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return false;
    const value = r.type === 'trip' ? r.miles : r.amount;
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
  }

  function parse(text) {
    const d = JSON.parse(text);
    if (!d || d.version !== 2 || !Array.isArray(d.records) || !d.records.every(validRecord)) {
      throw new Error('Not a valid GigTax backup file.');
    }
    const profile = Object.assign(blank().profile, d.profile);
    if (profile.state && !root.TaxData.STATES[profile.state]) profile.state = '';
    return Object.assign(blank(), d, { profile });
  }

  let readFailed = false;
  function load() {
    try {
      const text = localStorage.getItem(KEY);
      return text ? parse(text) : blank();
    } catch (e) {
      readFailed = true; // never overwrite data we could not read
      return blank();
    }
  }

  function save(data) {
    if (readFailed) return false;
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }

  function replace(data) { readFailed = false; return save(data); }

  function photoDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('gigtax', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('receipts');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function photoTx(mode, action) {
    const db = await photoDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('receipts', mode);
      const req = action(tx.objectStore('receipts'));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    });
  }

  root.Store = {
    load, save, replace, parse, newId,
    erase() { readFailed = false; localStorage.removeItem(KEY); return photoTx('readwrite', (s) => s.clear()).catch(() => {}); },
    savePhoto: (id, blob) => photoTx('readwrite', (s) => s.put(blob, id)),
    getPhoto: (id) => photoTx('readonly', (s) => s.get(id)),
    deletePhoto: (id) => photoTx('readwrite', (s) => s.delete(id)),
    get readFailed() { return readFailed; }
  };
})(this);
