// Milouka Coloration — sync layer (offline-first, free Supabase sync when configured)
// ---------------------------------------------------------------------------
// How it works:
// - The app ALWAYS works on localStorage first (offline). Nothing here blocks
//   the UI, and if Supabase is not configured, nothing is sent anywhere.
// - Configure from the app itself: Settings -> "المزامنة السحابية" has two
//   fields (Project URL + Publishable key), saved in this browser's
//   localStorage under 'milouka_supabase_config' — never in a file, never
//   uploaded to GitHub. The old file method (copy supabase-config.example.js
//   to supabase-config.js) still works as a fallback.
// - The whole salon state is synced as ONE row (id = 1) in the
//   'milouka_state' table (jsonb). Last write wins by updated_at:
//   on sync, if the cloud copy is newer it replaces the local one,
//   otherwise the local one is uploaded.
// - Run supabase.sql once in the Supabase SQL Editor (same project as
//   Rock's Phone, or a new project) to create the table.
// - No passwords, tokens or keys are stored in this file.
(function () {
  var cfg = null, timer = null, lastStatus = 'local';
  var STORAGE_KEY = 'milouka_supabase_config';
  var STATE_KEY = 'milouka_v1';
  var UPDATED_KEY = 'milouka_sync_updated';
  var TABLE = 'milouka_state';

  function ls() {
    try { if (typeof localStorage !== 'undefined') return localStorage; } catch (e) {}
    return { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} };
  }

  function normalizeUrl(u) {
    u = String(u || '').trim();
    u = u.replace(/\/+$/, '');
    u = u.replace(/\/rest\/v1$/, ''); // the app adds /rest/v1/ itself
    return u;
  }

  function readStoredConfig() {
    try {
      var raw = ls().getItem(STORAGE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (c && c.url && (c.anonKey || c.key)) return { url: normalizeUrl(c.url), anonKey: String(c.anonKey || c.key).trim() };
    } catch (e) {}
    return null;
  }

  function loadConfigFile(src, onload) {
    try {
      if (typeof document === 'undefined') return;
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { try { onload(); } catch (e) {} };
      s.onerror = function () {};
      document.head.appendChild(s);
    } catch (e) {}
  }

  function getConfig() {
    if (cfg) return cfg;
    var stored = readStoredConfig();
    if (stored) { cfg = stored; return cfg; }
    var c = (typeof window !== 'undefined' && window.SUPABASE_CONFIG) || null;
    if (c && c.url && c.anonKey) { cfg = { url: normalizeUrl(c.url), anonKey: String(c.anonKey).trim() }; return cfg; }
    return null;
  }

  function refreshConfig() { cfg = null; }

  function cleanPasted(s) {
    s = String(s || '').trim();
    s = s.replace(/^['"`«»]+/, '').replace(/['"`«»]+$/, '').trim(); // quotes from copy/paste
    return s;
  }

  function setConfig(url, key) {
    url = cleanPasted(url); key = cleanPasted(key);
    if (!url || !key) return { error: 'أدخل رابط المشروع والمفتاح' };
    if (url.indexOf('://') === -1) url = 'https://' + url; // pasted without scheme
    url = normalizeUrl(url);
    if (url.indexOf('http') !== 0 || url.indexOf('supabase.co') === -1) return { error: 'الرابط غير صحيح — يجب أن يكون رابط مشروع Supabase' };
    if (key.indexOf('sb_secret_') === 0 || key.indexOf('service_role') === 0) return { error: 'هذا مفتاح سري (Secret) — لا تضعه في التطبيق! استعمل Publishable key (يبدأ بـ sb_publishable_)' };
    if (key.indexOf('sb_') !== 0 && key.indexOf('eyJ') !== 0 && key.length >= 20) key = 'sb_publishable_' + key; // pasted key missing its prefix
    try { ls().setItem(STORAGE_KEY, JSON.stringify({ url: url, anonKey: key })); } catch (e) { return { error: 'تعذر حفظ الإعدادات' }; }
    cfg = { url: url, anonKey: key };
    return { ok: true };
  }

  function headers() {
    var c = getConfig();
    return { 'apikey': c.anonKey, 'Authorization': 'Bearer ' + c.anonKey,
      'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates' };
  }

  function rest(path, method, body) {
    var c = getConfig(); if (!c) return Promise.reject(new Error('supabase not configured'));
    var f = (typeof fetch !== 'undefined') ? fetch : (typeof window !== 'undefined' && window.fetch);
    if (!f) return Promise.reject(new Error('fetch not available'));
    return f(c.url + '/rest/v1/' + path, {
      method: method || 'GET', headers: headers(), body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('Supabase HTTP ' + r.status);
      return r.status === 204 ? null : r.json().catch(function () { return null; });
    });
  }

  function getState() {
    try {
      if (typeof window !== 'undefined' && typeof window.__miloukaState === 'function') {
        var s = window.__miloukaState();
        if (s) return s;
      }
      var raw = ls().getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function getLocalUpdated() {
    try { return ls().getItem(UPDATED_KEY) || ''; } catch (e) { return ''; }
  }

  function touchLocal() {
    try { ls().setItem(UPDATED_KEY, new Date().toISOString()); } catch (e) {}
  }

  function pushState(st) {
    var now = new Date().toISOString();
    return rest(TABLE + '?on_conflict=id', 'POST',
      [{ id: 1, data: st, updated_at: now }]).then(function () {
        try { ls().setItem(UPDATED_KEY, now); } catch (e) {}
        return true;
      });
  }

  function pullState() {
    return rest(TABLE + '?select=*&id=eq.1', 'GET').then(function (rows) {
      if (rows && rows.length) return rows[0];
      return null;
    });
  }

  function setStatus(text) {
    lastStatus = text;
    try {
      var el = document.getElementById('syncStatus');
      if (el) el.textContent = text;
    } catch (e) {}
  }

  function queueSync() {
    if (!getConfig()) { setStatus('محلي فقط — لم تُضبط المزامنة بعد (أدخل الرابط والمفتاح في الإعدادات).'); return; }
    setStatus('مزامنة معلّقة…');
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { syncNow(true); }, 1500);
  }

  function syncNow(quiet) {
    var c = getConfig();
    if (!c) { setStatus('المزامنة غير مفعّلة — أدخل رابط المشروع والمفتاح في الإعدادات ← المزامنة السحابية.'); return Promise.resolve(false); }
    var st = getState();
    if (!st) return Promise.resolve(false);
    setStatus('جارٍ المزامنة مع Supabase…');
    return pullState().then(function (remote) {
      var remoteUpdated = (remote && remote.updated_at) || '';
      var localUpdated = getLocalUpdated();
      if (remote && remote.data && remoteUpdated && localUpdated && remoteUpdated > localUpdated) {
        // Cloud is newer: adopt it
        try { ls().setItem(STATE_KEY, JSON.stringify(remote.data)); } catch (e) {}
        try { ls().setItem(UPDATED_KEY, remoteUpdated); } catch (e) {}
        try {
          if (typeof window !== 'undefined' && typeof window.__miloukaReload === 'function') window.__miloukaReload(remote.data, remoteUpdated);
        } catch (e) {}
        setStatus('تمت المزامنة ✓ — تم جلب نسخة أحدث من السحابة: ' + new Date().toLocaleString('ar'));
        return true;
      }
      return pushState(st).then(function () {
        setStatus('تمت المزامنة ✓ — آخر مزامنة: ' + new Date().toLocaleString('ar'));
        return true;
      });
    }).catch(function (e) {
      setStatus('تعذّرت المزامنة: ' + (e && e.message ? e.message : e) + ' — البيانات المحلية سليمة، أعد المحاولة لاحقاً.');
      if (!quiet && typeof alert === 'function') alert('تعذّرت المزامنة. تحقق من الرابط والمفتاح في الإعدادات، ومن إنشاء الجدول (supabase.sql).');
      return false;
    });
  }

  // Try to load the (optional) config file. Missing files are ignored.
  loadConfigFile('supabase-config.js', function () { if (getConfig()) setStatus('المزامنة مفعّلة — Supabase جاهز.'); });
  try { if (getConfig()) setStatus('المزامنة مفعّلة — Supabase جاهز.'); } catch (e) {}

  var api = {
    isConfigured: function () { return !!getConfig(); },
    status: function () { return lastStatus; },
    setStatus: setStatus,
    queueSync: queueSync,
    syncNow: syncNow,
    refreshConfig: refreshConfig,
    setConfig: setConfig,
    getConfig: getConfig,
    touchLocal: touchLocal,
    _pushState: pushState,
    _pullState: pullState
  };
  if (typeof window !== 'undefined') window.MiloukaSync = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
