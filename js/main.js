/*
 * Hesap Defteri v2 — açılış: eylem kaydı, tema, uygulama kilidi,
 * service worker, çevrimdışı göstergesi.
 */
'use strict';

// ---------- eylemler (data-action ile çağrılabilecek fonksiyonlar) ----------
UI.register({
  // gezinme ve özet
  showScreen, setScope, onMonthPick, onYearPick, toggleShowAllTx, toggleCategoryDetail, onTxFilter,
  editEntry, deleteEntry, snoozeBackupReminder, dismissStorageError,
  toggleAttention, scrollToChart, setTxTypeFilter, pickCategoryChip, showAllCategories, updateEkleSummary,
  // ekle
  setType, setNeedWant, setMethod, setCurrencyEntry, onCategoryChanged, saveEntry, cancelEdit,
  // ayarlar
  setReportCurrency, exportData, exportCSV, importData, importFromV1, takeSnapshotNow, restoreSnapshot,
  saveBackupReminderDays, saveInitialBalance, saveFallbackRates, setCustomCatType, addCustomCategory,
  removeCustomCategory, setCategoryBudget, removeCategoryBudget,
  setRecType, setRecCurrency, setRecMethod, saveRecurring, editRecurring, deleteRecurring, cancelRecurringEdit,
  saveTheme, setupLock, removeLock, lockNow, saveAutoStockPrices,
  // yatırım
  openAddSheet, closeAddSheet, setSheetType,
  setInvestTab, fetchLiveRates: () => fetchLiveRates(false), onRateInput, saveGoldPrices,
  setFxType, setFxCurrency, addFxHolding, sellFxHolding, deleteFxHolding, onFxFormInput, onPosFormInput,
  setPosClass, setPosCurrency, setPosLedger, addPosition, updatePositionPrice, tryFetchPositionPrice,
  buyMorePosition, sellPosition, deletePosition,
  setDivCurrency, setDivLedger, addDividend, deleteDividend,
  setCalcMode, renderFundCalc, saveSavingsGoal, renderSavings, renderInvestTotals,
  addCalendarEvent, addToCalendarSaved, deleteCalendarEvent,
  // diğer
  promptInstall, dismissIosHint,
});

// ---------- tema ----------
const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function applyTheme(){
  const pref = settings.theme || 'auto';
  const dark = pref === 'dark' || (pref === 'auto' && darkQuery && darkQuery.matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content', dark ? '#0A1412' : '#16302B');
}
function saveTheme(){
  setTimeout(renderSettingValues, 0);
  settings.theme = $('theme-select').value;
  persistSettings();
  applyTheme();
  if(currentScreen === 'ozet') renderSummary();
}
if(darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);

// ---------- uygulama kilidi (PIN) ----------
// PIN, rastgele tuzla SHA-256 özetinin içinde saklanır; PIN'in kendisi saklanmaz.
// Bu, telefonu eline alan birine karşı bir perdedir; veriler şifrelenmez.
const LOCK_AFTER_MS = 60 * 1000;
let hiddenAt = null;
let lockFails = 0, lockWaitUntil = 0;

function lockConfig(){ return S.load(S.KEYS.lock, null); }
function bytesToHex(buf){ return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join(''); }
async function hashPin(pin, salt){
  const data = new TextEncoder().encode(salt + ':' + pin);
  return bytesToHex(await crypto.subtle.digest('SHA-256', data));
}
function renderLockStatus(){
  setTimeout(renderSettingValues, 0);
  const cfg = lockConfig();
  $('lock-status').textContent = cfg ? '✓ PIN kilidi açık.' : 'PIN kilidi kapalı.';
  $('lock-set-btn').textContent = cfg ? 'PIN\'i Değiştir' : 'PIN Belirle';
  $('lock-remove-btn').hidden = !cfg;
  $('lock-now-btn').hidden = !cfg;
}
async function setupLock(){
  if(!(window.crypto && crypto.subtle)){ UI.toast('Bu tarayıcı PIN kilidini desteklemiyor'); return; }
  const r = await UI.form({
    title: 'PIN belirle',
    message: 'PIN\'i unutursan uygulamaya giremezsin. Bunun için önce bir yedek alıp telefonun dışında saklamanı öneririm; yedeği yeni bir tarayıcıda geri yükleyebilirsin.',
    fields: [
      { name: 'pin', label: 'PIN (4–12 rakam)', type: 'password' },
      { name: 'pin2', label: 'PIN\'i tekrar yaz', type: 'password' },
    ],
    submitLabel: 'Kilidi Aç',
    validate: v => !/^\d{4,12}$/.test(v.pin || '') ? 'PIN 4 ile 12 rakam arasında olmalı' : v.pin !== v.pin2 ? 'İki PIN aynı değil' : null,
  });
  if(!r) return;
  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  S.save(S.KEYS.lock, { salt, hash: await hashPin(r.pin, salt) });
  renderLockStatus();
  UI.toast('PIN kilidi açıldı');
}
async function removeLock(){
  const cfg = lockConfig();
  if(!cfg) return;
  const r = await UI.form({
    title: 'PIN kilidini kaldır', fields: [{ name: 'pin', label: 'Mevcut PIN', type: 'password' }], submitLabel: 'Kaldır',
    validate: v => !v.pin ? 'PIN gir' : null,
  });
  if(!r) return;
  if(await hashPin(r.pin, cfg.salt) !== cfg.hash){ UI.toast('PIN yanlış'); return; }
  S.remove(S.KEYS.lock);
  renderLockStatus();
  UI.toast('PIN kilidi kaldırıldı');
}
function showLock(){
  if(!lockConfig()) return false;
  $('lock-screen').hidden = false;
  document.querySelector('.app').setAttribute('aria-hidden', 'true');
  $('lock-pin').value = '';
  $('lock-error').textContent = '';
  setTimeout(() => $('lock-pin').focus(), 50);
  return true;
}
function lockNow(){ showLock(); }
async function tryUnlock(ev){
  ev.preventDefault();
  const cfg = lockConfig();
  if(!cfg){ hideLock(); return; }
  if(Date.now() < lockWaitUntil){
    $('lock-error').textContent = `Çok fazla yanlış deneme. ${Math.ceil((lockWaitUntil - Date.now())/1000)} sn bekle.`;
    return;
  }
  const pin = $('lock-pin').value;
  if(await hashPin(pin, cfg.salt) === cfg.hash){ lockFails = 0; hideLock(); return; }
  lockFails++;
  $('lock-pin').value = '';
  if(lockFails >= 5){ lockWaitUntil = Date.now() + 30000; lockFails = 0; $('lock-error').textContent = 'Çok fazla yanlış deneme. 30 sn bekle.'; }
  else $('lock-error').textContent = 'PIN yanlış.';
}
function hideLock(){
  $('lock-screen').hidden = true;
  document.querySelector('.app').removeAttribute('aria-hidden');
}
$('lock-form').addEventListener('submit', tryUnlock);
document.addEventListener('visibilitychange', () => {
  if(document.hidden) hiddenAt = Date.now();
  else if(hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS) showLock();
});

// ---------- PWA ----------
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  $('install-btn').classList.add('show');
});
function promptInstall(){
  if(!deferredPrompt) return;
  deferredPrompt.prompt();
  deferredPrompt.userChoice.finally(() => { deferredPrompt = null; $('install-btn').classList.remove('show'); });
}
window.addEventListener('appinstalled', () => {
  $('install-btn').classList.remove('show');
  S.requestPersist();
});
function isIos(){ return /iphone|ipad|ipod/.test(navigator.userAgent.toLowerCase()); }
function isInStandaloneMode(){
  return ('standalone' in navigator && navigator.standalone) || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}
function dismissIosHint(){
  $('ios-hint').classList.remove('show');
  S.save(S.KEYS.iosHint, '1');
}

// Service worker yalnızca bu klasörü kapsar (/Hesap-Defteri-V2/); eski uygulamanın
// service worker'ına ve önbelleğine dokunmaz.
if('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./service-worker.js', { scope: './' }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if(hadController) UI.toast('Uygulama güncellendi');
    });
  });
}

function updateOnline(){ $('offline-badge').hidden = navigator.onLine !== false; }
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);

// ---------- yakınlaştırmayı engelle (iPhone) ----------
// Safari kullanıcı ölçeklemesini her zaman tam kapatmaz; iki parmakla yakınlaştırma burada durdurulur
// (çift dokunmayı CSS'teki touch-action kapatır, tıklamalar etkilenmez).
['gesturestart','gesturechange','gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if(e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });

// ---------- açılış ----------
function init(){
  S.setErrorHandler(onStorageError);
  loadAll();
  applyTheme();
  UI.initPressed();
  showLock();
  $('f-date').value = todayISO();
  const inst = $('f-installments');
  for(let n = 2; n <= 36; n++) inst.insertAdjacentHTML('beforeend', `<option value="${n}">${n} taksit</option>`);
  populateCategories();
  updateEkleFields();
  processRecurring();
  renderSummary();
  // Gösterim para birimi ya da yabancı para kayıtları için bugünkü kurları al.
  if(reportCurrency() !== 'TRY' || foreignCurrenciesInUse().length) requestTodayRates();
  renderCalendarReminders();
  renderLockStatus();
  updateOnline();
  // Tarayıcıdan veriyi kendiliğinden silmemesini iste (destekleyen tarayıcılarda).
  if(hasAnyData()) S.requestPersist();
  setTimeout(dailySnapshot, 1500);

  // İlk açılışta eski uygulamanın verisi bu tarayıcıda varsa kopyalamayı öner.
  if(!hasAnyData() && S.readV1() && !S.load(S.KEYS.v1Imported, null)){
    $('backup-reminder-box').insertAdjacentHTML('afterbegin', `<div class="backup-reminder">👋 Bu tarayıcıda eski Bütçe Defteri'nin kayıtları var. İstersen v2'ye kopyalayabilirsin; eski uygulamada hiçbir şey değişmez.<br>
      <button class="reminder-btn" data-action="importFromV1">Kayıtları kopyala</button></div>`);
  }

  if(isIos() && !isInStandaloneMode() && !S.load(S.KEYS.iosHint, null)) $('ios-hint').classList.add('show');
}
init();
