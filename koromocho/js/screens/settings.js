// 設定: バックアップ、保存のようす、管理、ホーム画面への追加。
import { h, clear, errorText, progressOf } from '../ui/dom.js';
import { appBar, button, row } from '../ui/components.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { go, setGuard } from '../ui/router.js';
import * as repo from '../core/repo.js';
import { planExport, buildPart, finishExport, saveFile, inspectFiles, importFiles } from '../core/backup.js';
import { fmtJa, toYmd } from '../core/dates.js';

const size = (bytes) => {
  if (bytes < 1e6) return '1MB未満';
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)}GB` : `${Math.round(bytes / 1e6)}MB`;
};

export async function mount(el) {
  let alive = true;
  const storage = h('dl', { class: 'card info-list' });
  const lastBackup = h('p', { class: 'field-hint' });

  async function drawStorage() {
    const [persisted, estimate, last] = await Promise.all([
      navigator.storage?.persisted?.().catch(() => false) ?? false,
      navigator.storage?.estimate?.().catch(() => null) ?? null,
      repo.getMeta('lastBackupAt', null),
    ]);
    if (!alive) return;
    const line = (label, value) => h('div', { class: 'info-row' }, h('dt', { text: label }), h('dd', { text: value }));
    clear(storage).append(
      line('服', `${repo.listItems().length}着`),
      line('コーデ', `${repo.listCoords().length}件`),
      line('使っている容量(目安)', estimate?.usage !== undefined ? size(estimate.usage) : 'わかりません'),
      line('消されにくい保存', persisted ? '有効' : '無効(ホーム画面に追加して使うと安全です)'));
    lastBackup.textContent = last ? `最後の書き出し: ${fmtJa(toYmd(new Date(last)))}` : 'まだ一度も書き出していません。';
  }

  // ---- 書き出し ----
  async function exportFlow(mode) {
    let plan;
    try {
      plan = await planExport({ mode });
    } catch (err) {
      toast(errorText(err), { error: true });
      return;
    }
    let index = 1;
    let part = null;
    let finished = false;
    let open = true;
    let saving = false;
    const lead = h('p', { class: 'lead', text: `写真 ${plan.photoCount}枚、ファイル ${plan.parts}個、${plan.bytes < 1e6 ? '' : '約'}${size(plan.bytes)}です。1個ずつ「保存する」を押してください。` });
    const list = h('ol', { class: 'part-list' }, Array.from({ length: plan.parts }, (_, i) => h('li', { text: `${i + 1}個目`, onClick: () => again(i + 1) })));
    const status = h('p', { class: 'status', role: 'status' });
    const action = h('button', { type: 'button', class: 'btn btn-primary btn-block', onClick: onAction });
    const verifyInput = h('input', { type: 'file', multiple: true, class: 'hidden' });
    const verify = h('button', { type: 'button', class: 'btn btn-block hidden', text: '保存したファイルを確かめる', onClick: () => verifyInput.click() });
    let resaving = false;

    /** 書き出しの後、選ばれたファイルに全部の分があるかを見る(中身は変えない) */
    verifyInput.addEventListener('change', async () => {
      const files = [...verifyInput.files];
      verifyInput.value = '';
      if (!files.length) return;
      const mine = new Set();
      let broken = 0;
      for (const f of files) {
        const c = await inspectFiles([f]);
        if (!c.ok) broken++;
        else if (c.backupId === plan.backupId) mine.add(c.found[0]);
      }
      const lost = Array.from({ length: plan.parts }, (_, i) => i + 1).filter((n) => !mine.has(n));
      lost.forEach((n) => list.children[n - 1].classList.remove('is-done'));
      status.textContent = lost.length
        ? `${lost.join('、')}個目が見つかりません${broken ? '(こわれたファイルもあります)' : ''}。上の番号を押すと、もう一度保存できます。`
        : `${plan.parts}個、全部そろっています。`;
    });

    /** 書き出しの後、1個だけ保存し直す */
    function again(n) {
      if (!finished || saving || resaving) return;
      resaving = true;
      index = n;
      build();
    }

    async function build() {
      part = null;
      action.disabled = true;
      action.textContent = '作っています…';
      status.textContent = `${index}個目を作っています…`;
      try {
        const made = await buildPart(plan, index, (a, b) => {
          const { done, total } = progressOf(a, b);
          if (total) status.textContent = `${index}個目を作っています… ${done} / ${total}`;
        });
        if (!open) return;
        part = made;
        status.textContent = made.name;
        action.textContent = `${index}個目を保存する`;
      } catch (err) {
        console.error(err);
        status.textContent = errorText(err);
        action.textContent = 'もう一度作る';
      }
      action.disabled = false;
    }

    async function onAction() {
      if (finished && !resaving) { sheet.close(); return; }
      if (!part) { build(); return; }
      if (saving) return;
      saving = true;
      action.disabled = true;
      try {
        // 共有は「押した直後」でないと断られるので、ここより前に待たない
        const result = await saveFile(part.blob, part.name);
        if (result === 'cancelled') {
          status.textContent = '保存をやめました。もう一度押すと保存できます。';
          return;
        }
        list.children[index - 1].classList.add('is-done');
        part = null;
        if (resaving) {
          resaving = false;
          showDone();
          return;
        }
        if (index < plan.parts) {
          index++;
          await build();
          return;
        }
        await finishExport(plan);
        finished = true;
        verify.classList.remove('hidden');
        list.classList.add('is-finished');
        showDone();
        drawStorage();
      } catch (err) {
        console.error(err);
        status.textContent = errorText(err);
      } finally {
        saving = false;
        action.disabled = false;
      }
    }
    function showDone() {
      status.textContent = `書き出しが終わりました。保存先にファイルが${plan.parts}個あるか確かめて、まとめて大事に保管してください。`;
      action.textContent = '閉じる';
    }

    const sheet = openSheet({
      title: mode === 'all' ? '全部を書き出す' : '前回より後の分を書き出す',
      body: [lead, list, status, verify, verifyInput],
      footer: action,
      onClose: () => { open = false; part = null; },
    });
    build();
  }

  // ---- 読み込み ----
  const fileInput = h('input', { type: 'file', multiple: true, class: 'hidden' });
  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    if (files.length) importFlow(files);
  });

  const notice = (title, message) => confirmDialog({ title, message, okLabel: 'わかった', cancelLabel: null });

  async function importFlow(files) {
    let check;
    try {
      check = await inspectFiles(files);
    } catch (err) {
      notice('読み込めません', errorText(err));
      return;
    }
    if (!check.ok && check.error === 'MIXED') return notice('読み込めません', '別々の回に書き出したファイルが混ざっています。まず「全部」の回のファイルだけを選んで読み込み、終わってから「後の分」を古い回から1回分ずつ読み込んでください。');
    if (check.error === 'BAD_FILE') return notice('読み込めません', 'ころも帖のバックアップではないか、こわれているファイルがあります。');
    const missing = Math.max(0, check.parts - check.found.length);
    const ok = await confirmDialog({
      title: '読み込みますか?',
      message: (check.mode === 'add' ? 'いまの服とコーデは残したまま、ファイルの服を足します。'
        : check.hasRecords ? 'いまの服とコーデの記録は、ファイルの中身に入れ替わります。'
        : '1個目のファイル(名前に 01of が付いたもの)が無いので、足りない写真だけを足します。いまの服とコーデの記録は変わりません。')
        + ` 写真 ${check.photoCount}枚。`
        + (missing ? ` 注意: ${check.parts}個のうち${missing}個のファイルが選ばれていません。その分の写真は入りません。` : ''),
      okLabel: check.mode === 'add' ? '足す' : '読み込む', danger: check.mode !== 'add',
    });
    if (!ok || !alive) return undefined;

    const bar = h('progress', { class: 'progress' });
    const status = h('p', { class: 'status', role: 'status', text: '読み込んでいます。画面を閉じないでください。' });
    const cover = h('div', { class: 'backdrop is-center' }, h('div', { class: 'dialog' }, h('div', { class: 'sheet-body' }, status, bar)));
    document.body.append(cover);
    setGuard(async () => false);
    let message;
    let title = '読み込みました';
    try {
      const result = await importFiles(files, (a, b) => {
        const { done, total } = progressOf(a, b);
        if (!total) return;
        bar.max = total;
        bar.value = done;
        status.textContent = `読み込んでいます… ${done} / ${total}`;
      }, { allowMissing: missing > 0 });
      await repo.reload();
      message = `服 ${result.items}着、コーデ ${result.coords}件、写真 ${result.photos}枚です。`
        + (result.missingPhotos ? ` 写真が無い服が${result.missingPhotos}着あります(灰色で表示します)。` : '');
    } catch (err) {
      console.error(err);
      title = '読み込めませんでした';
      message = `${errorText(err)} もとの記録は残っています。`;
    }
    cover.remove();
    setGuard(null);
    drawStorage();
    return notice(title, message);
  }

  el.append(
    appBar({ title: '設定' }),
    h('div', { class: 'content' },
      h('div', { class: 'form' },
        h('section', { class: 'stack' },
          h('h2', { class: 'section-title', text: 'バックアップ' }),
          h('p', { class: 'lead', text: '服と写真はこの端末の中だけにあります。ときどきファイルに書き出して、残しておきましょう。' }),
          button({ label: '全部を書き出す', kind: 'primary', icon: 'download', block: true, onClick: () => exportFlow('all') }),
          button({ label: '前回より後の分だけ書き出す', icon: 'download', block: true, onClick: () => exportFlow('new') }),
          h('p', { class: 'field-hint', text: '「前回より後の分」には、記録の全部と、新しい写真だけが入ります。戻すときは、前に書き出したファイルも必要です。まず「全部」の回のファイルをまとめて読み込み、終わってから「後の分」を古い回から順に、1回分ずつ読み込んでください。' }),
          button({ label: 'ファイルから読み込む', icon: 'upload', block: true, onClick: () => fileInput.click() }),
          fileInput,
          lastBackup),
        h('section', { class: 'stack' },
          h('h2', { class: 'section-title', text: '保存のようす' }),
          storage,
          h('p', { class: 'field-hint', text: 'ブラウザの「サイトのデータを消す」を行うと、服と写真も一緒に消えます。同じ場所で公開しているほかのアプリのデータを消すときも注意してください。' })),
        h('section', { class: 'stack' },
          h('h2', { class: 'section-title', text: 'タグとブランド' }),
          h('div', { class: 'card list' },
            row({ label: '服のタグ', onClick: () => go('/manage/itemTags') }),
            row({ label: 'コーデのタグ', onClick: () => go('/manage/coordTags') }),
            row({ label: 'ブランド', onClick: () => go('/manage/brands') }))),
        h('section', { class: 'stack' },
          h('h2', { class: 'section-title', text: 'ホーム画面に追加する' }),
          h('p', { class: 'lead', text: 'iPhone は Safari の共有ボタンから「ホーム画面に追加」。Android は Chrome のメニューから「ホーム画面に追加」または「アプリをインストール」。追加したアイコンから使うと、データが消えにくく、電波が無くても開けます。' })))));

  drawStorage();
  return () => { alive = false; };
}
