// 起動: 保存場所を開く → 画面の経路を登録 → 始める。
import { register, start, onRoute, go, preload } from './ui/router.js';
import { h } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { emptyState, button } from './ui/components.js';
import { confirmDialog } from './ui/overlay.js';
import { errorText } from './ui/dom.js';
import * as repo from './core/repo.js';
import { createIdbBackend } from './core/db.js';
import { sweepOrphans } from './core/images.js';

register('/home', () => import('./screens/home.js'), { tab: 'home' });
register('/item/new', () => import('./screens/item-edit.js'));
register('/item/:id/edit', () => import('./screens/item-edit.js'));
register('/item/:id', () => import('./screens/item-detail.js'));
register('/reorder', () => import('./screens/reorder.js'));
register('/manage/:what', () => import('./screens/manage.js'));
register('/coords', () => import('./screens/coords.js'), { tab: 'coords' });
register('/coord/new', () => import('./screens/coord-edit.js'));
register('/coord/:id', () => import('./screens/coord-edit.js'));
register('/settings', () => import('./screens/settings.js'), { tab: 'settings' });

const TABS = [
  ['home', 'クローゼット', 'hanger', '/home'],
  ['coords', 'コーデ帖', 'coords', '/coords'],
  ['settings', '設定', 'settings', '/settings'],
];

function buildTabbar() {
  const buttons = TABS.map(([key, label, name, path]) => {
    const btn = h('button', { type: 'button', class: 'tab', onClick: () => go(path, { replace: true }) },
      icon(name), h('span', { text: label }));
    return [key, btn];
  });
  const bar = h('nav', { class: 'tabbar hidden', 'aria-label': 'メニュー' }, buttons.map(([, b]) => b));
  onRoute((tab) => {
    bar.classList.toggle('hidden', !tab);
    for (const [key, btn] of buttons) {
      btn.classList.toggle('is-active', key === tab);
      if (key === tab) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
  });
  return bar;
}

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function installHint() {
  const KEY = 'koromocho.installHintShown';
  try {
    if (isStandalone() || localStorage.getItem(KEY) || !/iPhone|iPad|Android/.test(navigator.userAgent)) return;
    localStorage.setItem(KEY, '1');
  } catch {
    return;
  }
  confirmDialog({
    title: 'ホーム画面に追加してください',
    message: 'ブラウザのまま使うと、しばらく開かないうちに写真が消えることがあります。共有ボタン(またはメニュー)から「ホーム画面に追加」して、そのアイコンから使ってください。',
    okLabel: 'わかった',
    cancelLabel: null,
  });
}

function showUpdate(onClick) {
  document.querySelector('.update-banner')?.remove();
  document.body.append(h('button', { type: 'button', class: 'update-banner', text: '更新があります。押して読み直す', onClick }));
}

// 新しい版は sw.js が全部そろえて待っている。押されたら切り替えて読み直す(それまでは古い版のまま動く)。
async function registerWorker() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const hadController = !!sw.controller;
  let pressed = false;
  sw.addEventListener('controllerchange', () => {
    if (pressed) location.reload();
    else if (hadController) showUpdate(() => location.reload()); // 別のタブで更新された
  });
  const watch = (worker) => {
    if (!worker) return;
    const check = () => {
      if (worker.state !== 'installed' || !sw.controller) return;
      showUpdate(() => { pressed = true; worker.postMessage('skipWaiting'); });
    };
    worker.addEventListener('statechange', check);
    check();
  };
  try {
    const reg = await sw.register('./sw.js', { updateViaCache: 'none' });
    watch(reg.waiting);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
  } catch (err) {
    console.warn(err);
  }
}

async function boot() {
  const app = document.getElementById('app');
  registerWorker();
  try {
    repo.setBackend(await createIdbBackend());
    await repo.init();
  } catch (err) {
    console.error(err);
    app.replaceChildren(emptyState({
      icon: 'info',
      title: '始められませんでした',
      text: errorText(err),
      action: button({ label: 'もう一度試す', kind: 'primary', onClick: () => location.reload() }),
    }));
    return;
  }
  app.replaceChildren(buildTabbar());
  start();
  installHint();
  // 残りの画面も先に読んでおく(あとで版が変わっても、開いている画面に新旧が混ざらない)
  setTimeout(preload, 500);
  // 登録の途中で閉じて残った写真の片づけ(1日より古い物だけ)
  setTimeout(() => sweepOrphans().catch((err) => console.warn(err)), 5000);
}

boot();
