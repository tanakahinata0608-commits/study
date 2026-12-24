// 服の登録・編集・まとめて登録。
import { h, clear, parseCount, errorText } from '../ui/dom.js';
import { appBar, chipGroup, stars, field, button, emptyState } from '../ui/components.js';
import { openSheet, confirmDialog, promptText, toast } from '../ui/overlay.js';
import { setGuard, back, go } from '../ui/router.js';
import { icon } from '../ui/icons.js';
import * as repo from '../core/repo.js';
import { addPhoto, rotatePhoto, deletePhoto, fullUrl } from '../core/images.js';
import { COLORS, PATTERNS, MATERIALS, SIZES, SEASONS, PRESET_BRANDS } from '../data/presets.js';

const blank = () => ({
  photoId: '', tagIds: [], brandId: null, colors: [], pattern: null, material: null, size: null,
  seasons: [], price: null, boughtOn: null, wears: 0, lastWornOn: null, rating: 0, memo: '',
});

/** 初めて登録したあとに、消されにくい保存をお願いする */
export async function askPersist() {
  try {
    if (!navigator.storage?.persist) return;
    await repo.setMeta('persisted', await navigator.storage.persist());
  } catch (err) {
    console.warn(err);
  }
}

const toKatakana = (s) => s.normalize('NFKC').replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

export async function mount(el, params, query) {
  if (!params.id && query.bulk) return mountBulk(el);
  const original = params.id ? repo.getItem(params.id) : null;
  if (params.id && !original) {
    el.append(appBar({ title: '服の編集', back: true }), h('div', { class: 'content' }, emptyState({ title: 'この服は見つかりません' })));
    return undefined;
  }
  const draft = { ...blank(), ...(original ? structuredClone(original) : {}) };
  const initial = JSON.stringify(draft);

  let file = null;
  let rotation = 0; // 0/90/180/270
  let previewUrl = null;
  let pendingPhoto = null; // 保存に失敗したとき使い回す {id, rotation}
  let saving = false;
  let saved = false;
  let alive = true;

  const dirty = () => !saved && (JSON.stringify(draft) !== initial || file !== null || rotation !== 0);
  setGuard(async () => {
    if (saving) return false;
    if (!dirty()) return true;
    return confirmDialog({ title: '変更を捨てますか?', message: '入力した内容は保存されません。', okLabel: '捨てる', cancelLabel: '入力を続ける', danger: true });
  });

  const dropPending = () => {
    if (pendingPhoto) deletePhoto(pendingPhoto.id).catch((err) => console.warn(err));
    pendingPhoto = null;
  };

  // ---- 写真 ----
  const img = h('img', { class: 'preview-img', alt: '選んだ写真', draggable: 'false' });
  const placeholder = h('span', { class: 'preview-empty' }, icon('camera'), h('span', { text: '写真を撮る・選ぶ' }));
  const input = h('input', { type: 'file', accept: 'image/*', class: 'hidden' });
  const preview = h('button', { type: 'button', class: 'preview', 'aria-label': '写真を撮る・選ぶ', onClick: () => input.click() }, placeholder);
  const pickBtn = button({ label: '写真を選ぶ', icon: 'camera', onClick: () => input.click() });
  const rotL = button({ label: '左に回す', icon: 'rotateLeft', onClick: () => turn(-90) });
  const rotR = button({ label: '右に回す', icon: 'rotateRight', onClick: () => turn(90) });

  function paintPhoto(url) {
    if (url) {
      img.src = url;
      preview.replaceChildren(img);
    } else preview.replaceChildren(placeholder);
    img.style.transform = rotation ? `rotate(${rotation}deg)` : '';
    pickBtn.querySelector('span').textContent = url ? '撮り直す・選び直す' : '写真を選ぶ';
    rotL.disabled = rotR.disabled = !url;
  }
  function turn(deg) {
    rotation = (rotation + deg + 360) % 360;
    img.style.transform = rotation ? `rotate(${rotation}deg)` : '';
  }
  input.addEventListener('change', () => {
    const chosen = input.files?.[0];
    input.value = '';
    if (!chosen) return;
    dropPending();
    file = chosen;
    rotation = 0;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(chosen);
    paintPhoto(previewUrl);
  });
  img.addEventListener('error', () => {
    if (!file) return;
    file = null;
    paintPhoto(null);
    toast('この写真は読み込めませんでした。別の写真を選んでください。', { error: true });
  });
  paintPhoto(null);
  if (draft.photoId) fullUrl(draft.photoId).then((url) => { if (alive && url && !file) paintPhoto(url); });

  // ---- タグ ----
  const tagArea = h('div', { class: 'stack' });
  function drawTags() {
    clear(tagArea).append(
      chipGroup({
        options: repo.listTags('item').map((t) => ({ value: t.id, label: t.name })),
        values: draft.tagIds, multi: true, label: 'タグ',
        onChange: (v) => { draft.tagIds = v; },
      }),
      h('button', { type: 'button', class: 'link-btn', text: '＋ 新しいタグ', onClick: addTag }));
  }
  async function addTag() {
    const name = await promptText({ title: '新しいタグ', okLabel: '追加' });
    if (!name) return;
    try {
      const tag = await repo.saveTag({ name, kind: 'item' }); // 同じ名前があればそれが返る
      if (!draft.tagIds.includes(tag.id)) draft.tagIds = [...draft.tagIds, tag.id];
      drawTags();
    } catch (err) {
      toast(errorText(err), { error: true });
    }
  }
  drawTags();

  // ---- ブランド ----
  const brandValue = h('span', { class: 'row-value' });
  const paintBrand = () => {
    brandValue.textContent = repo.listBrands().find((b) => b.id === draft.brandId)?.name || '未選択';
  };
  paintBrand();
  const brandRow = h('button', { type: 'button', class: 'row', onClick: openBrands },
    h('span', { class: 'row-label', text: 'ブランドを選ぶ' }), brandValue, icon('next'));

  function openBrands() {
    const search = h('input', { class: 'input', type: 'search', placeholder: 'ブランド名で探す', autocomplete: 'off', maxlength: '60' });
    const list = h('div', { class: 'menu' });
    let busy = false;
    const choose = async (brand) => {
      if (busy) return;
      busy = true;
      try {
        const done = brand && !brand.id ? await repo.saveBrand({ name: brand.name, kana: brand.kana }) : brand;
        draft.brandId = done?.id ?? null;
        paintBrand();
        sheet.close();
      } catch (err) {
        busy = false;
        toast(errorText(err), { error: true });
      }
    };
    const draw = () => {
      const q = toKatakana(search.value.trim()).toLowerCase();
      const own = repo.listBrands();
      const names = new Set(own.map((b) => b.name));
      const all = [...own, ...PRESET_BRANDS.filter((b) => !names.has(b.name))]
        .sort((a, b) => (a.kana || a.name).localeCompare(b.kana || b.name, 'ja'));
      const hits = all.filter((b) => !q || toKatakana(`${b.name} ${b.kana || ''}`).toLowerCase().includes(q));
      const item = (label, onClick, selected) => h('button', { type: 'button', class: selected ? 'menu-item is-selected' : 'menu-item', onClick },
        h('span', { class: 'ellipsis', text: label }), selected ? icon('check') : null);
      const typed = search.value.trim();
      clear(list).append(...[
        typed && !all.some((b) => b.name === typed) ? item(`「${typed}」を追加する`, () => choose({ name: typed, kana: toKatakana(typed) })) : null,
        !typed ? item('未選択', () => choose(null), !draft.brandId) : null,
        ...hits.slice(0, 200).map((b) => item(b.name, () => choose(b), b.id !== undefined && b.id === draft.brandId)),
      ].filter(Boolean));
    };
    search.addEventListener('input', draw);
    draw();
    const sheet = openSheet({ title: 'ブランド', body: [search, list] });
  }

  // ---- そのほか ----
  const single = (key, options, label) => chipGroup({
    options, label, values: draft[key] === null ? [] : [draft[key]],
    onChange: ([v]) => { draft[key] = v ?? null; },
  });
  const colorNote = h('span', { class: 'field-hint', text: '3つまで選べます。もう一度押すと外れます。' });
  const colors = chipGroup({
    options: COLORS.map((c) => ({ value: c.key, label: c.label, swatch: c.hex })),
    values: draft.colors, multi: true, max: 3, label: '色',
    onChange: (v) => { draft.colors = v; },
  });
  colors.addEventListener('chips-max', () => toast('色は3つまでです'));

  const price = h('input', { class: 'input num', type: 'text', inputmode: 'numeric', value: draft.price ?? '', placeholder: '例: 1990', autocomplete: 'off', maxlength: '11' });
  price.addEventListener('input', () => { draft.price = parseCount(price.value); });
  const bought = h('input', { class: 'input', type: 'date', value: draft.boughtOn || '' });
  bought.addEventListener('input', () => { draft.boughtOn = bought.value || null; });
  const wears = h('input', { class: 'input num', type: 'text', inputmode: 'numeric', value: String(draft.wears), 'aria-label': '着た回数', maxlength: '7' });
  wears.addEventListener('input', () => { draft.wears = parseCount(wears.value) ?? 0; });
  const step = (n) => {
    draft.wears = Math.max(0, draft.wears + n);
    wears.value = String(draft.wears);
  };
  const stepper = h('div', { class: 'stepper' },
    h('button', { type: 'button', class: 'btn', 'aria-label': '1回減らす', onClick: () => step(-1) }, icon('minus')),
    wears,
    h('button', { type: 'button', class: 'btn', 'aria-label': '1回増やす', onClick: () => step(1) }, icon('plus')));
  const memo = h('textarea', { class: 'input', rows: '3', maxlength: '2000' });
  memo.value = draft.memo;
  memo.addEventListener('input', () => { draft.memo = memo.value; });

  // ---- 保存 ----
  const error = h('p', { class: 'form-error hidden', role: 'alert' });
  const saveBtn = button({ label: '保存する', kind: 'primary', block: true, onClick: save });

  async function save() {
    if (saving) return;
    error.classList.add('hidden');
    if (!file && !draft.photoId) {
      error.textContent = '写真を選んでください。';
      error.classList.remove('hidden');
      preview.scrollIntoView({ block: 'center' });
      return;
    }
    saving = true;
    saveBtn.disabled = true;
    saveBtn.querySelector('span').textContent = '保存しています…';
    try {
      const data = structuredClone(draft);
      data.memo = data.memo.trim();
      if (file) {
        if (pendingPhoto && pendingPhoto.rotation !== rotation) dropPending();
        if (!pendingPhoto) pendingPhoto = { id: await addPhoto(file, { rotate: rotation }), rotation };
        data.photoId = pendingPhoto.id;
      }
      const item = await repo.saveItem(data);
      pendingPhoto = null;
      draft.id = item.id;
      // 差し替えた前の写真は saveItem が消す。今の写真の回転は、記録を書いたあとに行う
      if (!file && rotation) {
        try {
          await rotatePhoto(item.photoId, rotation === 270 ? -90 : rotation);
        } catch (err) {
          toast(`写真は回せませんでした。${errorText(err)}`, { error: true });
        }
      }
      saved = true;
      saving = false;
      setGuard(null);
      if (!original) askPersist();
      toast('保存しました');
      if (alive) back();
    } catch (err) {
      console.error(err);
      saving = false;
      saveBtn.disabled = false;
      saveBtn.querySelector('span').textContent = '保存する';
      error.textContent = errorText(err);
      error.classList.remove('hidden');
      toast(errorText(err), { error: true });
    }
  }

  el.append(
    appBar({ title: original ? '服の編集' : '服を登録', back: true }),
    h('div', { class: 'content' },
      h('div', { class: 'form' },
        preview,
        h('div', { class: 'stack' }, pickBtn, h('div', { class: 'btn-row' }, rotL, rotR)),
        input,
        field('タグ', tagArea),
        field('ブランド', brandRow),
        h('div', { class: 'field' }, h('span', { class: 'field-label', text: '色' }), colors, colorNote),
        field('柄', single('pattern', PATTERNS.map((p) => ({ value: p.key, label: p.label })), '柄')),
        field('素材', single('material', MATERIALS.map((m) => ({ value: m.key, label: m.label })), '素材')),
        field('サイズ', single('size', SIZES.map((s) => ({ value: s, label: s })), 'サイズ')),
        field('季節', chipGroup({
          options: SEASONS.map((s) => ({ value: s.key, label: s.label })), values: draft.seasons, multi: true, label: '季節',
          onChange: (v) => { draft.seasons = v; },
        })),
        field('値段(円)', price),
        field('買った日', bought),
        field('着た回数', stepper),
        field('お気に入り度', stars({ value: draft.rating, onChange: (n) => { draft.rating = n; } })),
        field('メモ', memo))),
    h('div', { class: 'bottom-bar' }, error, saveBtn));

  return () => {
    alive = false;
    setGuard(null);
    if (!saved) dropPending();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  };
}

// ---- まとめて登録 ----
function mountBulk(el) {
  let files = [];
  let tagId = null;
  let running = false;
  let stop = false;
  let alive = true;
  let done = 0;

  setGuard(async () => {
    if (!running && !files.length) return true;
    const ok = await confirmDialog({
      title: running ? '登録を中止しますか?' : '選んだ写真を捨てますか?',
      message: running ? `${done}着は登録済みです。残りは登録されません。` : 'まだ登録していません。',
      okLabel: running ? '中止する' : '捨てる', cancelLabel: '続ける', danger: true,
    });
    if (ok) stop = true;
    return ok;
  });

  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hidden' });
  const info = h('p', { class: 'lead', text: '写真を選ぶと、写真だけで服をまとめて登録します。くわしい内容はあとから足せます。' });
  const pick = button({ label: '写真を選ぶ', icon: 'image', block: true, onClick: () => input.click() });
  const bar = h('progress', { class: 'progress hidden', value: '0', max: '1' });
  const status = h('p', { class: 'status', role: 'status' });
  const error = h('p', { class: 'form-error hidden', role: 'alert' });
  const start = button({ label: '登録する', kind: 'primary', block: true, onClick: run });
  start.disabled = true;

  const paint = () => {
    status.textContent = files.length ? `${files.length}枚を選んでいます` : '';
    start.disabled = running || !files.length;
    pick.disabled = running;
  };
  input.addEventListener('change', () => {
    files = [...input.files];
    input.value = '';
    error.classList.add('hidden');
    paint();
  });

  async function run() {
    if (running || !files.length) return;
    running = true;
    stop = false;
    done = 0;
    paint();
    error.classList.add('hidden');
    bar.classList.remove('hidden');
    const total = files.length;
    bar.max = total;
    bar.value = 0;
    const failed = [];
    let reason = '';
    const first = !repo.listItems().length;
    // 新しい服は先頭に入るので、後ろから登録すると選んだ順に並ぶ
    while (files.length && !stop) {
      const file = files[files.length - 1];
      status.textContent = `${done + failed.length + 1} / ${total}枚目を登録中…`;
      let photoId = null;
      try {
        photoId = await addPhoto(file);
        await repo.saveItem({ ...blank(), photoId, tagIds: tagId ? [tagId] : [] });
        files.pop();
        done++;
      } catch (err) {
        console.warn(err);
        if (photoId) await deletePhoto(photoId).catch(() => {});
        reason = errorText(err);
        // 読めない写真は飛ばして続ける。容量不足などはそこで止める。
        if (err?.message === 'BAD_IMAGE') failed.push(files.pop());
        else break;
      }
      bar.value = done + failed.length;
    }
    running = false;
    if (done && first) askPersist();
    if (!alive) return;
    bar.classList.add('hidden');
    const left = files.length;
    if (left || failed.length) {
      paint();
      status.textContent = `${done}着を登録しました。`;
      error.textContent = left
        ? `残り${left}枚は登録できていません。${reason}`
        : `${failed.length}枚は読み込めなかったので飛ばしました。${reason}`;
      error.classList.remove('hidden');
    } else {
      setGuard(null);
      toast(`${done}着を登録しました`);
      back();
    }
  }

  el.append(
    appBar({ title: 'まとめて登録', back: true }),
    h('div', { class: 'content' },
      h('div', { class: 'form' },
        info, pick, input,
        field('共通のタグ(なくてもOK)', chipGroup({
          options: repo.listTags('item').map((t) => ({ value: t.id, label: t.name })),
          onChange: ([v]) => { tagId = v ?? null; },
        })),
        bar, status,
        h('button', { type: 'button', class: 'link-btn', text: 'クローゼットを見る', onClick: () => go('/home', { replace: true }) }))),
    h('div', { class: 'bottom-bar' }, error, start));

  return () => {
    alive = false;
    stop = true;
    setGuard(null);
  };
}
