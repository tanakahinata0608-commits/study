// 服を選ぶ全画面。選んだ順に番号を付ける。
import { h } from './dom.js';
import { pushOverlay } from './overlay.js';
import { appBar, chipGroup, photoTile, setOrder, emptyState } from './components.js';
import { virtualGrid } from './vgrid.js';
import * as repo from '../core/repo.js';

export function pickItems({ selectedIds = [], title = '服を選ぶ' } = {}) {
  return new Promise((resolve) => {
    let selected = selectedIds.filter((id) => repo.getItem(id));
    const all = repo.listItems();
    let items = all;
    const orderOf = (id) => selected.indexOf(id) + 1;

    const done = h('span', { text: '' });
    const paintDone = () => { done.textContent = `決定(${selected.length})`; };

    const grid = virtualGrid({
      count: items.length,
      renderTile(i) {
        const item = items[i];
        const tile = photoTile({
          photoId: item.photoId,
          id: item.id,
          order: orderOf(item.id),
          onClick: () => {
            selected = selected.includes(item.id) ? selected.filter((v) => v !== item.id) : [...selected, item.id];
            for (const node of grid.el.children) setOrder(node, orderOf(node.dataset.id));
            paintDone();
          },
        });
        tile.setAttribute('aria-pressed', String(selected.includes(item.id)));
        return tile;
      },
    });

    const tags = repo.listTags('item');
    const content = h('div', { class: 'content scroll' });
    const chips = chipGroup({
      options: tags.map((t) => ({ value: t.id, label: t.name })),
      scroll: true,
      label: 'タグで絞る',
      onChange: ([tagId]) => {
        items = tagId ? all.filter((it) => it.tagIds.includes(tagId)) : all;
        content.scrollTop = 0;
        grid.setCount(items.length);
      },
    });
    content.append(all.length ? grid.el : emptyState({ title: 'まだ服がありません', text: '先にクローゼットで服を登録してください。' }));

    let entry = null;
    const bar = appBar({
      title,
      back: () => entry.close(),
      actions: [{ label: '決定', onClick: () => entry.close(selected) }],
    });
    const ok = bar.querySelector('.appbar-actions button');
    ok.className = 'appbar-text';
    ok.append(done);
    paintDone();

    const el = h('div', { class: 'fullscreen' }, bar, tags.length ? chips : null, content);
    entry = pushOverlay(el, (result) => {
      grid.destroy();
      resolve(result || null);
    });
  });
}
