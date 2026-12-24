// 見えている行と前後の数行だけを DOM に置くグリッド(数千着のための要)。
import { h } from './dom.js';

export function virtualGrid({ count, cols = 3, gap = 8, ratio = 4 / 3, overscan = 4, renderTile }) {
  const el = h('div', { class: 'vgrid' });
  const tiles = new Map();
  let total = count;
  let scroller = null;
  let frame = 0;
  let width = 0;
  let destroyed = false;

  const tileW = () => Math.max(0, (width - gap * (cols - 1)) / cols);
  const tileH = () => tileW() * ratio;

  function findScroller() {
    for (let node = el.parentElement; node; node = node.parentElement) {
      if (node.classList.contains('scroll') || node.classList.contains('content')) return node;
    }
    return null;
  }

  function setHeight() {
    const rows = Math.ceil(total / cols);
    el.style.height = rows ? `${rows * (tileH() + gap) - gap}px` : '0px';
  }

  function place(node, index) {
    const w = tileW();
    const hgt = tileH();
    node.style.width = `${w}px`;
    node.style.height = `${hgt}px`;
    node.style.transform = `translate(${(index % cols) * (w + gap)}px, ${Math.floor(index / cols) * (hgt + gap)}px)`;
  }

  function draw() {
    frame = 0;
    if (destroyed || !el.isConnected) return;
    if (!scroller) {
      scroller = findScroller();
      scroller?.addEventListener('scroll', schedule, { passive: true });
    }
    if (!width) width = el.clientWidth;
    if (!scroller || !width) return;
    const rowH = tileH() + gap;
    const top = scroller.getBoundingClientRect().top - el.getBoundingClientRect().top;
    const first = Math.max(0, Math.floor(top / rowH) - overscan);
    const last = Math.ceil((top + scroller.clientHeight) / rowH) + overscan;
    const from = first * cols;
    const to = Math.min(total, Math.max(0, last * cols));
    for (const [i, node] of tiles) {
      if (i < from || i >= to) {
        node.remove();
        tiles.delete(i);
      }
    }
    for (let i = from; i < to; i++) {
      if (tiles.has(i)) continue;
      const node = renderTile(i);
      node.classList.add('vgrid-cell');
      place(node, i);
      tiles.set(i, node);
      el.append(node);
    }
  }

  function schedule() {
    if (!frame && !destroyed) frame = requestAnimationFrame(draw);
  }

  const observer = new ResizeObserver(() => {
    const w = el.clientWidth;
    if (w && w !== width) {
      width = w;
      setHeight();
      for (const [i, node] of tiles) place(node, i);
    }
    schedule();
  });
  observer.observe(el);
  window.addEventListener('resize', schedule);

  return {
    el,
    setCount(n) {
      total = n;
      this.refresh();
    },
    refresh() {
      for (const node of tiles.values()) node.remove();
      tiles.clear();
      if (!width) width = el.clientWidth;
      setHeight();
      schedule();
    },
    /** 画面に入れた直後にすぐ描きたいとき */
    drawNow() {
      width = el.clientWidth;
      setHeight();
      draw();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      scroller?.removeEventListener('scroll', schedule);
      tiles.clear();
    },
  };
}
