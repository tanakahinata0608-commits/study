// ハッシュで画面を切り替える。history.state.idx で「何番目の画面か」を覚える。
import { closeTop, hasOpen, closeAll, toast } from './overlay.js';
import { errorText, h } from './dom.js';

const routes = [];
let currentIdx = 0;
let cleanup = null;
let screenEl = null;
let guard = null;
let asking = false;
let reverting = null; // 番地を戻している途中の待ち受け
let token = 0;
let routeListener = null;

export function register(pattern, loader, { tab = null } = {}) {
  const keys = [];
  const regex = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ regex, keys, loader, tab });
}

export function onRoute(fn) {
  routeListener = fn;
}

/** 画面を離れてよいか聞く関数を置く(入力途中の確認)。null で外す。 */
export function setGuard(fn) {
  guard = fn;
}

async function mayLeave() {
  if (!guard) return true;
  if (asking) return false;
  asking = true;
  try {
    return await guard();
  } finally {
    asking = false;
  }
}

export async function go(path, { replace = false } = {}) {
  if (!(await mayLeave())) return;
  guard = null;
  if (replace) history.replaceState({ idx: currentIdx }, '', `#${path}`);
  else history.pushState({ idx: ++currentIdx }, '', `#${path}`);
  await render();
}

export function back() {
  if (currentIdx > 0) history.back();
  else go('/home', { replace: true });
}

// history.go は後から効くので、戻り終わるまで待てるようにする
function revert(idx) {
  const delta = currentIdx - idx;
  if (!delta) return Promise.resolve();
  return new Promise((resolve) => {
    reverting = resolve;
    history.go(delta);
  });
}

async function onPop() {
  if (reverting) {
    const done = reverting;
    reverting = null;
    done();
    return;
  }
  let idx = history.state?.idx;
  if (idx === undefined) {
    idx = currentIdx + 1;
    history.replaceState({ idx }, '', location.href);
  }
  // 開いているシートや確認があれば、「戻る」はそれを閉じるだけにする
  if (hasOpen()) {
    closeTop();
    revert(idx);
    return;
  }
  if (guard) {
    // いったん元の画面の番地に戻してから確認する
    const delta = idx - currentIdx;
    await revert(idx);
    if (await mayLeave()) {
      guard = null;
      if (delta) history.go(delta);
    }
    return;
  }
  currentIdx = idx;
  await render();
}

function parse() {
  const raw = location.hash.replace(/^#/, '') || '/home';
  const [path, search = ''] = raw.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(search)) };
}

async function render() {
  const mine = ++token;
  closeAll();
  const { path, query } = parse();
  let route = null;
  let match = null;
  for (const r of routes) {
    match = path.match(r.regex);
    if (match) { route = r; break; }
  }
  if (!route) {
    history.replaceState({ idx: currentIdx }, '', '#/home');
    return render();
  }
  const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));

  try { cleanup?.(); } catch (err) { console.error(err); }
  cleanup = null;
  screenEl?.remove();
  const el = h('main', { class: 'screen' });
  screenEl = el;
  document.getElementById('app').prepend(el);
  routeListener?.(route.tab);

  try {
    const mod = await route.loader();
    if (mine !== token) return;
    const done = await mod.mount(el, params, query);
    if (mine !== token) { done?.(); return; }
    cleanup = done || null;
  } catch (err) {
    console.error(err);
    if (mine === token) toast(errorText(err), { error: true });
  }
}

/** すべての画面の部品を読んでおく */
export function preload() {
  for (const r of routes) r.loader().catch((err) => console.warn(err));
}

export function start() {
  currentIdx = history.state?.idx ?? 0;
  history.replaceState({ idx: currentIdx }, '', location.hash || '#/home');
  window.addEventListener('popstate', onPop);
  window.addEventListener('beforeunload', (e) => {
    if (guard) e.preventDefault();
  });
  render();
}
