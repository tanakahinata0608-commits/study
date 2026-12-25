// 記録(アイテム・タグ・ブランド・コーデ・設定)の読み書き。
// - メモリの記録は、保存が成功してから入れ替える(失敗したら投げる。画面は元のまま)。
// - 返す物は凍らせてある。書き換えたい時は structuredClone してから。
// - 書き込みは1つずつ順番に行う(続けて押しても数や並びがずれない)。
import { DEFAULT_ITEM_TAGS, DEFAULT_COORD_TAGS } from '../data/presets.js';
import { createIdbBackend } from './db.js';
import { compareManual } from './calc.js';
import { today, isYmd } from './dates.js';

let backend = null;
let ready = null;
const mem = { items: new Map(), tags: new Map(), brands: new Map(), coords: new Map() };
let itemOrder = null; // 通常順の控え
const listeners = new Set();

export function setBackend(b) {
  backend = b;
  ready = null;
  for (const m of Object.values(mem)) m.clear();
  itemOrder = null;
}
export function getBackend() {
  return backend;
}

export function uid() {
  const a = crypto.getRandomValues(new Uint8Array(8));
  return Date.now().toString(36) + '-' + Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify(...stores) {
  for (const s of stores) {
    for (const fn of [...listeners]) {
      try { fn(s); } catch (e) { console.error(e); }
    }
  }
}

let tail = Promise.resolve();
/** 書き込みの順番待ち。中からさらに呼ばないこと。 */
export function exclusive(fn) {
  const p = tail.then(fn);
  tail = p.catch(() => {});
  return p;
}

// ---- 形をそろえる(保存と読み込みの両方で通す) ----
const str = (v) => (typeof v === 'string' && v !== '' ? v : null);
const strs = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x !== ''))] : []);
const numOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const intMin0 = (v) => Math.max(0, Math.round(numOr(v, 0)));

export function normalizeItem(d, now = Date.now()) {
  if (!str(d.id)) throw new Error('BAD_ID');
  if (!str(d.photoId)) throw new Error('NO_PHOTO');
  return {
    id: d.id, photoId: d.photoId, tagIds: strs(d.tagIds), brandId: str(d.brandId),
    colors: strs(d.colors).slice(0, 3), pattern: str(d.pattern), material: str(d.material), size: str(d.size),
    seasons: strs(d.seasons), price: typeof d.price === 'number' && d.price >= 0 ? intMin0(d.price) : null,
    boughtOn: isYmd(d.boughtOn) ? d.boughtOn : null, wears: intMin0(d.wears),
    lastWornOn: isYmd(d.lastWornOn) ? d.lastWornOn : null, rating: Math.min(5, intMin0(d.rating)),
    memo: String(d.memo ?? ''), sortIndex: numOr(d.sortIndex, 0),
    createdAt: numOr(d.createdAt, now), updatedAt: numOr(d.updatedAt, now),
  };
}
export function normalizeCoord(d, now = Date.now()) {
  if (!str(d.id)) throw new Error('BAD_ID');
  return {
    id: d.id, name: String(d.name ?? '').trim(), itemIds: strs(d.itemIds), tagIds: strs(d.tagIds),
    seasons: strs(d.seasons), weathers: strs(d.weathers), memo: String(d.memo ?? ''),
    createdAt: numOr(d.createdAt, now), updatedAt: numOr(d.updatedAt, now),
  };
}
export function normalizeTag(d) {
  if (!str(d.id) || (d.kind !== 'item' && d.kind !== 'coord')) throw new Error('BAD_TAG');
  return { id: d.id, name: String(d.name ?? ''), kind: d.kind, sortIndex: numOr(d.sortIndex, 0) };
}
export function normalizeBrand(d) {
  if (!str(d.id)) throw new Error('BAD_ID');
  return { id: d.id, name: String(d.name ?? ''), kana: String(d.kana ?? '') };
}
const same = (a, b) => key(a) === key(b);
const key = (s) => String(s ?? '').normalize('NFKC').toLowerCase().trim();
const nameOf = (v) => {
  const n = String(v ?? '').trim();
  if (!n) throw new Error('EMPTY_NAME');
  return n;
};

function freeze(rec) {
  for (const v of Object.values(rec)) if (Array.isArray(v)) Object.freeze(v);
  return Object.freeze(rec);
}
function remember(store, rec) {
  mem[store].set(rec.id, freeze(rec));
  if (store === 'items') itemOrder = null;
  return rec;
}
function forget(store, id) {
  mem[store].delete(id);
  if (store === 'items') itemOrder = null;
}

// ---- 写真の記録(中身を読まずに大きさと「書き出し済みか」を知るための小さな控えを meta に置く) ----
// meta の 'ph:<photoId>' = {bytes, rev, backed}。rev は写真を書くたびに変わる。backed===rev なら書き出し済み。
export const PH = 'ph:';
export function photoPutOps({ id, full, thumb, w, h, createdAt }) {
  const now = Date.now();
  return [
    { store: 'thumbs', put: { id, buf: thumb } },
    { store: 'photos', put: { id, buf: full, w, h, createdAt: createdAt ?? now, updatedAt: now } },
    { store: 'meta', put: { key: PH + id, value: { bytes: full.byteLength + thumb.byteLength, rev: uid(), backed: null } } },
  ];
}
export function photoDelOps(id) {
  return [{ store: 'photos', del: id }, { store: 'thumbs', del: id }, { store: 'meta', del: PH + id }];
}
export function photoInUse(photoId, exceptItemId = null) {
  for (const it of mem.items.values()) if (it.photoId === photoId && it.id !== exceptItemId) return true;
  return false;
}

// ---- 始まりと読み直し ----
async function load() {
  const [items, tags, brands, coords] = await Promise.all(
    ['items', 'tags', 'brands', 'coords'].map((s) => backend.getAll(s)));
  for (const [s, list] of Object.entries({ items, tags, brands, coords })) {
    mem[s] = new Map(list.map((r) => [r.id, freeze(r)]));
  }
  itemOrder = null;
}
export function init() {
  ready ??= exclusive(async () => {
    backend ??= await createIdbBackend();
    if (!(await backend.get('meta', 'initialized'))) {
      const ops = [{ store: 'meta', put: { key: 'initialized', value: true } }];
      if ((await backend.count('tags')) === 0) {
        for (const [kind, names] of [['item', DEFAULT_ITEM_TAGS], ['coord', DEFAULT_COORD_TAGS]]) {
          names.forEach((name, i) => ops.push({ store: 'tags', put: { id: uid(), name, kind, sortIndex: i } }));
        }
      }
      await backend.batch(ops);
    }
    await load();
  }).catch((e) => { ready = null; throw e; });
  return ready;
}
const RECORD_STORES = ['items', 'tags', 'brands', 'coords'];
export async function reload() {
  await exclusive(load);
  notify(...RECORD_STORES);
}

// この端末だけの設定。書き出しに入れず、読み込みでも消さない。
const LOCAL_META = new Set(['initialized', 'lastBackupAt', 'itemsAtBackup', 'persisted']);
export const isLocalMeta = (k) => LOCAL_META.has(k) || k.startsWith(PH);

/** 記録を丸ごと入れ替える(1つのトランザクション。途中で失敗したら元のまま)。 */
export async function replaceRecords(records, exportedAt) {
  await exclusive(async () => {
    const ops = [];
    for (const s of RECORD_STORES) {
      ops.push({ store: s, clear: true });
      for (const put of records[s]) ops.push({ store: s, put });
    }
    for (const k of await backend.getAllKeys('meta')) if (!isLocalMeta(k)) ops.push({ store: 'meta', del: k });
    for (const m of records.meta) if (!isLocalMeta(m.key)) ops.push({ store: 'meta', put: { key: m.key, value: m.value } });
    const last = (await backend.get('meta', 'lastBackupAt'))?.value ?? 0;
    ops.push({ store: 'meta', put: { key: 'lastBackupAt', value: Math.max(last, exportedAt) } });
    ops.push({ store: 'meta', put: { key: 'itemsAtBackup', value: records.items.length } });
    await backend.batch(ops);
    await load();
  });
  notify(...RECORD_STORES);
}

/**
 * 今の記録を残したまま足す(1つのトランザクション)。タグとブランドは同じ名前の物に合わせる。
 * もう入っている id の服とコーデは飛ばすので、同じファイルを2回読んでも増えず、手直しも消えない。
 */
export async function addRecords(records) {
  await exclusive(async () => {
    const ops = [];
    const match = (store, same, extra) => {
      const ids = new Map();
      const known = [...mem[store].values()];
      for (const r of records[store]) {
        let hit = known.find((k) => same(k, r));
        if (!hit) {
          hit = { ...r, ...extra(r, known) };
          known.push(hit);
          ops.push({ store, put: hit });
        }
        ids.set(r.id, hit.id);
      }
      return (id) => ids.get(id) ?? null;
    };
    const tagId = match('tags', (a, b) => a.kind === b.kind && a.name === b.name, (r, known) => ({
      sortIndex: known.filter((k) => k.kind === r.kind).reduce((m, k) => Math.max(m, k.sortIndex + 1), 0) }));
    const brandId = match('brands', (a, b) => a.name === b.name, () => ({}));
    const tagIds = (r) => r.tagIds.map(tagId).filter(Boolean);
    const items = records.items.filter((i) => !mem.items.has(i.id)).sort(compareManual);
    const top = listItems()[0]?.sortIndex ?? 0;
    items.forEach((i, n) => ops.push({ store: 'items', put: {
      ...i, tagIds: tagIds(i), brandId: i.brandId && brandId(i.brandId), sortIndex: top - items.length + n } }));
    for (const c of records.coords) if (!mem.coords.has(c.id)) ops.push({ store: 'coords', put: { ...c, tagIds: tagIds(c) } });
    if (ops.length) await backend.batch(ops);
    await load();
  });
  notify(...RECORD_STORES);
}

// ---- アイテム ----
export function listItems() {
  itemOrder ??= [...mem.items.values()].sort(compareManual);
  return itemOrder.slice();
}
export function getItem(id) {
  return mem.items.get(id) ?? null;
}
export async function saveItem(draft) {
  const saved = await exclusive(async () => {
    const old = draft.id ? mem.items.get(draft.id) : null;
    const now = Date.now();
    let rec;
    if (old) {
      rec = normalizeItem({ ...old, ...draft, sortIndex: draft.sortIndex ?? old.sortIndex, createdAt: old.createdAt, updatedAt: now }, now);
    } else {
      const top = listItems()[0];
      rec = normalizeItem({
        ...draft, id: draft.id || uid(), sortIndex: draft.sortIndex ?? (top ? top.sortIndex - 1 : 0), updatedAt: now,
      }, now);
    }
    const ops = [{ store: 'items', put: rec }];
    if (rec.photoId !== old?.photoId) {
      // 写真が無い記録は作らない
      const [p, t] = await Promise.all([backend.get('photos', rec.photoId), backend.get('thumbs', rec.photoId)]);
      if (!p || !t) throw new Error('NO_PHOTO');
      // 差し替えた前の写真は、記録と同じトランザクションで消す
      if (old && !photoInUse(old.photoId, old.id)) ops.push(...photoDelOps(old.photoId));
    }
    await backend.batch(ops);
    return remember('items', rec);
  });
  notify('items');
  return saved;
}
export async function deleteItem(id) {
  const touched = await exclusive(async () => {
    const it = mem.items.get(id);
    if (!it) return null;
    const now = Date.now();
    const coords = coordsUsing(id).map((c) => ({ ...c, itemIds: c.itemIds.filter((x) => x !== id), updatedAt: now }));
    const ops = coords.map((put) => ({ store: 'coords', put }));
    ops.push({ store: 'items', del: id });
    if (!photoInUse(it.photoId, id)) ops.push(...photoDelOps(it.photoId));
    await backend.batch(ops);
    for (const c of coords) remember('coords', c);
    forget('items', id);
    return coords.length;
  });
  if (touched !== null) notify('items');
  if (touched) notify('coords');
  return { coordsTouched: touched ?? 0 };
}
export function coordsUsing(id) {
  return listCoords().filter((c) => c.itemIds.includes(id));
}
export async function addWear(id, n = 1) {
  const saved = await exclusive(async () => {
    const it = mem.items.get(id);
    if (!it) throw new Error('NOT_FOUND');
    const wears = Math.max(0, it.wears + n);
    // 0回に戻したら「最後に着た日」も無しに戻す(押し間違いの取り消し)
    const lastWornOn = n > 0 ? today() : wears === 0 ? null : it.lastWornOn;
    const rec = { ...it, wears, lastWornOn, updatedAt: Date.now() };
    await backend.put('items', rec);
    return remember('items', rec);
  });
  notify('items');
  return saved;
}
export async function moveItem(id, beforeId) {
  if (id === beforeId) return;
  await exclusive(async () => {
    const it = mem.items.get(id);
    const list = listItems().filter((x) => x.id !== id);
    const at = beforeId == null ? list.length : list.findIndex((x) => x.id === beforeId);
    if (!it || at < 0) throw new Error('NOT_FOUND');
    if (list.length === 0) return;
    const a = list[at - 1]?.sortIndex;
    const b = list[at]?.sortIndex;
    if (a !== undefined && b !== undefined && b - a < 1e-6) {
      list.splice(at, 0, it);
      const recs = list.map((x, i) => ({ ...x, sortIndex: i }));
      await backend.putMany('items', recs);
      for (const r of recs) remember('items', r);
      return;
    }
    const sortIndex = a === undefined ? b - 1 : b === undefined ? a + 1 : (a + b) / 2;
    const rec = { ...it, sortIndex };
    await backend.put('items', rec);
    remember('items', rec);
  });
  notify('items');
}

// ---- タグ ----
export function listTags(kind) {
  return [...mem.tags.values()].filter((t) => t.kind === kind)
    .sort((a, b) => a.sortIndex - b.sortIndex || (a.id < b.id ? -1 : 1));
}
/** 同じ種類に同じ名前があれば、作らず(変えず)それを返す */
export async function saveTag({ id, name, kind }) {
  const n = nameOf(name);
  const saved = await exclusive(async () => {
    const old = id ? mem.tags.get(id) : null;
    const k = old?.kind ?? kind;
    const list = listTags(k);
    const dup = list.find((t) => t.id !== id && same(t.name, n));
    if (dup) return dup;
    const rec = normalizeTag({ id: id || uid(), kind: k, name: n, sortIndex: old?.sortIndex ?? (list.at(-1)?.sortIndex ?? -1) + 1 });
    await backend.put('tags', rec);
    return remember('tags', rec);
  });
  notify('tags');
  return saved;
}
export async function reorderTags(kind, ids) {
  await exclusive(async () => {
    const list = listTags(kind);
    const first = [...new Set(ids)].map((id) => list.find((t) => t.id === id)).filter(Boolean);
    const recs = [...first, ...list.filter((t) => !ids.includes(t.id))].map((t, i) => ({ ...t, sortIndex: i }));
    await backend.putMany('tags', recs);
    for (const r of recs) remember('tags', r);
  });
  notify('tags');
}
async function deleteUnused(store, id, countUse) {
  const res = await exclusive(async () => {
    const count = countUse();
    if (count > 0) return { ok: false, reason: 'in_use', count };
    await backend.del(store, id);
    forget(store, id);
    return { ok: true };
  });
  if (res.ok) notify(store);
  return res;
}
const countIn = (store, test) => [...mem[store].values()].filter(test).length;
export function deleteTag(id) {
  const uses = (r) => r.tagIds.includes(id);
  return deleteUnused('tags', id, () => countIn('items', uses) + countIn('coords', uses));
}

// ---- ブランド ----
const ja = new Intl.Collator('ja');
export function listBrands() {
  return [...mem.brands.values()].sort((a, b) => ja.compare(a.kana || a.name, b.kana || b.name) || ja.compare(a.name, b.name));
}
export async function saveBrand({ id, name, kana }) {
  const n = nameOf(name);
  const saved = await exclusive(async () => {
    const old = id ? mem.brands.get(id) : null;
    const dup = [...mem.brands.values()].find((b) => b.id !== id && same(b.name, n));
    if (dup) return dup;
    const rec = normalizeBrand({ id: id || uid(), name: n, kana: String(kana ?? old?.kana ?? '').trim() });
    await backend.put('brands', rec);
    return remember('brands', rec);
  });
  notify('brands');
  return saved;
}
export function deleteBrand(id) {
  return deleteUnused('brands', id, () => countIn('items', (i) => i.brandId === id));
}

// ---- コーデ ----
export function listCoords() {
  return [...mem.coords.values()].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
}
export function getCoord(id) {
  return mem.coords.get(id) ?? null;
}
export async function saveCoord(draft) {
  const saved = await exclusive(async () => {
    const old = draft.id ? mem.coords.get(draft.id) : null;
    const now = Date.now();
    const rec = normalizeCoord({
      ...old, ...draft, id: draft.id || uid(), createdAt: old?.createdAt ?? draft.createdAt, updatedAt: now,
    }, now);
    rec.itemIds = rec.itemIds.filter((x) => mem.items.has(x)); // 編集中に消えた服は入れない
    await backend.put('coords', rec);
    return remember('coords', rec);
  });
  notify('coords');
  return saved;
}
export async function deleteCoord(id) {
  await exclusive(async () => {
    await backend.del('coords', id);
    forget('coords', id);
  });
  notify('coords');
}

// ---- 設定 ----(onChange は呼ばない。描き直しの中で setMeta しても輪にならないように)
export async function getMeta(k, fallback) {
  const r = await backend.get('meta', k);
  return r === undefined || r === null ? fallback : r.value;
}
export function setMeta(k, value) {
  return exclusive(() => backend.put('meta', { key: k, value }));
}
