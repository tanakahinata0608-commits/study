// 手動の並び替え(長押しで動かす)。
import { h, clear, errorText } from '../ui/dom.js';
import { appBar, chipGroup, photoTile, emptyState } from '../ui/components.js';
import { makeSortable } from '../ui/sortable.js';
import { toast } from '../ui/overlay.js';
import * as repo from '../core/repo.js';

const LIMIT = 300;

export async function mount(el, params, query) {
  const tags = repo.listTags('item');
  let tagId = tags.some((t) => t.id === query.tag) ? query.tag : '';
  if (!tagId && repo.listItems().length > LIMIT) tagId = tags[0]?.id || '';

  const note = h('p', { class: 'lead', text: '長押ししてから動かします。並びは「通常順」に使われます。' });
  const area = h('div');

  const inScope = () => (tagId ? repo.listItems().filter((it) => it.tagIds.includes(tagId)) : repo.listItems());

  async function onReorder(ids, movedId) {
    const i = ids.indexOf(movedId);
    let beforeId = ids[i + 1] ?? null;
    if (beforeId === null && i > 0) {
      // 絞った範囲の最後へ動かしたときは、1つ前の服のすぐ後ろに入れる
      const all = repo.listItems().filter((it) => it.id !== movedId);
      beforeId = all[all.findIndex((it) => it.id === ids[i - 1]) + 1]?.id ?? null;
    }
    try {
      await repo.moveItem(movedId, beforeId);
    } catch (err) {
      toast(errorText(err), { error: true });
      draw();
    }
  }

  let sortable = null;
  function draw() {
    const items = inScope();
    sortable?.destroy();
    sortable = null;
    clear(area);
    if (!items.length) {
      area.append(emptyState({ title: '並び替える服がありません' }));
    } else if (items.length > LIMIT) {
      area.append(emptyState({ icon: 'filter', title: tagId ? 'このタグは服が多すぎます' : 'タグで絞ってください', text: `長押しで動かせるのは${LIMIT}着までです(いまは${items.length}着)。服の詳細の「…」からは、何着あっても先頭か末尾へ移せます。` }));
    } else {
      const grid = h('div', { class: 'grid' }, items.map((it) => photoTile({ photoId: it.photoId, id: it.id })));
      area.append(grid);
      sortable = makeSortable(grid, { itemSelector: '.tile', onReorder });
    }
  }

  el.append(
    appBar({ title: '並び替え', back: true }),
    chipGroup({
      options: [{ value: '', label: 'すべて' }, ...tags.map((t) => ({ value: t.id, label: t.name }))],
      values: [tagId], scroll: true, label: 'タグで絞る',
      onChange: ([v]) => { tagId = v || ''; draw(); },
    }),
    h('div', { class: 'content' }, note, area));
  draw();
  return () => sortable?.destroy();
}
