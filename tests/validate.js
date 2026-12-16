// فحص آلي قبل النشر: يتأكد أن البرنامج سليم وأن محرك الحسابات والبيانات التوضيحية متوازنة.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let failures = 0;
const check = (ok, message) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + message);
  if (!ok) failures += 1;
};

for (const file of ['manifest.webmanifest', 'icon.svg', 'sw.js', '.nojekyll', 'vendor/supabase.js']) {
  check(fs.existsSync(path.join(root, file)), 'الملف موجود: ' + file);
}
JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
check(true, 'manifest.webmanifest صالح');

const seedMatch = html.match(/<script id="book-data" type="application\/json">([\s\S]*?)<\/script>/);
check(Boolean(seedMatch), 'بيانات البداية موجودة');
const seed = JSON.parse(seedMatch[1]);
check(seed.events.length === 0, 'النسخة المنشورة تبدأ فارغة (لا بيانات مالية حقيقية)');

const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
check(scripts.length === 1, 'يوجد سكربت البرنامج');
const context = vm.createContext({console, Intl, Date, Math, Number, String, BigInt, Map, Set, JSON, Object, Array, Error, globalThis: {}});
vm.runInContext(scripts[0] + '\n;globalThis.__t = {derive, statements, demoBook, monthlySeries, costBreakdown, niceTicks, routes, mergeBooks, idsOf, CLOUD};', context);
const t = context.globalThis.__t;
check(typeof t.derive === 'function', 'الكود يعمل بدون أخطاء');
check(Object.keys(t.routes).includes('charts'), 'صفحة الرسوم البيانية مسجّلة');

t.derive(seed);
check(true, 'بيانات البداية الفارغة صالحة');

for (const today of ['2026-01-05', '2026-03-31', '2026-12-16', '2027-07-01']) {
  const demo = t.demoBook(today);
  const state = t.derive(demo);
  const totals = t.statements(state);
  const debit = state.entries.reduce((s, e) => s + e.debit, 0);
  const credit = state.entries.reduce((s, e) => s + e.credit, 0);
  check(state.entries.length === demo.events.length && debit === credit, 'البيانات التوضيحية متوازنة (' + today + ')');
  check(totals.position.difference === 0, 'المركز المالي متطابق (' + today + ')');
  check(demo.events.every(e => e.date <= today), 'لا توجد تواريخ مستقبلية (' + today + ')');
  const monthly = t.monthlySeries(state);
  check(monthly.length >= 5 && monthly.length <= 7, 'الملخص الشهري يغطي ٦ أشهر (' + today + ')');
  const revenue = monthly.reduce((s, m) => s + m.revenue, 0);
  check(revenue === totals.income.revenue, 'إيرادات الرسوم = قائمة الدخل (' + today + ')');
  check(monthly.at(-1).balance === totals.cashFlow.closing, 'رصيد النقد في الرسم = التدفقات النقدية (' + today + ')');
  check(t.costBreakdown(state).length > 0, 'توزيع التكاليف به بيانات (' + today + ')');
}
// المزامنة: الدمج يضيف حركات الجهاز الجديدة فقط، ولا يعيد ما حذفه مستخدم آخر.
{
  const all = t.demoBook('2026-12-16');
  const baseBook = {...all, events: all.events.slice(0, 10)};
  const base = t.idsOf(baseBook);
  const remote = {...all, events: [...all.events.slice(0, 9), ...all.events.slice(10, 15)], nextNo: 16, audit: []};
  const local = {...all, events: [...all.events.slice(0, 10), ...all.events.slice(15)], audit: []};
  const {book: merged, added} = t.mergeBooks(remote, local, base);
  const ids = merged.events.map(e => e.id);
  check(added === all.events.length - 15, 'الدمج يضيف حركات الجهاز الجديدة');
  check(!ids.includes(all.events[9].id), 'الدمج لا يعيد حركة حذفها مستخدم آخر');
  check(new Set(merged.events.map(e => e.no)).size === merged.events.length, 'أرقام القيود بعد الدمج غير مكررة');
  check(new Set(ids).size === ids.length, 'لا توجد حركات مكررة بعد الدمج');
}
check(/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(t.CLOUD.url) && t.CLOUD.key.startsWith('sb_publishable_'), 'إعدادات العمل المشترك تستخدم المفتاح العام فقط');
check(!/sb_secret_|service_role/.test(html), 'لا يوجد أي مفتاح سري في الموقع');
const ticks = t.niceTicks(-1234, 98765);
check(ticks[0] <= -1234 && ticks.at(-1) >= 98765, 'محاور الرسم البياني تغطي القيم');

console.log(failures ? '\n' + failures + ' فحص فشل' : '\nكل الفحوص نجحت');
process.exit(failures ? 1 : 0);
