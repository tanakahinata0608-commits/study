// シート・確認・入力・メニュー・お知らせ。開いた順に積み、「戻る」で上から閉じる。
import { h, append } from './dom.js';
import { icon } from './icons.js';

const stack = [];

export const hasOpen = () => stack.length > 0;
export function closeTop() {
  stack.at(-1)?.close();
}
export function closeAll() {
  while (stack.length) stack.at(-1).close();
}

/** 全画面などの独自の重ね物を積む。戻り値の close を呼ぶと外れる。 */
export function pushOverlay(el, onClose) {
  const entry = {
    el,
    close(result) {
      const i = stack.indexOf(entry);
      if (i < 0) return;
      stack.splice(i, 1);
      el.remove();
      onClose?.(result);
    },
  };
  stack.push(entry);
  document.body.append(el);
  return entry;
}

export function openSheet({ title, body, footer, onClose, center = false }) {
  const content = h('div', { class: 'sheet-body scroll' });
  if (body) append(content, [body]);
  let entry = null;
  const close = (result) => entry.close(result);
  const panel = h('div', { class: center ? 'dialog' : 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' },
    h('div', { class: 'sheet-head' },
      h('h2', { class: 'sheet-title', text: title || '' }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': '閉じる', onClick: () => close() }, icon('close'))),
    content,
    footer ? h('div', { class: 'sheet-foot' }, footer) : null);
  const backdrop = h('div', {
    class: center ? 'backdrop is-center' : 'backdrop',
    onClick: (e) => { if (e.target === backdrop) close(); },
  }, panel);
  entry = pushOverlay(backdrop, onClose);
  return { close, body: content, el: panel };
}

export function confirmDialog({ title, message, okLabel = 'OK', cancelLabel = 'キャンセル', danger = false }) {
  return new Promise((resolve) => {
    const cancel = cancelLabel
      ? h('button', { type: 'button', class: 'btn', text: cancelLabel, onClick: () => sheet.close(false) })
      : null;
    const ok = h('button', { type: 'button', class: danger ? 'btn btn-danger' : 'btn btn-primary', text: okLabel, onClick: () => sheet.close(true) });
    const sheet = openSheet({
      title,
      center: true,
      body: message ? h('p', { class: 'dialog-message', text: message }) : null,
      footer: [cancel, ok],
      onClose: (result) => resolve(result === true),
    });
  });
}

/** fields: [{key, label, value}] → {key: 入力} か null */
export function promptFields({ title, fields, okLabel = '保存' }) {
  return new Promise((resolve) => {
    const inputs = fields.map((f) => h('input', { class: 'input', type: 'text', value: f.value || '', maxlength: '60', autocomplete: 'off' }));
    const submit = (e) => {
      e?.preventDefault();
      const values = Object.fromEntries(fields.map((f, i) => [f.key, inputs[i].value.trim()]));
      if (!values[fields[0].key]) { inputs[0].focus(); return; }
      sheet.close(values);
    };
    const form = h('form', { class: 'form', onSubmit: submit },
      fields.map((f, i) => h('label', { class: 'field' }, h('span', { class: 'field-label', text: f.label }), inputs[i])),
      h('button', { type: 'submit', class: 'hidden' }));
    const sheet = openSheet({
      title,
      center: true,
      body: form,
      footer: [
        h('button', { type: 'button', class: 'btn', text: 'キャンセル', onClick: () => sheet.close() }),
        h('button', { type: 'button', class: 'btn btn-primary', text: okLabel, onClick: submit }),
      ],
      onClose: (result) => resolve(result || null),
    });
    inputs[0].focus();
  });
}

export async function promptText({ title, value = '', label = '名前', okLabel = '保存' }) {
  const result = await promptFields({ title, okLabel, fields: [{ key: 'text', label, value }] });
  return result ? result.text : null;
}

export function actionMenu({ title, items }) {
  return new Promise((resolve) => {
    const list = h('div', { class: 'menu' }, items.map((it) =>
      h('button', { type: 'button', class: it.danger ? 'menu-item is-danger' : 'menu-item', onClick: () => sheet.close(it.value) },
        it.icon ? icon(it.icon) : null, h('span', { text: it.label }))));
    const sheet = openSheet({ title, body: list, onClose: (result) => resolve(result ?? null) });
  });
}

let toastTimer = 0;
export function toast(message, { error = false } = {}) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: error ? 'toast is-error' : 'toast', role: error ? 'alert' : 'status', text: message, onClick: () => el.remove() });
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), error ? 7000 : 2600);
}
