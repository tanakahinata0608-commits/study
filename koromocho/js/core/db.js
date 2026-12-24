// IndexedDB の入れ物。書き込みは「トランザクションが完了した」時に初めて成功とする。
// 容量不足は QuotaExceededError(error.name)のまま呼び出し側へ投げる。
import { STORES } from './memdb.js';

const NAME = 'koromocho';
const VERSION = 1;
const OPEN_TIMEOUT = 15000;

function open() {
  return new Promise((resolve, reject) => {
    const fail = (cause) => reject(Object.assign(new Error('NO_STORAGE'), { cause }));
    let req;
    let late = false;
    try {
      req = globalThis.indexedDB.open(NAME, VERSION);
    } catch (e) {
      fail(e);
      return;
    }
    const timer = setTimeout(() => { late = true; fail(new Error('timeout')); }, OPEN_TIMEOUT);
    req.onupgradeneeded = () => {
      for (const [s, keyPath] of Object.entries(STORES)) {
        if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath });
      }
    };
    req.onerror = () => { clearTimeout(timer); fail(req.error); };
    req.onsuccess = () => {
      clearTimeout(timer);
      if (late) req.result.close();
      else resolve(req.result);
    };
  });
}

export async function createIdbBackend() {
  let conn = null;
  const connect = () => {
    conn ??= open().then((db) => {
      const drop = () => { conn = null; };
      db.onversionchange = () => { db.close(); drop(); };
      db.onclose = drop;
      return db;
    }).catch((e) => { conn = null; throw e; });
    return conn;
  };

  function run(db, stores, mode, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
      let req;
      let thrown = null;
      tx.oncomplete = () => resolve(req?.result);
      tx.onabort = () => reject(thrown ?? tx.error ?? new Error('ABORTED'));
      try {
        req = work(tx);
      } catch (e) {
        thrown = e;
        tx.abort();
      }
    });
  }
  // iOS は裏に回っている間に接続を切ることがある。その時だけ開き直して1回やり直す
  // (どの操作も同じ値の上書きか削除なので、2回行っても結果は同じ)。
  const lost = (e) => e?.name === 'InvalidStateError'
    || (e?.name === 'UnknownError' && /connection|server lost/i.test(e.message));
  async function tx(stores, mode, work) {
    try {
      return await run(await connect(), stores, mode, work);
    } catch (e) {
      if (!lost(e)) throw e;
      conn = null;
      return run(await connect(), stores, mode, work);
    }
  }

  const read = (store, work) => tx([store], 'readonly', (t) => work(t.objectStore(store)));
  const batch = async (ops) => {
    if (ops.length === 0) return;
    await tx([...new Set(ops.map((o) => o.store))], 'readwrite', (t) => {
      for (const op of ops) {
        const s = t.objectStore(op.store);
        if (op.clear) s.clear();
        else if ('del' in op) s.delete(op.del);
        else s.put(op.put);
      }
    });
  };

  await connect();
  return {
    get: (store, key) => read(store, (s) => s.get(key)),
    getAll: (store) => read(store, (s) => s.getAll()),
    getAllKeys: (store) => read(store, (s) => s.getAllKeys()),
    count: (store) => read(store, (s) => s.count()),
    batch,
    put: (store, value) => batch([{ store, put: value }]),
    putMany: (store, values) => batch(values.map((put) => ({ store, put }))),
    del: (store, key) => batch([{ store, del: key }]),
    clear: (store) => batch([{ store, clear: true }]),
  };
}
