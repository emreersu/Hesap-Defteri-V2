/*
 * Hesap Defteri v2 — defter: durum, kayıt, özet ekranı, ayarlar ve yedekleme.
 * (Yatırım ekranı js/invest.js, açılış ve kilit js/main.js içinde.)
 */
'use strict';
const C = window.Core;
const S = window.Store;
const APP_VERSION = '2.3.5';
const CURRENCIES = C.CURRENCIES; // ['TRY','EUR','USD']
const CUR_SYMBOL = { TRY: '₺', EUR: '€', USD: '$' };
const CUR_NAME = { TRY: 'Türk Lirası', EUR: 'Euro', USD: 'Dolar' };

const GELIR_KATEGORILERI = ["Maaş","Ek Gelir","Yatırım Geliri","Borç Tahsilatı","Diğer Gelir"];
const GIDER_KATEGORILERI = ["Market/Gıda","Restoran/Kafe","Kira/Aidat","Faturalar","Abonelikler","Ulaşım","Sağlık","Sigorta","Eğitim","Giyim","Ev Eşyası/Bakım","Eğlence/Sosyal","Seyahat/Tatil","Spor/Fitness","Kişisel Bakım","Borç/Kredi Ödemesi","Kredi Kartı","Verilen Borç","Yatırım","Diğer Gider"];
const CAT_COLORS = {
  "Market/Gıda":"#B98900","Restoran/Kafe":"#B5652D","Kira/Aidat":"#A63D2F","Faturalar":"#3E5850","Abonelikler":"#4A6FA5",
  "Ulaşım":"#7C7A2E","Sağlık":"#1F4E45","Sigorta":"#5B7065","Eğitim":"#C97B4B","Giyim":"#6B4059","Ev Eşyası/Bakım":"#55606B",
  "Eğlence/Sosyal":"#D1A23B","Seyahat/Tatil":"#2F8F8A","Spor/Fitness":"#6B8E4E","Kişisel Bakım":"#355E3B",
  "Borç/Kredi Ödemesi":"#7A2E3B","Kredi Kartı":"#8B5E3C","Verilen Borç":"#4C3B4E","Yatırım":"#2E5B8A","Diğer Gider":"#9C8F73"
};
const EXTRA_COLORS = ["#8A6D3B","#5E7C8A","#7B5E8A","#8A5E5E","#5E8A6A","#6A6A8A","#8A7F5E","#5E8A86"];
const FALLBACK_COLOR = "#8A8A8A";
function catColor(cat){
  if(CAT_COLORS[cat]) return CAT_COLORS[cat];
  // Özel kategorilere adlarından türetilen sabit bir renk verilir.
  let h = 0; for(const ch of String(cat)) h = (h*31 + ch.charCodeAt(0)) >>> 0;
  return EXTRA_COLORS[h % EXTRA_COLORS.length] || FALLBACK_COLOR;
}

const NEED_WANT_TYPES = ["İhtiyaç", "İstek", "Tasarruf"];
const NEED_WANT_COLORS = { "İhtiyaç": "#3E5850", "İstek": "#B98900", "Tasarruf": "#1E6B4E" };
const CATEGORY_NEED_WANT = {
  "Market/Gıda":"İhtiyaç", "Restoran/Kafe":"İstek", "Kira/Aidat":"İhtiyaç", "Faturalar":"İhtiyaç",
  "Abonelikler":"İstek", "Ulaşım":"İhtiyaç", "Sağlık":"İhtiyaç", "Sigorta":"İhtiyaç",
  "Eğitim":"İhtiyaç", "Giyim":"İstek", "Ev Eşyası/Bakım":"İhtiyaç", "Eğlence/Sosyal":"İstek",
  "Seyahat/Tatil":"İstek", "Spor/Fitness":"İstek", "Kişisel Bakım":"İstek",
  "Borç/Kredi Ödemesi":"İhtiyaç", "Kredi Kartı":"İhtiyaç", "Verilen Borç":"İhtiyaç",
  "Yatırım":"Tasarruf", "Diğer Gider":"İhtiyaç",
};
function defaultNeedWant(category){ return CATEGORY_NEED_WANT[category] || "İhtiyaç"; }

const DEFAULT_SETTINGS = () => ({
  initialBalanceTRY: 0, initialBalanceEUR: 0, initialBalanceUSD: 0, reportCurrency: 'TRY',
  fallbackRates: { eur: null, usd: null }, goldPrices: {}, backupReminderDays: 14,
  autoStockPrices: true, theme: 'auto',
});

// ---------- durum ----------
let entries = [];
let recurring = [];
let budgets = {};
let settings = DEFAULT_SETTINGS();
let invFx = [];
let invPositions = [];
let invSave = { target: 0, date: '', extra: 0 };
let invRates = { usd: null, eur: null, gold24: null, lastFetched: null };
let invDividends = [];
let customCategories = { gelir: [], gider: [] };
let calendarEvents = [];

let currentType = "Gider";
let currentMethod = "Kart";
let currentCurrency = "TRY";
let currentScope = "month";
let pickedMonth = null;   // { year, monthIndex } — "Ay Seç"
let pickedYear = null;    // "Yıl Seç"
let editingId = null;
let showAllTx = false;
let expandedCategoryDetail = null;
let currentCustomCatType = 'Gider';
let currentNeedWant = 'İhtiyaç';
let needWantTouched = false;

function todayISO(){ return C.localISO(); }
function nowYM(){ return C.localYM(); }
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
const escapeHtml = C.escapeHtml;
const esc = C.escapeHtml;
const argsAttr = UI.argsAttr;
const $ = id => document.getElementById(id);

function fmt(n, currency){
  const v = isFinite(n) ? C.round2(n) : 0;
  const sym = CUR_SYMBOL[currency] || '₺';
  // Eksi işareti simgenin önüne yazılır: −€45,00 (€-45,00 değil).
  return (v < 0 ? '−' : '') + sym + Math.abs(v).toLocaleString('tr-TR', {minimumFractionDigits:2, maximumFractionDigits:2});
}
// Kutulara yazılan sayılar virgüllü (ör. 34,125); boş/0 ise boş.
function numIn(v){ return (v === null || v === undefined || v === '' || v === 0) ? '' : String(v).replace('.', ','); }
function signed(n, cur){ return (n >= 0 ? '+' : '') + fmt(n, cur); }

function formatDate(iso){
  const d = C.parseISO(iso);
  if(!d) return esc(iso);
  return d.toLocaleDateString('tr-TR', {day:'2-digit', month:'2-digit', year:'numeric'});
}
function formatDateTime(isoTs){
  const d = new Date(isoTs);
  if(isNaN(d)) return '';
  return d.toLocaleDateString('tr-TR') + ' ' + d.toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'});
}

// ---------- kur (tek kaynak) ----------
// Canlı/elle düzeltilmiş kur (Yatırım ekranı) önceliklidir; yoksa Ayarlar'daki yedek kur.
let missingRates = new Set();
function getRate(cur){
  if(!cur || cur === 'TRY') return 1;
  const k = cur.toLowerCase();
  if(invRates[k] > 0) return invRates[k];
  const fb = settings.fallbackRates && settings.fallbackRates[k];
  return fb > 0 ? fb : null;
}
function rateSource(cur){
  const k = cur.toLowerCase();
  if(invRates[k] > 0) return 'live';
  if(settings.fallbackRates && settings.fallbackRates[k] > 0) return 'fallback';
  return null;
}
// Kur yoksa 0 döner ve eksik kur not edilir (ekranda uyarı gösterilir).
function toTRY(amount, cur){
  if(!cur || cur === 'TRY') return amount;
  const r = getRate(cur);
  if(!r){ missingRates.add(cur); return 0; }
  return amount * r;
}
function reportCurrency(){ return settings.reportCurrency || 'TRY'; }
function toReportCurrency(amount, fromCur){
  const rc = reportCurrency();
  if(rc === fromCur) return amount;
  const t = toTRY(amount, fromCur);
  if(rc === 'TRY') return t;
  const r = getRate(rc);
  if(!r){ missingRates.add(rc); return 0; }
  return t / r;
}

// ---------- gösterim para birimi ----------
// Her kayıt girildiği para biriminde saklanır. Ekranlarda seçilen para birimine
// çevrilir: harcama ve gelirler kaydın kendi günündeki kurla, eldeki bakiye ve
// varlıklar bugünkü kurla. Kayıtların kendisi değişmez.
function displayCurrency(){ return reportCurrency(); }
let rateHistory = null; // { 'EUR|2026-12-09': 55.1 } — 1 birim = kaç ₺
function loadRateHistory(){
  if(!rateHistory){ const h = S.load(S.KEYS.rateHistory, {}); rateHistory = (h && typeof h === 'object') ? h : {}; }
  return rateHistory;
}
let approxConversions = new Set();
const neededRates = new Set();
// Bir kaydın kendi günündeki kur (1 birim = kaç ₺).
function rateOn(cur, date, e){
  if(cur === 'TRY') return 1;
  if(e && e.r && e.r[cur] > 0) return e.r[cur];
  if(e && e.fxRate > 0 && e.currency === cur) return e.fxRate;
  const h = loadRateHistory()[cur + '|' + date];
  if(h > 0) return h;
  neededRates.add(cur + '|' + date);
  return null;
}
function convertEntryAmount(e, to){
  if(e.currency === to) return e.amount;
  let a = rateOn(e.currency, e.date, e), b = rateOn(to, e.date, e);
  if(!a || !b){
    // O günün kuru henüz yoksa bugünkü kur kullanılır (yaklaşık).
    a = a || getRate(e.currency); b = b || getRate(to);
    if(!a || !b){ missingRates.add(!a ? e.currency : to); return 0; }
    approxConversions.add(e.id);
  }
  return C.round2(e.amount * a / b);
}
// Listeyi gösterim para birimine çevirir; orijinal kayıt _o alanında durur.
function displayList(list, to){
  const D = to || displayCurrency();
  return list.map(e => e.currency === D ? e : ({ ...e, amount: convertEntryAmount(e, D), currency: D, _o: e }));
}
// Bugünkü kurla çeviri (bakiye ve varlıklar için).
function convertToday(amount, from, to){
  if(from === to) return amount;
  const a = getRate(from), b = getRate(to);
  if(!a || !b){ missingRates.add(!a ? from : to); return null; }
  return amount * a / b;
}
// Gerekli günlerin kurlarını arka planda çeker ve saklar (bir kez).
let rateFetchRunning = false;
async function fetchNeededRates(){
  if(rateFetchRunning || neededRates.size === 0 || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  rateFetchRunning = true;
  try{
    const todo = [...neededRates].filter(k => !(loadRateHistory()[k] > 0)).slice(0, 60);
    neededRates.clear();
    let got = 0;
    for(let i = 0; i < todo.length; i += 4){
      const res = await Promise.all(todo.slice(i, i + 4).map(async k => {
        const [cur, date] = k.split('|');
        if(date > todayISO()) return false;
        const r = await fetchHistoricalRate(cur, date);
        if(r > 0){ rateHistory[k] = r; return true; }
        return false;
      }));
      got += res.filter(Boolean).length;
    }
    if(got){
      S.save(S.KEYS.rateHistory, rateHistory);
      if(currentScreen === 'ozet') renderSummary();
      else if(currentScreen === 'hareket') renderTxList(scopedEntries());
    }
  } finally { rateFetchRunning = false; }
}
function scheduleRateFetch(){ setTimeout(fetchNeededRates, 300); }

// ---------- depolama ----------
function persistEntries(){ return S.save(S.KEYS.entries, entries); }
function persistRecurring(){ return S.save(S.KEYS.recurring, recurring); }
function persistBudgets(){ return S.save(S.KEYS.budgets, budgets); }
function persistSettings(){ return S.save(S.KEYS.settings, settings); }
function persistInvFx(){ return S.save(S.KEYS.invFx, invFx); }
function persistInvPositions(){ return S.save(S.KEYS.invPositions, invPositions); }
function persistInvSave(){ return S.save(S.KEYS.invSave, invSave); }
function persistInvRates(){ return S.save(S.KEYS.invRates, invRates); }
function persistInvDividends(){ return S.save(S.KEYS.invDividends, invDividends); }
function persistCalendar(){ return S.save(S.KEYS.calendarEvents, calendarEvents); }
function persistCustomCategories(){ return S.save(S.KEYS.customCategories, customCategories); }
function persistAll(){
  return [persistEntries(), persistRecurring(), persistBudgets(), persistSettings(), persistInvFx(),
    persistInvPositions(), persistInvSave(), persistInvDividends(), persistCalendar(), persistCustomCategories()].every(Boolean);
}

function stateObject(){
  return { entries, recurring, budgets, settings, invFx, invPositions, invSave, invDividends, calendarEvents, customCategories };
}
function hasAnyData(){
  return entries.length || recurring.length || invFx.length || invPositions.length || invDividends.length || calendarEvents.length;
}

// Doğrulanmış bir veri kümesini uygulamaya yükler.
function applyState(d){
  entries = d.entries; recurring = d.recurring; budgets = d.budgets;
  settings = Object.assign(DEFAULT_SETTINGS(), d.settings);
  invFx = d.invFx; invPositions = d.invPositions; invSave = d.invSave;
  invDividends = d.invDividends; calendarEvents = d.calendarEvents; customCategories = d.customCategories;
}

function loadAll(){
  const raw = {
    entries: S.load(S.KEYS.entries, []), recurring: S.load(S.KEYS.recurring, []),
    budgets: S.load(S.KEYS.budgets, {}), settings: S.load(S.KEYS.settings, {}),
    invFx: S.load(S.KEYS.invFx, []), invPositions: S.load(S.KEYS.invPositions, []),
    invSave: S.load(S.KEYS.invSave, {}), invDividends: S.load(S.KEYS.invDividends, []),
    calendarEvents: S.load(S.KEYS.calendarEvents, []), customCategories: S.load(S.KEYS.customCategories, {}),
  };
  const r = C.validateBackup(raw, { uid, currentYM: nowYM() });
  if(r.ok){
    applyState(r.data);
    if(r.skipped > 0){
      // Okunamayan bir şey varsa ham hali kaybolmasın diye kopyası alınır.
      S.addSnapshot('Açılışta okunamayan kayıtlar', raw, r.skipped + ' kayıt okunamadı').catch(() => {});
      setTimeout(() => UI.toast(r.skipped + ' kayıt okunamadı; ham hali Otomatik Kopyalar\'a kaydedildi'), 800);
    }
  }
  invRates = Object.assign({ usd: null, eur: null, gold24: null, lastFetched: null }, S.load(S.KEYS.invRates, {}));
}

// ---------- geri al ----------
function snapshotState(){ return JSON.stringify(stateObject()); }
function restoreStateJSON(json){
  const r = C.validateBackup(JSON.parse(json), { uid, currentYM: nowYM() });
  if(!r.ok) return false;
  applyState(r.data);
  persistAll();
  rerenderAll();
  return true;
}
// Bir değişikliği yapar ve birkaç saniye "Geri al" sunar.
function withUndo(message, mutate){
  const before = snapshotState();
  mutate();
  UI.toast(message, { actionLabel: 'Geri al', onAction: () => { if(restoreStateJSON(before)) UI.toast('Geri alındı'); } });
}

// ---------- tekrarlayan kayıtlar ----------
function processRecurring(){
  const { newEntries, changed } = C.generateRecurring(recurring, todayISO(), uid);
  if(!changed) return 0;
  entries.unshift(...newEntries.reverse());
  persistEntries();
  persistRecurring();
  if(newEntries.length) UI.toast(newEntries.length === 1 ? 'Sabit kayıt otomatik eklendi' : `${newEntries.length} sabit kayıt otomatik eklendi (kaçan aylar dahil)`);
  return newEntries.length;
}

// ---------- gezinme ----------
const SCREENS = ['ozet','hareket','ekle','yatirim','ayarlar'];
let currentScreen = 'ozet';
function showScreen(name){
  currentScreen = name;
  SCREENS.forEach(s => {
    $('screen-' + s).classList.toggle('active', name === s);
    $('nav-' + s).classList.toggle('active', name === s);
  });
  if(name==='ozet'){ renderSummary(); renderCalendarReminders(); renderAttention(); }
  if(name==='hareket') renderTxList(scopedEntries());
  if(name==='ekle'){ populateCategories(); updateEkleFields(); updateEkleSummary(); }
  if(name==='ayarlar') renderAyarlar();
  if(name==='yatirim') renderInvestmentsScreen();
  window.scrollTo(0, 0);
}
function rerenderAll(){
  if(currentScreen === 'ozet'){ renderSummary(); renderCalendarReminders(); renderAttention(); }
  else if(currentScreen === 'hareket') renderTxList(scopedEntries());
  else if(currentScreen === 'ayarlar') renderAyarlar();
  else if(currentScreen === 'yatirim') renderInvestmentsScreen(true);
  else populateCategories();
  renderBackupReminder();
}

function setScope(scope){
  currentScope = scope;
  ['month','pick','year','all'].forEach(s => $('scope-' + s).classList.toggle('active', scope === s));
  const monthInput = $('scope-month-input');
  const yearInput = $('scope-year-input');
  monthInput.style.display = scope==='pick' ? 'block' : 'none';
  yearInput.style.display = scope==='year' ? 'block' : 'none';
  if(scope === 'pick'){
    if(!monthInput.value) monthInput.value = nowYM();
    onMonthPick();
  } else if(scope === 'year'){
    if(!yearInput.value) yearInput.value = new Date().getFullYear();
    onYearPick();
  } else {
    renderSummary();
  }
}
function onMonthPick(){
  const val = $('scope-month-input').value;
  if(!C.isValidYM(val)) return;
  const [y,m] = val.split('-').map(Number);
  pickedMonth = { year: y, monthIndex: m-1 };
  renderSummary();
}
function onYearPick(){
  const val = parseInt($('scope-year-input').value, 10);
  if(!val || val < 1900 || val > 2200) return;
  pickedYear = val;
  renderSummary();
}

function isMonthlyView(){ return currentScope !== 'all'; }
function isMonthLimitView(){ return currentScope === 'month' || currentScope === 'pick'; }

// Seçili dönem "YYYY-AA" (aylık görünüm) ya da "YYYY" (yıl) ya da null (tümü).
function scopeYM(){
  if(currentScope === 'pick' && pickedMonth) return pickedMonth.year + '-' + C.pad2(pickedMonth.monthIndex + 1);
  if(currentScope === 'month' || currentScope === 'pick') return nowYM();
  return null;
}
function scopeYear(){ return pickedYear || new Date().getFullYear(); }

// Dönemin ilk günü (devreden bakiye için). Karşılaştırma tarih metniyle yapılır.
function scopeStartISO(){
  if(currentScope === 'all') return null;
  if(currentScope === 'year') return scopeYear() + '-01-01';
  return scopeYM() + '-01';
}
function periodLabel(){
  if(currentScope === 'all') return 'Tüm Zamanlar';
  if(currentScope === 'year') return String(scopeYear());
  const ym = scopeYM();
  const d = new Date(Number(ym.slice(0,4)), Number(ym.slice(5,7)) - 1, 1);
  const label = d.toLocaleDateString('tr-TR', {month:'long', year:'numeric'});
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function scopedEntries(){
  if(currentScope === 'all') return entries;
  if(currentScope === 'year'){
    const y = String(scopeYear());
    return entries.filter(e => e.date.slice(0,4) === y);
  }
  const ym = scopeYM();
  return entries.filter(e => e.date.slice(0,7) === ym);
}

function openingBalance(currency){
  const base = settings['initialBalance' + currency] || 0;
  const cutoff = scopeStartISO();
  if(!cutoff) return base;
  const before = entries.filter(e => e.currency === currency && e.date < cutoff);
  return C.round2(base + sumType(before, 'Gelir', currency) - sumType(before, 'Gider', currency));
}

function sumType(list, type, currency){
  return C.sumMoney(list.filter(e => e.type===type && e.currency===currency), e => e.amount);
}
function sumAmounts(list){ return C.sumMoney(list, e => e.amount); }

// ---------- Ekle ekranı ----------
function setType(type){
  currentType = type;
  $('type-gider').classList.toggle('active', type==='Gider');
  $('type-gelir').classList.toggle('active', type==='Gelir');
  if(!editingId) $('save-btn').className = 'save-btn ' + (type==='Gider' ? 'expense' : 'income');
  populateCategories();
  updateEkleFields();
  if(type === 'Gider' && !needWantTouched) onCategoryChanged();
}
function updateEkleFields(){
  $('needwant-field').style.display = currentType === 'Gider' ? 'block' : 'none';
  $('installment-field').style.display = (currentType === 'Gider' && !editingId) ? 'block' : 'none';
}
function setNeedWant(t){ needWantTouched = true; applyNeedWantButtons(t); }
function applyNeedWantButtons(t){
  currentNeedWant = t;
  $('nw-ihtiyac').classList.toggle('active', t==='İhtiyaç');
  $('nw-istek').classList.toggle('active', t==='İstek');
  $('nw-tasarruf').classList.toggle('active', t==='Tasarruf');
  updateEkleSummary();
}
function onCategoryChanged(){
  renderCategoryChips();
  if(!needWantTouched) applyNeedWantButtons(defaultNeedWant($('f-category').value));
  updateEkleSummary();
}
function setMethod(m){
  currentMethod = m;
  $('method-kart').classList.toggle('active', m==='Kart');
  $('method-nakit').classList.toggle('active', m==='Nakit');
  updateEkleSummary();
}
function setCurrencyEntry(c){
  currentCurrency = c;
  CURRENCIES.forEach(k => $('cur-' + k.toLowerCase()).classList.toggle('active', c === k));
  $('amount-curr-sign').textContent = CUR_SYMBOL[c];
}

function allGiderKategorileri(){ return [...GIDER_KATEGORILERI, ...customCategories.gider]; }
function allGelirKategorileri(){ return [...GELIR_KATEGORILERI, ...customCategories.gelir]; }
function optionsHtml(list, selected){
  return list.map(k => `<option value="${esc(k)}"${k === selected ? ' selected' : ''}>${esc(k)}</option>`).join('');
}
function populateCategories(){
  const sel = $('f-category');
  const prev = sel.value;
  const list = currentType === 'Gider' ? allGiderKategorileri() : allGelirKategorileri();
  sel.innerHTML = optionsHtml(list, prev);
  renderCategoryChips();
}
// En sık kullandığın kategoriler tek dokunuşluk düğme olarak gösterilir.
function topCategories(type, n){
  const list = type === 'Gider' ? allGiderKategorileri() : allGelirKategorileri();
  const count = {};
  entries.forEach(e => { if(e.type === type && list.includes(e.category)) count[e.category] = (count[e.category] || 0) + 1; });
  const used = Object.keys(count).sort((a,b) => count[b] - count[a] || list.indexOf(a) - list.indexOf(b));
  const rest = list.filter(c => !used.includes(c));
  return [...used, ...rest].slice(0, n);
}
function renderCategoryChips(){
  const el = $('cat-chips');
  if(!el) return;
  const cur = $('f-category').value;
  const top = topCategories(currentType, 6);
  if(cur && !top.includes(cur)) top[top.length - 1] = cur;
  el.innerHTML = top.map(c => `<button type="button" class="cat-chip${c === cur ? ' active' : ''}" data-action="pickCategoryChip" data-arg="${esc(c)}" aria-pressed="${c === cur}">${esc(c)}</button>`).join('')
    + `<button type="button" class="cat-chip more" data-action="showAllCategories" aria-expanded="${!$('cat-select-wrap').hidden}">Tümü ▾</button>`;
}
function pickCategoryChip(cat){
  $('f-category').value = cat;
  onCategoryChanged();
}
function showAllCategories(){
  const w = $('cat-select-wrap');
  w.hidden = !w.hidden;
  renderCategoryChips();
  if(!w.hidden) $('f-category').focus();
}
function updateEkleSummary(){
  const el = $('ekle-more-summary');
  if(!el) return;
  const d = $('f-date').value;
  const parts = [!d || d === todayISO() ? 'Bugün' : formatDate(d), currentMethod];
  if(currentType === 'Gider'){
    parts.push(currentNeedWant);
    const n = parseInt($('f-installments').value, 10) || 1;
    if(!editingId) parts.push(n > 1 ? `${n} taksit` : 'tek çekim');
  }
  el.innerHTML = `<b>${esc(parts[0])}</b> · ${parts.slice(1).map(esc).join(' · ')}`;
}

function saveEntry(){
  const amount = C.parseNumber($('f-amount').value);
  if(!(amount > 0)){ $('f-amount').focus(); UI.toast('Geçerli bir tutar gir'); return; }
  let date = $('f-date').value;
  if(date && !C.isValidISODate(date)){ $('f-date').focus(); UI.toast('Tarih geçersiz'); return; }
  date = date || todayISO();
  const category = $('f-category').value;
  const desc = C.cleanText($('f-desc').value) || category || (currentType==='Gider' ? 'Gider' : 'Gelir');
  const wasEditing = !!editingId;
  const base = { desc, category, type: currentType, method: currentMethod, currency: currentCurrency };
  // Bugünün kaydıysa o günün kurları kayda yazılır; ileride başka para biriminde doğru gösterilsin diye.
  if(date === todayISO()){
    const r = {};
    ['EUR','USD'].forEach(k => { if(rateSource(k) === 'live') r[k] = getRate(k); });
    if(Object.keys(r).length) base.r = r;
  }
  if(currentType === 'Gider') base.needWant = currentNeedWant;

  if(wasEditing){
    const idx = entries.findIndex(e => e.id === editingId);
    if(idx > -1){
      const old = entries[idx];
      const next = { ...old, ...base, date, amount: C.round2(amount) };
      if(!base.r && (date !== old.date)) delete next.r;
      if(currentType !== 'Gider') delete next.needWant;
      entries[idx] = next;
    }
    endEdit();
  } else {
    const n = currentType === 'Gider' ? Math.max(1, parseInt($('f-installments').value, 10) || 1) : 1;
    if(n > 1){
      const parts = C.splitInstallments(amount, n);
      const group = uid();
      const [y, m, d] = date.split('-').map(Number);
      const made = parts.map((p, i) => {
        const ym = C.addMonthsYM(date.slice(0,7), i);
        const yy = Number(ym.slice(0,4)), mm = Number(ym.slice(5,7)) - 1;
        const day = Math.min(d, C.daysInMonth(yy, mm));
        return { id: uid(), ...base, desc: `${desc} (${i+1}/${n})`, date: ym + '-' + C.pad2(day), amount: p,
          installment: { index: i+1, count: n, group } };
      });
      entries.unshift(...made.reverse());
    } else {
      entries.unshift({ id: uid(), ...base, date, amount: C.round2(amount) });
    }
  }
  if(!persistEntries()) return; // hata bandı zaten gösterildi
  $('f-amount').value = '';
  $('f-desc').value = '';
  $('f-installments').value = '1';
  $('f-date').value = todayISO();
  $('ekle-more').open = false;
  $('cat-select-wrap').hidden = true;
  needWantTouched = false;
  UI.toast(wasEditing ? 'Güncellendi' : 'Kaydedildi');
  showScreen('ozet');
}

function editEntry(id){
  const e = entries.find(x => x.id === id);
  if(!e) return;
  editingId = id;
  showScreen('ekle');
  setType(e.type);
  $('f-category').value = e.category;
  if($('f-category').value !== e.category){
    // Silinmiş özel kategori: listede yoksa geçici olarak eklenir.
    $('f-category').insertAdjacentHTML('beforeend', `<option value="${esc(e.category)}">${esc(e.category)}</option>`);
    $('f-category').value = e.category;
  }
  $('f-amount').value = numIn(e.amount);
  $('f-date').value = e.date;
  $('f-desc').value = e.desc;
  setMethod(e.method);
  setCurrencyEntry(e.currency);
  applyNeedWantButtons(e.needWant || defaultNeedWant(e.category));
  needWantTouched = true;
  $('save-btn').textContent = 'Güncelle';
  $('save-btn').className = 'save-btn neutral';
  $('edit-banner').style.display = 'flex';
  $('ekle-more').open = true;
  renderCategoryChips();
  $('edit-banner').querySelector('span').textContent = e.autoInvestRef
    ? 'Yatırım ekranından gelen kayıt düzenleniyor'
    : (e.installment ? `Taksit ${e.installment.index}/${e.installment.count} düzenleniyor` : 'Kayıt düzenleniyor');
  updateEkleFields();
}
function endEdit(){
  editingId = null;
  $('save-btn').textContent = 'Kaydet';
  $('save-btn').className = 'save-btn ' + (currentType==='Gider' ? 'expense' : 'income');
  $('edit-banner').style.display = 'none';
  updateEkleFields();
}
function cancelEdit(){
  endEdit();
  needWantTouched = false;
  $('f-amount').value = '';
  $('f-desc').value = '';
  $('f-date').value = todayISO();
  showScreen('ozet');
}

async function deleteEntry(id){
  const e = entries.find(x => x.id === id);
  if(!e) return;
  if(e.installment){
    const sameGroup = entries.filter(x => x.installment && x.installment.group === e.installment.group);
    if(sameGroup.length > 1){
      const r = await UI.form({ title: 'Taksitli kayıt', message: `${e.desc} bir taksitli alımın parçası.`, fields: [],
        choices: [{ value: 'one', label: 'Yalnızca bunu sil' }, { value: 'all', label: `${sameGroup.length} taksidin hepsini sil`, primary: true }], danger: true });
      if(!r) return;
      if(r.__choice === 'all'){
        withUndo(`${sameGroup.length} taksit silindi`, () => {
          entries = entries.filter(x => !(x.installment && x.installment.group === e.installment.group));
          persistEntries(); renderSummary();
        });
        return;
      }
    }
  }
  withUndo('Kayıt silindi', () => {
    entries = entries.filter(x => x.id !== id);
    persistEntries(); renderSummary();
  });
}

// ---------- özel kategoriler ----------
function setCustomCatType(type){
  currentCustomCatType = type;
  $('custom-cat-gider').classList.toggle('active', type==='Gider');
  $('custom-cat-gelir').classList.toggle('active', type==='Gelir');
}
function addCustomCategory(){
  const name = C.cleanText($('custom-cat-name').value, 40);
  if(!name){ $('custom-cat-name').focus(); return; }
  const key = currentCustomCatType === 'Gider' ? 'gider' : 'gelir';
  const builtIn = key === 'gider' ? GIDER_KATEGORILERI : GELIR_KATEGORILERI;
  if(customCategories[key].includes(name) || builtIn.includes(name)){ UI.toast('Bu kategori zaten var'); return; }
  customCategories[key].push(name);
  persistCustomCategories();
  $('custom-cat-name').value = '';
  renderCustomCatList();
  UI.toast('Kategori eklendi');
}
function removeCustomCategory(type, name){
  const key = type === 'Gider' ? 'gider' : 'gelir';
  withUndo('Kategori silindi (kayıtların değişmedi)', () => {
    customCategories[key] = customCategories[key].filter(c => c !== name);
    persistCustomCategories();
    renderCustomCatList();
  });
}
function renderCustomCatList(){
  setTimeout(renderSettingValues, 0);
  const el = $('custom-cat-list');
  const rows = [
    ...customCategories.gider.map(name => ({name, type:'Gider'})),
    ...customCategories.gelir.map(name => ({name, type:'Gelir'})),
  ];
  if(rows.length === 0){
    el.innerHTML = '<div class="empty-note">Henüz özel kategori eklenmedi.</div>';
    return;
  }
  el.innerHTML = rows.map(r => `
    <div class="budget-item">
      <span class="lbl-text">${esc(r.name)} <span style="color:var(--ink-soft);font-size:11px;">(${r.type})</span></span>
      <button class="tx-del" data-action="removeCustomCategory" ${argsAttr([r.type, r.name])} aria-label="${esc(r.name)} kategorisini sil">✕</button>
    </div>`).join('');
}

// ---------- grafikler ----------
function buildDonut(dataArr, size, thickness, centerLabel, centerValue){
  const total = dataArr.reduce((s,d)=>s+d.value,0);
  if(total <= 0) return `<div class="empty-note">Gösterilecek veri yok.</div>`;
  const radius = (size/2) - thickness/2;
  const circumference = 2 * Math.PI * radius;
  const cx = size/2, cy = size/2;
  let acc = 0;
  const segs = dataArr.map(d => {
    const dash = d.value/total * circumference;
    const seg = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${d.color}" stroke-width="${thickness}" stroke-dasharray="${dash} ${circumference-dash}" stroke-dashoffset="${-acc}" transform="rotate(-90 ${cx} ${cy})"/>`;
    acc += dash;
    return seg;
  }).join('');
  let labelAcc = 0;
  const labels = dataArr.map(d => {
    const frac = d.value/total;
    const midFrac = labelAcc + frac/2;
    labelAcc += frac;
    if(frac < 0.07) return '';
    const rad = (-90 + midFrac*360) * Math.PI/180;
    return `<text x="${cx + radius*Math.cos(rad)}" y="${cy + radius*Math.sin(rad)}" text-anchor="middle" dominant-baseline="middle" font-family="Inter,sans-serif" font-size="${Math.max(size*0.075,10)}" font-weight="700" fill="#FFFDF8">${Math.round(frac*100)}%</text>`;
  }).join('');
  const centerHtml = centerLabel ? `
    <text x="${cx}" y="${cy-8}" text-anchor="middle" dominant-baseline="middle" font-family="Inter,sans-serif" font-size="${size*0.075}" fill="var(--ink-soft)">${esc(centerLabel)}</text>
    <text x="${cx}" y="${cy+12}" text-anchor="middle" dominant-baseline="middle" font-family="Fraunces,serif" font-weight="600" font-size="${size*0.115}" fill="var(--ink)">${esc(centerValue)}</text>` : '';
  const aria = dataArr.map(d => `${d.label || ''} ${Math.round(d.value/total*100)}%`).join(', ');
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(aria)}">${segs}${labels}${centerHtml}</svg>`;
}

function categoryTotals(list){
  const totals = {};
  list.forEach(e => { totals[e.category] = (totals[e.category]||0) + C.toCents(e.amount); });
  return Object.entries(totals).map(([k,v]) => [k, C.fromCents(v)]).sort((a,b)=>b[1]-a[1]);
}

function renderCategoryBlock(currency, txList, donutElId, listElId, type, budgetSpend){
  const catEntries = categoryTotals(txList);
  const donutEl = $(donutElId);
  const listEl = $(listElId);
  if(!donutEl || !listEl) return;
  const emptyMsg = type === 'Gelir' ? 'Bu dönemde gelir kaydı yok.' : 'Bu dönemde gider kaydı yok.';

  if(catEntries.length === 0){
    donutEl.innerHTML = '';
    listEl.innerHTML = `<div class="empty-note">${emptyMsg}</div>`;
  } else {
    const grandTotal = catEntries.reduce((s,[,v]) => s+v, 0);
    const donutData = catEntries.map(([cat,val]) => ({ value: val, color: catColor(cat), label: cat }));
    const svg = buildDonut(donutData, 140, 20, 'Toplam', fmt(grandTotal, currency));
    const legend = catEntries.map(([cat,val]) => {
      const key = `${type}:${currency}:${cat}`;
      const isOpen = expandedCategoryDetail === key;
      const pct = grandTotal > 0 ? (val/grandTotal*100) : 0;
      let detailHtml = '';
      if(isOpen){
        const catTx = txList.filter(e => e.category === cat).sort((a,b) => b.date.localeCompare(a.date)).slice(0, 6);
        detailHtml = `<div class="cat-detail">${buildCategoryTrendChart(cat, type, currency)}${catTx.map(e => `
          <div class="cat-detail-row">
            <span class="d">${formatDate(e.date)}</span>
            <span class="n">${esc(e.desc)}</span>
            <span class="a">${fmt(e.amount, e.currency)}${e._o ? `<small> (${fmt(e._o.amount, e._o.currency)})</small>` : ''}</span>
          </div>`).join('')}</div>`;
      }
      return `
      <div class="legend-row" role="button" tabindex="0" aria-expanded="${isOpen}" data-action="toggleCategoryDetail" ${argsAttr([type, currency, cat])} style="cursor:pointer;">
        <span class="legend-dot" style="background:${catColor(cat)};"></span>
        <span class="lbl">${esc(cat)} <span style="color:var(--ink-soft);">· ${pct.toFixed(0)}%</span></span>
        <span class="amt">${fmt(val, currency)}</span>
      </div>${detailHtml}`;
    }).join('');
    donutEl.innerHTML = `<div class="donut-wrap">${svg}<div class="donut-legend">${legend}</div></div>`;
    listEl.innerHTML = '';
  }

  // Bütçe çubukları: ₺ gider bölümünde, aylık görünümde. Euro/dolar giderleri de ₺'ye çevrilip sayılır.
  if(type === 'Gider' && currency === displayCurrency() && isMonthLimitView() && budgetSpend){
    const rows = Object.keys(budgets).filter(cat => budgets[cat] > 0 && budgetSpend[cat] > 0).sort((a,b) => budgetSpend[b] - budgetSpend[a]).map(cat => {
      const limit = budgetLimitIn(cat, currency);
      const val = budgetSpend[cat];
      const pct = Math.min(100, (val/limit)*100);
      const over = C.toCents(val) > C.toCents(limit);
      return `
        <div class="cat-row">
          <div class="cat-top">
            <span class="cat-name"><span class="dot" style="background:${catColor(cat)};"></span>${esc(cat)} bütçesi</span>
            <span class="cat-amt" style="${over?'color:var(--rust);':''}">${fmt(val,currency)} / ${fmt(limit,currency)}</span>
          </div>
          <div class="cat-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${esc(cat)} bütçesi"><div class="cat-fill" style="width:${pct}%;background:${over?'var(--rust)':'var(--ink)'};"></div></div>
        </div>`;
    }).join('');
    if(rows) listEl.innerHTML = rows;
  }
}

// Bütçe ve "en çok değişen" için: giderlerin kategori bazında ₺ karşılığı.
function spendByCategoryTRY(list){
  const out = {};
  list.filter(e => e.type === 'Gider').forEach(e => {
    out[e.category] = C.round2((out[e.category] || 0) + toTRY(e.amount, e.currency));
  });
  return out;
}

function monthEntriesFor(currency, ym){
  return entriesInCurrency(currency).filter(e => e.date.slice(0,7) === ym);
}

function trendHtml(currency){
  const thisYM = nowYM(), lastYM = C.prevYM(thisYM);
  const thisList = monthEntriesFor(currency, thisYM);
  const lastList = monthEntriesFor(currency, lastYM);
  const incomeThis = sumType(thisList, 'Gelir', currency);
  const expenseThis = sumType(thisList, 'Gider', currency);
  const incomeLast = sumType(lastList, 'Gelir', currency);
  const expenseLast = sumType(lastList, 'Gider', currency);
  const maxVal = Math.max(incomeThis, expenseThis, incomeLast, expenseLast, 1);
  const h = v => Math.max(2, (v/maxVal) * 96);
  const bar = (cls, v, lbl) => `<div class="trend-bar ${cls}" style="height:${h(v)}px;" role="img" aria-label="${lbl} ${fmt(v,currency)}"><span class="val">${fmt(v,currency)}</span></div>`;
  return `
    <div class="trend-chart">
      <div class="trend-group">
        <div class="trend-bars">${bar('income', incomeLast, 'Geçen ay gelir')}${bar('expense', expenseLast, 'Geçen ay gider')}</div>
        <div class="trend-label">Geçen Ay</div>
      </div>
      <div class="trend-group">
        <div class="trend-bars">${bar('income', incomeThis, 'Bu ay gelir')}${bar('expense', expenseThis, 'Bu ay gider')}</div>
        <div class="trend-label">Bu Ay</div>
      </div>
    </div>`;
}

function methodSplitHtml(currency, giderList, showLabel){
  const kart = C.sumMoney(giderList.filter(e=>e.method==='Kart'), e => e.amount);
  const nakit = C.sumMoney(giderList.filter(e=>e.method==='Nakit'), e => e.amount);
  const tot = kart + nakit;
  return `<div class="method-block">
    ${showLabel ? `<div class="section-sub">${CUR_SYMBOL[currency]} (${CUR_NAME[currency]})</div>` : ''}
    <div class="method-bar" role="img" aria-label="Kart ${fmt(kart,currency)}, nakit ${fmt(nakit,currency)}"><div class="card-part" style="width:${tot ? kart/tot*100 : 0}%"></div><div class="cash-part" style="width:${tot ? nakit/tot*100 : 0}%"></div></div>
    <div class="method-legend"><span>Kart <b>${fmt(kart,currency)}</b></span><span>Nakit <b>${fmt(nakit,currency)}</b></span></div>
  </div>`;
}

// Defterde kullanılan (ya da başlangıç bakiyesi girilmiş) yabancı para birimleri.
function foreignCurrenciesInUse(){
  const D = displayCurrency();
  return CURRENCIES.filter(c => c !== D && (entries.some(e => e.currency === c) || (settings['initialBalance' + c] || 0) !== 0));
}
// Bütçe limitleri ₺ olarak girilir; başka para biriminde bugünkü kurla gösterilir.
function budgetLimitIn(cat, D){
  const lim = budgets[cat];
  if(!(lim > 0)) return 0;
  const v = convertToday(lim, 'TRY', D);
  return v == null ? 0 : C.round2(v);
}
function spendByCategoryIn(dList){
  const out = {};
  dList.filter(e => e.type === 'Gider').forEach(e => { out[e.category] = C.round2((out[e.category] || 0) + e.amount); });
  return out;
}
function entriesInCurrency(currency){
  return currency === displayCurrency() ? displayList(entries, currency) : entries.filter(e => e.currency === currency);
}

// Bugünkü kurlar yoksa ya da eskiyse arka planda çekilir; gelince ekran yenilenir.
let todayRatesAsked = 0;
function requestTodayRates(force){
  if(typeof ensureFreshRates !== 'function') return;
  const now = Date.now();
  if(!force && now - todayRatesAsked < 60000) return;
  todayRatesAsked = now;
  const before = invRates.lastFetched;
  ensureFreshRates(force ? 0.01 : 30).then(() => {
    if(invRates.lastFetched !== before && (currentScreen === 'ozet' || currentScreen === 'hareket')) rerenderAll();
  }).catch(() => {});
}

// ---------- özet ----------
function renderSummary(){
  missingRates = new Set();
  approxConversions = new Set();
  const D = displayCurrency(), DS = CUR_SYMBOL[D];
  const list = scopedEntries();
  const foreign = foreignCurrenciesInUse();
  const hasForeign = foreign.length > 0;

  // Tüm kayıtlar gösterim para birimine (kendi günlerinin kuruyla) çevrilir.
  const dList = displayList(list, D);
  const income = sumType(dList,'Gelir',D);
  const expense = sumType(dList,'Gider',D);
  const net = C.round2(income - expense);

  // Bakiye: her para biriminin kendi bakiyesi, bugünkü kurla D'ye çevrilip toplanır.
  const closingOf = c => {
    const cl = list.filter(e => e.currency === c);
    return C.round2(openingBalance(c) + sumType(cl,'Gelir',c) - sumType(cl,'Gider',c));
  };
  const inUse = CURRENCIES.filter(c => c === D || foreign.includes(c));
  let total = 0, totalOk = true;
  inUse.forEach(c => { const v = convertToday(closingOf(c), c, D); if(v == null) totalOk = false; else total += v; });
  total = C.round2(total);

  const netEl = $('net-amount');
  const breakdownEl = $('hero-breakdown');
  $('hero-label').textContent = (hasForeign ? `Toplam bakiye (${DS} karşılığı)` : `Bakiye (${DS})`) + ' — ' + periodLabel();
  netEl.textContent = totalOk ? fmt(total, D) : 'Kur bekleniyor…';
  if(missingRates.size) requestTodayRates();
  netEl.className = 'amount ' + (total >= 0 ? 'positive' : 'negative');
  const netLine = isMonthlyView() ? `Bu dönem: <b style="color:${net>=0?'var(--green)':'var(--rust)'};">${signed(net, D)}</b>` : '';
  if(hasForeign){
    const shown = inUse.filter(c => c !== D || closingOf(c) !== 0 || list.some(e => e.currency === c));
    // ₺19.799,50 − €45,00 (araya "+ −" yazılmaz)
    const parts = shown.map((c, i) => { const v = closingOf(c), f = fmt(Math.abs(v), c);
      return i === 0 ? fmt(v, c) : (v < 0 ? ' − ' : ' + ') + f; }).join('');
    const rates = inUse.filter(c => c !== 'TRY').map(c => {
      const r = getRate(c), src = rateSource(c);
      return r ? `1 ${CUR_SYMBOL[c]} = ${r.toLocaleString('tr-TR', {maximumFractionDigits:4})} ₺${src === 'fallback' ? ' (yedek kur)' : ''}` : `${CUR_SYMBOL[c]} kuru yok`;
    }).join(' · ');
    breakdownEl.style.display = 'block';
    breakdownEl.innerHTML = `${esc(parts)}${rates ? ' · ' + esc(rates) : ''}${totalOk ? '' : ' — kur internetten alınıyor; olmazsa Ayarlar → Yedek döviz kurları'}${netLine ? '<br>' + netLine : ''}`;
  } else if(isMonthlyView()){
    breakdownEl.style.display = 'block';
    breakdownEl.innerHTML = `Devreden: <b>${fmt(openingBalance(D), D)}</b> · ${netLine}`;
  } else breakdownEl.style.display = 'none';

  $('chip-income').textContent = fmt(income, D);
  $('chip-expense').textContent = fmt(expense, D);
  const netChip = $('chip-net');
  netChip.textContent = fmt(net, D);
  netChip.style.color = net >= 0 ? '' : 'var(--rust)';

  // Para birimine göre ayrı özetler (kendi para birimlerinde).
  $('fx-summary-blocks').innerHTML = foreign.map(c => {
    const cl = list.filter(e => e.currency === c);
    const inc = sumType(cl, 'Gelir', c), exp = sumType(cl, 'Gider', c);
    const n = C.round2(inc - exp), opening = openingBalance(c), closing = C.round2(opening + n);
    return `<div class="section">
      <div class="section-title">${CUR_NAME[c]} (${CUR_SYMBOL[c]}) Özeti</div>
      <div class="chip-row">
        <div class="chip income"><div class="chip-label">Gelir</div><div class="chip-value">${fmt(inc,c)}</div></div>
        <div class="chip expense"><div class="chip-label">Gider</div><div class="chip-value">${fmt(exp,c)}</div></div>
      </div>
      <div class="section-sub" style="margin-top:8px;">Bakiye (${CUR_SYMBOL[c]}): <b style="color:var(--ink);">${fmt(closing,c)}</b></div>
      ${isMonthlyView() ? `<div class="section-sub">Devreden: <b style="color:var(--ink);">${fmt(opening,c)}</b> · Bu dönem: <b style="color:${n>=0?'var(--green)':'var(--rust)'};">${signed(n,c)}</b></div>` : ''}
    </div>`;
  }).join('');
  $('combined-box').innerHTML = '';

  // Başlıklar seçili para birimini gösterir.
  const setTitle = (sel, txt) => { const el = document.querySelector(sel); if(el) el.textContent = txt; };
  setTitle('#cat-section-try .section-title', `Kategoriye Göre Gider (${DS})`);
  setTitle('#income-cat-section-try .section-title', `Kategoriye Göre Gelir (${DS})`);
  setTitle('#needwant-section .section-title', `İhtiyaç / İstek / Tasarruf (${DS})`);
  setTitle('#trend-section-try .section-title', `Aylık Trend — Bu Ay vs Geçen Ay (${DS})`);
  setTitle('#income-alloc-section .section-title', `Gelirin Nereye Gittiği (${DS})`);

  // Ödeme yöntemi
  const giderD = dList.filter(e=>e.type==='Gider');
  const kart = C.sumMoney(giderD.filter(e=>e.method==='Kart'), e=>e.amount);
  const nakit = C.sumMoney(giderD.filter(e=>e.method==='Nakit'), e=>e.amount);
  const tot = kart + nakit;
  $('bar-card').style.width = (tot ? kart/tot*100 : 0) + '%';
  $('bar-cash').style.width = (tot ? nakit/tot*100 : 0) + '%';
  $('method-card-amt').textContent = fmt(kart, D);
  $('method-cash-amt').textContent = fmt(nakit, D);
  $('method-label-try').textContent = hasForeign ? `Tümü (${DS} karşılığı)` : `${DS} (${CUR_NAME[D]})`;
  $('method-label-try').style.display = hasForeign ? 'block' : 'none';
  $('method-foreign-blocks').innerHTML = foreign
    .map(c => methodSplitHtml(c, list.filter(e => e.currency === c && e.type === 'Gider'), true)).join('');

  // Kategoriler
  const budgetSpend = spendByCategoryIn(dList);
  renderCategoryBlock(D, giderD, 'donut-try', 'cat-list-try', 'Gider', budgetSpend);
  const gelirD = dList.filter(e=>e.type==='Gelir');
  renderCategoryBlock(D, gelirD, 'donut-gelir-try', 'cat-list-gelir-try', 'Gelir');
  $('cat-sections-foreign').innerHTML = foreign.map(c => ['Gider','Gelir'].map(t => `
    <div class="section">
      <div class="section-title">Kategoriye Göre ${t} (yalnızca ${CUR_SYMBOL[c]} kayıtları)</div>
      <div id="donut-${t}-${c}"></div><div id="cat-list-${t}-${c}"></div>
    </div>`).join('')).join('');
  foreign.forEach(c => ['Gider','Gelir'].forEach(t =>
    renderCategoryBlock(c, list.filter(e => e.currency === c && e.type === t), `donut-${t}-${c}`, `cat-list-${t}-${c}`, t)));

  renderIncomeAllocation(giderD, income, D);
  renderNeedWantChart(giderD, D);
  renderMoverInsight(D);

  // Bütçe aşım bandı
  const alertBox = $('budget-alert-box');
  if(isMonthLimitView()){
    const overCats = Object.keys(budgets).filter(cat => {
      const lim = budgetLimitIn(cat, D);
      return lim > 0 && C.toCents(budgetSpend[cat] || 0) > C.toCents(lim);
    });
    alertBox.innerHTML = overCats.length
      ? `<div class="budget-alert" role="status">⚠️ ${esc(periodLabel())} bütçe limitini aşan kategoriler: <b>${overCats.map(esc).join(', ')}</b></div>`
      : '';
  } else alertBox.innerHTML = '';

  $('trend-try').innerHTML = trendHtml(D);
  $('trend-sections-foreign').innerHTML = foreign.map(c => `
    <div class="section">
      <div class="section-title">Aylık Trend — yalnızca ${CUR_SYMBOL[c]} kayıtları</div>
      <div class="trend-legend"><span><i class="dot" style="background:var(--green);"></i>Gelir</span><span><i class="dot" style="background:var(--rust);"></i>Gider</span></div>
      ${trendHtml(c)}
    </div>`).join('');

  // Kur notu: çevrilen kayıt varsa nasıl çevrildiğini söyle.
  const convNote = $('conv-note');
  if(convNote){
    const converted = dList.some(e => e._o);
    convNote.hidden = !converted;
    convNote.textContent = converted
      ? `Farklı para birimindeki kayıtlar ${DS}'ye kendi günlerinin kuruyla çevrildi${approxConversions.size ? `; ${approxConversions.size} kaydın o günkü kuru henüz alınamadı, şimdilik bugünkü kur kullanıldı` : ''}. Bakiye bugünkü kurla hesaplanır.`
      : '';
  }
  $('chip-income-alloc').hidden = $('income-alloc-section').style.display === 'none';
  $('chip-foreign').hidden = !hasForeign;
  $('chip-foreign').textContent = foreign.map(c => CUR_SYMBOL[c]).join(' ve ') + ' kayıtları ayrı';
  document.querySelectorAll('.disp-cur button').forEach(b => b.classList.toggle('active', b.dataset.arg === D));
  renderRecentList(list);
  if(currentScreen === 'hareket') renderTxList(list);
  renderBackupReminder();
  renderAttention();
  scheduleRateFetch();
}

function txRowHtml(e, showDate){
  const tag = e.installment ? ` <span class="tx-badge">(taksit ${e.installment.index}/${e.installment.count})</span>`
    : (e.autoGenerated ? ' <span class="tx-badge">(otomatik)</span>' : '');
  const sign = e.type==='Gelir' ? '+' : '−';
  const D = displayCurrency();
  const eqv = e.currency !== D ? convertEntryAmount(e, D) : 0;
  const tryEq = e.currency !== D && eqv ? `<small class="tx-eq">≈ ${fmt(eqv, D)}</small>` : '';
  return `
      <div class="tx-row">
        <div class="tx-dot ${e.type==='Gelir'?'income':'expense'}" aria-hidden="true"></div>
        <div class="tx-main" role="button" tabindex="0" data-action="editEntry" data-arg="${esc(e.id)}" aria-label="${esc(e.desc)}, ${esc(e.type)} ${esc(fmt(e.amount, e.currency))}, ${formatDate(e.date)} — düzenle">
          <div class="tx-desc">${esc(e.desc)}${tag}</div>
          <div class="tx-meta">${showDate ? formatDate(e.date) + ' · ' : ''}${esc(e.category)} · ${esc(e.method)}</div>
        </div>
        <div class="tx-amt ${e.type==='Gelir'?'income':'expense'}">${sign}${fmt(e.amount, e.currency)}${tryEq}</div>
        <button class="tx-del" data-action="deleteEntry" data-arg="${esc(e.id)}" aria-label="${esc(e.desc)} kaydını sil">✕</button>
      </div>`;
}
function renderRecentList(list){
  const el = $('recent-list');
  if(!el) return;
  const sorted = [...list].sort((a,b) => b.date.localeCompare(a.date));
  el.innerHTML = sorted.length ? sorted.slice(0, 5).map(e => txRowHtml(e, true)).join('') : '<div class="empty-note">Bu dönemde kayıt yok.</div>';
}

// ---------- "bakmanı bekleyenler" satırı ----------
let attentionOpen = false;
function renderAttention(){
  const wrap = $('attn');
  if(!wrap) return;
  const items = [];
  const bud = $('budget-alert-box').querySelector('b');
  if(bud) { const n = bud.textContent.split(',').length; items.push(`${n} bütçe aşıldı`); }
  if($('backup-reminder-box').innerHTML.trim()) items.push(daysSinceBackup() === null ? 'yedek alınmadı' : 'yedek eski');
  const cal = $('calendar-reminder-box').querySelectorAll('.cal-reminder').length;
  if(cal) items.push(cal === 1 ? 'yaklaşan özel gün' : `${cal} yaklaşan özel gün`);
  const count = items.length;
  wrap.hidden = count === 0;
  if(!count){ attentionOpen = false; return; }
  $('attn-text').innerHTML = `<b>${count === 1 ? '1 şey' : count + ' şey'} bakmanı bekliyor:</b> ${esc(items.join(', '))}`;
  $('attn-details').hidden = !attentionOpen;
  $('attn-line').setAttribute('aria-expanded', String(attentionOpen));
  wrap.classList.toggle('open', attentionOpen);
}
function toggleAttention(){ attentionOpen = !attentionOpen; renderAttention(); }
function scrollToChart(id){
  const el = $(id);
  if(!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1200);
}
function setTxTypeFilter(t){
  $('tx-type-filter').value = t;
  [['txf-all',''],['txf-gider','Gider'],['txf-gelir','Gelir']].forEach(([id,v]) => $(id).classList.toggle('active', v === t));
  onTxFilter();
}

// ---------- son hareketler, arama ve filtre ----------
function onTxFilter(){ showAllTx = false; renderTxList(scopedEntries()); }
function txFilterState(){
  return {
    q: ($('tx-search').value || '').trim().toLocaleLowerCase('tr-TR'),
    type: $('tx-type-filter').value,
    cat: $('tx-cat-filter').value,
    all: $('tx-search-all').checked,
  };
}
function renderTxList(scoped){
  const f = txFilterState();
  // Kategori seçeneklerini güncel tut.
  const catSel = $('tx-cat-filter');
  const cats = Array.from(new Set(entries.map(e => e.category))).sort((a,b) => a.localeCompare(b, 'tr'));
  const prev = catSel.value;
  catSel.innerHTML = '<option value="">Kategori: tümü</option>' + optionsHtml(cats, prev);
  if(prev && !cats.includes(prev)) catSel.value = '';

  const filtering = !!(f.q || f.type || f.cat);
  let base = (f.all && filtering) ? entries : scoped;
  if(f.type) base = base.filter(e => e.type === f.type);
  if(f.cat) base = base.filter(e => e.category === f.cat);
  if(f.q){
    const qNum = C.parseNumber(f.q);
    base = base.filter(e => {
      if(e.desc.toLocaleLowerCase('tr-TR').includes(f.q) || e.category.toLocaleLowerCase('tr-TR').includes(f.q)) return true;
      if(isFinite(qNum) && Math.abs(e.amount - qNum) < 0.005) return true;
      return String(e.amount).includes(f.q.replace(',', '.'));
    });
  }
  const sorted = [...base].sort((a,b) => b.date.localeCompare(a.date) || 0);
  const LIMIT = 40;
  const recent = showAllTx ? sorted : sorted.slice(0, LIMIT);
  const noteEl = $('tx-period-note');
  if(noteEl) noteEl.textContent = (f.all && filtering) ? 'Tüm zamanlar' : `${periodLabel()} · dönemi Özet'in üstünden değiştirebilirsin`;
  const summaryEl = $('tx-filter-summary');
  if(filtering){
    const parts = CURRENCIES.map(c => {
      const inc = sumType(base, 'Gelir', c), exp = sumType(base, 'Gider', c);
      return (inc || exp) ? `${CUR_SYMBOL[c]}: +${fmt(inc,c).slice(1)} / −${fmt(exp,c).slice(1)}` : '';
    }).filter(Boolean).join(' · ');
    summaryEl.textContent = `${sorted.length} kayıt bulundu${parts ? ' · ' + parts : ''}`;
  } else summaryEl.textContent = '';

  const txListEl = $('tx-list');
  if(recent.length === 0){
    txListEl.innerHTML = `<div class="empty-note">${filtering ? 'Aramana uyan kayıt yok.' : 'Bu dönemde kayıt yok.'}</div>`;
  } else {
    // Güne göre grupla; her günün yanında o günün toplamı.
    const days = [];
    recent.forEach(e => { const last = days[days.length - 1]; if(last && last.date === e.date) last.items.push(e); else days.push({ date: e.date, items: [e] }); });
    txListEl.innerHTML = days.map(d => {
      const D = displayCurrency();
      const dl = displayList(d.items, D);
      const dn = C.round2(sumType(dl,'Gelir',D) - sumType(dl,'Gider',D));
      const tot = (dl.some(e => e._o) ? '≈ ' : '') + (dn >= 0 ? '+' : '−') + fmt(Math.abs(dn), D);
      const dt = C.parseISO(d.date);
      const label = dt ? dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }) : d.date;
      return `<div class="tx-day"><span>${esc(label)}</span><span>${esc(tot)}</span></div>${d.items.map(e => txRowHtml(e, false)).join('')}`;
    }).join('');
  }
  const toggleEl = $('tx-toggle');
  if(sorted.length > LIMIT){
    toggleEl.style.display = 'block';
    toggleEl.textContent = showAllTx ? 'Daha Az Göster' : `Tümünü Gör (${sorted.length})`;
  } else toggleEl.style.display = 'none';
}
function toggleShowAllTx(){ showAllTx = !showAllTx; renderTxList(scopedEntries()); }
function toggleCategoryDetail(type, currency, cat){
  const key = `${type}:${currency}:${cat}`;
  expandedCategoryDetail = (expandedCategoryDetail === key) ? null : key;
  renderSummary();
}

function buildCategoryTrendChart(cat, type, currency){
  const months = [];
  for(let i = 5; i >= 0; i--){
    const ym = C.addMonthsYM(nowYM(), -i);
    const d = new Date(Number(ym.slice(0,4)), Number(ym.slice(5,7))-1, 1);
    months.push({ ym, label: d.toLocaleDateString('tr-TR', {month:'short'}) });
  }
  const src = entriesInCurrency(currency);
  const totals = months.map(({ym}) => C.sumMoney(src.filter(e => e.category === cat && e.type === type && e.date.slice(0,7) === ym), e => e.amount));
  const maxVal = Math.max(...totals, 1);
  const color = catColor(cat);
  const bars = totals.map((v, i) => `<div class="cat-trend-col">
      <div class="cat-trend-bar" style="height:${Math.max(2, (v/maxVal) * 44)}px;background:${color};" title="${esc(fmt(v,currency))}"></div>
      <div class="cat-trend-lbl">${esc(months[i].label)}</div>
    </div>`).join('');
  return `<div class="cat-trend"><div class="cat-trend-title">Son 6 ay</div><div class="cat-trend-bars">${bars}</div></div>`;
}

function renderIncomeAllocation(giderTRY, incomeTRY, cur){
  cur = cur || 'TRY';
  const el = $('income-alloc-chart');
  const sectionEl = $('income-alloc-section');
  if(currentScope === 'month' || incomeTRY <= 0){ sectionEl.style.display = 'none'; return; }
  sectionEl.style.display = 'block';
  const catEntries = categoryTotals(giderTRY);
  const spentTotal = C.sumMoney(catEntries, x => x[1]);
  const leftover = C.round2(incomeTRY - spentTotal);
  const data = catEntries.map(([cat,val]) => ({ value: val, color: catColor(cat), label: cat }));
  if(leftover > 0) data.push({ value: leftover, color: '#2E5B8A', label: 'Harcanmayan (Net Tasarruf)' });
  const svg = buildDonut(data, 140, 20, 'Gelirin Tamamı', fmt(incomeTRY, cur));
  const legend = data.map(d => `
    <div class="legend-row">
      <span class="legend-dot" style="background:${d.color};"></span>
      <span class="lbl">${esc(d.label)} <span style="color:var(--ink-soft);">· gelirin %${(d.value/incomeTRY*100).toFixed(1)}'i</span></span>
      <span class="amt">${fmt(d.value,cur)}</span>
    </div>`).join('');
  const note = leftover < 0 ? `<div class="fetch-warning" style="margin-top:10px;">Bu dönemde gelirinden ${fmt(Math.abs(leftover),cur)} fazla harcamışsın — negatif tasarruf.</div>` : '';
  el.innerHTML = `<div class="donut-wrap">${svg}<div class="donut-legend">${legend}</div></div>${note}`;
}

function renderNeedWantChart(giderTRY, cur){
  cur = cur || 'TRY';
  const el = $('needwant-chart');
  const sectionEl = $('needwant-section');
  const totals = { "İhtiyaç": 0, "İstek": 0, "Tasarruf": 0 };
  giderTRY.forEach(e => {
    const t = e.needWant || defaultNeedWant(e.category);
    totals[t] = C.round2((totals[t] || 0) + e.amount);
  });
  const grand = C.sumMoney(NEED_WANT_TYPES.map(t => totals[t]));
  if(grand <= 0){ sectionEl.style.display = 'none'; return; }
  sectionEl.style.display = 'block';
  const data = NEED_WANT_TYPES.filter(t => totals[t] > 0).map(t => ({ label: t, value: totals[t], color: NEED_WANT_COLORS[t] }));
  const svg = buildDonut(data, 140, 20, 'Toplam', fmt(grand, cur));
  const legend = data.map(d => `
    <div class="legend-row">
      <span class="legend-dot" style="background:${d.color};"></span>
      <span class="lbl">${d.label} <span style="color:var(--ink-soft);">· ${(d.value/grand*100).toFixed(0)}%</span></span>
      <span class="amt">${fmt(d.value,cur)}</span>
    </div>`).join('');
  el.innerHTML = `<div class="donut-wrap">${svg}<div class="donut-legend">${legend}</div></div>`;
}

// Bu ay ile geçen ay arasında en çok değişen gider kategorisi (tüm para birimleri ₺ karşılığıyla).
function renderMoverInsight(cur){
  cur = cur || displayCurrency();
  const el = $('mover-insight');
  const thisYM = nowYM(), lastYM = C.prevYM(thisYM);
  const thisTotals = spendByCategoryIn(displayList(entries.filter(e => e.date.slice(0,7) === thisYM), cur));
  const lastTotals = spendByCategoryIn(displayList(entries.filter(e => e.date.slice(0,7) === lastYM), cur));
  const allCats = new Set([...Object.keys(thisTotals), ...Object.keys(lastTotals)]);
  let best = null;
  allCats.forEach(cat => {
    const t = thisTotals[cat] || 0, l = lastTotals[cat] || 0, diff = C.round2(t - l);
    if(!best || Math.abs(diff) > Math.abs(best.diff)) best = { cat, t, l, diff };
  });
  if(!best || Math.abs(best.diff) < 1){ el.innerHTML = ''; return; }
  const pct = best.l > 0 ? (best.diff/best.l*100) : null;
  const isIncrease = best.diff > 0;
  const pctText = pct === null ? ' (yeni)' : ` (${isIncrease?'+':''}${pct.toFixed(0)}%)`;
  el.innerHTML = `
    <div class="mover-card">
      <div class="mover-title">Ayın En Çok Değişen Kategorisi — geçen aya göre (${CUR_SYMBOL[cur]} karşılığı)</div>
      <div class="mover-body">
        <span class="mover-cat">${isIncrease ? '📈' : '📉'} ${esc(best.cat)}</span>
        <span class="mover-change" style="color:${isIncrease?'var(--rust)':'var(--green)'};">${signed(best.diff,cur)}${pctText}</span>
      </div>
    </div>`;
}

// ---------- yedek hatırlatması ----------
function daysSinceBackup(){
  const iso = S.load(S.KEYS.lastBackup, null);
  if(!iso) return null;
  const d = new Date(iso);
  if(isNaN(d)) return null;
  return C.daysBetween(C.localISO(d), todayISO());
}
function renderBackupReminder(){
  renderBackupReminderBox();
  renderAttention();
}
function renderBackupReminderBox(){
  const box = $('backup-reminder-box');
  if(!box) return;
  if(entries.length < 5){ box.innerHTML = ''; return; }
  const days = daysSinceBackup();
  const limit = settings.backupReminderDays || 14;
  if(days !== null && days < limit){ box.innerHTML = ''; return; }
  const snoozeUntil = S.load(S.PREFIX + 'backup_snooze', null);
  if(snoozeUntil && snoozeUntil >= todayISO()){ box.innerHTML = ''; return; }
  const msg = days === null ? 'Henüz hiç yedek almadın.' : `Son yedeğin ${days} gün önce.`;
  box.innerHTML = `<div class="backup-reminder" role="status">💾 ${msg} Kayıtların yalnızca bu telefonda duruyor; bir yedek alıp telefonun dışında sakla.<br>
    <button class="reminder-btn" data-action="exportData">Şimdi yedek al</button><button class="reminder-btn" data-action="snoozeBackupReminder">3 gün sonra hatırlat</button></div>`;
}
function snoozeBackupReminder(){
  const d = new Date(); d.setDate(d.getDate() + 3);
  S.save(S.PREFIX + 'backup_snooze', C.localISO(d));
  renderBackupReminder();
}

// ---------- Ayarlar ----------
async function renderAyarlar(){
  renderLastBackupNote();
  ['TRY','EUR','USD'].forEach(c => { $('f-initbal-' + c.toLowerCase()).value = numIn(settings['initialBalance' + c]); });
  $('f-fallback-eur').value = numIn(settings.fallbackRates && settings.fallbackRates.eur);
  $('f-fallback-usd').value = numIn(settings.fallbackRates && settings.fallbackRates.usd);
  const rc = reportCurrency();
  ['try','eur','usd'].forEach(c => $('report-cur-' + c).classList.toggle('active', rc === c.toUpperCase()));
  $('backup-reminder-days').value = String(settings.backupReminderDays || 14);
  $('theme-select').value = settings.theme || 'auto';
  $('auto-stock-prices').checked = settings.autoStockPrices !== false;
  $('app-version').textContent = APP_VERSION;
  renderRatesStatus();
  renderCustomCatList();
  renderBudgetList();
  $('budget-cat-select').innerHTML = optionsHtml(allGiderKategorileri());
  renderRecurringForm();
  renderRecurringList();
  renderLockStatus();
  renderSnapshotList();
  const v1 = S.load(S.KEYS.v1Imported, null);
  $('v1-import-note').textContent = v1 ? `Son kopyalama: ${formatDateTime(v1)}` : '';
  renderSettingValues();
  const st = await S.persistStatus();
  const pn = $('persist-note');
  pn.textContent = st === 'granted' ? '✓ Tarayıcı bu uygulamanın verisini kalıcı olarak saklıyor (yer açmak için kendiliğinden silmez).'
    : st === 'not-granted' ? 'Tarayıcı kalıcı saklamayı henüz onaylamadı. Uygulamayı ana ekrana eklemek ve düzenli yedek almak riski azaltır.'
    : '';
}
// Ayarlar listesinde her satırın yanında o ayarın durumu yazar.
function renderSettingValues(){
  const v1 = S.load(S.KEYS.v1Imported, null);
  const set = (id, txt, cls) => { const el = $(id); if(!el) return; el.textContent = txt; el.className = 'set-val' + (cls ? ' ' + cls : ''); };
  const days = daysSinceBackup();
  set('sv-backup', days === null ? 'hiç alınmadı' : days === 0 ? 'bugün alındı' : `${days} gün önce`, days === null || days >= (settings.backupReminderDays || 14) ? 'warn' : '');
  set('sv-snap', '', '');
  set('sv-v1', v1 ? 'yapıldı' : '', v1 ? 'ok' : '');
  const nb = Object.keys(budgets).filter(k => budgets[k] > 0).length;
  set('sv-budgets', nb ? `${nb} kategori` : 'yok');
  set('sv-rec', recurring.length ? recurring.slice(0, 2).map(r => r.desc).join(', ') + (recurring.length > 2 ? ` +${recurring.length - 2}` : '') : 'yok');
  const nc = customCategories.gider.length + customCategories.gelir.length;
  set('sv-cats', nc ? `${nc} özel` : 'yok');
  const ib = ['TRY','EUR','USD'].filter(c => settings['initialBalance' + c]).map(c => fmt(settings['initialBalance' + c], c).replace(/,00$/, ''));
  set('sv-initbal', ib.join(' · ') || 'girilmedi');
  const rc = reportCurrency();
  set('sv-report', `${CUR_SYMBOL[rc]} ${rc === 'TRY' ? 'TL' : rc}`);
  set('sv-rates', 'kur alınamazsa');
  set('sv-theme', ({ auto: 'telefona göre', light: 'açık', dark: 'koyu' })[settings.theme || 'auto']);
  set('sv-lock', S.load(S.KEYS.lock, null) ? 'açık' : 'kapalı');
  set('sv-stock', settings.autoStockPrices !== false ? 'otomatik' : 'elle');
}
function renderRatesStatus(){
  const el = $('rates-status');
  if(!el) return;
  const parts = ['USD','EUR'].map(c => {
    const r = getRate(c), src = rateSource(c);
    if(!r) return `${c}: kur yok`;
    return `${c}: ${r.toLocaleString('tr-TR', {maximumFractionDigits:4})} ₺ (${src === 'live' ? 'Yatırım ekranındaki kur' : 'yedek kur'})`;
  });
  el.textContent = 'Şu an kullanılan: ' + parts.join(' · ') + (invRates.lastFetched ? ` · son güncelleme ${formatDateTime(invRates.lastFetched)}` : '');
}
function saveFallbackRates(){
  const e = C.parseNumber($('f-fallback-eur').value), u = C.parseNumber($('f-fallback-usd').value);
  settings.fallbackRates = { eur: e > 0 ? e : null, usd: u > 0 ? u : null };
  if(persistSettings()) UI.toast('Yedek kurlar kaydedildi');
  renderRatesStatus();
}
function saveBackupReminderDays(){
  settings.backupReminderDays = Number($('backup-reminder-days').value) || 14;
  persistSettings();
}
function saveAutoStockPrices(){
  settings.autoStockPrices = $('auto-stock-prices').checked;
  persistSettings();
}

function renderBudgetList(){
  setTimeout(renderSettingValues, 0);
  const el = $('budget-list');
  const setCats = Object.keys(budgets).filter(cat => budgets[cat] > 0);
  if(setCats.length === 0){ el.innerHTML = '<div class="empty-note">Henüz limit belirlenmedi.</div>'; return; }
  el.innerHTML = setCats.map(cat => `
    <div class="budget-item">
      <span class="lbl-text">${esc(cat)}</span>
      <span style="font-family:'Fraunces',serif;font-weight:500;color:var(--ink);margin-right:8px;">${fmt(budgets[cat],'TRY')}</span>
      <button class="tx-del" data-action="removeCategoryBudget" data-arg="${esc(cat)}" aria-label="${esc(cat)} limitini kaldır">✕</button>
    </div>`).join('');
}
function setCategoryBudget(){
  const cat = $('budget-cat-select').value;
  const val = C.parseNumber($('budget-cat-amount').value);
  if(!(val > 0)){ $('budget-cat-amount').focus(); return; }
  budgets[cat] = C.round2(val);
  persistBudgets();
  $('budget-cat-amount').value = '';
  renderBudgetList();
  UI.toast(`${cat} için limit belirlendi`);
}
function removeCategoryBudget(cat){
  withUndo('Limit kaldırıldı', () => { delete budgets[cat]; persistBudgets(); renderBudgetList(); });
}
function saveInitialBalance(){
  CURRENCIES.forEach(c => {
    const v = C.parseNumber($('f-initbal-' + c.toLowerCase()).value);
    settings['initialBalance' + c] = isFinite(v) ? C.round2(v) : 0;
  });
  if(persistSettings()) UI.toast('Başlangıç bakiyesi kaydedildi');
}
function setReportCurrency(cur){
  if(!CURRENCIES.includes(cur)) return;
  settings.reportCurrency = cur;
  persistSettings();
  ['try','eur','usd'].forEach(c => $('report-cur-' + c).classList.toggle('active', cur === c.toUpperCase()));
  document.querySelectorAll('.disp-cur button').forEach(b => b.classList.toggle('active', b.dataset.arg === cur));
  renderSettingValues();
  rerenderAll();
  if(cur !== 'TRY') requestTodayRates();
  if(currentScreen !== 'ayarlar') UI.toast(`Tutarlar artık ${CUR_SYMBOL[cur]} olarak gösteriliyor`);
}

// ---------- tekrarlayan kayıt formu ----------
let currentRecType = 'Gider', currentRecCurrency = 'TRY', currentRecMethod = 'Kart', editingRecId = null;
function setRecType(t){
  currentRecType = t;
  $('rec-type-gider').classList.toggle('active', t==='Gider');
  $('rec-type-gelir').classList.toggle('active', t==='Gelir');
  const sel = $('rec-category'), prev = sel.value;
  sel.innerHTML = optionsHtml(t === 'Gider' ? allGiderKategorileri() : allGelirKategorileri(), prev);
  if(!editingRecId) $('rec-save-btn').className = 'save-btn ' + (t === 'Gider' ? 'expense' : 'income');
}
function setRecCurrency(c){
  currentRecCurrency = c;
  CURRENCIES.forEach(k => $('rec-cur-' + k.toLowerCase()).classList.toggle('active', c === k));
}
function setRecMethod(m){
  currentRecMethod = m;
  $('rec-method-kart').classList.toggle('active', m==='Kart');
  $('rec-method-nakit').classList.toggle('active', m==='Nakit');
}
function renderRecurringForm(){
  const daySel = $('rec-day');
  if(!daySel.options.length){
    let html = '';
    for(let d = 1; d <= 31; d++) html += `<option value="${d}">${d}.</option>`;
    html += '<option value="0">Ayın son günü</option>';
    daySel.innerHTML = html;
  }
  setRecType(currentRecType);
}
function recDayLabel(t){ return t.day === 0 ? 'ayın son günü' : `her ayın ${t.day}. günü`; }
function renderRecurringList(){
  setTimeout(renderSettingValues, 0);
  const el = $('recurring-list');
  if(recurring.length === 0){ el.innerHTML = '<div class="empty-note">Henüz tekrarlayan kayıt eklenmedi.</div>'; return; }
  el.innerHTML = recurring.map(t => {
    const ended = t.endMonth && t.endMonth < nowYM();
    return `
    <div class="rec-item">
      <div class="rec-main" role="button" tabindex="0" data-action="editRecurring" data-arg="${esc(t.id)}" aria-label="${esc(t.desc)} — düzenle">
        <div class="rec-desc">${esc(t.desc)} <span class="tx-badge">(${t.type}${ended ? ', bitti' : ''})</span></div>
        <div class="rec-meta">${esc(t.category)} · ${recDayLabel(t)} · ${esc(t.method)}${t.endMonth ? ` · ${esc(t.endMonth)} ayına kadar` : ''}</div>
      </div>
      <div class="rec-amt" style="color:${t.type==='Gelir'?'var(--green)':'var(--ink)'}">${fmt(t.amount, t.currency)}</div>
      <button class="tx-del" data-action="deleteRecurring" data-arg="${esc(t.id)}" aria-label="${esc(t.desc)} tekrarlayan kaydını sil">✕</button>
    </div>`;
  }).join('');
}
function resetRecurringForm(){
  editingRecId = null;
  $('rec-desc').value = ''; $('rec-amount').value = ''; $('rec-day').value = '1'; $('rec-end').value = '';
  $('rec-edit-banner').style.display = 'none';
  $('rec-save-btn').textContent = 'Tekrarlayan Kayıt Ekle';
  setRecType(currentRecType);
}
function editRecurring(id){
  const t = recurring.find(x => x.id === id);
  if(!t) return;
  editingRecId = id;
  setRecType(t.type); setRecCurrency(t.currency); setRecMethod(t.method);
  $('rec-desc').value = t.desc; $('rec-category').value = t.category;
  $('rec-amount').value = numIn(t.amount); $('rec-day').value = String(t.day); $('rec-end').value = t.endMonth || '';
  $('rec-edit-banner').style.display = 'flex';
  $('rec-save-btn').textContent = 'Değişiklikleri Kaydet';
  $('rec-save-btn').className = 'save-btn neutral';
  $('recurring-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function cancelRecurringEdit(){ resetRecurringForm(); }
function saveRecurring(){
  const desc = C.cleanText($('rec-desc').value);
  const amount = C.parseNumber($('rec-amount').value);
  const day = parseInt($('rec-day').value, 10);
  const endMonth = $('rec-end').value || null;
  if(!desc){ $('rec-desc').focus(); return; }
  if(!(amount > 0)){ $('rec-amount').focus(); return; }
  if(endMonth && !C.isValidYM(endMonth)){ $('rec-end').focus(); return; }
  const fields = { desc, category: $('rec-category').value, type: currentRecType, currency: currentRecCurrency,
    method: currentRecMethod, amount: C.round2(amount), day: Number.isInteger(day) ? day : 1, endMonth };
  if(editingRecId){
    const t = recurring.find(x => x.id === editingRecId);
    if(t) Object.assign(t, fields);
    persistRecurring();
    UI.toast('Tekrarlayan kayıt güncellendi (önceden eklenen kayıtlar değişmedi)');
  } else {
    recurring.push({ id: uid(), ...fields, startMonth: nowYM(), lastGenMonth: null });
    persistRecurring();
    const n = processRecurring();
    if(!n) UI.toast('Tekrarlayan kayıt eklendi');
  }
  resetRecurringForm();
  renderRecurringList();
}
function deleteRecurring(id){
  withUndo('Tekrarlayan kayıt silindi (önceki kayıtlar defterde kaldı)', () => {
    recurring = recurring.filter(t => t.id !== id);
    if(editingRecId === id) resetRecurringForm();
    persistRecurring(); renderRecurringList();
  });
}

// ---------- yedekleme ----------
function renderLastBackupNote(){
  setTimeout(renderSettingValues, 0);
  const el = $('last-backup-note');
  if(!el) return;
  const iso = S.load(S.KEYS.lastBackup, null);
  if(!iso){
    el.textContent = 'Henüz yedek almadın.';
    el.style.color = 'var(--rust)';
    return;
  }
  const days = daysSinceBackup();
  const when = days <= 0 ? 'bugün' : days === 1 ? 'dün' : `${days} gün önce`;
  el.textContent = `Son yedek: ${when} (${formatDateTime(iso)}).`;
  el.style.color = days >= (settings.backupReminderDays || 14) ? 'var(--rust)' : 'var(--ink-soft)';
}

// Dosyayı paylaşım menüsüyle (Drive, iCloud, e-posta…) ya da indirme olarak verir.
async function deliverFile(filename, mime, text){
  const blob = new Blob([text], { type: mime });
  try{
    const file = new File([blob], filename, { type: mime });
    if(navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)){
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  }catch(e){
    if(e && e.name === 'AbortError') return 'cancelled';
    // paylaşım desteklenmiyorsa indirmeye geçilir
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

async function exportData(){
  const payload = { app: 'hesap-defteri-v2', version: C.BACKUP_VERSION, exportedAt: new Date().toISOString(), ...stateObject(), invRates };
  const res = await deliverFile(`hesap-defteri-v2-yedek-${todayISO()}.json`, 'application/json', JSON.stringify(payload, null, 2));
  if(res === 'cancelled'){ UI.toast('Yedek alınmadı'); return; }
  S.save(S.KEYS.lastBackup, new Date().toISOString());
  renderLastBackupNote();
  renderBackupReminder();
  UI.toast(res === 'shared' ? 'Yedek paylaşıldı' : 'Yedek indirildi');
}
async function exportCSV(){
  if(entries.length === 0){ UI.toast('Dışa aktarılacak kayıt yok'); return; }
  const res = await deliverFile(`hesap-defteri-v2-kayitlar-${todayISO()}.csv`, 'text/csv;charset=utf-8', C.entriesToCSV(entries));
  if(res !== 'cancelled') UI.toast('CSV dosyası hazır (Excel\'de açılabilir)');
}

function describeCounts(c){
  return [`${c.entries} kayıt`, c.recurring ? `${c.recurring} tekrarlayan` : '', c.invFx ? `${c.invFx} döviz/altın` : '',
    c.invPositions ? `${c.invPositions} hisse/fon` : '', c.invDividends ? `${c.invDividends} temettü` : '',
    c.calendarEvents ? `${c.calendarEvents} özel gün` : ''].filter(Boolean).join(', ');
}

// Doğrulanmış veriyi mevcut verinin yerine koyar; önce mevcut veri kopyalanır.
async function replaceAllWith(result, label){
  const issues = result.issues.slice(0, 6).map(x => '• ' + x).join('\n');
  const msg = `${label} içinde ${describeCounts(result.counts)} var.` +
    (result.skipped ? `\n\n${result.skipped} öğe hatalı olduğu için alınmayacak:\n${issues}${result.skipped > 6 ? '\n…' : ''}` : '') +
    (hasAnyData() ? `\n\nBu cihazdaki v2 verilerinin (${entries.length} kayıt) yerine geçecek. Mevcut veri önce otomatik kopyalanır; istersen geri dönebilirsin.` : '');
  const ok = await UI.form({ title: 'Verileri yükle', message: msg, fields: [], submitLabel: 'Yükle', danger: hasAnyData() });
  if(!ok) return false;
  const before = snapshotState();
  let snapOk = true;
  if(hasAnyData()){
    try{ await S.addSnapshot('Geri yüklemeden önce', stateObject(), `${entries.length} kayıt`); }
    catch(e){ snapOk = false; }
    if(!snapOk){
      const go = await UI.confirm('Kopya alınamadı', 'Mevcut verinin otomatik kopyası alınamadı. Yine de devam etmek istiyor musun? (Önce "Yedek Al" ile dosya almanı öneririm.)', 'Devam et', true);
      if(!go) return false;
    }
  }
  applyState(result.data);
  persistAll();
  processRecurring();
  rerenderAll();
  S.save(S.KEYS.lastSnapshotDay, null);
  setTimeout(dailySnapshot, 500);
  UI.toast('Veriler yüklendi', { actionLabel: 'Geri al', onAction: () => { if(restoreStateJSON(before)) UI.toast('Önceki veriler geri getirildi'); } });
  return true;
}

function importData(ev){
  const input = ev && ev.target ? ev.target : $('import-file');
  const file = input.files && input.files[0];
  if(!file) return;
  if(file.size > 20 * 1024 * 1024){ UI.toast('Dosya çok büyük'); input.value = ''; return; }
  const reader = new FileReader();
  reader.onload = async () => {
    input.value = '';
    let data;
    try{ data = JSON.parse(reader.result); }
    catch(e){ await UI.form({ title: 'Dosya okunamadı', message: 'Seçilen dosya geçerli bir JSON yedeği değil.', fields: [], choices: [], cancelLabel: 'Kapat' }); return; }
    const r = C.validateBackup(data, { uid, currentYM: nowYM() });
    if(!r.ok){ await UI.form({ title: 'Yedek yüklenemedi', message: r.error, fields: [], choices: [], cancelLabel: 'Kapat' }); return; }
    await replaceAllWith(r, 'Yedek dosyası');
  };
  reader.onerror = () => { input.value = ''; UI.toast('Dosya okunamadı'); };
  reader.readAsText(file);
}

async function importFromV1(){
  const raw = S.readV1();
  if(!raw){
    $('v1-import-note').textContent = 'Bu tarayıcıda eski uygulamaya ait veri bulunamadı. Eski uygulamada Ayarlar → Dışa Aktar ile yedek alıp burada "Yedekten Geri Yükle" ile yükleyebilirsin.';
    return;
  }
  const r = C.validateBackup(raw, { uid, currentYM: nowYM() });
  if(!r.ok){ UI.toast(r.error); return; }
  if(await replaceAllWith(r, 'Eski uygulama')){
    S.save(S.KEYS.v1Imported, new Date().toISOString());
    if(currentScreen === 'ayarlar') renderAyarlar();
  }
}

// ---------- otomatik kopyalar ----------
async function dailySnapshot(){
  if(!hasAnyData()) return;
  const today = todayISO();
  if(S.load(S.KEYS.lastSnapshotDay, null) === today) return;
  try{
    await S.addSnapshot('Günlük otomatik kopya', stateObject(), `${entries.length} kayıt`);
    S.save(S.KEYS.lastSnapshotDay, today);
  }catch(e){ /* IndexedDB yoksa sessizce geçilir; dosya yedeği yine çalışır */ }
}
async function takeSnapshotNow(){
  try{
    await S.addSnapshot('Elle alınan kopya', stateObject(), `${entries.length} kayıt`);
    UI.toast('Kopya alındı');
  }catch(e){ UI.toast('Kopya alınamadı: bu tarayıcı desteklemiyor olabilir'); }
  renderSnapshotList();
}
async function renderSnapshotList(){
  const el = $('snapshot-list');
  if(!el) return;
  let list = [];
  try{ list = await S.listSnapshots(); }catch(e){ el.innerHTML = '<div class="empty-note">Bu tarayıcıda otomatik kopya desteklenmiyor.</div>'; return; }
  if(list.length === 0){ el.innerHTML = '<div class="empty-note">Henüz kopya yok.</div>'; return; }
  el.innerHTML = list.map(s => `
    <div class="snap-row">
      <div class="snap-main"><div>${esc(s.reason)}</div><div class="snap-meta">${formatDateTime(s.createdAt)} · ${esc(s.summary)}</div></div>
      <button class="mini-btn" data-action="restoreSnapshot" data-arg="${s.id}">Geri yükle</button>
    </div>`).join('');
}
async function restoreSnapshot(id){
  const data = await S.getSnapshot(Number(id));
  if(!data){ UI.toast('Kopya bulunamadı'); return; }
  const r = C.validateBackup(data, { uid, currentYM: nowYM() });
  if(!r.ok){ UI.toast(r.error); return; }
  await replaceAllWith(r, 'Bu kopya');
  renderSnapshotList();
}

// ---------- depolama hatası bandı ----------
function onStorageError(err){
  const el = $('storage-error');
  if(!err){ el.hidden = true; el.innerHTML = ''; return; }
  const full = err && (err.name === 'QuotaExceededError' || /quota/i.test(String(err.message)));
  el.innerHTML = `<b>Son değişiklik kaydedilemedi.</b> ${full ? 'Tarayıcının bu uygulamaya ayırdığı depolama alanı dolu.' : 'Tarayıcı veriyi yazmaya izin vermedi (gizli sekme olabilir).'} Uygulamayı kapatmadan önce yedek al.<br>
    <button class="banner-btn" data-action="exportData">Hemen yedek al</button><button class="banner-btn" data-action="dismissStorageError">Kapat</button>`;
  el.hidden = false;
}
function dismissStorageError(){ $('storage-error').hidden = true; }
