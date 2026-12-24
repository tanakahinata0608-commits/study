/* XS 版の土台(window.XS)。素の JS・外の部品なし。iOS 18 の Safari で動く書き方。
 * - 暗号:XS1 + IV(12) + AES-256-GCM(設計書「暗号の形」)。tools/xs_crypto.py と同じ形。
 * - XS.db:アプリの db の代わり。記録は端末(localStorage)に置き、変わった文書だけを GitHub の
 *   非公開リポジトリ(xs/<app>/…)へ控えめに送る。毎晩の突き合わせ結果(merged/<app>/…)を起動時に取り込む。
 * Node のテストからは require で使える(window が無い時は module.exports)。 */
(function () {
  'use strict';

  var OWNER = 'tanakahinata0608-commits', REPO = 'study-records', BRANCH = 'main';
  var SALT = 'study-xs-v1:' + OWNER, ITER = 600000, WAIT = 5 * 60 * 1000;
  var KNOWN_APPS = ['tokinoito', 'axis'];
  var CHECK_PLAIN = 'xs-ok';
  var ERR_RECV = '記録を受け取れません(通信と、入口での GitHub の鍵の登録を確かめてください)';

  /* ---------- 小さな道具 ---------- */
  function toB64(u8) {
    var s = '', i, n = 0x8000;
    for (i = 0; i < u8.length; i += n) s += String.fromCharCode.apply(null, u8.subarray(i, i + n));
    return btoa(s);
  }
  function fromB64(b64) {
    var s = atob(String(b64).replace(/\s+/g, '')), u = new Uint8Array(s.length), i;
    for (i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }
  function utf8(s) { return new TextEncoder().encode(s); }
  function fromUtf8(u8) { return new TextDecoder().decode(u8); }
  function clone(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
  function never() { return new Promise(function () { }); }
  function concat(a, b, c) {
    var o = new Uint8Array(a.length + b.length + (c ? c.length : 0));
    o.set(a, 0); o.set(b, a.length); if (c) o.set(c, a.length + b.length); return o;
  }

  /* ---------- 暗号 ---------- */
  function makeCrypto(getSubtle) {
    async function deriveKey(passphrase) {
      var subtle = getSubtle();
      var km = await subtle.importKey('raw', utf8(String(passphrase).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
      var bits = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf8(SALT), iterations: ITER }, km, 256);
      return new Uint8Array(bits);
    }
    async function encrypt(key, plain) {
      var subtle = getSubtle();
      plain = plain instanceof Uint8Array ? plain : new Uint8Array(plain);
      var sha = new Uint8Array(await subtle.digest('SHA-256', plain));
      var hk = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      var mac = new Uint8Array(await subtle.sign('HMAC', hk, concat(utf8('iv:'), sha)));
      var iv = mac.slice(0, 12);
      var ak = await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
      var ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: iv }, ak, plain));
      return concat(utf8('XS1'), iv, ct);
    }
    async function decrypt(key, blob) {
      var subtle = getSubtle();
      blob = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
      if (blob.length < 3 + 12 + 16 || blob[0] !== 0x58 || blob[1] !== 0x53 || blob[2] !== 0x31) throw new Error('暗号ファイルの形式(XS1)ではありません');
      var ak = await subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
      try {
        return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: blob.slice(3, 15) }, ak, blob.slice(15)));
      } catch (e) { throw new Error('復号できません(合言葉が違うか、ファイルがこわれています)'); }
    }
    return { deriveKey: deriveKey, encrypt: encrypt, decrypt: decrypt };
  }

  /* ---------- XS 本体 ---------- */
  function create(env) {
    var conf = env.conf || {};
    var cryptoApi = makeCrypto(function () { return env.subtle; });
    var ls = env.localStorage, ss = env.sessionStorage;
    function lsGet(k) { try { return ls.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { ls.setItem(k, v); }
    function lsDel(k) { try { ls.removeItem(k); } catch (e) { } }
    function now() { return env.now(); }

    function getKeyB64() { return lsGet('xs:key'); }
    function getToken() { return lsGet('xs:token'); }
    function apiBase() {
      var h = env.location && env.location.hostname;
      var a = lsGet('xs:api');
      if (a && (h === 'localhost' || h === '127.0.0.1')) return a.replace(/\/+$/, '');
      return 'https://api.github.com';
    }
    function repoUrl() { return apiBase() + '/repos/' + OWNER + '/' + REPO; }
    function contentUrl(path) { return repoUrl() + '/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + BRANCH; }
    function ghHeaders(raw, json) {
      var h = { Authorization: 'Bearer ' + getToken(), Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      if (json) h['Content-Type'] = 'application/json';
      return h;
    }

    /* ----- アプリごとの記録・送信 ----- */
    var ctxs = {};
    var listeners = [];
    function ctx(app) { return ctxs[app] || (ctxs[app] = { app: app, timer: null, flushing: null, lastSig: null }); }
    function metaKey(app) { return 'xs:' + app + ':meta'; }
    function docKey(app, path) { return 'xs:' + app + ':doc:' + path; }
    function loadMeta(app) {
      var m = null;
      try { m = JSON.parse(lsGet(metaKey(app)) || 'null'); } catch (e) { m = null; }
      m = m && typeof m === 'object' ? m : {};
      m.shas = m.shas || {}; m.seen = m.seen || {}; m.impT = m.impT || {}; m.dirty = m.dirty || {};
      return m;
    }
    function saveMeta(app, m) { lsSet(metaKey(app), JSON.stringify(m)); }
    function readDocStr(app, path) { return lsGet(docKey(app, path)); }
    function docPaths(app) {
      var pre = 'xs:' + app + ':doc:', out = [], i, k;
      for (i = 0; i < ls.length; i++) { k = ls.key(i); if (k && k.indexOf(pre) === 0) out.push(k.slice(pre.length)); }
      return out.sort();
    }

    function appStatus(app) {
      var m = loadMeta(app), tok = getToken(), pend = Object.keys(m.dirty).length, sync;
      if (!tok || lsGet('xs:badtoken') === tok) sync = 'nokey';
      else if (m.last === 'fail') sync = 'fail';
      else if (pend > 0) sync = 'pending';
      else sync = 'ok';
      return { sync: sync, lastSent: m.lastSent || 0, pending: pend };
    }
    function notify(app) {
      var c = ctx(app), st = appStatus(app), sig = st.sync + '|' + st.lastSent + '|' + st.pending;
      if (sig === c.lastSig) return;
      c.lastSig = sig;
      listeners.slice().forEach(function (l) { if (l.app === app) { try { l.cb(st); } catch (e) { } } });
    }

    function schedule(app, force) {
      var c = ctx(app);
      if (c.timer) {
        if (!force) return;
        env.clearTimeout(c.timer); c.timer = null;
      }
      var m = loadMeta(app);
      var delay = force ? 0 : Math.max(0, (m.lastAttempt || 0) + WAIT - now());
      c.timer = env.setTimeout(function () { c.timer = null; flush(app); }, delay);
    }

    async function sendOne(app, m, path) {
      // 戻り値: 'ok' | 'auth' | 'fail'
      var raw = readDocStr(app, path);
      if (raw === null) { delete m.dirty[path]; return 'ok'; }
      var repoPath = 'xs/' + app + '/' + path + '.json';
      var url = contentUrl(repoPath);
      var content = toB64(utf8(raw));
      var keepalive = !!ctx(app).keepalive;
      async function put(sha) {
        var body = { message: 'xs ' + app + ' ' + path, content: content, branch: BRANCH };
        if (sha) body.sha = sha;
        var opts = { method: 'PUT', headers: ghHeaders(false, true), body: JSON.stringify(body) };
        if (keepalive) opts.keepalive = true;
        return env.fetch(url, opts);
      }
      try {
        var res = await put(m.shas[path]);
        if (res.status === 409 || res.status === 422) {
          var g = await env.fetch(url, { method: 'GET', headers: ghHeaders(false, false), cache: 'no-store' });
          if (g.status === 401) return 'auth';
          if (g.status === 200) {
            var j = await g.json();
            m.shas[path] = j.sha;
            if (String(j.content || '').replace(/\s+/g, '') === content) { delete m.dirty[path]; return 'ok'; } // もう届いている
            res = await put(j.sha);
          } else if (g.status === 404) {
            delete m.shas[path];
            res = await put(null);
          } else return 'fail';
        }
        if (res.status === 401) return 'auth';
        if (res.status === 200 || res.status === 201) {
          var rj = await res.json();
          if (rj && rj.content && rj.content.sha) m.shas[path] = rj.content.sha;
          if (readDocStr(app, path) === raw) delete m.dirty[path]; // 送っている間に変わっていたら残す
          return 'ok';
        }
        return 'fail';
      } catch (e) { return 'fail'; }
    }

    function flush(app, keepalive) {
      app = app || conf.app;
      var c = ctx(app);
      if (c.flushing) return c.flushing;
      c.flushing = (async function () {
        await null; // 代入のあとで finally が走るようにする
        try {
          var tok = getToken();
          if (!tok || lsGet('xs:badtoken') === tok) { notify(app); return; }
          var m = loadMeta(app);
          if (!Object.keys(m.dirty).length) { notify(app); return; }
          c.keepalive = !!keepalive;
          m.lastAttempt = now(); saveMeta(app, m);
          var failed = {}, sentAny = false, result = 'ok';
          for (;;) {
            var paths = Object.keys(m.dirty).filter(function (p) { return !failed[p]; });
            if (!paths.length) break;
            var stop = false, i;
            for (i = 0; i < paths.length && !stop; i++) {
              var r = await sendOne(app, m, paths[i]);
              saveMeta(app, m);
              if (r === 'auth') { lsSet('xs:badtoken', tok); result = 'auth'; stop = true; }
              else if (r === 'fail') { failed[paths[i]] = 1; result = 'fail'; stop = true; }
              else sentAny = true;
            }
            if (stop) break;
          }
          m = loadMeta(app);
          if (result === 'ok') { m.last = 'ok'; if (sentAny) m.lastSent = now(); }
          else if (result === 'fail') m.last = 'fail';
          saveMeta(app, m);
          if (result === 'fail') schedule(app);
          notify(app);
        } finally { c.flushing = null; c.keepalive = false; }
      })();
      return c.flushing;
    }

    function markDirty(app, path) {
      var m = loadMeta(app); m.dirty[path] = 1; saveMeta(app, m);
    }

    function dbDoc(app, path) {
      return {
        get: async function () {
          var s = readDocStr(app, path), d = null;
          if (s !== null) { try { d = JSON.parse(s); } catch (e) { d = null; } }
          return { exists: d !== null, data: function () { return clone(d); }, metadata: { fromCache: false } };
        },
        set: async function (obj) {
          var s = JSON.stringify(obj);
          if (readDocStr(app, path) === s) return;
          lsSet(docKey(app, path), s);
          markDirty(app, path);
          notify(app);
          schedule(app);
        },
        onSnapshot: function () { return function () { }; },
      };
    }

    /* ----- merged の取り込み ----- */
    async function ghRaw(path) {
      var r = await env.fetch(contentUrl(path), { method: 'GET', headers: ghHeaders(true, false), cache: 'no-store' });
      if (r.status !== 200) throw new Error(path + ' ' + r.status);
      return JSON.parse(await r.text());
    }
    async function importMerged(app) {
      var m = loadMeta(app), first = !m.imported, tok = getToken();
      if (!tok || lsGet('xs:badtoken') === tok) { if (first) throw new Error(ERR_RECV); return; }
      var fetched = {}, idx;
      try {
        idx = await ghRaw('merged/' + app + '/_index.json');
        var docs = (idx && idx.docs) || {}, todo = [];
        Object.keys(docs).forEach(function (p) {
          var local = readDocStr(app, p);
          if (local !== null && m.seen[p] === docs[p].t) return; // 前に見た版と同じ
          todo.push(p);
        });
        await Promise.all(todo.map(async function (p) { fetched[p] = await ghRaw('merged/' + app + '/' + p + '.json'); }));
      } catch (e) {
        if (first) throw new Error(ERR_RECV);
        return;
      }
      var changed = false;
      Object.keys(fetched).forEach(function (p) {
        var info = idx.docs[p] || {}, xs = info.xs || 0, doc = fetched[p];
        var ls0 = readDocStr(app, p), local = null;
        if (ls0 !== null) { try { local = JSON.parse(ls0); } catch (e) { local = null; } }
        var lt = local ? (local._t || 0) : 0;
        var replace = !local || p === 'plan/current' || lt <= xs || lt === m.impT[p];
        m.seen[p] = info.t;
        if (replace) {
          delete doc._xs;
          lsSet(docKey(app, p), JSON.stringify(doc));
          m.impT[p] = doc._t || 0;
          delete m.dirty[p];
        } else m.dirty[p] = 1; // 端末のほうが新しい:残して送る
        changed = true;
      });
      m.imported = true;
      saveMeta(app, m);
      if (changed) notify(app);
    }

    /* ----- 起動 ----- */
    async function boot() {
      var app = conf.app;
      if (!getKeyB64()) { env.location.assign('../'); return never(); }
      if (conf.version) {
        try {
          var vr = await env.fetch('./version.json', { cache: 'no-store' });
          if (vr.status === 200) {
            var v = await vr.json();
            if (v && v.version && v.version !== conf.version) {
              var flag = null; try { flag = ss.getItem('xs:reloaded'); } catch (e) { }
              if (flag !== v.version) {
                try { ss.setItem('xs:reloaded', v.version); } catch (e) { }
                env.location.reload();
                return never();
              }
            }
          }
        } catch (e) { /* 版が見られなくても進む */ }
      }
      await importMerged(app);
      flush(app); // 起動時に残りを送る(待たない)
    }

    /* ----- データの取得(復号) ----- */
    async function fetchJson(url) {
      var kb = getKeyB64();
      if (!kb) throw new Error('合言葉の鍵がありません(入口で合言葉を入れてください)');
      var r = await env.fetch(url + '.enc');
      if (!r.ok) throw new Error(url + ' ' + r.status);
      var buf = new Uint8Array(await r.arrayBuffer()), plain;
      try { plain = await cryptoApi.decrypt(fromB64(kb), buf); }
      catch (e) { throw new Error('データを開けません。合言葉が違うか、データがこわれています(入口で合言葉を入れ直してください)'); }
      return JSON.parse(fromUtf8(plain));
    }

    /* ----- 動画など大きなファイル(復号して、その場だけのリンクにする) -----
       押した時に1本だけ取る。先読みしない・端末に保存しない。前に作ったリンクは捨てる(メモリを空ける) */
    var lastMedia = null;
    async function fetchBlobUrl(url, mime) {
      var kb = getKeyB64();
      if (!kb) throw new Error('合言葉の鍵がありません(入口で合言葉を入れてください)');
      var U = env.URL || (typeof URL !== 'undefined' ? URL : null), B = env.Blob || (typeof Blob !== 'undefined' ? Blob : null);
      if (!U || !U.createObjectURL || !B) throw new Error('このブラウザでは再生の準備ができません');
      if (lastMedia && lastMedia.url === url) return lastMedia.href;
      var r = await env.fetch(url + '.enc');
      if (!r.ok) throw new Error(r.status === 404 ? 'この動画はまだ置かれていません' : '動画を取れません(' + r.status + ')。電波を確かめてください');
      var plain;
      try { plain = await cryptoApi.decrypt(fromB64(kb), new Uint8Array(await r.arrayBuffer())); }
      catch (e) { throw new Error('動画を開けません。合言葉が違うか、ファイルがこわれています'); }
      if (lastMedia) { try { U.revokeObjectURL(lastMedia.href); } catch (e) { /* 無くてもよい */ } }
      lastMedia = { url: url, href: U.createObjectURL(new B([plain], { type: mime || 'application/octet-stream' })) };
      return lastMedia.href;
    }
    function videoUrl(nn) {
      nn = String(nn);
      if (!/^[0-9]{2}$/.test(nn)) return Promise.reject(new Error('動画の番号が違います'));
      return fetchBlobUrl('./video/' + nn + '.mp4', 'video/mp4');
    }

    /* ----- 引き継ぎ用の文字列 ----- */
    function exportAll(app) {
      app = app || conf.app;
      var docs = {};
      docPaths(app).forEach(function (p) { try { docs[p] = JSON.parse(readDocStr(app, p)); } catch (e) { } });
      return JSON.stringify({ format: 'xs-export-1', app: app, at: now(), docs: docs });
    }
    function importAll(str, app) {
      app = app || conf.app;
      var o;
      try { o = JSON.parse(str); } catch (e) { o = null; }
      if (!o || o.format !== 'xs-export-1' || !o.docs || typeof o.docs !== 'object') throw new Error('引き継ぎ用の文字列ではありません');
      if (o.app !== app) throw new Error('別のアプリの記録です(' + o.app + ')');
      var imported = 0, skipped = 0, m = loadMeta(app);
      Object.keys(o.docs).forEach(function (p) {
        var inc = o.docs[p], s = readDocStr(app, p), local = null;
        if (s !== null) { try { local = JSON.parse(s); } catch (e) { local = null; } }
        if (local && (inc && inc._t || 0) <= (local._t || 0)) { skipped++; return; }
        lsSet(docKey(app, p), JSON.stringify(inc)); m.dirty[p] = 1; imported++;
      });
      saveMeta(app, m);
      notify(app);
      if (imported) schedule(app, true);
      return { imported: imported, skipped: skipped };
    }

    /* ----- 入口の部品 ----- */
    async function setPassphrase(pass, checkUrl) {
      var key = await cryptoApi.deriveKey(pass);
      var r = await env.fetch(checkUrl || './check.enc');
      if (!r.ok) throw new Error('確かめ用のファイルが取れません(' + r.status + ')');
      var ok = false;
      try { ok = fromUtf8(await cryptoApi.decrypt(key, new Uint8Array(await r.arrayBuffer()))) === CHECK_PLAIN; } catch (e) { ok = false; }
      if (!ok) return false;
      lsSet('xs:key', toB64(key));
      return true;
    }
    async function checkToken(tok) {
      var r;
      try { r = await env.fetch(repoUrl(), { method: 'GET', headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, cache: 'no-store' }); }
      catch (e) { throw new Error('GitHub につながりません'); }
      if (r.status !== 200) return false;
      setToken(tok);
      return true;
    }
    function setToken(tok) {
      lsSet('xs:token', tok);
      lsDel('xs:badtoken');
      KNOWN_APPS.forEach(function (a) { if (Object.keys(loadMeta(a).dirty).length) schedule(a, true); notify(a); });
    }

    var XS = {
      app: conf.app || null,
      version: conf.version || null,
      boot: boot,
      fetchJson: fetchJson,
      fetchBlobUrl: fetchBlobUrl,
      videoUrl: videoUrl,
      db: { doc: function (path) { return dbDoc(conf.app, path); } },
      status: function () { var s = appStatus(conf.app); return { sync: s.sync, lastSent: s.lastSent }; },
      onStatus: function (cb, app) {
        var l = { cb: cb, app: app || conf.app }; listeners.push(l);
        return function () { var i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
      },
      appStatus: appStatus,
      flush: function (app) { return flush(app || conf.app); },
      exportAll: exportAll,
      importAll: importAll,
      hasKey: function () { return !!getKeyB64(); },
      hasToken: function () { return !!getToken(); },
      clearKey: function () { lsDel('xs:key'); },
      setPassphrase: setPassphrase,
      checkToken: checkToken,
      setToken: setToken,
      crypto: cryptoApi,
      knownApps: KNOWN_APPS.slice(),
    };

    // 画面を隠した時・閉じる時はすぐ送る
    if (conf.app && KNOWN_APPS.indexOf(conf.app) >= 0) {
      if (env.document && env.document.addEventListener) {
        env.document.addEventListener('visibilitychange', function () {
          if (env.document.visibilityState === 'hidden') flush(conf.app, true);
        });
      }
      if (env.addEventListener) env.addEventListener('pagehide', function () { flush(conf.app, true); });
    }
    return XS;
  }

  function browserEnv() {
    var w = window;
    return {
      localStorage: w.localStorage, sessionStorage: w.sessionStorage,
      fetch: function () { return w.fetch.apply(w, arguments); },
      location: w.location,
      now: function () { return Date.now(); },
      setTimeout: function (f, ms) { return w.setTimeout(f, ms); },
      clearTimeout: function (id) { w.clearTimeout(id); },
      document: w.document,
      addEventListener: function (t, f) { w.addEventListener(t, f); },
      subtle: (w.crypto || {}).subtle,
      conf: w.XS_CONF || {},
    };
  }

  var api = { create: create, crypto: makeCrypto(function () { return globalThis.crypto.subtle; }) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined' && window.document) window.XS = create(browserEnv());
})();
