// コーデの作成と編集。
import { h, clear, errorText } from '../ui/dom.js';
import { appBar, chipGroup, field, button, emptyState, photoTile } from '../ui/components.js';
import { confirmDialog, promptText, toast } from '../ui/overlay.js';
import { makeSortable } from '../ui/sortable.js';
import { pickItems } from '../ui/item-picker.js';
import { setGuard, back } from '../ui/router.js';
import { icon } from '../ui/icons.js';
import * as repo from '../core/repo.js';
import { SEASONS, WEATHERS } from '../data/presets.js';

export async function mount(el, params) {
  const original = params.id ? repo.getCoord(params.id) : null;
  if (params.id && !original) {
    el.append(appBar({ title: 'コーデ', back: true }), h('div', { class: 'content' }, emptyState({ icon: 'coords', title: 'このコーデは見つかりません' })));
    return undefined;
  }
  const draft = { name: '', itemIds: [], tagIds: [], seasons: [], weathers: [], memo: '', ...(original ? structuredClone(original) : {}) };
  draft.itemIds = draft.itemIds.filter((id) => repo.getItem(id));
  const initial = JSON.stringify(draft);
  let saving = false;
  let saved = false;
  let alive = true;

  setGuard(async () => {
    if (saving) return false;
    if (saved || JSON.stringify(draft) === initial) return true;
    return confirmDialog({ title: '変更を捨てますか?', message: '入力した内容は保存されません。', okLabel: '捨てる', cancelLabel: '入力を続ける', danger: true });
  });

  const name = h('input', { class: 'input', type: 'text', value: draft.name, maxlength: '60', placeholder: '例: 学校の日', autocomplete: 'off' });
  name.addEventListener('input', () => { draft.name = name.value; });

  // ---- 服 ----
  const itemArea = h('div', { class: 'stack' });
  let sortable = null;
  let picking = false;
  async function pick() {
    if (picking) return;
    picking = true;
    const ids = await pickItems({ selectedIds: draft.itemIds });
    picking = false;
    if (ids && alive) {
      draft.itemIds = ids;
      drawItems();
    }
  }
  function drawItems() {
    sortable?.destroy();
    sortable = null;
    clear(itemArea);
    const grid = h('div', { class: 'grid' }, draft.itemIds.map((id) => {
      const tile = photoTile({ photoId: repo.getItem(id)?.photoId });
      return h('div', { class: 'picked', dataset: { id } }, tile,
        h('button', {
          type: 'button', class: 'tile-remove', 'aria-label': 'この服を外す', 'data-nodrag': true,
          onClick: () => { draft.itemIds = draft.itemIds.filter((v) => v !== id); drawItems(); },
        }, h('span', {}, icon('close'))));
    }));
    grid.append(h('button', { type: 'button', class: 'tile add-tile', onClick: pick }, icon('plus'), h('span', { text: '服を選ぶ' })));
    itemArea.append(grid);
    if (draft.itemIds.length > 1) {
      itemArea.append(h('span', { class: 'field-hint', text: '長押しして動かすと、順番を変えられます。' }));
      sortable = makeSortable(grid, { itemSelector: '.picked', onReorder: (ids) => { draft.itemIds = ids; } });
    }
  }
  drawItems();

  // ---- タグ ----
  const tagArea = h('div', { class: 'stack' });
  function drawTags() {
    clear(tagArea).append(
      chipGroup({
        options: repo.listTags('coord').map((t) => ({ value: t.id, label: t.name })),
        values: draft.tagIds, multi: true, label: 'タグ',
        onChange: (v) => { draft.tagIds = v; },
      }),
      h('button', {
        type: 'button', class: 'link-btn', text: '＋ 新しいタグ',
        onClick: async () => {
          const value = await promptText({ title: '新しいタグ', okLabel: '追加' });
          if (!value) return;
          try {
            const tag = await repo.saveTag({ name: value, kind: 'coord' }); // 同じ名前があればそれが返る
            if (!draft.tagIds.includes(tag.id)) draft.tagIds = [...draft.tagIds, tag.id];
            drawTags();
          } catch (err) {
            toast(errorText(err), { error: true });
          }
        },
      }));
  }
  drawTags();

  const memo = h('textarea', { class: 'input', rows: '3', maxlength: '2000' });
  memo.value = draft.memo;
  memo.addEventListener('input', () => { draft.memo = memo.value; });

  const error = h('p', { class: 'form-error hidden', role: 'alert' });
  const showError = (text) => {
    error.textContent = text;
    error.classList.remove('hidden');
  };
  const saveBtn = button({ label: '保存する', kind: 'primary', block: true, onClick: save });

  async function save() {
    if (saving) return;
    error.classList.add('hidden');
    if (!draft.itemIds.length) {
      showError('服を1つ以上選んでください。');
      return;
    }
    saving = true;
    saveBtn.disabled = true;
    try {
      await repo.saveCoord({ ...structuredClone(draft), name: draft.name.trim(), memo: draft.memo.trim() });
      saved = true;
      saving = false;
      setGuard(null);
      toast('保存しました');
      if (alive) back();
    } catch (err) {
      console.error(err);
      saving = false;
      saveBtn.disabled = false;
      showError(errorText(err));
    }
  }

  async function remove() {
    const ok = await confirmDialog({ title: 'このコーデを削除しますか?', message: '服そのものは消えません。', okLabel: '削除する', danger: true });
    if (!ok || saving) return;
    saving = true;
    try {
      await repo.deleteCoord(original.id);
      saved = true;
      saving = false;
      setGuard(null);
      toast('削除しました');
      back();
    } catch (err) {
      saving = false;
      toast(errorText(err), { error: true });
    }
  }

  el.append(
    appBar({ title: original ? 'コーデ' : 'コーデを作る', back: true }),
    h('div', { class: 'content' },
      h('div', { class: 'form' },
        field('名前', name),
        field('服', itemArea),
        field('タグ', tagArea),
        field('季節', chipGroup({
          options: SEASONS.map((s) => ({ value: s.key, label: s.label })), values: draft.seasons, multi: true, label: '季節',
          onChange: (v) => { draft.seasons = v; },
        })),
        field('天気', chipGroup({
          options: WEATHERS.map((w) => ({ value: w.key, label: w.label, icon: w.icon })), values: draft.weathers, multi: true, label: '天気',
          onChange: (v) => { draft.weathers = v; },
        })),
        field('メモ', memo),
        original ? button({ label: 'このコーデを削除', kind: 'danger-quiet', icon: 'trash', block: true, onClick: remove }) : null)),
    h('div', { class: 'bottom-bar' }, error, saveBtn));

  return () => {
    alive = false;
    setGuard(null);
    sortable?.destroy();
  };
}
