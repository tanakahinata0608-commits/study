// タグとブランドの管理。
import { h, clear, errorText } from '../ui/dom.js';
import { appBar, emptyState, button } from '../ui/components.js';
import { confirmDialog, promptFields, toast } from '../ui/overlay.js';
import { makeSortable } from '../ui/sortable.js';
import { icon } from '../ui/icons.js';
import { go } from '../ui/router.js';
import * as repo from '../core/repo.js';

const KINDS = {
  itemTags: { title: '服のタグ', noun: 'タグ', kind: 'item', used: '着の服' },
  coordTags: { title: 'コーデのタグ', noun: 'タグ', kind: 'coord', used: '件のコーデ' },
  brands: { title: 'ブランド', noun: 'ブランド', kind: null, used: '着の服' },
};

const sameName = (a, b) => a.normalize('NFKC').toLowerCase().trim() === b.normalize('NFKC').toLowerCase().trim();

export async function mount(el, params) {
  const conf = KINDS[params.what];
  if (!conf) {
    go('/settings', { replace: true });
    return undefined;
  }
  const isTag = conf.kind !== null;
  const area = h('div');
  let sortable = null;

  const entries = () => (isTag ? repo.listTags(conf.kind) : repo.listBrands());

  async function edit(entry) {
    const fields = [{ key: 'name', label: '名前', value: entry?.name }];
    if (!isTag) fields.push({ key: 'kana', label: 'よみ(カナ・並び順に使います)', value: entry?.kana });
    const values = await promptFields({ title: entry ? `${conf.noun}を直す` : `${conf.noun}を追加`, fields, okLabel: entry ? '保存' : '追加' });
    if (!values) return;
    if (entries().some((x) => x.id !== entry?.id && sameName(x.name, values.name))) {
      toast(`同じ名前の${conf.noun}があります`, { error: true });
      return;
    }
    try {
      if (isTag) await repo.saveTag({ id: entry?.id, name: values.name, kind: conf.kind });
      else await repo.saveBrand({ id: entry?.id, name: values.name, kana: values.kana || values.name });
    } catch (err) {
      toast(errorText(err), { error: true });
    }
  }

  async function remove(entry) {
    const ok = await confirmDialog({ title: `「${entry.name}」を削除しますか?`, okLabel: '削除する', danger: true });
    if (!ok) return;
    try {
      const result = isTag ? await repo.deleteTag(entry.id) : await repo.deleteBrand(entry.id);
      if (!result.ok) {
        await confirmDialog({ title: '削除できません', message: `${result.count}${conf.used}で使っています。使っているものから外すと削除できます。`, okLabel: 'わかった', cancelLabel: null });
      }
    } catch (err) {
      toast(errorText(err), { error: true });
    }
  }

  function draw() {
    sortable?.destroy();
    sortable = null;
    clear(area);
    const list = entries();
    if (!list.length) {
      area.append(emptyState({ title: `${conf.noun}はまだありません` }));
      return;
    }
    const box = h('div', { class: 'card list' }, list.map((entry) =>
      h('div', { class: 'list-row', dataset: { id: entry.id } },
        h('div', { class: 'list-main' },
          h('span', { class: 'ellipsis', text: entry.name }),
          !isTag && entry.kana && entry.kana !== entry.name ? h('span', { class: 'field-hint ellipsis', text: entry.kana }) : null),
        h('button', { type: 'button', class: 'icon-btn', 'data-nodrag': true, 'aria-label': `${entry.name}を直す`, onClick: () => edit(entry) }, icon('edit')),
        h('button', { type: 'button', class: 'icon-btn is-danger', 'data-nodrag': true, 'aria-label': `${entry.name}を削除`, onClick: () => remove(entry) }, icon('trash')))));
    area.append(box);
    if (isTag) {
      sortable = makeSortable(box, {
        itemSelector: '.list-row',
        onReorder: (ids) => repo.reorderTags(conf.kind, ids).catch((err) => { toast(errorText(err), { error: true }); draw(); }),
      });
    }
  }

  el.append(
    appBar({ title: conf.title, back: true }),
    h('div', { class: 'content' },
      isTag ? h('p', { class: 'lead', text: '長押しして動かすと、並び順を変えられます。' }) : null,
      area),
    h('div', { class: 'bottom-bar' }, button({ label: `${conf.noun}を追加`, kind: 'primary', icon: 'plus', block: true, onClick: () => edit(null) })));
  draw();
  const off = repo.onChange(draw);
  return () => { off(); sortable?.destroy(); };
}
