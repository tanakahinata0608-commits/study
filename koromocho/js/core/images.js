// 写真の加工と読み出し。加工はすべて保存の前に済ませ、thumb と full は1つのトランザクションで書く。
import { exclusive, getBackend, photoDelOps, photoInUse, photoPutOps, uid } from './repo.js';

const FULL = { max: 1080, q: 0.78 };
const THUMB = { max: 320, q: 0.72 };

/** 長辺を max に収める(拡大はしない) */
export function fitSize(w, h, max) {
  const r = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * r)), h: Math.max(1, Math.round(h * r)) };
}

async function withImage(blob, fn) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    img.src = url;
    try {
      await img.decode(); // 向き(EXIF)はブラウザが直す
    } catch (e) {
      throw Object.assign(new Error('BAD_IMAGE'), { cause: e });
    }
    return await fn(img);
  } finally {
    URL.revokeObjectURL(url);
    img.removeAttribute('src');
  }
}

/** src(幅 sw・高さ sh)を deg だけ回して長辺 max の canvas に描く */
function draw(src, sw, sh, max, deg) {
  const turn = ((deg % 360) + 360) % 360;
  const { w, h } = fitSize(sw, sh, max);
  const side = turn % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = side ? h : w;
  c.height = side ? w : h;
  const g = c.getContext('2d');
  if (!g) throw new Error('NO_CANVAS');
  g.fillStyle = '#fff'; // 透明な PNG が黒くならないように
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.translate(c.width / 2, c.height / 2);
  g.rotate((turn * Math.PI) / 180);
  g.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}
async function toJpeg(c, q) {
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
  if (!b) throw new Error('ENCODE_FAILED');
  return b.arrayBuffer();
}
function render(blob, deg) {
  return withImage(blob, async (img) => {
    const big = draw(img, img.naturalWidth, img.naturalHeight, FULL.max, deg);
    let small;
    try {
      small = draw(big, big.width, big.height, THUMB.max, 0);
      return { full: await toJpeg(big, FULL.q), thumb: await toJpeg(small, THUMB.q), w: big.width, h: big.height };
    } finally {
      big.width = 0;
      if (small) small.width = 0;
    }
  });
}

export async function addPhoto(file, { rotate = 0 } = {}) {
  const r = await render(file, rotate);
  const id = uid();
  await exclusive(() => getBackend().batch(photoPutOps({ id, ...r })));
  return id;
}

let rotating = Promise.resolve(); // 続けて押しても1回ずつ順に回す
export function rotatePhoto(photoId, deg) {
  const p = rotating.then(async () => {
    const old = await getBackend().get('photos', photoId);
    if (!old) throw new Error('NOT_FOUND');
    const r = await render(new Blob([old.buf], { type: 'image/jpeg' }), deg);
    await exclusive(() => getBackend().batch(photoPutOps({ id: photoId, ...r, createdAt: old.createdAt })));
    thumbs.drop(photoId);
    fulls.drop(photoId);
  });
  rotating = p.catch(() => {});
  return p;
}

/** 写真を消す。記録がまだ使っている写真は消さない(写真の無い記録を作らないため)。 */
export async function deletePhoto(photoId) {
  await exclusive(async () => {
    if (photoInUse(photoId)) return;
    await getBackend().batch(photoDelOps(photoId));
    thumbs.drop(photoId);
    fulls.drop(photoId);
  });
}

/** どの記録からも使われていない写真(登録の途中で閉じた物など)を片付ける。書いてから1日たった物だけ。 */
export function sweepOrphans(olderThanMs = 24 * 3600 * 1000) {
  return exclusive(async () => {
    const b = getBackend();
    const used = new Set((await b.getAll('items')).map((i) => i.photoId));
    let removed = 0;
    for (const id of await b.getAllKeys('photos')) {
      if (used.has(id)) continue;
      const p = await b.get('photos', id);
      if (p && Date.now() - (p.updatedAt ?? p.createdAt) < olderThanMs) continue;
      await b.batch(photoDelOps(id));
      removed++;
    }
    return removed;
  });
}

// ---- 表示用の URL の控え(最近使った順に limit 枚) ----
function urlCache(store, limit) {
  const urls = new Map();
  const loading = new Map();
  const drop = (id) => {
    loading.delete(id);
    const u = urls.get(id);
    if (u) URL.revokeObjectURL(u);
    urls.delete(id);
  };
  const get = (id) => {
    const hit = urls.get(id);
    if (hit) {
      urls.delete(id);
      urls.set(id, hit);
      return Promise.resolve(hit);
    }
    if (loading.has(id)) return loading.get(id);
    const p = (async () => {
      try {
        const rec = await getBackend().get(store, id);
        if (loading.get(id) !== p) return get(id); // 読んでいる間に回転・差し替えがあった
        if (!rec) return null;
        const u = URL.createObjectURL(new Blob([rec.buf], { type: 'image/jpeg' }));
        urls.set(id, u);
        while (urls.size > limit) drop(urls.keys().next().value);
        return u;
      } finally {
        if (loading.get(id) === p) loading.delete(id);
      }
    })();
    loading.set(id, p);
    return p;
  };
  return { get, drop, clear: () => { for (const id of [...urls.keys(), ...loading.keys()]) drop(id); } };
}
const thumbs = urlCache('thumbs', 300);
const fulls = urlCache('photos', 3);

export const thumbUrl = (photoId) => thumbs.get(photoId);
export const fullUrl = (photoId) => fulls.get(photoId);
export function clearUrlCache() {
  thumbs.clear();
  fulls.clear();
}
