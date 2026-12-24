// コーデ帖(一覧)。
import { h, clear } from '../ui/dom.js';
import { appBar, chipGroup, emptyState, button, fab, field, loadPhoto } from '../ui/components.js';
import { openSheet } from '../ui/overlay.js';
import { go } from '../ui/router.js';
import { icon } from '../ui/icons.js';
import * as repo from '../core/repo.js';
import { filterCoords } from '../core/calc.js';
import { SEASONS, WEATHERS } from '../data/presets.js';

const PAGE = 24;
const blankFilter = () => ({ tagIds: [], seasons: [], weathers: [] });
let filter = blankFilter();
let lastScroll = 0;
let lastShown = PAGE;

export async function mount(el) {
  let coords = [];
  let shown = 0;
  const banner = h('div');
  const emptyArea = h('div');
  const grid = h('div', { class: 'coord-grid' });
  const sentinel = h('div', { class: 'sentinel' });
  const content = h('div', { class: 'content has-fab' }, banner, emptyArea, grid, sentinel);

  // 写真は画面に近づいた行だけ読む
  const photos = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      photos.unobserve(entry.target);
      const coord = repo.getCoord(entry.target.dataset.id);
      const holders = entry.target.querySelectorAll('.collage-cell');
      holders.forEach((holder, i) => loadPhoto(holder, repo.getItem(coord?.itemIds[i])?.photoId));
    }
  }, { root: content, rootMargin: '400px 0px' });
  const more = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && shown < coords.length) append(PAGE);
  }, { root: content, rootMargin: '600px 0px' });

  function card(coord) {
    const cells = Math.min(4, coord.itemIds.length);
    const name = coord.name || '名前のないコーデ';
    const node = h('button', { type: 'button', class: 'coord-card', dataset: { id: coord.id }, onClick: () => go(`/coord/${coord.id}`) },
      h('span', { class: `collage n${cells}` },
        cells ? Array.from({ length: cells }, () => h('span', { class: 'collage-cell' })) : h('span', { class: 'collage-cell' }, icon('hanger'))),
      h('span', { class: 'coord-name ellipsis', text: name }),
      h('span', { class: 'coord-meta' },
        h('span', { text: `${coord.itemIds.length}点` }),
        WEATHERS.filter((w) => coord.weathers.includes(w.key)).map((w) => h('span', { class: 'weather-mark', title: w.label }, icon(w.icon)))));
    if (cells) photos.observe(node);
    return node;
  }

  function append(n) {
    const next = coords.slice(shown, shown + n);
    grid.append(...next.map(card));
    shown += next.length;
    lastShown = Math.max(PAGE, shown);
    // 見えたままなら次も足せるように見張り直す
    more.unobserve(sentinel);
    if (shown < coords.length) more.observe(sentinel);
  }

  const active = () => filter.tagIds.length + filter.seasons.length + filter.weathers.length > 0;
  const reset = () => { filter = blankFilter(); draw(PAGE); };

  function draw(initialCount) {
    const tagIds = new Set(repo.listTags('coord').map((t) => t.id));
    filter.tagIds = filter.tagIds.filter((id) => tagIds.has(id));
    const all = repo.listCoords();
    coords = filterCoords(all, filter);
    shown = 0;
    photos.disconnect();
    clear(grid);
    clear(banner);
    clear(emptyArea);
    if (active() && all.length) {
      banner.append(h('div', { class: 'banner' },
        h('span', { text: `絞り込み中: ${coords.length}件 / ${all.length}件` }),
        h('button', { type: 'button', class: 'link-btn', text: '解除', onClick: reset })));
    }
    if (!all.length) {
      emptyArea.append(emptyState({
        icon: 'coords',
        title: 'コーデはまだありません',
        text: '登録した服を組み合わせて残せます。',
        action: button({ label: 'コーデを作る', kind: 'primary', icon: 'plus', onClick: () => go('/coord/new') }),
      }));
    } else if (!coords.length) {
      emptyArea.append(emptyState({ icon: 'filter', title: '条件に合うコーデがありません', action: button({ label: '絞り込みを解除する', onClick: reset }) }));
    }
    append(initialCount);
  }

  function openFilter() {
    const body = h('div', { class: 'form' });
    const count = h('span');
    const touched = () => {
      content.scrollTop = 0;
      draw(PAGE);
      count.textContent = `${coords.length}件を表示`;
    };
    const group = (label, key, options) => field(label, chipGroup({
      options, values: filter[key], multi: true, label,
      onChange: (v) => { filter[key] = v; touched(); },
    }));
    const build = () => clear(body).append(
      group('タグ', 'tagIds', repo.listTags('coord').map((t) => ({ value: t.id, label: t.name }))),
      group('季節', 'seasons', SEASONS.map((s) => ({ value: s.key, label: s.label }))),
      group('天気', 'weathers', WEATHERS.map((w) => ({ value: w.key, label: w.label, icon: w.icon }))));
    build();
    count.textContent = `${coords.length}件を表示`;
    const sheet = openSheet({
      title: '絞り込み',
      body,
      footer: [
        button({ label: 'すべて解除', onClick: () => { filter = blankFilter(); build(); touched(); } }),
        h('button', { type: 'button', class: 'btn btn-primary', onClick: () => sheet.close() }, count),
      ],
    });
  }

  el.append(
    appBar({ title: 'コーデ帖', actions: [{ icon: 'filter', label: '絞り込み', onClick: openFilter }] }),
    content,
    fab('コーデを作る', () => go('/coord/new')));

  draw(lastShown);
  content.scrollTop = lastScroll;
  content.addEventListener('scroll', () => { lastScroll = content.scrollTop; }, { passive: true });
  const off = repo.onChange(() => draw(Math.max(PAGE, shown)));
  return () => { off(); photos.disconnect(); more.disconnect(); };
}
