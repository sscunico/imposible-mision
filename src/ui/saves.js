// Las partidas guardadas, en este navegador (IndexedDB), separadas por cuenta de Google (src/ui/account.js). No es del
// juego original. Cada cuenta tiene SLOTS lugares; cada lugar, la foto de la partida de src/game/savegame.js (se guarda
// tal cual: IndexedDB copia los Map, Set y arreglos tipados).

const DB_NAME = 'impossible-mission-c64';
const STORE = 'saves';
const DB_VERSION = 1;
export const SLOTS = 5;

function request(r) {
  return new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
}

export class SaveStore {
  constructor(idb = globalThis.indexedDB) {
    this.idb = idb;
    this.db = null;
  }

  get available() { return !!this.idb; }

  async open() {
    if (this.db) return this.db;
    if (!this.idb) throw new Error('este navegador no deja guardar datos (IndexedDB)');
    const r = this.idb.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('account', 'account');
    };
    this.db = await request(r);
    return this.db;
  }

  async tx(mode, fn) {
    const db = await this.open();
    const t = db.transaction(STORE, mode);
    const out = await fn(t.objectStore(STORE));
    await new Promise((ok, fail) => { t.oncomplete = ok; t.onerror = () => fail(t.error); t.onabort = () => fail(t.error || new Error('se canceló')); });
    return out;
  }

  // Los lugares de una cuenta: [{ slot, savedAt, meta } | null] (sin la partida en sí).
  async list(account) {
    const all = await this.tx('readonly', s => request(s.index('account').getAll(account)));
    const out = Array.from({ length: SLOTS }, () => null);
    for (const r of all) if (r.slot >= 1 && r.slot <= SLOTS) out[r.slot - 1] = { slot: r.slot, savedAt: r.savedAt, meta: r.meta || {} };
    return out;
  }

  async get(account, slot) {
    const r = await this.tx('readonly', s => request(s.get(`${account}:${slot}`)));
    return r ? r.data : null;
  }

  async put(account, slot, data) {
    const rec = { id: `${account}:${slot}`, account, slot, savedAt: data.savedAt || Date.now(), meta: data.meta || {}, data };
    await this.tx('readwrite', s => request(s.put(rec)));
    return rec;
  }

  async remove(account, slot) {
    await this.tx('readwrite', s => request(s.delete(`${account}:${slot}`)));
  }
}
