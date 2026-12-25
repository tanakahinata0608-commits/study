// 分割バックアップ。形は 設計と工程.md の4章。
// 書き出しは1個分ずつ、読み込みは写真1枚ずつで、全部を同時にメモリに置かない。
import * as repo from './repo.js';
import { clearUrlCache } from './images.js';
import { toYmd } from './dates.js';

const MAGIC = 'KRMCHO01';
const PART_BYTES = 48 * 1024 * 1024;
const CHUNK_BYTES = 4 * 1024 * 1024;
const MAX_HEADER = 256 * 1024 * 1024;
const err = (code) => new Error(code);

// ---- 書き出し ----
export async function planExport({ mode = 'all', partBytes = PART_BYTES } = {}) {
  const b = repo.getBackend();
  const items = repo.listItems();
  const metas = await b.getAll('meta');
  const info = new Map(metas.filter((m) => m.key.startsWith(repo.PH)).map((m) => [m.key.slice(repo.PH.length), m.value]));
  const have = new Set(await b.getAllKeys('photos'));

  const photos = [];
  for (const id of new Set(items.map((i) => i.photoId))) {
    if (!have.has(id)) continue;
    let v = info.get(id);
    if (!v) { // 控えが無い写真は中身を読んで作り直す
      const [p, t] = [await b.get('photos', id), await b.get('thumbs', id)];
      if (!p || !t) continue;
      v = { bytes: p.buf.byteLength + t.buf.byteLength, rev: repo.uid(), backed: null };
      await b.put('meta', { key: repo.PH + id, value: v });
    }
    if (mode === 'new' && v.backed === v.rev) continue;
    photos.push({ id, bytes: v.bytes, rev: v.rev });
  }

  const groups = [[]];
  let size = 0;
  for (const p of photos) {
    if (size > 0 && size + p.bytes > partBytes) { groups.push([]); size = 0; }
    groups.at(-1).push(p);
    size += p.bytes;
  }
  return {
    backupId: repo.uid(), mode, parts: groups.length, photoCount: photos.length,
    bytes: photos.reduce((s, p) => s + p.bytes, 0),
    // ここから下は backup.js の中だけで使う
    exportedAt: Date.now(), groups, built: new Set(),
    records: {
      items, tags: [...repo.listTags('item'), ...repo.listTags('coord')], brands: repo.listBrands(),
      coords: repo.listCoords(), meta: metas.filter((m) => !repo.isLocalMeta(m.key)),
    },
  };
}

export async function buildPart(plan, index, onProgress) {
  const group = plan.groups[index - 1];
  if (!group) throw err('BAD_PART');
  const b = repo.getBackend();
  const photos = [];
  const blobs = [];
  let chunk = [];
  let chunkSize = 0;
  let offset = 0;
  const add = (buf) => {
    const at = [offset, buf.byteLength];
    chunk.push(buf);
    chunkSize += buf.byteLength;
    offset += buf.byteLength;
    return at;
  };
  const flush = () => { blobs.push(new Blob(chunk)); chunk = []; chunkSize = 0; };
  for (let i = 0; i < group.length; i++) {
    const { id } = group[i];
    const [p, t] = await Promise.all([b.get('photos', id), b.get('thumbs', id)]);
    if (p && t) {
      photos.push({ id, w: p.w, h: p.h, createdAt: p.createdAt, full: add(p.buf), thumb: add(t.buf) });
      if (chunkSize >= CHUNK_BYTES) flush();
    }
    onProgress?.(i + 1, group.length);
  }
  flush();
  const head = new TextEncoder().encode(JSON.stringify({
    app: 'koromocho', format: 1, backupId: plan.backupId, exportedAt: plan.exportedAt, mode: plan.mode,
    part: index, parts: plan.parts, records: index === 1 ? plan.records : null, photos,
  }));
  const len = new DataView(new ArrayBuffer(4));
  len.setUint32(0, head.byteLength, true);
  const blob = new Blob([MAGIC, len.buffer, head, ...blobs], { type: 'application/octet-stream' });
  const n = (x) => String(x).padStart(2, '0');
  // 同じ日の「全部」と「後の分」が同じ名前になって上書きされないよう、時刻と種類も入れる
  const at = new Date(plan.exportedAt);
  const day = `${toYmd(at).replaceAll('-', '')}_${n(at.getHours())}${n(at.getMinutes())}${n(at.getSeconds())}_${plan.mode}`;
  plan.built.add(index);
  return { blob, name: `koromocho_${day}_${n(index)}of${n(plan.parts)}.koromo` };
}

export async function finishExport(plan) {
  if (plan.built.size < plan.parts) throw err('NOT_ALL_PARTS');
  const b = repo.getBackend();
  await repo.exclusive(async () => {
    const now = new Map((await b.getAll('meta')).map((m) => [m.key, m.value]));
    const ops = [
      { store: 'meta', put: { key: 'lastBackupAt', value: plan.exportedAt } },
      { store: 'meta', put: { key: 'itemsAtBackup', value: plan.records.items.length } },
    ];
    for (const { id, rev } of plan.groups.flat()) {
      const v = now.get(repo.PH + id);
      // 書き出しの間に回転した写真は rev が変わっているので、次の 'new' に入る
      if (v) ops.push({ store: 'meta', put: { key: repo.PH + id, value: { ...v, backed: rev } } });
    }
    await b.batch(ops);
  });
}

let savedUrl = null;
function dropSaved() {
  if (savedUrl) URL.revokeObjectURL(savedUrl);
  savedUrl = null;
}
export async function saveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // それ以外(押した直後でない等)は下のダウンロードへ
    }
  }
  // 前の1個は書き終わっているので離す(大きい物をためない)
  dropSaved();
  const url = URL.createObjectURL(file);
  savedUrl = url;
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => { if (savedUrl === url) dropSaved(); }, 60000);
  // ブラウザが書き終わったかは分からない。続けて出すと Chrome が黙って取り消すことがあるので、間を空ける
  await new Promise((r) => setTimeout(r, 2000));
  return 'downloaded';
}

// ---- 読み込み ----
const isInt = (n) => Number.isSafeInteger(n) && n >= 0;

async function readHeader(file) {
  if (file.size < 12) throw err('BAD_FILE');
  const top = await file.slice(0, 12).arrayBuffer();
  if (new TextDecoder().decode(new Uint8Array(top, 0, 8)) !== MAGIC) throw err('BAD_FILE');
  const n = new DataView(top).getUint32(8, true);
  const base = 12 + n;
  if (n > MAX_HEADER || base > file.size) throw err('BAD_FILE');
  let h;
  try {
    h = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.slice(12, base).arrayBuffer()));
  } catch {
    throw err('BAD_FILE');
  }
  const inFile = (r) => Array.isArray(r) && isInt(r[0]) && isInt(r[1]) && r[1] > 0 && base + r[0] + r[1] <= file.size;
  const good = h && h.app === 'koromocho' && (h.mode === 'add' ? h.format === 2 : h.format === 1) && typeof h.backupId === 'string' && isInt(h.exportedAt)
    && isInt(h.part) && isInt(h.parts) && h.part >= 1 && h.part <= h.parts && Array.isArray(h.photos)
    && h.photos.every((p) => p && typeof p.id === 'string' && p.id && inFile(p.full) && inFile(p.thumb))
    && (h.part === 1) === !!h.records;
  if (!good) throw err('BAD_FILE');
  if (h.records) h.records = cleanRecords(h.records);
  return { h, base, file };
}
function cleanRecords(r) {
  try {
    return {
      items: r.items.map((x) => repo.normalizeItem(x)), tags: r.tags.map(repo.normalizeTag),
      brands: r.brands.map(repo.normalizeBrand), coords: r.coords.map((x) => repo.normalizeCoord(x)),
      meta: r.meta.filter((m) => typeof m.key === 'string'),
    };
  } catch {
    throw err('BAD_FILE');
  }
}

/** 全ファイルの先頭を確かめ、番号ごとに1つにまとめる(同じ番号の重なりは1つだけ使う) */
async function readAll(files) {
  if (files.length === 0) throw err('BAD_FILE');
  const byPart = new Map();
  let first = null;
  for (const f of files) {
    const x = await readHeader(f);
    first ??= x.h;
    if (x.h.backupId !== first.backupId || x.h.parts !== first.parts) throw err('MIXED');
    if (!byPart.has(x.h.part)) byPart.set(x.h.part, x);
  }
  return { first, list: [...byPart.values()].sort((a, b) => a.h.part - b.h.part) };
}

export async function inspectFiles(files) {
  try {
    const { first, list } = await readAll([...files]);
    return {
      ok: true, backupId: first.backupId, parts: first.parts, found: list.map((x) => x.h.part),
      hasRecords: list[0].h.part === 1, photoCount: list.reduce((s, x) => s + x.h.photos.length, 0),
      mode: first.mode, exportedAt: first.exportedAt,
    };
  } catch (e) {
    const error = e.message === 'MIXED' ? 'MIXED' : 'BAD_FILE';
    return { ok: false, backupId: null, parts: 0, found: [], hasRecords: false, photoCount: 0, error };
  }
}

const isJpeg = (buf) => {
  const u = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  return u[0] === 0xff && u[1] === 0xd8;
};

/**
 * 分割がそろっていなければ、何も書かずに Error('MISSING_PARTS')。
 * allowMissing:true なら有る分だけ入れる(1個目が無い時は写真だけを足し、記録には触らない)。
 */
export async function importFiles(files, onProgress, { allowMissing = false } = {}) {
  const { first, list } = await readAll([...files]);
  if (list.length < first.parts && !allowMissing) throw err('MISSING_PARTS');
  const add = first.mode === 'add'; // 今の記録を残して足すだけのファイル(format 2。前の版のアプリは読まずに断る)
  const b = repo.getBackend();
  const total = list.reduce((s, x) => s + x.h.photos.length, 0);
  const before = new Set(await b.getAllKeys('photos'));
  const added = [];
  let done = 0;
  let photos = 0;
  try {
    for (const { h, base, file } of list) {
      const read = ([at, len]) => file.slice(base + at, base + at + len).arrayBuffer();
      for (let i = 0; i < h.photos.length; i += 10) {
        const ops = [];
        const group = h.photos.slice(i, i + 10);
        for (const p of group) {
          const full = await read(p.full);
          const thumb = await read(p.thumb);
          done++;
          if (add && before.has(p.id)) continue; // 前に足した写真(回転などの手直し)はそのまま残す
          if (!isJpeg(full) || !isJpeg(thumb)) continue; // 1枚の傷みで全体をあきらめない(missingPhotos に数える)
          ops.push(...repo.photoPutOps({ id: p.id, full, thumb, w: p.w, h: p.h, createdAt: p.createdAt }));
          if (!before.has(p.id)) added.push(p.id);
          photos++;
        }
        await repo.exclusive(() => b.batch(ops));
        onProgress?.(done, total);
      }
    }
    if (list[0].h.records) {
      if (add) await repo.addRecords(list[0].h.records);
      else await repo.replaceRecords(list[0].h.records, first.exportedAt);
    }
  } catch (e) {
    // 記録は元のまま。足しかけた写真を片付けて場所を空ける(片付けの失敗で元の理由を隠さない)
    try {
      for (const id of added) if (!repo.photoInUse(id)) await b.batch(repo.photoDelOps(id));
    } catch { /* 残りは sweepOrphans が片付ける */ }
    clearUrlCache();
    throw e;
  }
  clearUrlCache();
  const [p, t] = await Promise.all([b.getAllKeys('photos'), b.getAllKeys('thumbs')]);
  const [ps, ts] = [new Set(p), new Set(t)];
  const items = repo.listItems();
  return {
    items: items.length, coords: repo.listCoords().length, photos,
    missingPhotos: items.filter((i) => !ps.has(i.photoId) || !ts.has(i.photoId)).length,
  };
}

const DAYS30 = 30 * 24 * 3600 * 1000;
export async function needsBackupHint() {
  const items = repo.listItems();
  if (items.length === 0) return false;
  const last = await repo.getMeta('lastBackupAt', null);
  const since = last ?? items.reduce((m, i) => Math.min(m, i.createdAt), Infinity);
  const base = last === null ? 0 : await repo.getMeta('itemsAtBackup', 0);
  return Date.now() - since >= DAYS30 || items.length - base >= 30;
}
