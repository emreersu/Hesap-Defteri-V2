/*
 * Hesap Defteri v2 — saf (DOM'suz) yardımcılar.
 * Tarih, para, doğrulama ve tekrarlayan kayıt hesapları burada; böylece
 * tarayıcı olmadan Node ile test edilebilirler (tests/core.test.js).
 */
(function (root) {
  'use strict';

  const BACKUP_VERSION = 6;
  const CURRENCIES = ['TRY', 'EUR', 'USD'];
  const TYPES = ['Gelir', 'Gider'];
  const METHODS = ['Kart', 'Nakit'];
  const NEED_WANT = ['İhtiyaç', 'İstek', 'Tasarruf'];
  const MAX_TEXT = 120;
  const MAX_CATCHUP_MONTHS = 36;

  // ---------- tarih ----------
  // Tüm tarihler yerel saatle "YYYY-AA-GG" metni olarak tutulur. toISOString()
  // UTC verdiği için kullanılmaz; Date nesnesine çevirmek gerektiğinde yerel
  // gece yarısı kullanılır (new Date("YYYY-AA-GG") UTC sayılır, o da kullanılmaz).
  function pad2(n) { return String(n).padStart(2, '0'); }

  function localISO(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function localYM(d) { return localISO(d).slice(0, 7); }

  function isValidISODate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return false;
    return d <= daysInMonth(y, m - 1);
  }

  function isValidYM(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}$/.test(s)) return false;
    const m = Number(s.slice(5, 7));
    return m >= 1 && m <= 12;
  }

  // "YYYY-AA-GG" -> yerel gece yarısı Date. Geçersizse null.
  function parseISO(s) {
    if (!isValidISODate(s)) return null;
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function daysInMonth(y, mIndex) { return new Date(y, mIndex + 1, 0).getDate(); }

  function ymOf(iso) { return String(iso).slice(0, 7); }
  function yearOf(iso) { return Number(String(iso).slice(0, 4)); }

  function addMonthsYM(ym, n) {
    let y = Number(ym.slice(0, 4));
    let m = Number(ym.slice(5, 7)) - 1 + n;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return y + '-' + pad2(m + 1);
  }

  function prevYM(ym) { return addMonthsYM(ym, -1); }

  function monthDiffYM(fromYM, toYM) {
    return (Number(toYM.slice(0, 4)) - Number(fromYM.slice(0, 4))) * 12 +
      (Number(toYM.slice(5, 7)) - Number(fromYM.slice(5, 7)));
  }

  // Takvim günü farkı (yaz saati geçişlerinden etkilenmez).
  function daysBetween(fromISO, toISO) {
    const a = fromISO.split('-').map(Number);
    const b = toISO.split('-').map(Number);
    return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
  }

  // Bugünden hedef tarihe kalan ay sayısı, takvim ayına göre ve kesirli
  // (ör. 29 Ara -> 15 Mar ≈ 2,55 ay). 30 gün varsayımı kullanılmaz.
  function monthsUntil(todayISO, targetISO) {
    if (!isValidISODate(todayISO) || !isValidISODate(targetISO)) return 0;
    if (targetISO <= todayISO) return 0;
    const [ty, tm, td] = todayISO.split('-').map(Number);
    let whole = monthDiffYM(todayISO.slice(0, 7), targetISO.slice(0, 7));
    let anchorY = ty, anchorM = tm - 1 + whole;
    anchorY += Math.floor(anchorM / 12); anchorM = ((anchorM % 12) + 12) % 12;
    const anchorDay = Math.min(td, daysInMonth(anchorY, anchorM));
    let anchorISO = anchorY + '-' + pad2(anchorM + 1) + '-' + pad2(anchorDay);
    if (anchorISO > targetISO) {
      whole -= 1;
      anchorY = ty; anchorM = tm - 1 + whole;
      anchorY += Math.floor(anchorM / 12); anchorM = ((anchorM % 12) + 12) % 12;
      anchorISO = anchorY + '-' + pad2(anchorM + 1) + '-' + pad2(Math.min(td, daysInMonth(anchorY, anchorM)));
    }
    const rest = daysBetween(anchorISO, targetISO);
    const dimAnchor = daysInMonth(anchorY, anchorM);
    return whole + rest / dimAnchor;
  }

  // ---------- para ----------
  // Tutarlar kuruş cinsinden tam sayıya çevrilerek toplanır, böylece
  // 0,1 + 0,2 gibi ondalık hataları birikmez.
  function toCents(x) {
    const n = Number(x);
    if (!isFinite(n)) return 0;
    return Math.round(n * 100);
  }
  function fromCents(c) { return c / 100; }
  function round2(x) { return fromCents(toCents(x)); }

  function sumMoney(list, getter) {
    let c = 0;
    for (const item of list) c += toCents(getter ? getter(item) : item);
    return fromCents(c);
  }

  // Kullanıcıdan/dosyadan gelen sayıyı güvenle sayıya çevirir.
  // "100", "100.5", "100,5", "1.234,56", "1,234.56" hepsi kabul edilir.
  function parseNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    if (typeof v !== 'string') return NaN;
    let s = v.trim().replace(/\s/g, '').replace(/[₺€$]/g, '');
    if (!s) return NaN;
    const hasComma = s.includes(','), hasDot = s.includes('.');
    if (hasComma && hasDot) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (hasComma) {
      if (/^-?\d{1,3}(,\d{3}){2,}$/.test(s)) s = s.replace(/,/g, ''); // 1,234,567
      else s = s.replace(',', '.');
    } else if (hasDot && /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) {
      // Türkçe binlik ayırıcı: "1.234" ya da "12.500.000" -> binlik
      s = s.replace(/\./g, '');
    }
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  // Taksitli tutarı kuruşu kaybetmeden N parçaya böler (fark ilk taksitte).
  function splitInstallments(amount, n) {
    n = Math.max(1, Math.floor(n));
    const total = toCents(amount);
    const base = Math.floor(total / n);
    const parts = new Array(n).fill(base);
    parts[0] += total - base * n;
    return parts.map(fromCents);
  }

  // ---------- metin ----------
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"'`]/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;'
    }[c]));
  }

  function cleanText(v, max) {
    if (v == null) return '';
    return String(v).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max || MAX_TEXT);
  }

  // ---------- doğrulama ----------
  function uidFallback() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 9); }

  function cleanId(v, uid) {
    if (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v)) return v;
    if (typeof v === 'number' && isFinite(v)) return String(v);
    return (uid || uidFallback)();
  }

  function normalizeEntry(raw, uid) {
    if (!raw || typeof raw !== 'object') return { ok: false, reason: 'kayıt nesne değil' };
    const amount = parseNumber(raw.amount);
    if (!isFinite(amount) || amount <= 0) return { ok: false, reason: 'tutar geçersiz (' + cleanText(raw.amount, 20) + ')' };
    if (!isValidISODate(raw.date)) return { ok: false, reason: 'tarih geçersiz (' + cleanText(raw.date, 20) + ')' };
    if (!TYPES.includes(raw.type)) return { ok: false, reason: 'tür Gelir/Gider değil (' + cleanText(raw.type, 20) + ')' };
    const currency = raw.currency == null || raw.currency === '' ? 'TRY' : raw.currency;
    if (!CURRENCIES.includes(currency)) return { ok: false, reason: 'para birimi geçersiz (' + cleanText(raw.currency, 10) + ')' };
    const e = {
      id: cleanId(raw.id, uid),
      date: raw.date,
      desc: cleanText(raw.desc) || raw.type,
      category: cleanText(raw.category, 60) || (raw.type === 'Gelir' ? 'Diğer Gelir' : 'Diğer Gider'),
      type: raw.type,
      method: METHODS.includes(raw.method) ? raw.method : 'Kart',
      amount: round2(amount),
      currency,
    };
    if (raw.type === 'Gider' && NEED_WANT.includes(raw.needWant)) e.needWant = raw.needWant;
    if (raw.autoGenerated) e.autoGenerated = true;
    if (raw.autoInvestRef != null) e.autoInvestRef = cleanId(raw.autoInvestRef, uid);
    if (raw.recurringRef != null) e.recurringRef = cleanId(raw.recurringRef, uid);
    const fxRate = parseNumber(raw.fxRate);
    if (isFinite(fxRate) && fxRate > 0) e.fxRate = fxRate;
    // O günün kurları (1 birim = kaç ₺); gösterim para birimine çevirmek için.
    if (raw.r && typeof raw.r === 'object') {
      const r = {};
      ['EUR', 'USD'].forEach(k => { const v = parseNumber(raw.r[k]); if (isFinite(v) && v > 0) r[k] = v; });
      if (Object.keys(r).length) e.r = r;
    }
    if (raw.installment && typeof raw.installment === 'object') {
      const i = Number(raw.installment.index), n = Number(raw.installment.count);
      if (Number.isInteger(i) && Number.isInteger(n) && i >= 1 && n >= i) {
        e.installment = { index: i, count: n, group: cleanId(raw.installment.group, uid) };
      }
    }
    return { ok: true, value: e };
  }

  function normalizeRecurring(raw, uid, currentYM) {
    if (!raw || typeof raw !== 'object') return null;
    const amount = parseNumber(raw.amount);
    if (!isFinite(amount) || amount <= 0) return null;
    let day = parseInt(raw.day, 10);
    if (!Number.isInteger(day) || day < 0 || day > 31) day = 1; // 0 = ayın son günü
    const t = {
      id: cleanId(raw.id, uid),
      desc: cleanText(raw.desc) || 'Tekrarlayan',
      category: cleanText(raw.category, 60) || 'Diğer Gider',
      type: TYPES.includes(raw.type) ? raw.type : 'Gider',
      currency: CURRENCIES.includes(raw.currency) ? raw.currency : 'TRY',
      method: METHODS.includes(raw.method) ? raw.method : 'Kart',
      amount: round2(amount),
      day,
      lastGenMonth: isValidYM(raw.lastGenMonth) ? raw.lastGenMonth : null,
      startMonth: isValidYM(raw.startMonth) ? raw.startMonth : null,
      endMonth: isValidYM(raw.endMonth) ? raw.endMonth : null,
    };
    // v1'den gelen ve hiç çalışmamış kayıtlar bu aydan başlar.
    if (!t.startMonth) t.startMonth = t.lastGenMonth ? addMonthsYM(t.lastGenMonth, 1) : currentYM;
    return t;
  }

  function num(v, fallback) {
    const n = parseNumber(v);
    return isFinite(n) ? n : fallback;
  }

  function normalizeFx(raw, uid) {
    if (!raw || typeof raw !== 'object') return null;
    const qty = num(raw.qty, NaN);
    if (!(qty > 0)) return null;
    const kind = raw.kind === 'altin' ? 'altin' : 'doviz';
    const h = {
      id: cleanId(raw.id, uid), kind, qty,
      date: isValidISODate(raw.date) ? raw.date : localISO(),
      cost: num(raw.cost, 0) > 0 ? round2(num(raw.cost, 0)) : null,
      sales: Array.isArray(raw.sales) ? raw.sales.filter(s => s && num(s.qty, 0) > 0).map(s => ({
        id: cleanId(s.id, uid), date: isValidISODate(s.date) ? s.date : localISO(),
        qty: num(s.qty, 0), proceeds: round2(num(s.proceeds, 0)),
        realizedPL: s.realizedPL == null ? null : round2(num(s.realizedPL, 0)),
      })) : [],
    };
    if (kind === 'doviz') h.currency = raw.currency === 'EUR' ? 'EUR' : 'USD';
    else h.goldType = cleanText(raw.goldType, 20) || 'gram';
    return h;
  }

  function normalizePosition(raw, uid) {
    if (!raw || typeof raw !== 'object') return null;
    const assetClass = ['bist', 'yabanci', 'fon'].includes(raw.assetClass) ? raw.assetClass : 'fon';
    const lots = (Array.isArray(raw.lots) ? raw.lots : []).map(l => {
      if (!l) return null;
      const qty = num(l.qty, NaN), price = num(l.price, NaN);
      if (!(qty > 0) || !(price >= 0)) return null;
      let rem = num(l.remainingQty, qty);
      if (!(rem >= 0)) rem = qty;
      return { id: cleanId(l.id, uid), date: isValidISODate(l.date) ? l.date : localISO(), qty, price, remainingQty: Math.min(rem, qty) };
    }).filter(Boolean);
    if (lots.length === 0) return null;
    return {
      id: cleanId(raw.id, uid), assetClass,
      symbol: cleanText(raw.symbol, 20).toUpperCase() || 'KAYIT',
      currency: assetClass === 'yabanci' ? (raw.currency === 'EUR' ? 'EUR' : 'USD') : 'TRY',
      lots,
      sales: (Array.isArray(raw.sales) ? raw.sales : []).filter(s => s && num(s.qty, 0) > 0).map(s => ({
        id: cleanId(s.id, uid), date: isValidISODate(s.date) ? s.date : localISO(),
        qty: num(s.qty, 0), price: num(s.price, 0), realizedPL: num(s.realizedPL, 0),
      })),
      currentPrice: num(raw.currentPrice, 0) >= 0 ? num(raw.currentPrice, 0) : 0,
      lastPriceUpdate: typeof raw.lastPriceUpdate === 'string' && !isNaN(Date.parse(raw.lastPriceUpdate)) ? raw.lastPriceUpdate : null,
    };
  }

  // Yedek dosyasını (v1 veya v2) kontrol edip temiz bir kopyasını döndürür.
  // Geçersiz kayıtlar atlanır ve nedenleriyle listelenir; dosya hiç tanınmıyorsa ok:false.
  function validateBackup(data, opts) {
    opts = opts || {};
    const uid = opts.uid || uidFallback;
    const currentYM = opts.currentYM || localYM();
    const issues = [];
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'Dosya bir yedek nesnesi içermiyor.' };
    }
    const known = ['entries', 'recurring', 'budgets', 'settings', 'invFx', 'invPositions', 'invSave', 'invDividends', 'calendarEvents', 'customCategories'];
    if (!known.some(k => k in data)) {
      return { ok: false, error: 'Bu dosya Hesap Defteri yedeği gibi görünmüyor.' };
    }
    if (data.version != null) {
      const v = Number(data.version);
      if (!Number.isInteger(v) || v < 1) return { ok: false, error: 'Yedek sürümü okunamadı.' };
      if (v > BACKUP_VERSION) return { ok: false, error: 'Bu yedek uygulamanın daha yeni bir sürümüyle alınmış (sürüm ' + v + '). Önce uygulamayı güncelle.' };
    }
    if (data.entries != null && !Array.isArray(data.entries)) return { ok: false, error: '"entries" alanı liste değil.' };

    const out = {};
    const seen = new Set();
    out.entries = [];
    (data.entries || []).forEach((raw, i) => {
      const r = normalizeEntry(raw, uid);
      if (!r.ok) { issues.push('Kayıt ' + (i + 1) + ': ' + r.reason); return; }
      if (seen.has(r.value.id)) r.value.id = uid();
      seen.add(r.value.id);
      out.entries.push(r.value);
    });

    out.recurring = [];
    (Array.isArray(data.recurring) ? data.recurring : []).forEach((raw, i) => {
      const t = normalizeRecurring(raw, uid, currentYM);
      if (t) out.recurring.push(t); else issues.push('Tekrarlayan kayıt ' + (i + 1) + ' atlandı');
    });

    out.budgets = {};
    if (data.budgets && typeof data.budgets === 'object' && !Array.isArray(data.budgets)) {
      Object.keys(data.budgets).forEach(k => {
        const v = num(data.budgets[k], NaN);
        const name = cleanText(k, 60);
        if (name && v > 0) out.budgets[name] = round2(v);
      });
    }

    const s = (data.settings && typeof data.settings === 'object') ? data.settings : {};
    out.settings = {
      initialBalanceTRY: round2(num(s.initialBalanceTRY, 0)),
      initialBalanceEUR: round2(num(s.initialBalanceEUR, 0)),
      initialBalanceUSD: round2(num(s.initialBalanceUSD, 0)),
      reportCurrency: CURRENCIES.includes(s.reportCurrency) ? s.reportCurrency : 'TRY',
      // v1'deki elle girilen euro kuru artık yalnızca yedek kur.
      fallbackRates: {
        eur: num(s.fallbackRates && s.fallbackRates.eur, num(s.eurRate, 0)) > 0 ? num(s.fallbackRates && s.fallbackRates.eur, num(s.eurRate, 0)) : null,
        usd: num(s.fallbackRates && s.fallbackRates.usd, 0) > 0 ? num(s.fallbackRates.usd, 0) : null,
      },
      goldPrices: {},
      backupReminderDays: [7, 14, 30].includes(Number(s.backupReminderDays)) ? Number(s.backupReminderDays) : 14,
      autoStockPrices: s.autoStockPrices !== false,
      theme: ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto',
    };
    if (s.goldPrices && typeof s.goldPrices === 'object') {
      Object.keys(s.goldPrices).forEach(k => {
        const v = num(s.goldPrices[k], NaN);
        if (/^[a-z]{2,15}$/.test(k) && v > 0) out.settings.goldPrices[k] = v;
      });
    }

    out.invFx = [];
    (Array.isArray(data.invFx) ? data.invFx : []).forEach((raw, i) => {
      const h = normalizeFx(raw, uid);
      if (h) out.invFx.push(h); else issues.push('Döviz/altın kaydı ' + (i + 1) + ' atlandı');
    });

    out.invPositions = [];
    (Array.isArray(data.invPositions) ? data.invPositions : []).forEach((raw, i) => {
      const p = normalizePosition(raw, uid);
      if (p) out.invPositions.push(p); else issues.push('Hisse/fon pozisyonu ' + (i + 1) + ' atlandı');
    });

    const sv = (data.invSave && typeof data.invSave === 'object') ? data.invSave : {};
    out.invSave = {
      target: Math.max(0, round2(num(sv.target, 0))),
      date: isValidISODate(sv.date) ? sv.date : '',
      extra: Math.max(0, round2(num(sv.extra != null ? sv.extra : sv.current, 0))),
    };

    out.invDividends = [];
    (Array.isArray(data.invDividends) ? data.invDividends : []).forEach((raw, i) => {
      const a = raw ? num(raw.amount, NaN) : NaN;
      if (!(a > 0)) { issues.push('Temettü ' + (i + 1) + ' atlandı'); return; }
      out.invDividends.push({
        id: cleanId(raw.id, uid), name: cleanText(raw.name, 40) || 'Temettü',
        amount: round2(a), date: isValidISODate(raw.date) ? raw.date : localISO(),
        currency: CURRENCIES.includes(raw.currency) ? raw.currency : 'TRY',
      });
    });

    out.calendarEvents = [];
    (Array.isArray(data.calendarEvents) ? data.calendarEvents : []).forEach((raw, i) => {
      const t = raw ? num(raw.target, NaN) : NaN;
      if (!(t > 0) || !isValidISODate(raw.date)) { issues.push('Takvim kaydı ' + (i + 1) + ' atlandı'); return; }
      out.calendarEvents.push({
        id: cleanId(raw.id, uid), name: cleanText(raw.name, 60) || 'Özel gün',
        date: raw.date, target: round2(t), saved: Math.max(0, round2(num(raw.saved, 0))),
      });
    });

    const cc = (data.customCategories && typeof data.customCategories === 'object') ? data.customCategories : {};
    const cleanCats = arr => Array.from(new Set((Array.isArray(arr) ? arr : []).map(x => cleanText(x, 40)).filter(Boolean)));
    out.customCategories = { gelir: cleanCats(cc.gelir), gider: cleanCats(cc.gider) };

    const counts = {
      entries: out.entries.length, recurring: out.recurring.length, invFx: out.invFx.length,
      invPositions: out.invPositions.length, invDividends: out.invDividends.length, calendarEvents: out.calendarEvents.length,
    };
    return { ok: true, data: out, issues, counts, skipped: issues.length };
  }

  // ---------- tekrarlayan kayıtlar ----------
  // Son üretilen aydan bugüne kadar eksik kalan her ay için kayıt üretir.
  // Uygulama aylarca açılmasa bile hiçbir kira/fatura atlanmaz.
  function effectiveDay(t, y, mIndex) {
    const dim = daysInMonth(y, mIndex);
    if (!t.day || t.day > dim) return dim;
    return t.day;
  }

  function generateRecurring(recurring, todayISO, uid) {
    uid = uid || uidFallback;
    const nowYM = todayISO.slice(0, 7);
    const todayDay = Number(todayISO.slice(8, 10));
    const newEntries = [];
    let changed = false;
    recurring.forEach(t => {
      let from = t.lastGenMonth ? addMonthsYM(t.lastGenMonth, 1) : (t.startMonth || nowYM);
      if (monthDiffYM(from, nowYM) > MAX_CATCHUP_MONTHS) from = addMonthsYM(nowYM, -MAX_CATCHUP_MONTHS);
      for (let ym = from; monthDiffYM(ym, nowYM) >= 0; ym = addMonthsYM(ym, 1)) {
        if (t.endMonth && ym > t.endMonth) break;
        const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1;
        const day = effectiveDay(t, y, m);
        if (ym === nowYM && todayDay < day) break;
        newEntries.push({
          id: uid(), date: ym + '-' + pad2(day), desc: t.desc, category: t.category,
          type: t.type || 'Gider', method: t.method || 'Kart', amount: t.amount,
          currency: t.currency || 'TRY', autoGenerated: true, recurringRef: t.id,
          ...(t.type !== 'Gelir' && t.needWant ? { needWant: t.needWant } : {}),
        });
        t.lastGenMonth = ym;
        changed = true;
      }
    });
    return { newEntries, changed };
  }

  // ---------- CSV ----------
  function csvCell(v) {
    let s = v == null ? '' : String(v);
    // Excel'de formül olarak çalışmasın diye =,+,-,@ ile başlayan metinlerin önüne ' konur.
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[";\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function entriesToCSV(entries) {
    const head = ['Tarih', 'Tür', 'Açıklama', 'Kategori', 'Tutar', 'Para Birimi', 'Ödeme', 'Harcama Türü'];
    const rows = [...entries].sort((a, b) => a.date.localeCompare(b.date)).map(e => [
      e.date, e.type, e.desc, e.category, String(round2(e.amount)).replace('.', ','), e.currency,
      e.method, e.type === 'Gider' ? (e.needWant || '') : ''
    ]);
    // Türkçe Excel ; ayırıcıyı bekler; BOM ile UTF-8 doğru açılır.
    return '\uFEFF' + [head, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
  }

  const Core = {
    BACKUP_VERSION, CURRENCIES, TYPES, METHODS, NEED_WANT,
    pad2, localISO, localYM, isValidISODate, isValidYM, parseISO, daysInMonth,
    ymOf, yearOf, addMonthsYM, prevYM, monthDiffYM, daysBetween, monthsUntil,
    toCents, fromCents, round2, sumMoney, parseNumber, splitInstallments,
    escapeHtml, cleanText, normalizeEntry, normalizeRecurring, validateBackup,
    generateRecurring, effectiveDay, entriesToCSV,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof self !== 'undefined' ? self : this);
