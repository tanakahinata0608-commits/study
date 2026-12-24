// クローゼット(服の一覧)。
import { h, clear } from '../ui/dom.js';
import { appBar, chipGroup, photoTile, emptyState, button, fab, field, stars } from '../ui/components.js';
import { openSheet, actionMenu } from '../ui/overlay.js';
import { virtualGrid } from '../ui/vgrid.js';
import { go } from '../ui/router.js';
import { icon } from '../ui/icons.js';
import * as repo from '../core/repo.js';
import { defaultFilter, isFiltered, filterItems, sortItems } from '../core/calc.js';
import { today } from '../core/dates.js';
import { needsBackupHint } from '../core/backup.js';
import { COLORS, PATTERNS, MATERIALS, SIZES, SEASONS } from '../data/presets.js';

const SORTS = [
  ['manual', '通常順'], ['new', '登録が新しい順'], ['old', '登録が古い順'],
  ['wearsDesc', 'よく着ている順'], ['wearsAsc', 'あまり着ていない順'],
  ['lastWornDesc', '最近着た順'], ['lastWornAsc', 'しばらく着ていない順'],
  ['cpwAsc', '1回あたりが安い順'], ['cpwDesc', '1回あたりが高い順'],
  ['priceDesc', '値段が高い順'], ['priceAsc', '値段が安い順'],
];

let lastScroll = 0;
let hintClosed = false;

async function loadView() {
  const [sort, saved] = await Promise.all([repo.getMeta('homeSort', 'manual'), repo.getMeta('homeFilter', null)]);
  return { sort, filter: { ...defaultFilter(), ...(saved || {}) } };
}

function apply({ sort, filter }) {
  return sortItems(filterItems(repo.listItems(), filter, today()), sort);
}

/** いまの一覧の並び(詳細の前後送りに使う)。 */
export async function homeItems() {
  return apply(await loadView());
}

/** 消えたタグ・ブランドを条件から外す */
function tidy(filter) {
  const tagIds = new Set(repo.listTags('item').map((t) => t.id));
  const brandIds = new Set(repo.listBrands().map((b) => b.id));
  filter.tagIds = filter.tagIds.filter((id) => tagIds.has(id));
  filter.brandIds = filter.brandIds.filter((id) => brandIds.has(id));
}

export async function mount(el) {
  const view = await loadView();
  let items = [];

  const chipsArea = h('div');
  const bannerArea = h('div');
  const emptyArea = h('div');
  const content = h('div', { class: 'content has-fab' });
  const grid = virtualGrid({
    count: 0,
    renderTile(i) {
      const item = items[i];
      return photoTile({
        photoId: item.photoId,
        id: item.id,
        onClick: () => go(`/item/${item.id}`),
      });
    },
  });
  content.append(bannerArea, emptyArea, grid.el);

  const save = () => {
    repo.setMeta('homeSort', view.sort);
    repo.setMeta('homeFilter', view.filter);
  };
  const changed = () => {
    save();
    content.scrollTop = 0;
    draw();
  };
  const resetFilter = () => {
    view.filter = defaultFilter();
    changed();
  };

  function openAdd() {
    actionMenu({
      title: '服を登録する',
      items: [
        { label: '1枚ずつ登録', icon: 'camera', value: '/item/new' },
        { label: '写真をまとめて登録', icon: 'image', value: '/item/new?bulk=1' },
      ],
    }).then((path) => path && go(path));
  }

  function drawChips() {
    const tags = repo.listTags('item');
    const current = view.filter.tagIds;
    const group = chipGroup({
      options: [{ value: '', label: 'すべて' }, ...tags.map((t) => ({ value: t.id, label: t.name }))],
      values: current.length ? current : [''],
      scroll: true,
      label: 'タグで絞る',
      onChange: ([id]) => {
        view.filter.tagIds = id ? [id] : [];
        changed();
      },
    });
    const oldLeft = chipsArea.firstChild?.scrollLeft || 0;
    clear(chipsArea).append(group);
    group.scrollLeft = oldLeft;
  }

  function draw() {
    items = apply(view);
    drawChips();
    const total = repo.listItems().length;

    clear(bannerArea);
    if (isFiltered(view.filter) && total) {
      bannerArea.append(h('div', { class: 'banner' },
        h('span', { text: `絞り込み中: ${items.length}着 / ${total}着` }),
        h('button', { type: 'button', class: 'link-btn', text: '解除', onClick: resetFilter })));
    }
    showBackupHint();

    clear(emptyArea);
    if (!total) {
      emptyArea.append(emptyState({
        title: 'まだ服がありません',
        text: '写真を撮って、持っている服を登録しましょう。',
        action: button({ label: '服を登録する', kind: 'primary', icon: 'plus', onClick: openAdd }),
      }));
    } else if (!items.length) {
      emptyArea.append(emptyState({
        icon: 'filter',
        title: '条件に合う服がありません',
        action: button({ label: '絞り込みを解除する', onClick: resetFilter }),
      }));
    }
    grid.setCount(items.length);
  }

  async function showBackupHint() {
    if (hintClosed || !repo.listItems().length || !(await needsBackupHint())) return;
    if (bannerArea.querySelector('.is-hint')) return;
    const banner = h('div', { class: 'banner is-hint' },
      h('button', { type: 'button', class: 'link-btn banner-main', text: 'データを守るため、バックアップを書き出しましょう', onClick: () => go('/settings') }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': '閉じる', onClick: () => { hintClosed = true; banner.remove(); } }, icon('close')));
    bannerArea.append(banner);
  }

  function openSort() {
    const list = h('div', { class: 'menu' }, SORTS.map(([key, label]) =>
      h('button', {
        type: 'button',
        class: view.sort === key ? 'menu-item is-selected' : 'menu-item',
        'aria-pressed': String(view.sort === key),
        onClick: () => { view.sort = key; sheet.close(); changed(); },
      }, h('span', { text: label }), view.sort === key ? icon('check') : null)));
    const tag = view.filter.tagIds[0];
    const sheet = openSheet({
      title: '並び替え',
      body: list,
      footer: button({
        label: '手動で並び替える(長押し)',
        onClick: () => { sheet.close(); go(tag ? `/reorder?tag=${encodeURIComponent(tag)}` : '/reorder'); },
      }),
    });
  }

  function openFilter() {
    const body = h('div', { class: 'form' });
    const count = h('span');
    const paintCount = () => {
      count.textContent = `${filterItems(repo.listItems(), view.filter, today()).length}着を表示`;
    };
    const touched = () => { paintCount(); changed(); };
    const group = (label, key, options, extra = {}) => {
      if (!options.length) return null;
      return field(label, chipGroup({
        options, values: view.filter[key], multi: true, label, ...extra,
        onChange: (values) => { view.filter[key] = values; touched(); },
      }));
    };
    function build() {
      const text = h('input', { class: 'input', type: 'search', value: view.filter.text, placeholder: 'メモに含まれる言葉', autocomplete: 'off' });
      text.addEventListener('input', () => { view.filter.text = text.value.trim(); touched(); });
      clear(body).append(...[
        group('タグ', 'tagIds', repo.listTags('item').map((t) => ({ value: t.id, label: t.name }))),
        group('ブランド', 'brandIds', repo.listBrands().map((b) => ({ value: b.id, label: b.name }))),
        group('季節', 'seasons', SEASONS.map((s) => ({ value: s.key, label: s.label }))),
        group('色', 'colors', COLORS.map((c) => ({ value: c.key, label: c.label, swatch: c.hex }))),
        group('柄', 'patterns', PATTERNS.map((p) => ({ value: p.key, label: p.label }))),
        group('素材', 'materials', MATERIALS.map((m) => ({ value: m.key, label: m.label }))),
        group('サイズ', 'sizes', SIZES.map((s) => ({ value: s, label: s }))),
        field('お気に入り度(この数以上)', stars({ value: view.filter.ratingMin, onChange: (n) => { view.filter.ratingMin = n; touched(); } })),
        field('しばらく着ていない', chipGroup({
          options: [[30, '30日以上'], [90, '90日以上'], [180, '半年以上'], [365, '1年以上'], ['never', '一度も着ていない']]
            .map(([value, label]) => ({ value, label })),
          values: view.filter.notWornDays === null ? [] : [view.filter.notWornDays],
          onChange: ([v]) => { view.filter.notWornDays = v ?? null; touched(); },
        })),
        field('メモ', text),
      ].filter(Boolean));
    }
    build();
    paintCount();
    const sheet = openSheet({
      title: '絞り込み',
      body,
      footer: [
        button({ label: 'すべて解除', onClick: () => { view.filter = defaultFilter(); build(); touched(); } }),
        h('button', { type: 'button', class: 'btn btn-primary', onClick: () => sheet.close() }, count),
      ],
    });
  }

  el.append(
    appBar({
      title: 'クローゼット',
      actions: [
        { icon: 'sort', label: '並び替え', onClick: openSort },
        { icon: 'filter', label: '絞り込み', onClick: openFilter },
      ],
    }),
    chipsArea, content, fab('服を登録する', openAdd));

  tidy(view.filter);
  draw();
  grid.drawNow();
  if (lastScroll) {
    content.scrollTop = lastScroll;
    grid.drawNow();
  }
  content.addEventListener('scroll', () => { lastScroll = content.scrollTop; }, { passive: true });

  const off = repo.onChange((store) => {
    if (store === 'items' || store === 'tags' || store === 'brands') { tidy(view.filter); draw(); }
  });
  return () => { off(); grid.destroy(); };
}
