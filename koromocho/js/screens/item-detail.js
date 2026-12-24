// 服の詳細。
import { h, clear, yen, errorText } from '../ui/dom.js';
import { appBar, button, emptyState, loadPhoto, photoTile } from '../ui/components.js';
import { actionMenu, confirmDialog, toast } from '../ui/overlay.js';
import { go, back } from '../ui/router.js';
import { icon } from '../ui/icons.js';
import * as repo from '../core/repo.js';
import { fullUrl } from '../core/images.js';
import { costPerWear } from '../core/calc.js';
import { fmtJa } from '../core/dates.js';
import { COLORS, PATTERNS, MATERIALS, SEASONS } from '../data/presets.js';
import { homeItems } from './home.js';

const labelOf = (list, key) => list.find((x) => x.key === key)?.label;

export async function mount(el, params) {
  const id = params.id;
  let deleting = false;
  let list = await homeItems();
  const index = () => list.findIndex((it) => it.id === id);

  const photo = h('div', { class: 'detail-photo' });
  const info = h('div', { class: 'detail-info' });
  const content = h('div', { class: 'content is-swipe' }, photo, info);
  let shownPhoto = null;

  async function remove() {
    const used = repo.coordsUsing(id).length;
    const ok = await confirmDialog({
      title: 'この服を削除しますか?',
      message: used ? `${used}件のコーデで使っています。そのコーデからも外れます。写真も消え、元には戻せません。` : '写真も消え、元には戻せません。',
      okLabel: '削除する', danger: true,
    });
    if (!ok) return;
    deleting = true;
    try {
      await repo.deleteItem(id);
      toast('削除しました');
      back();
    } catch (err) {
      deleting = false;
      toast(errorText(err), { error: true });
    }
  }

  async function menu() {
    if (!repo.getItem(id)) return;
    const choice = await actionMenu({
      title: 'この服',
      items: [
        { label: '編集する', icon: 'edit', value: 'edit' },
        { label: '通常順の先頭へ移す', icon: 'sort', value: 'top' },
        { label: '通常順の末尾へ移す', icon: 'sort', value: 'bottom' },
        { label: '削除する', icon: 'trash', value: 'delete', danger: true },
      ],
    });
    if (choice === 'edit') go(`/item/${id}/edit`);
    if (choice === 'top' || choice === 'bottom') moveTo(choice);
    if (choice === 'delete') remove();
  }

  /** 何着あっても使える並び替え */
  async function moveTo(where) {
    try {
      const first = repo.listItems()[0]?.id;
      if (where === 'bottom') await repo.moveItem(id, null);
      else if (first !== id) await repo.moveItem(id, first);
      list = await homeItems();
      draw();
      toast(where === 'top' ? '通常順の先頭へ移しました' : '通常順の末尾へ移しました');
    } catch (err) {
      toast(errorText(err), { error: true });
    }
  }

  async function wear(n) {
    try {
      await repo.addWear(id, n); // 続けて押した分も、repo が順番に全部足す
    } catch (err) {
      toast(errorText(err), { error: true });
    }
  }

  function move(delta) {
    const i = index();
    const next = i < 0 ? null : list[i + delta];
    if (next) go(`/item/${next.id}`, { replace: true });
  }

  const infoRow = (label, value) => (value === null || value === undefined || value === ''
    ? null
    : h('div', { class: 'info-row' }, h('dt', { text: label }), h('dd', {}, value)));

  function draw() {
    const item = repo.getItem(id);
    if (!item) {
      if (!deleting) {
        clear(photo);
        clear(info).append(emptyState({ title: 'この服は見つかりません' }));
      }
      return;
    }
    if (shownPhoto !== item.photoId) {
      shownPhoto = item.photoId;
      clear(photo).className = 'detail-photo';
      loadPhoto(photo, item.photoId, fullUrl);
    }
    const tags = repo.listTags('item').filter((t) => item.tagIds.includes(t.id)).map((t) => t.name);
    const brand = repo.listBrands().find((b) => b.id === item.brandId)?.name;
    const colors = item.colors.map((key) => COLORS.find((c) => c.key === key)).filter(Boolean);
    const cpw = costPerWear(item.price, item.wears);
    const coords = repo.coordsUsing(id);
    const i = index();

    const minus = h('button', { type: 'button', class: 'btn', onClick: () => wear(-1) }, '−1');
    minus.disabled = item.wears <= 0;

    clear(info).append(...[
      i >= 0 && list.length > 1 ? h('div', { class: 'pager' },
        pagerButton('back', '前の服', i > 0, () => move(-1)),
        h('span', { class: 'num', text: `${i + 1} / ${list.length}` }),
        pagerButton('next', '次の服', i < list.length - 1, () => move(1))) : null,
      h('section', { class: 'card wear-card' },
        h('div', { class: 'wear-numbers' },
          h('div', {}, h('span', { class: 'field-label', text: '着た回数' }), h('strong', { class: 'big num', text: `${item.wears}回` })),
          h('div', {}, h('span', { class: 'field-label', text: '1回あたり' }), h('strong', { class: 'big num', text: yen(cpw) }))),
        h('div', { class: 'btn-row' }, minus, button({ label: '+1 着た', kind: 'primary', onClick: () => wear(1) })),
        item.lastWornOn ? h('p', { class: 'field-hint', text: `最後に着た日: ${fmtJa(item.lastWornOn)}` }) : null),
      h('dl', { class: 'card info-list' }, ...[
        infoRow('タグ', tags.join('、')),
        infoRow('ブランド', brand),
        infoRow('色', colors.length ? h('span', { class: 'color-list' }, colors.map((c) =>
          h('span', { class: 'color-item' }, h('span', { class: 'swatch', style: { background: c.hex } }), c.label))) : null),
        infoRow('柄', labelOf(PATTERNS, item.pattern)),
        infoRow('素材', labelOf(MATERIALS, item.material)),
        infoRow('サイズ', item.size),
        infoRow('季節', item.seasons.map((s) => labelOf(SEASONS, s)).filter(Boolean).join('、')),
        infoRow('値段', item.price === null ? null : yen(item.price)),
        infoRow('買った日', item.boughtOn ? fmtJa(item.boughtOn) : null),
        infoRow('お気に入り度', item.rating ? h('span', { class: 'star-text', 'aria-label': `星${item.rating}`, text: '★'.repeat(item.rating) }) : null),
        item.memo ? h('div', { class: 'info-row is-long' }, h('dt', { text: 'メモ' }), h('dd', { text: item.memo })) : null,
      ].filter(Boolean)),
      coords.length ? h('section', {},
        h('h2', { class: 'section-title', text: `使っているコーデ(${coords.length})` }),
        h('div', { class: 'coord-strip' }, coords.slice(0, 30).map((c) => {
          const tile = photoTile({
            photoId: repo.getItem(c.itemIds[0])?.photoId,
            label: c.name || '名前のないコーデ',
            onClick: () => go(`/coord/${c.id}`),
          });
          return h('div', { class: 'coord-mini' }, tile, h('span', { class: 'ellipsis', text: c.name || '名前のないコーデ' }));
        }))) : null,
    ].filter(Boolean));
  }

  function pagerButton(name, label, enabled, onClick) {
    const b = h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, onClick }, icon(name));
    b.disabled = !enabled;
    return b;
  }

  // 左右スワイプで前後(画面の端から始まる動きは OS の操作なので無視)
  let start = null;
  content.addEventListener('pointerdown', (e) => {
    start = e.clientX < 24 || e.clientX > window.innerWidth - 24 || e.target.closest('.coord-strip') ? null : { x: e.clientX, y: e.clientY };
  });
  content.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) move(dx < 0 ? 1 : -1);
  });
  content.addEventListener('pointercancel', () => { start = null; });

  el.append(appBar({ title: '服の詳細', back: true, actions: [{ icon: 'more', label: '編集・移動・削除', onClick: menu }] }), content);
  draw();
  const off = repo.onChange(draw);
  return off;
}
