// 画面で共通に使う部品。
import { h } from './dom.js';
import { icon } from './icons.js';
import { back as goBack } from './router.js';
import { thumbUrl } from '../core/images.js';

export function appBar({ title, back = false, actions = [] }) {
  return h('header', { class: 'appbar' },
    back ? h('button', { type: 'button', class: 'appbar-back', onClick: typeof back === 'function' ? back : goBack },
      icon('back'), h('span', { text: '戻る' })) : null,
    h('h1', { class: back ? 'appbar-title' : 'appbar-title is-root', text: title }),
    h('div', { class: 'appbar-actions' }, actions.map((a) =>
      h('button', { type: 'button', class: a.text ? 'appbar-text' : 'icon-btn', 'aria-label': a.label, onClick: a.onClick },
        a.icon ? icon(a.icon) : null, a.text ? h('span', { text: a.text }) : null))));
}

/** options: [{value,label,swatch?,icon?}]。押すと選び、もう一度押すと外れる。 */
export function chipGroup({ options, values = [], multi = false, max = Infinity, onChange, scroll = false, label }) {
  let selected = [...values];
  const el = h('div', { class: scroll ? 'chips chips-scroll' : 'chips', role: 'group', 'aria-label': label });
  const buttons = options.map((o) => {
    const btn = h('button', {
      type: 'button',
      class: 'chip',
      onClick: () => {
        if (selected.includes(o.value)) selected = selected.filter((v) => v !== o.value);
        else if (!multi) selected = [o.value];
        else if (selected.length >= max) {
          el.dispatchEvent(new CustomEvent('chips-max', { bubbles: true, detail: max }));
          return;
        } else selected = [...selected, o.value];
        paint();
        onChange?.([...selected]);
      },
    },
    o.swatch ? h('span', { class: 'swatch', style: { background: o.swatch } }) : null,
    o.icon ? icon(o.icon) : null,
    h('span', { class: 'chip-label', text: o.label }));
    return [o.value, btn];
  });
  function paint() {
    for (const [value, btn] of buttons) {
      const on = selected.includes(value);
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }
  paint();
  el.append(...buttons.map(([, btn]) => btn));
  return el;
}

export function stars({ value = 0, onChange }) {
  let current = value;
  const el = h('div', { class: 'stars', role: 'group', 'aria-label': 'お気に入り度' });
  const buttons = [1, 2, 3, 4, 5].map((n) => h('button', {
    type: 'button',
    class: 'star',
    'aria-label': `星${n}`,
    onClick: () => {
      current = current === n ? 0 : n;
      paint();
      onChange?.(current);
    },
  }, icon('star')));
  function paint() {
    buttons.forEach((b, i) => {
      b.classList.toggle('is-selected', i < current);
      b.setAttribute('aria-pressed', String(i < current));
    });
  }
  paint();
  el.append(...buttons);
  return el;
}

export function setOrder(tile, order) {
  tile.querySelector('.tile-order')?.remove();
  tile.classList.toggle('is-selected', !!order);
  tile.setAttribute('aria-pressed', String(!!order));
  if (order) tile.append(h('span', { class: 'tile-order', text: String(order) }));
}

/** 写真の欄に画像を読み込む。無ければ灰色のまま。 */
export function loadPhoto(holder, photoId, getUrl = thumbUrl) {
  const img = h('img', { alt: '', draggable: 'false', decoding: 'async' });
  img.addEventListener('load', () => holder.classList.add('has-photo'));
  img.addEventListener('error', () => img.remove());
  holder.append(h('span', { class: 'tile-empty' }, icon('image')));
  if (!photoId) return;
  getUrl(photoId).then((url) => {
    if (!url) return;
    img.src = url;
    holder.prepend(img);
  }).catch((err) => console.warn(err));
}

export function photoTile({ photoId, order, selected, onClick, label = '服の写真', id }) {
  const tile = h(onClick ? 'button' : 'div', { class: 'tile', type: onClick ? 'button' : null, 'aria-label': label, onClick });
  if (id) tile.dataset.id = id;
  loadPhoto(tile, photoId);
  if (order) setOrder(tile, order);
  else if (selected) tile.classList.add('is-selected');
  return tile;
}

export function field(label, control, { hint } = {}) {
  const simple = control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement;
  return h(simple ? 'label' : 'div', { class: 'field' },
    h('span', { class: 'field-label', text: label }),
    control,
    hint ? h('span', { class: 'field-hint', text: hint }) : null);
}

export function row({ label, value, onClick }) {
  return h(onClick ? 'button' : 'div', { class: 'row', type: onClick ? 'button' : null, onClick },
    h('span', { class: 'row-label', text: label }),
    value !== undefined && value !== null ? h('span', { class: 'row-value', text: String(value) }) : null,
    onClick ? icon('next') : null);
}

export function button({ label, kind, onClick, icon: name, block }) {
  const cls = ['btn', kind ? `btn-${kind}` : '', block ? 'btn-block' : ''].filter(Boolean).join(' ');
  return h('button', { type: 'button', class: cls, onClick }, name ? icon(name) : null, h('span', { text: label }));
}

export function emptyState({ icon: name = 'hanger', title, text, action }) {
  return h('div', { class: 'empty' },
    icon(name),
    h('p', { class: 'empty-title', text: title }),
    text ? h('p', { class: 'empty-text', text }) : null,
    action || null);
}

export function fab(label, onClick) {
  return h('button', { type: 'button', class: 'fab', 'aria-label': label, onClick }, icon('plus'));
}
