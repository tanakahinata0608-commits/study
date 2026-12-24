// 長押しで動かす並び替え(Pointer Events)。項目には data-id を付ける。
const HOLD_MS = 350;
const SLOP = 8;

export function makeSortable(container, { itemSelector, onReorder }) {
  let timer = 0;
  let item = null;
  let dragging = false;
  let moved = false;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let x = 0;
  let y = 0;
  let grabX = 0;
  let grabY = 0;
  let scroller = null;
  let frame = 0;
  let suppressClick = false;

  container.classList.add('sortable');
  const ids = () => [...container.querySelectorAll(itemSelector)].map((n) => n.dataset.id);

  function follow() {
    item.style.transform = '';
    const rect = item.getBoundingClientRect();
    item.style.transform = `translate(${x - grabX - rect.left}px, ${y - grabY - rect.top}px)`;
  }

  function reposition() {
    const target = document.elementFromPoint(x, y)?.closest(itemSelector);
    if (target && target !== item && target.parentElement === item.parentElement) {
      const after = item.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (after) target.after(item);
      else target.before(item);
      moved = true;
    }
    follow();
  }

  function autoScroll() {
    if (!dragging) return;
    if (scroller) {
      const r = scroller.getBoundingClientRect();
      const step = y < r.top + 60 ? -8 : y > r.bottom - 60 ? 8 : 0;
      if (step) {
        const before = scroller.scrollTop;
        scroller.scrollTop += step;
        if (scroller.scrollTop !== before) reposition();
      }
    }
    frame = requestAnimationFrame(autoScroll);
  }

  function begin() {
    dragging = true;
    moved = false;
    const rect = item.getBoundingClientRect();
    grabX = x - rect.left;
    grabY = y - rect.top;
    scroller = container.closest('.scroll, .content');
    try { container.setPointerCapture(pointerId); } catch { /* すでに離れた */ }
    item.classList.add('is-dragging');
    container.classList.add('is-sorting');
    navigator.vibrate?.(10);
    follow();
    frame = requestAnimationFrame(autoScroll);
  }

  function end() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (dragging) {
      const movedId = item.dataset.id;
      item.classList.remove('is-dragging');
      item.style.transform = '';
      container.classList.remove('is-sorting');
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 50);
      if (moved) onReorder(ids(), movedId);
    }
    dragging = false;
    item = null;
    pointerId = null;
  }

  const handlers = {
    pointerdown(e) {
      if (pointerId !== null || e.button > 0) return;
      const target = e.target.closest(itemSelector);
      if (!target || !container.contains(target) || e.target.closest('[data-nodrag]')) return;
      item = target;
      pointerId = e.pointerId;
      startX = x = e.clientX;
      startY = y = e.clientY;
      timer = setTimeout(begin, HOLD_MS);
    },
    pointermove(e) {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      if (dragging) reposition();
      else if (Math.hypot(x - startX, y - startY) > SLOP) end();
    },
    pointerup(e) { if (e.pointerId === pointerId) end(); },
    pointercancel(e) { if (e.pointerId === pointerId) end(); },
    contextmenu(e) { e.preventDefault(); },
  };
  for (const [type, fn] of Object.entries(handlers)) container.addEventListener(type, fn);
  // ドラッグ中だけ画面のスクロールを止める(iOS)
  const touchmove = (e) => { if (dragging) e.preventDefault(); };
  const click = (e) => {
    if (suppressClick) { e.stopPropagation(); e.preventDefault(); }
  };
  container.addEventListener('touchmove', touchmove, { passive: false });
  container.addEventListener('click', click, true);

  return {
    destroy() {
      end();
      for (const [type, fn] of Object.entries(handlers)) container.removeEventListener(type, fn);
      container.removeEventListener('touchmove', touchmove);
      container.removeEventListener('click', click, true);
    },
  };
}
