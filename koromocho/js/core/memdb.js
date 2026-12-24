// 試験用の入れ物(メモリだけ)。db.js と同じ形。
export const STORES = {
  items: 'id', thumbs: 'id', photos: 'id', tags: 'id', brands: 'id', coords: 'id', meta: 'key',
};

/*
 * Backend.batch(ops) — 設計に足した口。複数の store への書き込みを「全部入る か 何も入らない」で行う。
 *   ops = [{store, put: value} | {store, del: key} | {store, clear: true}]
 */
export function createMemBackend() {
  let data = Object.fromEntries(Object.keys(STORES).map((s) => [s, new Map()]));
  const of = (s) => {
    if (!data[s]) throw new Error('NO_STORE ' + s);
    return data[s];
  };
  const sorted = (s) => [...of(s).keys()].sort();
  const b = {
    async get(s, k) { return structuredClone(of(s).get(k)); },
    async getAll(s) { return sorted(s).map((k) => structuredClone(of(s).get(k))); },
    async getAllKeys(s) { return sorted(s); },
    async count(s) { return of(s).size; },
    async batch(ops) {
      const next = { ...data };
      for (const op of ops) {
        of(op.store);
        if (next[op.store] === data[op.store]) next[op.store] = new Map(data[op.store]);
        const m = next[op.store];
        if (op.clear) m.clear();
        else if ('del' in op) m.delete(op.del);
        else {
          const key = op.put[STORES[op.store]];
          if (typeof key !== 'string') throw new Error('BAD_KEY');
          m.set(key, structuredClone(op.put));
        }
      }
      data = next;
    },
    put: (store, value) => b.batch([{ store, put: value }]),
    putMany: (store, values) => b.batch(values.map((put) => ({ store, put }))),
    del: (store, key) => b.batch([{ store, del: key }]),
    clear: (store) => b.batch([{ store, clear: true }]),
  };
  return b;
}
