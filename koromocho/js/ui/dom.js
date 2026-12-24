// DOM を組み立てる小さな道具。文字は必ず textContent / テキストノードで入れる。

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'style') {
      for (const [k, v] of Object.entries(value)) el.style[k] = v;
    } else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key in el && typeof value !== 'string') el[key] = value;
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) {
  el.replaceChildren();
  return el;
}

export function yen(n) {
  return n === null || n === undefined ? '—' : `${Number(n).toLocaleString('ja-JP')}円`;
}

/** 全角数字やカンマを直して 0 以上の整数にする。空や読めないものは null。 */
export function parseCount(text) {
  const t = String(text ?? '').normalize('NFKC').replace(/[,円¥\s]/g, '');
  return /^\d{1,9}$/.test(t) ? Number(t) : null;
}

/** 失敗の理由を日本語にする。 */
export function errorText(err) {
  if (err?.name === 'QuotaExceededError' || /quota/i.test(err?.message || '')) {
    return '端末の保存できる容量が足りません。空き容量を増やしてから、もう一度お試しください。';
  }
  if (err?.message === 'NO_STORAGE') {
    return 'このブラウザではデータを保存できません。プライベートブラウズをやめるか、別のブラウザでお試しください。';
  }
  if (err?.message === 'BAD_IMAGE') {
    return 'この写真は読み込めませんでした。別の写真をお試しください。';
  }
  return `うまくいきませんでした(${err?.message || err?.name || '原因不明'})`;
}

/** 進み具合の通知を {done, total} にそろえる(数値2つでも、物1つでも受ける)。 */
export function progressOf(a, b) {
  if (a && typeof a === 'object') return { done: a.done ?? a.index ?? 0, total: a.total ?? a.count ?? 0 };
  return { done: a ?? 0, total: b ?? 0 };
}
