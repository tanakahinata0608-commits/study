// オフライン用の控え。下の FILES は tools/make_sw.mjs が書く(ファイルを直したら必ず `node tools/make_sw.mjs`)。
// - 入れる時に全ファイルを取り、中身の指紋(SHA-256)が1つでも違えば入れない = 新旧のファイルが混ざらない。
// - 新しい版は待たせておき、画面の「更新があります」を押すか、アプリを閉じて開き直した時に切り替わる。
// - 受け持つのは自分のフォルダの FILES だけ。同じ場所のほかのアプリの控えには触らない。
/* FILES-BEGIN */
const VERSION = '9c316ca2d9';
const FILES = {
  "css/base.css": "41c33019386dad9b",
  "css/parts.css": "3df3fed2e962d5f7",
  "css/screens.css": "ee3fbc61d2d6e948",
  "icons/apple-touch-icon.png": "3e3486f70028755b",
  "icons/icon-192.png": "b71ea38a42e7b4dd",
  "icons/icon-512.png": "357d8b61980e0372",
  "index.html": "dddef8748286099c",
  "js/app.js": "d302083f70cf274c",
  "js/core/backup.js": "99801fb5e9262195",
  "js/core/calc.js": "fe23b1a9af3f308e",
  "js/core/dates.js": "080f9798034dd4e3",
  "js/core/db.js": "67870d3957b173c9",
  "js/core/images.js": "691228ab26e9eb2b",
  "js/core/memdb.js": "1dedf64ecbfacadf",
  "js/core/repo.js": "5c63de3c56b9c995",
  "js/data/presets.js": "03abff1b523fd771",
  "js/screens/coord-edit.js": "6aa31c17441a3644",
  "js/screens/coords.js": "3dbb1039c65c3492",
  "js/screens/home.js": "5167619436b9aee4",
  "js/screens/item-detail.js": "9460ba80e51859c3",
  "js/screens/item-edit.js": "68c38ac6b5d5c4fb",
  "js/screens/manage.js": "374aaec924704168",
  "js/screens/reorder.js": "ea74bcc7a52db78e",
  "js/screens/settings.js": "1de6de51e58bacc6",
  "js/ui/components.js": "b41b9161ea0d39a2",
  "js/ui/dom.js": "d77ce568cc37e1cd",
  "js/ui/icons.js": "59a3ca9c57940dd9",
  "js/ui/item-picker.js": "d61f17a56c6bb7b9",
  "js/ui/overlay.js": "9da0fc97a042b69b",
  "js/ui/router.js": "882cb35f4cd94b29",
  "js/ui/sortable.js": "0f54da6912b4913b",
  "js/ui/vgrid.js": "28e8fcfc161823cb",
  "manifest.webmanifest": "f1d2012b621cad93"
};
/* FILES-END */
const PREFIX = 'koromocho-';
const CACHE = `${PREFIX}v${VERSION}`;
const ROOT = new URL('./', self.location.href);

async function digest(path, buf) {
  let bytes = new Uint8Array(buf);
  if (!path.endsWith('.png')) bytes = bytes.filter((b) => b !== 13); // 改行の違い(CRLF)は同じとみなす
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function install() {
  const existed = await caches.has(CACHE);
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(Object.entries(FILES).map(async ([path, want]) => {
      const url = new URL(path, ROOT).href;
      const res = await fetch(new Request(url, { cache: 'reload' }));
      const buf = await res.arrayBuffer();
      if (!res.ok || await digest(path, buf) !== want) throw new Error(`控えられない: ${path}`);
      await cache.put(url, new Response(buf, { headers: { 'Content-Type': res.headers.get('Content-Type') || '' } }));
    }));
  } catch (e) {
    if (!existed) await caches.delete(CACHE);
    throw e;
  }
}

self.addEventListener('install', (e) => e.waitUntil(install()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  }
  await self.clients.claim();
})()));

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
  const path = url.pathname.slice(ROOT.pathname.length) || 'index.html';
  if (!Object.hasOwn(FILES, path)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(new URL(path, ROOT).href)) || fetch(e.request);
  })());
});
