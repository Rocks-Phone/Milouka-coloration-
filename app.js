/* Milouka Coloration v1 — salon management, offline-first, localStorage only.
   All money in Algerian Dinar (دج). No backend. */
(function (root) {
  'use strict';

  var LS_KEY = 'milouka_v1';
  var AUTH_KEY = 'milouka_auth_v1';

  function uid() { return 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function todayStr(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }
  function fmt(n) { return (Number(n) || 0).toLocaleString('en-US') + ' دج'; }
  function hash(s) { // tiny non-crypto hash, just to avoid storing the password in plain text
    var h = 5381; s = String(s || '');
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return 'h' + h.toString(36);
  }
  function normPhone(p) {
    p = String(p || '').replace(/[\s\-()]/g, '');
    if (p.indexOf('+') === 0) p = p.slice(1);
    if (p.indexOf('0') === 0) p = '213' + p.slice(1);
    return p;
  }

  function seedServices() {
    return [
      { id: uid(), name: 'قص (Coupe)', price: 800 },
      { id: uid(), name: 'صبغة (Coloration)', price: 3500 },
      { id: uid(), name: 'بالياج (Balayage)', price: 6000 },
      { id: uid(), name: 'ميش (Mèches)', price: 4500 },
      { id: uid(), name: 'بروشينغ (Brushing)', price: 1000 },
      { id: uid(), name: 'عناية (Soin)', price: 2000 },
      { id: uid(), name: 'مانيكير (Manucure)', price: 1200 },
      { id: uid(), name: 'باديكير (Pédicure)', price: 1500 },
      { id: uid(), name: 'مكياج (Maquillage)', price: 3000 },
      { id: uid(), name: 'إزالة شعر الوجه', price: 500 }
    ];
  }
  function seedProducts() {
    return [
      { id: uid(), name: "صبغة L'Oréal 6.0", qty: 8, threshold: 3 },
      { id: uid(), name: "صبغة L'Oréal 7.0", qty: 6, threshold: 3 },
      { id: uid(), name: 'أكسيدانت 20 vol', qty: 10, threshold: 4 },
      { id: uid(), name: 'شامبو', qty: 5, threshold: 2 },
      { id: uid(), name: 'ماسك للشعر', qty: 4, threshold: 2 },
      { id: uid(), name: 'قفازات', qty: 50, threshold: 20 }
    ];
  }
  function defaultState() {
    return {
      clients: [], appointments: [], sales: [], expenses: [], personalExpenses: [],
      services: seedServices(), products: seedProducts(),
      settings: { loyaltyTarget: 10, salonName: 'Milouka Coloration', fixedExpenses: [{ id: uid(), label: 'كراء المحل', amount: 30000 }] }
    };
  }

  // ---------- storage ----------
  var memStore = {};
  function ls() {
    try { if (typeof localStorage !== 'undefined') return localStorage; } catch (e) {}
    return { getItem: function (k) { return memStore[k] || null; }, setItem: function (k, v) { memStore[k] = String(v); }, removeItem: function (k) { delete memStore[k]; } };
  }
  function load() {
    try {
      var raw = ls().getItem(LS_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s) {
          if (!s.settings) s.settings = defaultState().settings;
          else if (!Array.isArray(s.settings.fixedExpenses)) s.settings.fixedExpenses = [{ id: uid(), label: 'كراء المحل', amount: 30000 }];
          if (!Array.isArray(s.personalExpenses)) s.personalExpenses = [];
          return s;
        }
      }
    } catch (e) {}
    var s2 = defaultState(); save(s2); return s2;
  }
  function save(state) {
    try { ls().setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
    try { if (typeof window !== 'undefined' && window.MiloukaSync) { window.MiloukaSync.touchLocal(); window.MiloukaSync.queueSync(); } } catch (e) {}
  }

  // ---------- auth ----------
  function isSetup() { return !!ls().getItem(AUTH_KEY); }
  function setPassword(pw) { ls().setItem(AUTH_KEY, hash(pw)); }
  function checkPassword(pw) { return ls().getItem(AUTH_KEY) === hash(pw); }

  // ---------- clients ----------
  function addClient(state, data) {
    if (!data.name || !String(data.name).trim()) return { error: 'الاسم مطلوب' };
    var c = { id: uid(), name: String(data.name).trim(), phone: String(data.phone || '').trim(), notes: String(data.notes || '').trim(), visits: 0, createdAt: todayStr() };
    state.clients.push(c); return { client: c };
  }
  function findClientByPhone(state, phone) {
    var p = String(phone || '').trim();
    if (!p) return null;
    return state.clients.find(function (c) { return c.phone === p; }) || null;
  }
  function searchClients(state, q) {
    q = String(q || '').trim().toLowerCase();
    if (!q) return state.clients.slice();
    return state.clients.filter(function (c) {
      return c.name.toLowerCase().indexOf(q) !== -1 || (c.phone || '').indexOf(q) !== -1;
    });
  }
  function loyaltyDue(client, target) {
    target = target || 10;
    return client.visits > 0 && client.visits % target === 0;
  }

  // ---------- services ----------
  function addService(state, name, price) {
    if (!name || !String(name).trim()) return { error: 'اسم الخدمة مطلوب' };
    var s = { id: uid(), name: String(name).trim(), price: Math.max(0, Number(price) || 0) };
    state.services.push(s); return { service: s };
  }
  function updateService(state, id, data) {
    var s = state.services.find(function (x) { return x.id === id; });
    if (!s) return { error: 'الخدمة غير موجودة' };
    if (data.name !== undefined) s.name = String(data.name).trim();
    if (data.price !== undefined) s.price = Math.max(0, Number(data.price) || 0);
    return { service: s };
  }
  function deleteService(state, id) {
    state.services = state.services.filter(function (x) { return x.id !== id; });
    return { ok: true };
  }

  // ---------- appointments ----------
  function addAppointment(state, data) {
    if (!data.clientName || !String(data.clientName).trim()) return { error: 'اسم الزبونة مطلوب' };
    if (!data.date || !data.time) return { error: 'التاريخ والوقت مطلوبان' };
    var svc = state.services.find(function (s) { return s.id === data.serviceId; });
    var client = findClientByPhone(state, data.phone);
    if (!client) {
      var r = addClient(state, { name: data.clientName, phone: data.phone, notes: '' });
      if (r.error) return r; client = r.client;
    }
    var appt = {
      id: uid(), clientId: client.id, clientName: client.name, phone: client.phone,
      serviceId: svc ? svc.id : null, serviceName: svc ? svc.name : String(data.serviceName || ''),
      price: svc ? svc.price : (Number(data.price) || 0),
      date: data.date, time: data.time, staff: String(data.staff || '').trim(),
      status: 'confirmed', createdAt: todayStr()
    };
    state.appointments.push(appt); return { appointment: appt };
  }
  function setApptStatus(state, id, status) {
    var a = state.appointments.find(function (x) { return x.id === id; });
    if (!a) return { error: 'الموعد غير موجود' };
    if (['confirmed', 'done', 'cancelled'].indexOf(status) === -1) return { error: 'حالة غير صالحة' };
    var wasDone = a.status === 'done';
    a.status = status;
    var loyalty = false;
    if (status === 'done' && !wasDone) {
      state.sales.push({ id: uid(), date: a.date, label: a.serviceName + ' — ' + a.clientName, amount: a.price, type: 'service', clientId: a.clientId });
      var c = state.clients.find(function (x) { return x.id === a.clientId; });
      if (c) { c.visits += 1; loyalty = loyaltyDue(c, state.settings.loyaltyTarget); }
    }
    return { appointment: a, loyalty: loyalty };
  }
  function appointmentsOn(state, date) {
    return state.appointments.filter(function (a) { return a.date === date; })
      .sort(function (x, y) { return x.time.localeCompare(y.time); });
  }

  // ---------- products / stock ----------
  function addProduct(state, name, qty, threshold) {
    if (!name || !String(name).trim()) return { error: 'اسم المنتج مطلوب' };
    var p = { id: uid(), name: String(name).trim(), qty: Math.max(0, Number(qty) || 0), threshold: Math.max(0, Number(threshold) || 0) };
    state.products.push(p); return { product: p };
  }
  function adjustStock(state, id, delta) {
    var p = state.products.find(function (x) { return x.id === id; });
    if (!p) return { error: 'المنتج غير موجود' };
    if (p.qty + delta < 0) return { error: 'الكمية غير كافية في المخزون' };
    p.qty += delta; return { product: p };
  }
  function lowStock(state) {
    return state.products.filter(function (p) { return p.qty <= p.threshold; });
  }
  function sellProduct(state, productId, qty, unitPrice) {
    qty = Math.max(1, Number(qty) || 1);
    var p = state.products.find(function (x) { return x.id === productId; });
    if (!p) return { error: 'المنتج غير موجود' };
    if (p.qty < qty) return { error: 'الكمية غير كافية في المخزون' };
    p.qty -= qty;
    var amount = (Number(unitPrice) || 0) * qty;
    var sale = { id: uid(), date: todayStr(), label: 'بيع منتج: ' + p.name + ' ×' + qty, amount: amount, type: 'product', productId: p.id };
    state.sales.push(sale);
    return { sale: sale, product: p };
  }

  // ---------- sales / expenses / profit ----------
  function addSale(state, data) {
    var amount = Number(data.amount) || 0;
    if (amount <= 0) return { error: 'المبلغ غير صحيح' };
    var sale = { id: uid(), date: todayStr(), label: String(data.label || 'مدخول').trim(), amount: amount, type: data.type || 'service', clientId: data.clientId || null };
    state.sales.push(sale); return { sale: sale };
  }
  function addExpense(state, label, amount) {
    amount = Number(amount) || 0;
    if (amount <= 0) return { error: 'المبلغ غير صحيح' };
    var e = { id: uid(), date: todayStr(), label: String(label || 'مصروف').trim(), amount: amount };
    state.expenses.push(e); return { expense: e };
  }
  function addPersonalExpense(state, label, amount) {
    amount = Number(amount) || 0;
    if (!label || !String(label).trim()) return { error: 'البيان مطلوب' };
    if (amount <= 0) return { error: 'المبلغ غير صحيح' };
    if (!Array.isArray(state.personalExpenses)) state.personalExpenses = [];
    var pe = { id: uid(), date: todayStr(), label: String(label).trim(), amount: amount };
    state.personalExpenses.push(pe); return { expense: pe };
  }
  function deletePersonalExpense(state, id) {
    if (!Array.isArray(state.personalExpenses)) return;
    state.personalExpenses = state.personalExpenses.filter(function (x) { return x.id !== id; });
  }
  function personalTotal(state, from, to) {
    return sumInRange(state.personalExpenses || [], from, to);
  }
  function promoLinks(state, message) {
    if (!message || !String(message).trim()) return { error: 'اكتبي رسالة العرض أولاً' };
    var list = (state.clients || []).filter(function (c) { return c.phone && String(c.phone).trim(); });
    return { links: list.map(function (c) {
      var msg = String(message).split('{name}').join(c.name);
      return { client: c, link: waLink(c.phone, msg) };
    }) };
  }
  function sumInRange(list, from, to) {
    return list.filter(function (x) { return (!from || x.date >= from) && (!to || x.date <= to); })
      .reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0);
  }
  function monthRange(ym) { // ym = 'YYYY-MM'
    return { from: ym + '-01', to: ym + '-31' };
  }
  function monthsInRange(from, to) {
    if (!from || !to) return 1;
    var fy = +from.slice(0, 4), fm = +from.slice(5, 7), ty = +to.slice(0, 4), tm = +to.slice(5, 7);
    return Math.max(1, (ty - fy) * 12 + (tm - fm) + 1);
  }
  function fixedMonthlyTotal(state) {
    var list = (state.settings && state.settings.fixedExpenses) || [];
    return list.reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0);
  }
  function addFixedExpense(state, label, amount) {
    amount = Number(amount) || 0;
    if (!label || !String(label).trim()) return { error: 'البيان مطلوب' };
    if (amount <= 0) return { error: 'المبلغ غير صحيح' };
    if (!state.settings) state.settings = {};
    if (!Array.isArray(state.settings.fixedExpenses)) state.settings.fixedExpenses = [];
    var f = { id: uid(), label: String(label).trim(), amount: amount };
    state.settings.fixedExpenses.push(f);
    return { fixed: f };
  }
  function deleteFixedExpense(state, id) {
    if (!state.settings || !Array.isArray(state.settings.fixedExpenses)) return;
    state.settings.fixedExpenses = state.settings.fixedExpenses.filter(function (x) { return x.id !== id; });
  }
  function profit(state, from, to) {
    var rev = sumInRange(state.sales, from, to);
    var exp = sumInRange(state.expenses, from, to) + fixedMonthlyTotal(state) * monthsInRange(from, to);
    return { revenue: rev, expenses: exp, profit: rev - exp };
  }

  // ---------- whatsapp ----------
  function waLink(phone, message) {
    var p = normPhone(phone);
    if (!p) return null;
    return 'https://wa.me/' + p + '?text=' + encodeURIComponent(message || '');
  }
  function reminderMessage(appt) {
    return 'مرحباً ' + appt.clientName + ' 🌸 نذكرك بموعدك في صالون Milouka Coloration يوم ' + appt.date + ' على الساعة ' + appt.time + ' — خدمة: ' + appt.serviceName + '. نحن في انتظارك! 💇‍♀️';
  }

  // ---------- backup ----------
  function exportJSON(state) { return JSON.stringify(state, null, 2); }
  function importJSON(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { return { error: 'ملف غير صالح' }; }
    if (!data || !Array.isArray(data.clients) || !Array.isArray(data.appointments)) return { error: 'ملف غير صالح: بيانات ناقصة' };
    return { state: data };
  }

  var Milouka = {
    LS_KEY: LS_KEY, defaultState: defaultState, load: load, save: save,
    isSetup: isSetup, setPassword: setPassword, checkPassword: checkPassword,
    addClient: addClient, findClientByPhone: findClientByPhone, searchClients: searchClients,
    loyaltyDue: loyaltyDue,
    addService: addService, updateService: updateService, deleteService: deleteService,
    addAppointment: addAppointment, setApptStatus: setApptStatus, appointmentsOn: appointmentsOn,
    addProduct: addProduct, adjustStock: adjustStock, lowStock: lowStock, sellProduct: sellProduct,
    addSale: addSale, addExpense: addExpense, profit: profit, monthRange: monthRange, sumInRange: sumInRange,
    fixedMonthlyTotal: fixedMonthlyTotal, addFixedExpense: addFixedExpense, deleteFixedExpense: deleteFixedExpense,
    addPersonalExpense: addPersonalExpense, deletePersonalExpense: deletePersonalExpense, personalTotal: personalTotal,
    promoLinks: promoLinks,
    waLink: waLink, reminderMessage: reminderMessage, normPhone: normPhone,
    exportJSON: exportJSON, importJSON: importJSON,
    todayStr: todayStr, fmt: fmt, uid: uid
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Milouka;
  root.Milouka = Milouka;

  // ---------- UI (browser only) ----------
  if (typeof document === 'undefined') return;
  var state = load();
  if (typeof window !== 'undefined') {
    window.__miloukaState = function () { return state; };
    window.__miloukaReload = function (s, remoteUpdated) {
      if (s) state = s;
      save(state);
      try { if (remoteUpdated) ls().setItem('milouka_sync_updated', remoteUpdated); } catch (e) {}
      render();
    };
  }
  var currentView = 'dashboard';
  var apptFilter = todayStr();
  var promoPrepared = [];
  var promoSent = {};

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    setTimeout(function () { t.classList.add('hidden'); }, 2500);
  }
  function statusLabel(s) {
    return s === 'done' ? 'منجز' : s === 'cancelled' ? 'ملغي' : 'مؤكد';
  }
  function statusBadge(s) {
    return '<span class="badge badge-' + s + '">' + statusLabel(s) + '</span>';
  }

  function showView(name) {
    currentView = name;
    document.querySelectorAll('.view').forEach(function (v) { v.classList.add('hidden'); });
    var el = $('view-' + name); if (el) el.classList.remove('hidden');
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.view === name); });
    render();
  }

  function render() {
    renderDashboard(); renderAppointments(); renderClients(); renderStock(); renderSales(); renderServices(); renderFixedExpenses(); renderPromo(); renderSync();
    $('today-label').textContent = new Date().toLocaleDateString('ar-DZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function renderDashboard() {
    var today = todayStr();
    var todays = appointmentsOn(state, today);
    var rev = sumInRange(state.sales, today, today);
    var ym = today.slice(0, 7);
    var mr = monthRange(ym);
    var mp = profit(state, mr.from, mr.to);
    $('stat-today-appts').textContent = todays.length;
    $('stat-today-revenue').textContent = fmt(rev);
    $('stat-clients').textContent = state.clients.length;
    $('stat-month-profit').textContent = fmt(mp.profit);
    var low = lowStock(state);
    var la = $('low-stock-alert');
    if (low.length) { la.classList.remove('hidden'); la.innerHTML = '⚠️ مخزون منخفض: ' + low.map(function (p) { return esc(p.name) + ' (' + p.qty + ')'; }).join('، '); }
    else la.classList.add('hidden');
    var loyal = state.clients.filter(function (c) { return loyaltyDue(c, state.settings.loyaltyTarget); });
    var loy = $('loyalty-alert');
    if (loyal.length) { loy.classList.remove('hidden'); loy.innerHTML = '🎁 عرض الولاء: ' + loyal.map(function (c) { return esc(c.name) + ' (' + c.visits + ' زيارة)'; }).join('، ') + ' — تستحق عرضاً!'; }
    else loy.classList.add('hidden');
    var box = $('today-list');
    box.innerHTML = todays.length ? todays.map(apptHtml).join('') : '<div class="empty">لا توجد مواعيد اليوم 🌸</div>';
  }

  function apptHtml(a) {
    var wa = a.phone ? '<a class="btn btn-wa btn-small" href="' + waLink(a.phone, reminderMessage(a)) + '" target="_blank">💬 واتساب</a>' : '';
    var doneBtn = a.status !== 'done' ? '<button class="btn btn-primary btn-small" data-done="' + a.id + '">تم ✓</button>' : '';
    var cancelBtn = a.status === 'confirmed' ? '<button class="btn btn-secondary btn-small" data-cancel="' + a.id + '">إلغاء</button>' : '';
    return '<div class="item"><div class="item-title">' + esc(a.clientName) + ' ' + statusBadge(a.status) + '</div>' +
      '<div class="item-sub">🕐 ' + esc(a.time) + ' — ' + esc(a.date) + '<br>💇‍♀️ ' + esc(a.serviceName) + ' — ' + fmt(a.price) +
      (a.staff ? '<br>👩‍💼 ' + esc(a.staff) : '') + (a.phone ? '<br>📞 ' + esc(a.phone) : '') + '</div>' +
      '<div class="item-actions">' + doneBtn + cancelBtn + wa + '</div></div>';
  }

  function renderAppointments() {
    var list = apptFilter ? state.appointments.filter(function (a) { return a.date === apptFilter; }) : state.appointments.slice();
    list.sort(function (x, y) { return (x.date + x.time).localeCompare(y.date + y.time); });
    var box = $('appt-list');
    box.innerHTML = list.length ? list.map(apptHtml).join('') : '<div class="empty">لا توجد مواعيد 🌸</div>';
    var sel = $('appt-service');
    sel.innerHTML = state.services.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + ' — ' + fmt(s.price) + '</option>'; }).join('');
    if (!$('appt-date').value) $('appt-date').value = todayStr();
    if ($('appt-filter-date').value !== apptFilter && apptFilter) $('appt-filter-date').value = apptFilter;
  }

  function renderClients() {
    var q = $('client-search').value || '';
    var list = searchClients(state, q);
    var box = $('client-list');
    box.innerHTML = list.length ? list.map(function (c) {
      var visits = state.appointments.filter(function (a) { return a.clientId === c.id && a.status === 'done'; }).length;
      var wa = c.phone ? '<a class="btn btn-wa btn-small" href="' + waLink(c.phone, 'مرحباً ' + c.name + ' 🌸 صالون Milouka Coloration يرحب بك!') + '" target="_blank">💬 واتساب</a>' : '';
      var loyal = loyaltyDue(c, state.settings.loyaltyTarget) ? ' 🎁 تستحق عرضاً' : '';
      return '<div class="item"><div class="item-title">' + esc(c.name) + loyal + '</div>' +
        '<div class="item-sub">📞 ' + esc(c.phone || '—') + '<br>زيارات منجزة: ' + visits + ' / ' + state.settings.loyaltyTarget +
        (c.notes ? '<br>📝 ' + esc(c.notes) : '') + '</div><div class="item-actions">' + wa + '</div></div>';
    }).join('') : '<div class="empty">لا توجد زبونات بعد 🌸</div>';
  }

  function renderStock() {
    var box = $('product-list');
    box.innerHTML = state.products.length ? state.products.map(function (p) {
      var low = p.qty <= p.threshold;
      return '<div class="item"><div class="item-title">' + esc(p.name) + ' ' + (low ? '<span class="badge badge-low">منخفض</span>' : '<span class="badge badge-ok">متوفر</span>') + '</div>' +
        '<div class="item-sub">الكمية: ' + p.qty + ' — حد التنبيه: ' + p.threshold + '</div>' +
        '<div class="item-actions"><button class="btn btn-secondary btn-small" data-stock-plus="' + p.id + '">+1</button>' +
        '<button class="btn btn-secondary btn-small" data-stock-minus="' + p.id + '">−1</button>' +
        '<button class="btn btn-danger btn-small" data-del-prod="' + p.id + '">حذف</button></div></div>';
    }).join('') : '<div class="empty">المخزون فارغ 🌸</div>';
    var sp = $('sale-product');
    sp.innerHTML = state.products.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + ' (' + p.qty + ')</option>'; }).join('');
  }

  function renderSales() {
    var today = todayStr(); var ym = today.slice(0, 7); var mr = monthRange(ym);
    var mp = profit(state, mr.from, mr.to);
    $('stat-month-revenue').textContent = fmt(mp.revenue);
    $('stat-month-expenses').textContent = fmt(mp.expenses);
    var rows = [];
    state.sales.forEach(function (s) { rows.push({ date: s.date, label: s.label, amount: s.amount, kind: 'in' }); });
    state.expenses.forEach(function (e) { rows.push({ date: e.date, label: e.label, amount: e.amount, kind: 'out' }); });
    rows.sort(function (a, b) { return b.date.localeCompare(a.date); });
    rows = rows.slice(0, 30);
    $('ledger-list').innerHTML = rows.length ? rows.map(function (r) {
      return '<div class="item"><div class="item-title">' + (r.kind === 'in' ? '🟢 +' : '🔴 −') + ' ' + fmt(r.amount) + '</div><div class="item-sub">' + esc(r.label) + '<br>' + esc(r.date) + '</div></div>';
    }).join('') : '<div class="empty">لا توجد حركات بعد 🌸</div>';
    $('pex-month-total').textContent = fmt(personalTotal(state, mr.from, mr.to));
    var pex = (state.personalExpenses || []).slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 20);
    $('pex-list').innerHTML = pex.length ? pex.map(function (e) {
      return '<div class="item"><div class="item-title">🔴 − ' + fmt(e.amount) + '</div><div class="item-sub">' + esc(e.label) + '<br>' + esc(e.date) + '</div>' +
        '<div class="item-actions"><button class="btn btn-danger btn-small" data-del-pex="' + e.id + '">حذف</button></div></div>';
    }).join('') : '<div class="empty">لا توجد مصاريف شخصية بعد 🌸</div>';
  }

  function renderServices() {
    $('service-list').innerHTML = state.services.map(function (s) {
      return '<div class="item"><div class="item-title">' + esc(s.name) + '</div>' +
        '<div class="item-sub">' + fmt(s.price) + '</div>' +
        '<div class="item-actions"><button class="btn btn-secondary btn-small" data-edit-svc="' + s.id + '">تعديل السعر</button>' +
        '<button class="btn btn-danger btn-small" data-del-svc="' + s.id + '">حذف</button></div></div>';
    }).join('');
    $('setting-loyalty').value = state.settings.loyaltyTarget;
  }

  function renderSync() {
    try {
      if (typeof window === 'undefined' || !window.MiloukaSync) return;
      var c = window.MiloukaSync.getConfig();
      if (c) {
        if (!$('sync-url').value) $('sync-url').value = c.url;
        if (!$('sync-key').value) $('sync-key').value = c.anonKey;
      }
    } catch (e) {}
  }

  function renderFixedExpenses() {
    var list = (state.settings && state.settings.fixedExpenses) || [];
    $('fixed-list').innerHTML = list.length ? list.map(function (f) {
      return '<div class="item"><div class="item-title">' + esc(f.label) + '</div>' +
        '<div class="item-sub">' + fmt(f.amount) + ' / شهر</div>' +
        '<div class="item-actions"><button class="btn btn-danger btn-small" data-del-fixed="' + f.id + '">حذف</button></div></div>';
    }).join('') : '<div class="empty">لا توجد مصاريف ثابتة 🌸</div>';
    var tot = $('fixed-total'); if (tot) tot.textContent = fmt(fixedMonthlyTotal(state));
  }

  function renderPromo() {
    var box = $('promo-list'); if (!box) return;
    var clients = state.clients || [];
    var withPhone = clients.filter(function (c) { return c.phone && String(c.phone).trim(); }).length;
    var withoutPhone = clients.length - withPhone;
    var count = $('promo-count');
    if (count) count.textContent = withPhone + ' زبونة عندها رقم هاتف' + (withoutPhone ? ' — ' + withoutPhone + ' زبونة بلا رقم (ما يوصلهمش العرض)' : '');
    box.innerHTML = promoPrepared.length ? promoPrepared.map(function (p) {
      var sent = promoSent[p.client.id];
      return '<div class="item"><div class="item-title">' + esc(p.client.name) + (sent ? ' ✓ تم الإرسال' : '') + '</div>' +
        '<div class="item-sub">📞 ' + esc(p.client.phone) + '</div>' +
        '<div class="item-actions"><a class="btn btn-wa btn-small" data-promo-sent="' + p.client.id + '" href="' + p.link + '" target="_blank">💬 إرسال واتساب</a></div></div>';
    }).join('') : '<div class="empty">اكتبي رسالة العرض واضغطي "تحضير الرسائل" 🌸</div>';
  }

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var t = e.target;
    var goto = t.closest('[data-goto]'); if (goto) { showView(goto.dataset.goto); return; }
    var tab = t.closest('.tab'); if (tab) { showView(tab.dataset.view); return; }
    var done = t.closest('[data-done]');
    if (done) { var r = setApptStatus(state, done.dataset.done, 'done'); save(state); render(); toast(r.loyalty ? '🎁 الزبونة تستحق عرض الولاء!' : 'تم تسجيل الخدمة ✓'); return; }
    var cancel = t.closest('[data-cancel]');
    if (cancel) { setApptStatus(state, cancel.dataset.cancel, 'cancelled'); save(state); render(); toast('تم إلغاء الموعد'); return; }
    var sp = t.closest('[data-stock-plus]');
    if (sp) { adjustStock(state, sp.dataset.stockPlus, 1); save(state); render(); return; }
    var sm = t.closest('[data-stock-minus]');
    if (sm) { var rr = adjustStock(state, sm.dataset.stockMinus, -1); if (rr.error) toast(rr.error); save(state); render(); return; }
    var dp = t.closest('[data-del-prod]');
    if (dp) { if (confirm('حذف هذا المنتج؟')) { state.products = state.products.filter(function (p) { return p.id !== dp.dataset.delProd; }); save(state); render(); } return; }
    var es = t.closest('[data-edit-svc]');
    if (es) { var svc = state.services.find(function (s) { return s.id === es.dataset.editSvc; }); var np = prompt('السعر الجديد لـ ' + svc.name + ' (دج):', svc.price); if (np !== null) { updateService(state, svc.id, { price: np }); save(state); render(); toast('تم تحديث السعر ✓'); } return; }
    var ds = t.closest('[data-del-svc]');
    if (ds) { if (confirm('حذف هذه الخدمة؟')) { deleteService(state, ds.dataset.delSvc); save(state); render(); } return; }
    var df = t.closest('[data-del-fixed]');
    if (df) { if (confirm('حذف هذا المصروف الثابت؟')) { deleteFixedExpense(state, df.dataset.delFixed); save(state); render(); } return; }
    var dpx = t.closest('[data-del-pex]');
    if (dpx) { if (confirm('حذف هذا المصروف الشخصي؟')) { deletePersonalExpense(state, dpx.dataset.delPex); save(state); render(); } return; }
    var pt = t.closest('[data-promo-tpl]');
    if (pt) {
      var tpl = {
        'خصم': 'مرحباً {name} 🌸 عرض خاص في صالون Milouka: خصم 20% على الصبغة هذا الأسبوع! احجزي موعدك الآن 💇‍♀️',
        'جديد': 'مرحباً {name} 🌸 خدمة جديدة في صالون Milouka! تعالي وجربيها ✨',
        'اشتقنا': 'مرحباً {name} 🌸 توحشناك في صالون Milouka! تعالي وجددي إطلالتك ✨'
      };
      $('promo-text').value = tpl[pt.dataset.promoTpl] || ''; return;
    }
    var ps = t.closest('[data-promo-sent]');
    if (ps) { promoSent[ps.dataset.promoSent] = true; setTimeout(renderPromo, 800); return; }
  });

  $('btn-add-appt').addEventListener('click', function () {
    if (!$('appt-client-name').value.trim() || !$('appt-phone').value.trim()) { toast('اسم الزبونة ورقم الهاتف مطلوبان'); return; }
    var r = addAppointment(state, {
      clientName: $('appt-client-name').value, phone: $('appt-phone').value,
      serviceId: $('appt-service').value, date: $('appt-date').value, time: $('appt-time').value,
      staff: $('appt-staff').value
    });
    if (r.error) { toast(r.error); return; }
    save(state);
    $('appt-client-name').value = ''; $('appt-phone').value = ''; $('appt-staff').value = '';
    render(); toast('تم حفظ الموعد ✓');
  });
  $('btn-appt-today').addEventListener('click', function () { apptFilter = todayStr(); $('appt-filter-date').value = apptFilter; renderAppointments(); });
  $('btn-appt-all').addEventListener('click', function () { apptFilter = null; $('appt-filter-date').value = ''; renderAppointments(); });
  $('appt-filter-date').addEventListener('change', function () { apptFilter = this.value || null; renderAppointments(); });

  $('btn-add-client').addEventListener('click', function () {
    var r = addClient(state, { name: $('client-name').value, phone: $('client-phone').value, notes: $('client-notes').value });
    if (r.error) { toast(r.error); return; }
    save(state);
    $('client-name').value = ''; $('client-phone').value = ''; $('client-notes').value = '';
    render(); toast('تمت إضافة الزبونة ✓');
  });
  $('client-search').addEventListener('input', renderClients);

  $('btn-add-product').addEventListener('click', function () {
    var r = addProduct(state, $('prod-name').value, $('prod-qty').value, $('prod-threshold').value);
    if (r.error) { toast(r.error); return; }
    save(state);
    $('prod-name').value = ''; $('prod-qty').value = ''; $('prod-threshold').value = '';
    render(); toast('تمت إضافة المنتج ✓');
  });

  $('sale-type').addEventListener('change', function () {
    $('sale-product-row').style.display = this.value === 'product' ? 'flex' : 'none';
    if (this.value === 'product') { $('sale-label').value = 'بيع منتج'; }
  });
  $('btn-add-sale').addEventListener('click', function () {
    if ($('sale-type').value === 'product') {
      var pid = $('sale-product').value;
      var qty = Number($('sale-qty').value) || 1;
      var unit = Number($('sale-amount').value) || 0;
      if (unit <= 0) { toast('أدخلي سعر الوحدة (دج)'); return; }
      var r = sellProduct(state, pid, qty, unit);
      if (r.error) { toast(r.error); return; }
      save(state); render(); toast('تم تسجيل البيع ✓ — ' + fmt(r.sale.amount)); return;
    }
    var rs = addSale(state, { label: $('sale-label').value, amount: $('sale-amount').value, type: 'service' });
    if (rs.error) { toast(rs.error); return; }
    save(state); $('sale-label').value = ''; $('sale-amount').value = ''; render(); toast('تم تسجيل المدخول ✓');
  });
  $('btn-add-expense').addEventListener('click', function () {
    var r = addExpense(state, $('exp-label').value, $('exp-amount').value);
    if (r.error) { toast(r.error); return; }
    save(state); $('exp-label').value = ''; $('exp-amount').value = ''; render(); toast('تم تسجيل المصروف ✓');
  });
  $('btn-add-pex').addEventListener('click', function () {
    var r = addPersonalExpense(state, $('pex-label').value, $('pex-amount').value);
    if (r.error) { toast(r.error); return; }
    save(state); $('pex-label').value = ''; $('pex-amount').value = ''; render(); toast('تم تسجيل المصروف الشخصي ✓');
  });
  $('btn-promo-prepare').addEventListener('click', function () {
    var r = promoLinks(state, $('promo-text').value);
    if (r.error) { toast(r.error); return; }
    promoPrepared = r.links; promoSent = {}; renderPromo();
    toast('تم تحضير ' + r.links.length + ' رسالة ✓');
  });

  $('btn-add-service').addEventListener('click', function () {
    var r = addService(state, $('svc-name').value, $('svc-price').value);
    if (r.error) { toast(r.error); return; }
    save(state); $('svc-name').value = ''; $('svc-price').value = ''; render(); toast('تمت إضافة الخدمة ✓');
  });
  $('btn-save-loyalty').addEventListener('click', function () {
    var v = Math.max(2, Number($('setting-loyalty').value) || 10);
    state.settings.loyaltyTarget = v; save(state); render(); toast('تم الحفظ ✓');
  });
  $('btn-add-fixed').addEventListener('click', function () {
    var r = addFixedExpense(state, $('fixed-label').value, $('fixed-amount').value);
    if (r.error) { toast(r.error); return; }
    save(state); $('fixed-label').value = ''; $('fixed-amount').value = ''; render(); toast('تمت إضافة المصروف الثابت ✓');
  });
  $('btn-export').addEventListener('click', function () {
    var blob = new Blob([exportJSON(state)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'milouka-backup-' + todayStr() + '.json'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  $('import-file').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var r = importJSON(reader.result);
      if (r.error) { toast(r.error); return; }
      state = r.state; save(state); render(); toast('تم الاستيراد ✓');
    };
    reader.readAsText(f);
  });
  $('btn-wipe').addEventListener('click', function () {
    if (confirm('مسح كل البيانات؟ لا يمكن التراجع!')) { state = defaultState(); save(state); render(); toast('تم المسح'); }
  });
  $('btn-change-pass').addEventListener('click', function () {
    var pw = $('change-pass').value;
    if (!pw || pw.length < 4) { toast('كلمة السر قصيرة (4 أحرف على الأقل)'); return; }
    setPassword(pw); $('change-pass').value = ''; toast('تم تغيير كلمة السر ✓');
  });
  $('btn-save-sync').addEventListener('click', function () {
    if (typeof window === 'undefined' || !window.MiloukaSync) { toast('ملف المزامنة غير محمّل'); return; }
    var r = window.MiloukaSync.setConfig($('sync-url').value, $('sync-key').value);
    if (r.error) { window.MiloukaSync.setStatus('⚠️ ' + r.error); toast(r.error); return; }
    window.MiloukaSync.refreshConfig();
    toast('تم حفظ إعدادات المزامنة ✓');
    window.MiloukaSync.syncNow();
  });
  $('btn-sync-now').addEventListener('click', function () {
    if (typeof window === 'undefined' || !window.MiloukaSync) { toast('ملف المزامنة غير محمّل'); return; }
    window.MiloukaSync.syncNow();
  });

  // ---------- auth flow ----------
  function showLogin() {
    $('login-screen').classList.remove('hidden');
    $('main-app').classList.add('hidden');
    if (isSetup()) { $('setup-box').classList.add('hidden'); $('login-box').classList.remove('hidden'); }
    else { $('setup-box').classList.remove('hidden'); $('login-box').classList.add('hidden'); }
  }
  function enterApp() {
    $('login-screen').classList.add('hidden');
    $('main-app').classList.remove('hidden');
    render();
    try { if (typeof window !== 'undefined' && window.MiloukaSync && window.MiloukaSync.isConfigured()) window.MiloukaSync.syncNow(true); } catch (e) {}
  }
  $('btn-setup').addEventListener('click', function () {
    var p1 = $('setup-pass').value, p2 = $('setup-pass2').value;
    if (!p1 || p1.length < 4) { toast('كلمة السر قصيرة (4 أحرف على الأقل)'); return; }
    if (p1 !== p2) { toast('كلمتا السر غير متطابقتين'); return; }
    setPassword(p1); enterApp(); toast('مرحباً بك في Milouka 🌸');
  });
  $('btn-login').addEventListener('click', function () {
    if (checkPassword($('login-pass').value)) { $('login-pass').value = ''; $('login-error').classList.add('hidden'); enterApp(); }
    else $('login-error').classList.remove('hidden');
  });
  $('login-pass').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btn-login').click(); });
  $('btn-lock').addEventListener('click', function () { showLogin(); });

  showLogin();
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})(typeof window !== 'undefined' ? window : globalThis);
