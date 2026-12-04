/* Milouka Coloration v1 — tests (jsdom). Run: node tests/test.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('/home/hatch/workspace/rocks-phone-shop-desktop/node_modules/jsdom');

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ FAIL: ' + name); }
}
function eq(a, b, name) { ok(a === b, name + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }

const dir = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(dir, 'app.js'), 'utf8');
const syncJs = fs.readFileSync(path.join(dir, 'sync.js'), 'utf8');
// Inline the real app.js + sync.js (jsdom cannot fetch relative files); CSS is not needed for logic tests
const htmlInlined = html
  .replace('<link rel="stylesheet" href="style.css">', '')
  .replace('<script src="sync.js"></script>', '<script>\n' + syncJs.replace(/<\/script>/gi, '<\\/script>') + '\n</script>')
  .replace('<script src="app.js"></script>', '<script>\n' + appJs.replace(/<\/script>/gi, '<\\/script>') + '\n</script>');
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => errors.push(e.message || String(e)));
vc.on('error', (e) => errors.push(String(e)));

const dom = new JSDOM(htmlInlined, {
  url: 'http://localhost/',
  runScripts: 'dangerously',
  resources: 'usable',
  virtualConsole: vc,
  pretendToBeVisual: true,
});

(async () => {
await new Promise((resolve) => {
  if (dom.window.document.readyState === 'complete') resolve();
  else dom.window.addEventListener('load', resolve);
  setTimeout(resolve, 3000); // safety net
});
const { window } = dom;
const { document } = window;
const M = window.Milouka;

console.log('— page load —');
ok(!!M, 'Milouka global exists');
// supabase-config.js is an optional config file: its absence is expected
// (sync.js ignores the failed load) and must not count as a JS error.
const realErrors = errors.filter(e => !String(e).includes('supabase-config.js'));
ok(realErrors.length === 0, 'no JS errors on load' + (realErrors.length ? ': ' + realErrors.join(' | ') : ''));
ok(!document.getElementById('login-screen').classList.contains('hidden'), 'login screen shown on first use');
ok(document.getElementById('main-app').classList.contains('hidden'), 'main app hidden until login');

console.log('— auth —');
ok(!M.isSetup(), 'no password set initially');
M.setPassword('1234');
ok(M.isSetup(), 'password set');
ok(M.checkPassword('1234'), 'correct password accepted');
ok(!M.checkPassword('wrong'), 'wrong password rejected');

// UI login flow
document.getElementById('login-pass').value = '1234';
document.getElementById('btn-login').click();
ok(document.getElementById('main-app').classList.contains('hidden') === false, 'login via UI unlocks app');
ok(!document.getElementById('login-screen').classList.contains('hidden') === false, 'login screen hidden after login');

console.log('— clients —');
let st = M.defaultState();
let r = M.addClient(st, { name: 'أمينة بن علي', phone: '0550123456', notes: 'صبغة 6.0، حساسية من الأمونيا' });
ok(!r.error && r.client.name === 'أمينة بن علي', 'add client');
eq(M.addClient(st, { name: '   ' }).error, 'الاسم مطلوب', 'client without name rejected');
eq(M.searchClients(st, 'أمينة').length, 1, 'search by name');
eq(M.searchClients(st, '0550').length, 1, 'search by phone');
eq(M.searchClients(st, 'xxxx').length, 0, 'search no match');
eq(M.findClientByPhone(st, '0550123456').name, 'أمينة بن علي', 'find client by phone');

console.log('— services —');
const svcId = st.services[0].id;
const oldPrice = st.services[0].price;
M.updateService(st, svcId, { price: oldPrice + 500 });
eq(st.services[0].price, oldPrice + 500, 'service price edit');
const addSvc = M.addService(st, 'خدمة تجريبية', 999);
ok(!addSvc.error && st.services.some(s => s.name === 'خدمة تجريبية'), 'add service');
M.deleteService(st, addSvc.service.id);
ok(!st.services.some(s => s.name === 'خدمة تجريبية'), 'delete service');

console.log('— appointments —');
const appt = M.addAppointment(st, {
  clientName: 'أمينة بن علي', phone: '0550123456',
  serviceId: st.services[1].id, date: '2026-12-05', time: '10:00', staff: 'سارة'
});
ok(!appt.error, 'create appointment');
eq(appt.appointment.status, 'confirmed', 'appointment starts confirmed');
eq(appt.appointment.clientId, st.clients[0].id, 'appointment reuses existing client (no duplicate)');
eq(st.clients.length, 1, 'no duplicate client created');
eq(M.appointmentsOn(st, '2026-12-05').length, 1, 'appointmentsOn returns the booking');
const done = M.setApptStatus(st, appt.appointment.id, 'done');
eq(done.appointment.status, 'done', 'status change to done');
eq(st.sales.length, 1, 'done appointment creates a sale');
eq(st.sales[0].amount, appt.appointment.price, 'sale amount = service price');
eq(st.clients[0].visits, 1, 'client visits incremented');
eq(M.setApptStatus(st, 'nope', 'done').error, 'الموعد غير موجود', 'unknown appointment rejected');

console.log('— loyalty —');
st.settings.loyaltyTarget = 2;
const appt2 = M.addAppointment(st, {
  clientName: 'أمينة بن علي', phone: '0550123456',
  serviceId: st.services[0].id, date: '2026-12-06', time: '11:00'
});
const done2 = M.setApptStatus(st, appt2.appointment.id, 'done');
eq(st.clients[0].visits, 2, 'second visit counted');
ok(done2.loyalty === true, 'loyalty offer triggers on 2nd visit (target=2)');
ok(M.loyaltyDue(st.clients[0], 2), 'loyaltyDue helper');

console.log('— stock & product sales —');
const prod = st.products[0];
const startQty = prod.qty;
const sale = M.sellProduct(st, prod.id, 2, 1500);
ok(!sale.error, 'sell product');
eq(prod.qty, startQty - 2, 'stock decremented on sale');
eq(sale.sale.amount, 3000, 'product sale amount = unit price x qty');
const tooMuch = M.sellProduct(st, prod.id, 9999, 1500);
eq(tooMuch.error, 'الكمية غير كافية في المخزون', 'oversell rejected');
eq(prod.qty, startQty - 2, 'stock unchanged after rejected sale');
const adj = M.adjustStock(st, prod.id, 5);
eq(adj.product.qty, startQty + 3, 'manual stock +5');
eq(M.adjustStock(st, prod.id, -9999).error, 'الكمية غير كافية في المخزون', 'negative stock blocked');
ok(M.lowStock(M.defaultState()).length >= 0, 'lowStock runs');
const lowState = M.defaultState();
lowState.products[0].qty = 1;
eq(M.lowStock(lowState).length, 1, 'low stock detected at threshold');

console.log('— sales / expenses / profit —');
const st2 = M.defaultState();
M.addSale(st2, { label: 'صبغة', amount: 3500, type: 'service' });
M.addSale(st2, { label: 'قص', amount: 800, type: 'service' });
M.addExpense(st2, 'شراء صبغات', 1200);
const p = M.profit(st2, null, null);
eq(p.revenue, 4300, 'revenue sums sales');
eq(p.expenses, 1200 + 30000, 'expenses include rent 30000');
eq(p.profit, 4300 - 31200, 'profit = revenue - expenses incl. rent');
eq(M.addSale(st2, { label: 'x', amount: 0 }).error, 'المبلغ غير صحيح', 'zero sale rejected');
eq(M.addExpense(st2, 'x', -5).error, 'المبلغ غير صحيح', 'negative expense rejected');

console.log('— fixed monthly expenses (rent) —');
const st3 = M.defaultState();
eq(st3.settings.fixedExpenses.length, 1, 'rent seeded by default');
eq(st3.settings.fixedExpenses[0].label, 'كراء المحل', 'default fixed expense is rent');
eq(st3.settings.fixedExpenses[0].amount, 30000, 'rent is 30000 DZD');
eq(M.fixedMonthlyTotal(st3), 30000, 'fixed monthly total');
eq(M.profit(st3, '2026-12-01', '2026-12-31').expenses, 30000, 'rent counted once in a month range');
eq(M.profit(st3, '2026-12-01', '2027-01-31').expenses, 60000, 'rent counted per month over two months');
const af = M.addFixedExpense(st3, 'كهرباء', 2000);
ok(!af.error && M.fixedMonthlyTotal(st3) === 32000, 'add fixed expense');
eq(M.addFixedExpense(st3, '', 1000).error, 'البيان مطلوب', 'fixed expense without label rejected');
eq(M.addFixedExpense(st3, 'x', 0).error, 'المبلغ غير صحيح', 'fixed expense with zero amount rejected');
M.deleteFixedExpense(st3, af.fixed.id);
eq(M.fixedMonthlyTotal(st3), 30000, 'delete fixed expense');
ok(document.getElementById('fixed-list').textContent.includes('كراء المحل'), 'rent shown in settings list');

console.log('— personal expenses —');
const st4 = M.defaultState();
ok(Array.isArray(st4.personalExpenses) && st4.personalExpenses.length === 0, 'personal expenses start empty');
const px = M.addPersonalExpense(st4, 'مشتريات شخصية', 5000);
ok(!px.error && st4.personalExpenses.length === 1, 'add personal expense');
M.addSale(st4, { label: 'صبغة', amount: 3500, type: 'service' });
const pp = M.profit(st4, null, null);
eq(pp.revenue, 3500, 'revenue unaffected by personal expense');
eq(pp.expenses, 30000, 'business expenses exclude personal (rent only)');
eq(pp.profit, 3500 - 30000, 'profit excludes personal expenses');
eq(M.personalTotal(st4, null, null), 5000, 'personal total sums');
eq(M.addPersonalExpense(st4, '', 1000).error, 'البيان مطلوب', 'personal expense without label rejected');
eq(M.addPersonalExpense(st4, 'x', 0).error, 'المبلغ غير صحيح', 'personal expense zero rejected');
M.deletePersonalExpense(st4, px.expense.id);
eq(st4.personalExpenses.length, 0, 'delete personal expense');

console.log('— promos —');
const st5 = M.defaultState();
M.addClient(st5, { name: 'أمينة', phone: '0550123456', notes: '' });
M.addClient(st5, { name: 'سارة', phone: '', notes: '' });
M.addClient(st5, { name: 'خديجة', phone: '0661234567', notes: '' });
const pr = M.promoLinks(st5, 'مرحباً {name} 🌸 عرض خاص!');
ok(!pr.error && pr.links.length === 2, 'promo links only for clients with phone');
ok(pr.links[0].link.startsWith('https://wa.me/213550123456?text='), 'promo wa link for first client');
ok(decodeURIComponent(pr.links[0].link.split('text=')[1]).includes('أمينة'), 'promo message personalized with name');
eq(M.promoLinks(st5, '   ').error, 'اكتبي رسالة العرض أولاً', 'empty promo message rejected');

console.log('— sync —');
ok(!!window.MiloukaSync, 'MiloukaSync global exists');
ok(!window.MiloukaSync.isConfigured(), 'sync not configured initially');
let sc = window.MiloukaSync.setConfig('https://test.supabase.co/rest/v1/', 'sb_publishable_test');
ok(!sc.error, 'setConfig accepts url');
eq(window.MiloukaSync.getConfig().url, 'https://test.supabase.co', 'url normalized (rest/v1 stripped)');
eq(window.MiloukaSync.setConfig('https://example.com', 'k').error, 'الرابط غير صحيح — يجب أن يكون رابط مشروع Supabase', 'non-supabase url rejected');
eq(window.MiloukaSync.setConfig('', '').error, 'أدخل رابط المشروع والمفتاح', 'empty config rejected');
eq(window.MiloukaSync.setConfig('https://test.supabase.co', 'sb_secret_fake123').error, 'هذا مفتاح سري (Secret) — لا تضعه في التطبيق! استعمل Publishable key (يبدأ بـ sb_publishable_)', 'secret key rejected');
ok(!window.MiloukaSync.setConfig('https://test.supabase.co', 'sb_publishable_fake123').error, 'publishable key accepted');
ok(!window.MiloukaSync.setConfig("'umiqmtlboacwzcqjtewu.supabase.co", 'sb_publishable_fake123').error, 'url pasted with leading quote and no scheme is auto-fixed');
ok(window.MiloukaSync.getConfig().url === 'https://umiqmtlboacwzcqjtewu.supabase.co', 'auto-fixed url saved correctly');
ok(!window.MiloukaSync.setConfig('https://test.supabase.co', '"sb_publishable_fake123"').error, 'quoted key is auto-fixed');
window.MiloukaSync.setConfig('https://test.supabase.co', 'Utt-fakekey1234567890');
ok(window.MiloukaSync.getConfig().anonKey === 'sb_publishable_Utt-fakekey1234567890', 'key pasted without prefix gets sb_publishable_ prefix');
ok(window.MiloukaSync.isConfigured(), 'sync configured after setConfig');

// Mock fetch: GET returns fetchGetResponse, POST records the body
let fetchCalls = [];
let fetchGetResponse = [];
window.fetch = async (url, opts) => {
  fetchCalls.push({ url, opts: opts || {} });
  if ((opts && opts.method) === 'GET') return { ok: true, status: 200, json: async () => fetchGetResponse };
  return { ok: true, status: 201, json: async () => ({}) };
};
// No remote row -> push local state
fetchGetResponse = [];
fetchCalls = [];
let syncOk = await window.MiloukaSync.syncNow(true);
ok(syncOk === true, 'syncNow pushes when no remote');
ok(fetchCalls.some(c => c.url.includes('/rest/v1/milouka_state') && c.opts.method === 'POST'), 'push POSTs to milouka_state');
let postCall = fetchCalls.find(c => c.opts.method === 'POST');
let postBody = JSON.parse(postCall.opts.body);
eq(postBody[0].id, 1, 'pushed row id is 1');
ok(postBody[0].data && Array.isArray(postBody[0].data.services), 'pushed body contains full state');
// Newer remote -> adopt it
let remoteState = M.defaultState();
remoteState.clients = [{ id: 'idX', name: 'زبونة من السحابة', phone: '0550000000', notes: '', visits: 0, createdAt: '2026-12-04' }];
fetchGetResponse = [{ id: 1, data: remoteState, updated_at: '2999-01-01T00:00:00.000Z' }];
window.localStorage.setItem('milouka_sync_updated', '2026-01-01T00:00:00.000Z');
await window.MiloukaSync.syncNow(true);
let afterPull = JSON.parse(window.localStorage.getItem('milouka_v1'));
ok(afterPull.clients.some(c => c.name === 'زبونة من السحابة'), 'newer remote state adopted');
// Local newer -> push, no adopt
fetchGetResponse = [{ id: 1, data: remoteState, updated_at: '2020-01-01T00:00:00.000Z' }];
window.localStorage.setItem('milouka_sync_updated', '2999-01-01T00:00:00.000Z');
fetchCalls = [];
await window.MiloukaSync.syncNow(true);
ok(fetchCalls.some(c => c.opts.method === 'POST'), 'local newer pushes instead of adopting');
// Offline failure keeps local data
window.fetch = async () => { throw new Error('network down'); };
let beforeSync = window.localStorage.getItem('milouka_v1');
let syncFailed = await window.MiloukaSync.syncNow(true);
ok(syncFailed === false, 'syncNow returns false offline');
eq(window.localStorage.getItem('milouka_v1'), beforeSync, 'local data intact after failed sync');

console.log('— whatsapp —');
eq(M.normPhone('0550123456'), '213550123456', 'Algerian phone normalized to 213');
eq(M.normPhone('+213 550 12 34 56'), '213550123456', 'phone with + and spaces normalized');
const link = M.waLink('0550123456', 'مرحباً');
ok(link && link.startsWith('https://wa.me/213550123456?text='), 'wa.me link built');
ok(M.waLink('', 'hi') === null, 'empty phone gives no link');

console.log('— backup —');
const json = M.exportJSON(st2);
const imp = M.importJSON(json);
ok(!imp.error && imp.state.sales.length === 2, 'export/import round trip');
eq(M.importJSON('not json').error, 'ملف غير صالح', 'bad JSON rejected');
eq(M.importJSON('{"a":1}').error, 'ملف غير صالح: بيانات ناقصة', 'incomplete backup rejected');

console.log('— UI: add client via form —');
document.getElementById('client-name').value = 'خديجة مرابط';
document.getElementById('client-phone').value = '0661234567';
document.getElementById('client-notes').value = 'بالياج';
document.getElementById('btn-add-client').click();
const clientItems = document.getElementById('client-list').textContent;
ok(clientItems.includes('خديجة مرابط'), 'client added through UI appears in list');

console.log('— UI: personal expense via form —');
document.getElementById('pex-label').value = 'هدية';
document.getElementById('pex-amount').value = '2000';
document.getElementById('btn-add-pex').click();
ok(document.getElementById('pex-list').textContent.includes('هدية'), 'personal expense added through UI appears in list');

console.log('— UI: booking requires name + phone —');
document.getElementById('appt-client-name').value = 'زبونة بلا هاتف';
document.getElementById('appt-phone').value = '';
document.getElementById('appt-date').value = '2026-12-05';
document.getElementById('appt-time').value = '10:00';
document.getElementById('btn-add-appt').click();
ok(document.getElementById('toast').textContent.includes('رقم الهاتف'), 'booking without phone shows error');

console.log('— UI: promo prepare —');
document.getElementById('promo-text').value = 'عرض خاص {name}';
document.getElementById('btn-promo-prepare').click();
ok(document.getElementById('promo-list').textContent.includes('خديجة مرابط'), 'promo list prepared through UI');

console.log('— UI: dashboard renders —');
ok(document.getElementById('stat-clients').textContent.trim() !== '', 'dashboard client stat renders');
ok(!document.getElementById('view-dashboard').classList.contains('hidden'), 'dashboard visible by default');

console.log('— service worker: cache version matches app version (no stuck old code) —');
const fs = require('fs');
const swSrc = fs.readFileSync(__dirname + '/../sw.js', 'utf8');
const htmlSrc = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const verMatch = htmlSrc.match(/الإصدار (\d+\.\d+\.\d+)/);
ok(verMatch, 'footer has a version');
ok(swSrc.includes("CACHE = 'milouka-v" + verMatch[1] + "'"), 'sw cache name matches app version ' + verMatch[1]);
ok(swSrc.includes('sync.js'), 'sw caches sync.js too');
ok(swSrc.includes('skipWaiting'), 'sw skips waiting so updates activate');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
})();
