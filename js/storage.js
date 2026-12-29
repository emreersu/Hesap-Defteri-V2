/*
 * Hesap Defteri v2 — depolama.
 *
 * v2, eski uygulamayla aynı alan adında (emreersu.github.io) çalıştığı için
 * tarayıcı deposunu onunla paylaşır. Bu yüzden:
 *  - v2'nin tüm anahtarları "hd2_" ile başlar; eski uygulamanınkiler "butce_" ile.
 *  - v2 "butce_" anahtarlarına ASLA yazmaz ve onları silmez; yalnızca
 *    "Eski uygulamadan kopyala" seçilince okur.
 *  - Anlık görüntüler (otomatik yedekler) ayrı bir IndexedDB veritabanında
 *    ("hesap-defteri-v2") tutulur.
 */
(function (root) {
  'use strict';

  const PREFIX = 'hd2_';
  const KEYS = {
    entries: PREFIX + 'entries',
    rateHistory: PREFIX + 'rate_history',
    recurring: PREFIX + 'recurring',
    budgets: PREFIX + 'budgets',
    settings: PREFIX + 'settings',
    invFx: PREFIX + 'inv_fx',
    invPositions: PREFIX + 'inv_positions',
    invSave: PREFIX + 'inv_save',
    invRates: PREFIX + 'inv_rates',
    invDividends: PREFIX + 'inv_dividends',
    customCategories: PREFIX + 'custom_categories',
    calendarEvents: PREFIX + 'calendar_events',
    lastBackup: PREFIX + 'last_backup',
    iosHint: PREFIX + 'ios_hint_dismissed',
    lock: PREFIX + 'lock',
    lastSnapshotDay: PREFIX + 'last_snapshot_day',
    v1Imported: PREFIX + 'v1_imported_at',
  };

  // Eski uygulamanın anahtarları — yalnızca okunur.
  const V1_KEYS = {
    entries: 'butce_entries', recurring: 'butce_recurring', budgets: 'butce_budgets',
    settings: 'butce_settings', invFx: 'butce_inv_fx', invFund: 'butce_inv_fund',
    invPositions: 'butce_inv_positions', invSave: 'butce_inv_save',
    invDividends: 'butce_inv_dividends', customCategories: 'butce_custom_categories',
    calendarEvents: 'butce_calendar_events',
  };

  let onError = null;
  let lastError = null;

  function safeParse(raw, fallback) {
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  }

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      try { return JSON.parse(raw); } catch (e) { return raw; } // eski düz metin değerler
    } catch (e) { return fallback; }
  }

  // Her yazma burada; hata olursa sessizce yutulmaz, uygulamaya bildirilir.
  function save(key, value) {
    if (!key.startsWith(PREFIX)) throw new Error('v2 yalnızca kendi anahtarlarına yazar: ' + key);
    try {
      localStorage.setItem(key, JSON.stringify(value));
      if (lastError) { lastError = null; if (onError) onError(null); }
      return true;
    } catch (e) {
      lastError = e;
      if (onError) onError(e);
      return false;
    }
  }

  function remove(key) {
    if (!key.startsWith(PREFIX)) throw new Error('v2 yalnızca kendi anahtarlarını siler: ' + key);
    try { localStorage.removeItem(key); } catch (e) { /* yoksay */ }
  }

  function setErrorHandler(fn) { onError = fn; }

  function usageBytes() {
    let n = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PREFIX)) n += (k.length + (localStorage.getItem(k) || '').length) * 2;
      }
    } catch (e) { /* yoksay */ }
    return n;
  }

  // ---------- kalıcı depolama ----------
  async function persistStatus() {
    if (!navigator.storage || !navigator.storage.persisted) return 'unsupported';
    try { return (await navigator.storage.persisted()) ? 'granted' : 'not-granted'; }
    catch (e) { return 'unsupported'; }
  }

  async function requestPersist() {
    if (!navigator.storage || !navigator.storage.persist) return 'unsupported';
    try {
      if (await navigator.storage.persisted()) return 'granted';
      return (await navigator.storage.persist()) ? 'granted' : 'not-granted';
    } catch (e) { return 'unsupported'; }
  }

  async function estimate() {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    try { return await navigator.storage.estimate(); } catch (e) { return null; }
  }

  // ---------- anlık görüntüler (IndexedDB) ----------
  const DB_NAME = 'hesap-defteri-v2';
  const STORE = 'snapshots';
  const MAX_SNAPSHOTS = 12;
  let dbPromise = null;

  function openDb() {
    if (!('indexedDB' in root)) return Promise.reject(new Error('IndexedDB yok'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
    return dbPromise;
  }

  function tx(mode, fn) {
    return openDb().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      let result;
      Promise.resolve(fn(store)).then(r => { result = r; });
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }

  function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  async function addSnapshot(reason, data, summary) {
    const rec = { createdAt: new Date().toISOString(), reason, summary: summary || '', data: JSON.stringify(data) };
    const id = await tx('readwrite', store => reqP(store.add(rec)));
    await pruneSnapshots();
    return id;
  }

  async function listSnapshots() {
    const all = await tx('readonly', store => reqP(store.getAll()));
    return (all || []).map(s => ({ id: s.id, createdAt: s.createdAt, reason: s.reason, summary: s.summary, size: s.data.length }))
      .sort((a, b) => b.id - a.id);
  }

  async function getSnapshot(id) {
    const s = await tx('readonly', store => reqP(store.get(id)));
    return s ? JSON.parse(s.data) : null;
  }

  async function pruneSnapshots() {
    const list = await listSnapshots();
    const extra = list.slice(MAX_SNAPSHOTS);
    if (extra.length === 0) return;
    await tx('readwrite', store => Promise.all(extra.map(s => reqP(store.delete(s.id)))));
  }

  // ---------- eski uygulamadan okuma (salt okunur) ----------
  function readV1() {
    const out = {};
    let found = false;
    try {
      Object.keys(V1_KEYS).forEach(k => {
        const raw = localStorage.getItem(V1_KEYS[k]);
        if (raw != null) { found = true; out[k] = safeParse(raw, undefined); }
      });
    } catch (e) { return null; }
    if (!found) return null;
    // v1, eski "Fon & Borsa" kayıtlarını ilk açılışta pozisyonlara taşırdı; taşınmamışsa
    // burada aynı şekilde çevrilir.
    if (!Array.isArray(out.invPositions) && Array.isArray(out.invFund)) {
      out.invPositions = out.invFund.map(f => {
        const purchases = Array.isArray(f.purchases) ? f.purchases : [{ date: f.date, amount: f.principal || 0 }];
        const n = purchases.length || 1;
        const paid = purchases.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        return {
          id: f.id, assetClass: 'fon', symbol: f.name || 'Taşınan Kayıt', currency: f.currency || 'TRY',
          lots: purchases.map(p => ({ date: p.date, qty: 1, price: p.amount, remainingQty: 1 })),
          sales: [], currentPrice: ((Number(f.current) || paid) / n), lastPriceUpdate: null,
        };
      });
    }
    delete out.invFund;
    return out;
  }

  root.Store = {
    PREFIX, KEYS, load, save, remove, setErrorHandler, usageBytes,
    persistStatus, requestPersist, estimate,
    addSnapshot, listSnapshots, getSnapshot,
    readV1, get lastError() { return lastError; },
  };
})(typeof self !== 'undefined' ? self : this);
