// Çalıştırmak için: node tests/core.test.js
// (Saat dilimi testleri için: TZ=America/New_York node tests/core.test.js)
'use strict';
const assert = require('assert');
const path = require('path');
const C = require(path.join(__dirname, '..', 'js', 'core.js'));

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { console.error('BAŞARISIZ:', name); console.error(e); process.exitCode = 1; }
}

test('localISO yerel tarihi verir (UTC değil)', () => {
  const d = new Date(2026, 11, 30, 1, 30); // yerel 30 Aralık 01:30
  assert.strictEqual(C.localISO(d), '2026-12-30');
});

test('ayın 1i her saat diliminde aynı ayda kalır', () => {
  assert.strictEqual(C.ymOf('2026-12-01'), '2026-12');
  assert.strictEqual(C.parseISO('2026-12-01').getMonth(), 11);
  assert.strictEqual(C.parseISO('2026-12-01').getDate(), 1);
});

test('tarih doğrulama', () => {
  assert.ok(C.isValidISODate('2024-02-29'));
  assert.ok(!C.isValidISODate('2025-02-29'));
  assert.ok(!C.isValidISODate('2025-13-01'));
  assert.ok(!C.isValidISODate('30.12.2026'));
});

test('ay aritmetiği', () => {
  assert.strictEqual(C.addMonthsYM('2026-12', 1), '2027-01');
  assert.strictEqual(C.addMonthsYM('2026-01', -1), '2025-12');
  assert.strictEqual(C.monthDiffYM('2025-11', '2026-02'), 3);
  assert.strictEqual(C.daysBetween('2026-03-28', '2026-04-02'), 5);
});

test('kalan ay takvim ayıyla hesaplanır', () => {
  assert.strictEqual(C.monthsUntil('2026-01-15', '2026-04-15'), 3);
  const m = C.monthsUntil('2026-12-29', '2027-03-15');
  assert.ok(m > 2.5 && m < 2.6, m);
  assert.strictEqual(C.monthsUntil('2026-12-29', '2026-12-01'), 0);
});

test('para toplamı ondalık hatası yapmaz', () => {
  assert.strictEqual(0.1 + 0.2 === 0.3, false);
  assert.strictEqual(C.sumMoney([0.1, 0.2]), 0.3);
  assert.strictEqual(C.sumMoney([{ a: 1000.10 }, { a: 999.90 }], x => x.a), 2000);
});

test('sayı okuma', () => {
  assert.strictEqual(C.parseNumber('100'), 100);
  assert.strictEqual(C.parseNumber('100,5'), 100.5);
  assert.strictEqual(C.parseNumber('1.234,56'), 1234.56);
  assert.strictEqual(C.parseNumber('1,234.56'), 1234.56);
  assert.strictEqual(C.parseNumber('1.234'), 1234);
  assert.strictEqual(C.parseNumber('12.500.000'), 12500000);
  assert.strictEqual(C.parseNumber('12.50'), 12.5);
  assert.strictEqual(C.parseNumber('0.250'), 0.25);
  assert.strictEqual(C.parseNumber('41.2345'), 41.2345);
  assert.ok(isNaN(C.parseNumber('abc')));
  assert.ok(isNaN(C.parseNumber(null)));
});

test('taksit bölme kuruş kaybetmez', () => {
  const p = C.splitInstallments(100, 3);
  assert.deepStrictEqual(p, [33.34, 33.33, 33.33]);
  assert.strictEqual(C.sumMoney(p), 100);
});

test('kaçış: tırnak ve kesme işareti', () => {
  assert.strictEqual(C.escapeHtml(`<b onclick='x'>Ayşe'nin "</b>`), '&lt;b onclick=&#39;x&#39;&gt;Ayşe&#39;nin &quot;&lt;/b&gt;');
});

test('yedek doğrulama: metin tutarlar sayıya çevrilir, bozuklar atlanır', () => {
  const r = C.validateBackup({
    version: 5,
    entries: [
      { id: 'a', date: '2026-12-01', type: 'Gider', amount: '100', category: 'Market/Gıda', desc: 'x' },
      { id: 'b', date: '2026-12-02', type: 'Gider', amount: 50 },
      { id: 'c', date: '01.12.2026', type: 'Gider', amount: 50 },
      { id: 'd', date: '2026-12-02', type: 'Transfer', amount: 50 },
      { id: 'e', date: '2026-12-02', type: 'Gelir', amount: -5 },
      { id: 'f', date: '2026-12-02', type: 'Gelir', amount: 10, currency: 'GBP' },
    ],
    settings: { eurRate: 40 },
  }, { currentYM: '2026-12' });
  assert.ok(r.ok);
  assert.strictEqual(r.data.entries.length, 2);
  assert.strictEqual(r.data.entries[0].amount, 100);
  assert.strictEqual(typeof r.data.entries[0].amount, 'number');
  assert.strictEqual(C.sumMoney(r.data.entries, e => e.amount), 150);
  assert.strictEqual(r.skipped, 4);
  assert.strictEqual(r.data.settings.fallbackRates.eur, 40);
});

test('yedek doğrulama: tanınmayan ya da yeni sürüm dosya reddedilir', () => {
  assert.strictEqual(C.validateBackup({ foo: 1 }).ok, false);
  assert.strictEqual(C.validateBackup([1, 2]).ok, false);
  assert.strictEqual(C.validateBackup({ entries: [], version: 99 }).ok, false);
});

test('tekrarlayan: açılmayan aylar da eklenir', () => {
  const rec = [{ id: 'r1', desc: 'Kira', category: 'Kira/Aidat', type: 'Gider', currency: 'TRY', method: 'Kart', amount: 15000, day: 5, lastGenMonth: '2026-09', startMonth: '2026-01' }];
  const { newEntries } = C.generateRecurring(rec, '2026-12-03');
  assert.deepStrictEqual(newEntries.map(e => e.date), ['2026-10-05', '2026-11-05']);
  assert.strictEqual(rec[0].lastGenMonth, '2026-11');
  const again = C.generateRecurring(rec, '2026-12-05');
  assert.deepStrictEqual(again.newEntries.map(e => e.date), ['2026-12-05']);
  assert.strictEqual(C.generateRecurring(rec, '2026-12-20').newEntries.length, 0);
});

test('tekrarlayan: ayın son günü, bitiş ayı, gelir', () => {
  const rec = [
    { id: 'r', desc: 'Maaş', category: 'Maaş', type: 'Gelir', currency: 'EUR', method: 'Kart', amount: 3000, day: 0, lastGenMonth: null, startMonth: '2027-01', endMonth: '2027-02' },
  ];
  const { newEntries } = C.generateRecurring(rec, '2027-04-30');
  assert.deepStrictEqual(newEntries.map(e => e.date), ['2027-01-31', '2027-02-28']);
  assert.strictEqual(newEntries[0].type, 'Gelir');
  assert.strictEqual(newEntries[0].currency, 'EUR');
});

test('CSV formül enjeksiyonuna karşı korunur', () => {
  const csv = C.entriesToCSV([{ date: '2026-12-01', type: 'Gider', desc: '=HYPERLINK("x")', category: 'A;B', amount: 12.5, currency: 'TRY', method: 'Kart' }]);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes('"A;B"'));
  assert.ok(csv.includes('12,5'));
});

console.log(passed + ' test geçti' + (process.exitCode ? ' (bazıları başarısız)' : ''));
