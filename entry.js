/* 入口のページ(合言葉・鍵・リンク・送信の状態・引き継ぎ)。xs.js が window.XS を作っている前提。 */
(function () {
  'use strict';
  var XS = window.XS;
  function $(id) { return document.getElementById(id); }
  function say(id, text, cls) { var e = $(id); e.textContent = text; e.className = cls || ''; }
  var APP_NAMES = { tokinoito: '時の糸', axis: 'Axis' };

  function fmtTime(ms) {
    if (!ms) return 'まだありません';
    var d = new Date(ms), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  var SYNC_TEXT = { ok: '届いています', pending: '送る分があります', fail: '送れていません(あとでもう一度送ります)', nokey: '送る鍵が未登録か、期限切れです' };

  function renderPass() {
    var has = XS.hasKey();
    say('pass-state', has ? '合言葉は入力ずみです(この端末に鍵だけ保存しています)。' : 'はじめに合言葉を入れてください。', has ? 'ok' : 'mute');
    $('pass-go').textContent = has ? '入れ直す' : '確かめる';
  }
  function renderToken() {
    var has = XS.hasToken();
    say('token-state', has ? '鍵は登録ずみです。' : '記録を送る鍵が未登録です。', has ? 'ok' : 'mute');
    $('token-go').textContent = has ? '入れ直す' : '登録して確かめる';
  }
  function renderApps() {
    var ready = XS.hasKey();
    ['tokinoito', 'axis'].forEach(function (a) { $('go-' + a).setAttribute('aria-disabled', ready ? 'false' : 'true'); });
    say('apps-note', ready ? '' : '先に合言葉を入れてください。', 'mute');
  }
  function renderSync() {
    var box = $('sync-rows');
    while (box.firstChild) box.removeChild(box.firstChild);
    XS.knownApps.forEach(function (a) {
      var s = XS.appStatus(a), row = document.createElement('div'), l = document.createElement('span'), r = document.createElement('span');
      row.className = 'row';
      l.textContent = APP_NAMES[a] + ':' + SYNC_TEXT[s.sync] + (s.pending ? '(' + s.pending + '件)' : '');
      l.className = s.sync === 'ok' ? 'ok' : (s.sync === 'pending' ? '' : 'err');
      r.textContent = '最後に送った時刻 ' + fmtTime(s.lastSent); r.className = 'mute';
      row.appendChild(l); row.appendChild(r); box.appendChild(row);
    });
  }
  function renderAll() { renderPass(); renderToken(); renderApps(); renderSync(); }

  $('pass-go').addEventListener('click', async function () {
    var v = $('pass').value;
    if (!v) { say('pass-msg', '合言葉を入れてください。', 'err'); return; }
    $('pass-go').disabled = true; say('pass-msg', '確かめています(数秒かかります)…', 'mute');
    try {
      var ok = await XS.setPassphrase(v, './check.enc');
      if (ok) { $('pass').value = ''; say('pass-msg', '合言葉が合いました。', 'ok'); }
      else say('pass-msg', '合言葉が違います。', 'err');
    } catch (e) { say('pass-msg', '確かめられませんでした:' + e.message, 'err'); }
    $('pass-go').disabled = false; renderAll();
  });

  $('token-go').addEventListener('click', async function () {
    var v = $('token').value.trim();
    if (!v) { say('token-msg', '鍵を入れてください。', 'err'); return; }
    $('token-go').disabled = true; say('token-msg', '確かめています…', 'mute');
    try {
      var ok = await XS.checkToken(v);
      if (ok) { $('token').value = ''; say('token-msg', '鍵を登録しました(記録用の置き場に届きます)。', 'ok'); }
      else say('token-msg', 'この鍵は使えません。入れ間違い・期限切れ・権限を確かめてください。', 'err');
    } catch (e) { say('token-msg', e.message, 'err'); }
    $('token-go').disabled = false; renderAll();
  });

  $('sync-now').addEventListener('click', async function () {
    $('sync-now').disabled = true; say('sync-msg', '送っています…', 'mute');
    try { for (var i = 0; i < XS.knownApps.length; i++) await XS.flush(XS.knownApps[i]); say('sync-msg', '', 'mute'); }
    catch (e) { say('sync-msg', '送れませんでした:' + e.message, 'err'); }
    $('sync-now').disabled = false; renderSync();
  });

  $('xfer-out').addEventListener('click', function () {
    try { $('xfer-text').value = XS.exportAll($('xfer-app').value); say('xfer-msg', '書き出しました。すべてコピーして、別の端末で読み込んでください。', 'ok'); }
    catch (e) { say('xfer-msg', e.message, 'err'); }
  });
  $('xfer-copy').addEventListener('click', async function () {
    var t = $('xfer-text'); t.select();
    try { await navigator.clipboard.writeText(t.value); say('xfer-msg', 'コピーしました。', 'ok'); }
    catch (e) { try { document.execCommand('copy'); say('xfer-msg', 'コピーしました。', 'ok'); } catch (e2) { say('xfer-msg', 'コピーできませんでした。選んだ文字を手でコピーしてください。', 'err'); } }
  });
  $('xfer-in').addEventListener('click', function () {
    try {
      var r = XS.importAll($('xfer-text').value.trim(), $('xfer-app').value);
      say('xfer-msg', r.imported + '件を読み込みました(より新しい端末の記録がある分 ' + r.skipped + '件は残しました)。', 'ok');
      renderSync();
    } catch (e) { say('xfer-msg', e.message, 'err'); }
  });

  XS.knownApps.forEach(function (a) { XS.onStatus(renderSync, a); });
  setInterval(renderSync, 15000);

  async function showVersion() {
    var v = XS.version;
    if (!v) { try { var r = await fetch('./version.json', { cache: 'no-store' }); if (r.ok) v = (await r.json()).version; } catch (e) { } }
    say('ver', v ? '版 ' + v : '', 'mute');
  }
  // PC で出した QR(…/study/#k=<鍵>)から開いた時:鍵を受け取り、アドレスからすぐ消して登録する(# より後ろはサーバーに送られない)
  async function takeTokenFromHash() {
    var m = /^#k=([A-Za-z0-9_]{20,300})$/.exec(location.hash || '');
    if (!m) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    say('token-msg', 'QR の鍵を確かめています…', 'mute');
    try {
      var ok = await XS.checkToken(m[1]);
      say('token-msg', ok ? '鍵を登録しました(記録用の置き場に届きます)。' : 'この鍵は使えません。入れ間違い・期限切れ・権限を確かめてください。', ok ? 'ok' : 'err');
    } catch (e) { say('token-msg', e.message, 'err'); }
    renderAll();
  }

  renderAll(); showVersion(); takeTokenFromHash();
})();
