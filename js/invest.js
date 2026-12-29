/*
 * Hesap Defteri v2 — Yatırım ekranı: döviz/altın, hisse/fon, temettü,
 * birikim hedefi ve özel gün takvimi.
 */
'use strict';

const GOLD_TYPES = [
  { id: 'gram',      label: 'Gram Altın (24 ayar)', pureGram: 1.000 },
  { id: 'ceyrek',    label: 'Çeyrek Altın',          pureGram: 1.603 },
  { id: 'yarim',     label: 'Yarım Altın',           pureGram: 3.206 },
  { id: 'tam',       label: 'Tam Altın',             pureGram: 6.411 },
  { id: 'ata',       label: 'Ata Lirası',            pureGram: 6.616 },
  { id: 'cumhuriyet',label: 'Cumhuriyet Altını',     pureGram: 6.616 },
];
function goldTypeById(id){ return GOLD_TYPES.find(g => g.id === id) || GOLD_TYPES[0]; }

let currentFxType = 'doviz';
let currentFxCurrency = 'USD';

// ---------- gezinme ----------
function setInvestTab(tab){
  ['all','fx','fund','save','cal'].forEach(t => {
    $('inv-tab-' + t).classList.toggle('active', tab === t);
    $('inv-panel-' + t).style.display = tab === t ? 'block' : 'none';
  });
}

function renderInvestmentsScreen(skipFetch){
  ['fx-date','pos-date','div-date','cal-date'].forEach(id => { if(!$(id).value) $(id).value = todayISO(); });
  populateGoldTypes();
  renderGoldPriceFields();
  renderRateInputsFromCache();
  renderInvestments();
  renderPositionsList();
  renderDividendList();
  renderFundCalc();
  loadSavingsIntoForm();
  renderSavings();
  renderCalendarList();
  if(!skipFetch){
    fetchLiveRates(true);
    if(settings.autoStockPrices !== false) refreshAllPositionPrices();
  }
}

function populateGoldTypes(){
  const sel = $('fx-goldtype');
  if(sel.options.length) return;
  sel.innerHTML = GOLD_TYPES.map(g => `<option value="${g.id}">${esc(g.label)}</option>`).join('');
}

function setFxType(kind){
  currentFxType = kind;
  $('fx-type-doviz').classList.toggle('active', kind==='doviz');
  $('fx-type-altin').classList.toggle('active', kind==='altin');
  $('sheet-type-hisse').classList.remove('active');
  $('sheet-fx').hidden = false;
  $('sheet-pos').hidden = true;
  $('fx-currency-field').style.display = kind==='doviz' ? 'block' : 'none';
  $('fx-goldtype-field').style.display = kind==='altin' ? 'block' : 'none';
  $('fx-qty-label').textContent = kind==='altin' ? 'Miktar (adet)' : 'Miktar';
  onFxFormInput();
}
function setFxCurrency(cur){
  currentFxCurrency = cur;
  $('fx-cur-usd').classList.toggle('active', cur==='USD');
  $('fx-cur-eur').classList.toggle('active', cur==='EUR');
  onFxFormInput();
}

// ---------- Varlık ekleme penceresi ----------
let sheetPrevFocus = null;
function openAddSheet(type){
  sheetPrevFocus = document.activeElement;
  $('add-sheet-bg').hidden = false;
  $('add-sheet').hidden = false;
  document.body.classList.add('sheet-open');
  setSheetType(type || 'doviz');
  ['fx-date','pos-date'].forEach(id => { if(!$(id).value) $(id).value = todayISO(); });
  setTimeout(() => { const f = $(type === 'hisse' ? 'pos-symbol' : 'fx-qty'); if(f) f.focus(); }, 60);
}
function closeAddSheet(){
  if($('add-sheet').hidden) return;
  $('add-sheet-bg').hidden = true;
  $('add-sheet').hidden = true;
  document.body.classList.remove('sheet-open');
  if(sheetPrevFocus && sheetPrevFocus.focus) sheetPrevFocus.focus();
}
function setSheetType(t){
  if(t === 'hisse'){
    $('fx-type-doviz').classList.remove('active');
    $('fx-type-altin').classList.remove('active');
    $('sheet-type-hisse').classList.add('active');
    $('sheet-fx').hidden = true;
    $('sheet-pos').hidden = false;
    $('add-sheet-title').textContent = 'Hisse ya da fon alımı';
    onPosFormInput();
  } else {
    setFxType(t);
    $('add-sheet-title').textContent = 'Varlık ekle';
  }
}
document.addEventListener('keydown', ev => {
  if(ev.key === 'Escape' && $('add-sheet') && !$('add-sheet').hidden && !document.querySelector('#modal.show')) closeAddSheet();
});

// Genel sekmesi: tüm varlıklar tek listede.
function renderAllHoldings(){
  const el = $('all-holdings');
  if(!el) return;
  const rc = reportCurrency();
  const rows = [];
  invFx.filter(h => h.qty > 0).forEach(h => {
    const v = fxHoldingValue(h);
    const pct = h.cost > 0 && v > 0 ? (v - h.cost) / h.cost * 100 : null;
    rows.push({ name: fxHoldingLabel(h), meta: `${formatDate(h.date)}${h.cost ? ' · maliyet ' + rcFmt(h.cost) : ''}`,
      val: v > 0 ? fmt(toReportCurrency(v,'TRY'), rc) : 'fiyat yok', pct, tab: 'fx' });
  });
  invPositions.filter(p => positionOpenQty(p) > 0).forEach(p => {
    const cur = positionCurrency(p), q = positionOpenQty(p), cost = positionOpenCostBasis(p), v = positionMarketValue(p);
    rows.push({ name: `${p.symbol} · ${q.toLocaleString('tr-TR')} ${p.assetClass === 'fon' ? 'pay' : 'adet'}`,
      meta: p.currentPrice ? `${fmt(p.currentPrice, cur)}${p.lastPriceUpdate ? ' · ' + formatDateTime(p.lastPriceUpdate) : ''}` : '',
      val: fmt(toReportCurrency(v, cur), rc), pct: cost > 0 ? (v - cost) / cost * 100 : null, tab: 'fund' });
  });
  const extra = invSave.extra || 0;
  if(extra > 0) rows.push({ name: 'Nakit birikim', meta: invSave.target > 0 ? `hedef ${rcFmt(invSave.target)}` : '', val: rcFmt(extra), pct: null, tab: 'save' });
  el.innerHTML = rows.length ? rows.map(r => `
    <div class="all-row" role="button" tabindex="0" data-action="setInvestTab" data-arg="${r.tab}">
      <div class="all-main"><div class="all-name">${esc(r.name)}</div>${r.meta ? `<div class="all-meta">${esc(r.meta)}</div>` : ''}</div>
      <div class="all-val">${esc(r.val)}${r.pct != null ? `<small class="${r.pct >= 0 ? 'positive' : 'negative'}">${r.pct >= 0 ? '+' : '−'}%${Math.abs(r.pct).toLocaleString('tr-TR',{maximumFractionDigits:1})}</small>` : ''}</div>
    </div>`).join('') : '<div class="empty-note">Henüz varlık eklemedin. Aşağıdaki düğmeyle ilk varlığını ekleyebilirsin.</div>';
  const up = $('all-upcoming');
  const next = calendarEvents.map(ev => ({ ev, days: daysUntil(ev.date) })).filter(x => x.days >= 0).sort((a,b) => a.days - b.days)[0];
  up.innerHTML = next ? `<div class="section-title row-title" style="margin-top:18px;">Yaklaşanlar <button class="link-btn" data-action="setInvestTab" data-arg="cal">Takvim ›</button></div>
    <div class="all-row" role="button" tabindex="0" data-action="setInvestTab" data-arg="cal"><div class="all-main"><div class="all-name">${esc(next.ev.name)}</div>
    <div class="all-meta">${next.days === 0 ? 'bugün' : next.days + ' gün kaldı'}${next.ev.target ? ' · ' + (Math.max(next.ev.target - (next.ev.saved||0), 0) > 0 ? fmt(Math.max(C.round2(next.ev.target - (next.ev.saved||0)),0),'TRY') + ' eksik' : 'hedefe ulaştın') : ''}</div></div><div class="all-val">›</div></div>` : '';
}

// ---------- ziynet altın fiyatları ----------
function renderGoldPriceFields(){
  const el = $('gold-price-fields');
  if(!el || el.dataset.ready) return;
  el.innerHTML = GOLD_TYPES.filter(g => g.id !== 'gram').map(g => `
    <div class="rate-row">
      <div><div class="rate-label">${esc(g.label)}</div><div class="rate-sub">adet fiyatı (₺)</div></div>
      <input type="number" id="goldp-${g.id}" step="0.01" min="0" aria-label="${esc(g.label)} adet fiyatı">
    </div>`).join('');
  el.dataset.ready = '1';
  GOLD_TYPES.forEach(g => { const i = $('goldp-' + g.id); if(i) i.value = numIn(settings.goldPrices[g.id]); });
}
function saveGoldPrices(){
  const gp = {};
  GOLD_TYPES.forEach(g => {
    const i = $('goldp-' + g.id);
    if(!i) return;
    const v = C.parseNumber(i.value);
    if(v > 0) gp[g.id] = v;
  });
  settings.goldPrices = gp;
  if(persistSettings()) UI.toast('Altın fiyatları kaydedildi');
  renderInvestments();
}

// ---------- canlı kurlar ----------
function renderRateInputsFromCache(){
  $('rate-usd').value = numIn(invRates.usd);
  $('rate-eur').value = numIn(invRates.eur);
  $('rate-gold').value = numIn(invRates.gold24);
  updateFxUpdatedNote();
}
function updateFxUpdatedNote(){
  const sumTxt = invRates.lastFetched ? `otomatik · ${formatDateTime(invRates.lastFetched)}` : 'henüz alınmadı';
  if($('rates-sum')) $('rates-sum').textContent = sumTxt;
  if($('all-rates-note')) $('all-rates-note').textContent = invRates.lastFetched ? `Kurlar ${formatDateTime(invRates.lastFetched)}` : '';
  const el = $('fx-updated');
  if(invRates.lastFetched){
    const hours = (Date.now() - new Date(invRates.lastFetched)) / 3600000;
    el.innerHTML = `Son güncelleme: <span class="${hours > 24 ? 'stale' : ''}">${esc(formatDateTime(invRates.lastFetched))}</span>`;
  } else {
    el.textContent = 'Henüz güncellenmedi — elle de girebilirsin';
  }
}

async function getJSON(url, timeoutMs){
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs || 8000);
  try{
    const r = await fetch(url, { cache: 'no-store', signal: ctrl.signal, referrerPolicy: 'no-referrer' });
    if(!r.ok) return null;
    return await r.json();
  }catch(e){ return null; }
  finally{ clearTimeout(t); }
}

let ratesFetching = false;
async function fetchLiveRates(silent){
  if(ratesFetching) return;
  ratesFetching = true;
  const warnEl = $('fx-warning');
  warnEl.innerHTML = '';
  try{
    const [usd, eur, gold] = await Promise.all([
      getJSON('https://api.frankfurter.dev/v2/rate/USD/TRY'),
      getJSON('https://api.frankfurter.dev/v2/rate/EUR/TRY'),
      getJSON('https://xaus.com/api/v1/spot?currency=TRY&unit=gram').then(d => d || getJSON('https://api.goldprice.dev/v1/carat?currency=TRY')),
    ]);
    const failed = [];
    if(usd && usd.rate > 0) invRates.usd = usd.rate; else failed.push('USD');
    if(eur && eur.rate > 0) invRates.eur = eur.rate; else failed.push('EUR');
    const gp = gold && (gold.xau ? Number(gold.xau.price) : Number(gold.price_gram_24k));
    if(gp > 0) invRates.gold24 = gp; else failed.push('altın');

    if(failed.length < 3){
      invRates.lastFetched = new Date().toISOString();
      persistInvRates();
      renderRateInputsFromCache();
      renderInvestments();
      if(failed.length) warnEl.innerHTML = `<div class="fetch-warning">${esc(failed.join(', '))} fiyatı alınamadı; son bilinen değer kullanılıyor.</div>`;
      if(!silent) UI.toast('Kurlar güncellendi');
    } else {
      warnEl.innerHTML = '<div class="fetch-warning">Kurlar internetten çekilemedi (bağlantı yok ya da kaynak geçici olarak erişilemez). Son bilinen değerler kullanılıyor; aşağıdan elle de girebilirsin.</div>';
      if(!silent) UI.toast('Kurlar çekilemedi, elle girebilirsin');
    }
  } finally {
    ratesFetching = false;
  }
}

async function fetchHistoricalRate(currency, date){
  if(currency === 'TRY') return 1;
  const d = await getJSON(`https://api.frankfurter.dev/v2/rate/${encodeURIComponent(currency)}/TRY?date=${encodeURIComponent(date)}`);
  return d && d.rate > 0 ? d.rate : null;
}

// Elle düzeltilen kurlar
function onRateInput(){
  const u = C.parseNumber($('rate-usd').value), e = C.parseNumber($('rate-eur').value), g = C.parseNumber($('rate-gold').value);
  if(u > 0) invRates.usd = u;
  if(e > 0) invRates.eur = e;
  if(g > 0) invRates.gold24 = g;
  persistInvRates();
  renderInvestments();
}

// ---------- yatırım ↔ defter bağlantısı ----------
function addAutoInvestEntry(type, amount, currency, category, desc, date, refId, fxRate){
  const e = {
    id: uid(), date, desc, category, type, method: 'Kart', amount: C.round2(amount), currency,
    autoGenerated: true, autoInvestRef: refId,
  };
  if(type === 'Gider') e.needWant = 'Tasarruf';
  if(fxRate) e.fxRate = fxRate;
  entries.unshift(e);
  persistEntries();
}
function linkedEntries(refId){ return entries.filter(e => e.autoInvestRef === refId); }

// Yabancı para cinsinden bir işlemin deftere ne olarak yazılacağını belirler.
// mode 'same' -> kendi para biriminde; 'TRY' -> işlem tarihindeki kurla ₺.
// Kur bulunamazsa kullanıcıya ₺ tutarını sorar; kayıt hiçbir zaman sessizce atlanmaz.
// Dönen değer: {amount, currency, fxRate} ya da vazgeçilirse null.
async function resolveLedgerAmount(rawAmount, currency, date, mode, what){
  if(currency === 'TRY') return { amount: rawAmount, currency: 'TRY' };
  if(mode === 'same') return { amount: rawAmount, currency };
  let rate = null, source = '';
  if(date === todayISO()){ rate = getRate(currency); source = 'güncel kur'; }
  else {
    UI.toast('İşlem tarihindeki kur alınıyor…');
    rate = await fetchHistoricalRate(currency, date);
    source = `${formatDate(date)} tarihli kur`;
  }
  if(rate){
    return { amount: rawAmount * rate, currency: 'TRY', fxRate: rate };
  }
  const current = getRate(currency);
  const r = await UI.form({
    title: 'Kur alınamadı',
    message: `${what} deftere ₺ olarak yazılacak, ama ${date === todayISO() ? 'güncel' : formatDate(date) + ' tarihli'} ${currency} kuru alınamadı. ₺ tutarını gir ya da kaydı ${currency} olarak yaz.`,
    fields: [{ name: 'tl', label: `₺ tutarı (${fmt(rawAmount, currency)} karşılığı)`, type: 'number', step: '0.01', min: '0',
      value: current ? C.round2(rawAmount * current) : '', help: current ? 'Kutudaki değer bugünkü kurla hesaplandı; gerekirse düzelt.' : '' }],
    choices: [{ value: 'same', label: `${currency} olarak yaz` }, { value: 'tl', label: '₺ olarak yaz', primary: true }],
    validate: (v, ch) => ch === 'tl' && !(v.tl > 0) ? 'Geçerli bir ₺ tutarı gir' : null,
  });
  if(!r) return null;
  if(r.__choice === 'same') return { amount: rawAmount, currency };
  return { amount: r.tl, currency: 'TRY', fxRate: r.tl / rawAmount };
}

// ---------- Döviz & Altın ----------
function fxUnitValueTRY(h){
  if(h.kind === 'doviz') return getRate(h.currency) || 0;
  const gt = goldTypeById(h.goldType);
  const piece = settings.goldPrices && settings.goldPrices[gt.id];
  if(piece > 0) return piece;
  return (invRates.gold24 || 0) * gt.pureGram;
}
function fxHoldingValue(h){ return fxUnitValueTRY(h) * h.qty; }
function fxHoldingLabel(h, qty){
  const q = qty == null ? h.qty : qty;
  if(h.kind === 'doviz') return `${q.toLocaleString('tr-TR')} ${CUR_SYMBOL[h.currency]} (${h.currency})`;
  return `${q.toLocaleString('tr-TR')} adet ${goldTypeById(h.goldType).label}`;
}

// Kurlar 30 dakikadan eskiyse alımdan önce yenilenir.
async function ensureFreshRates(maxAgeMin){
  const age = invRates.lastFetched ? (Date.now() - new Date(invRates.lastFetched)) / 60000 : Infinity;
  if(age > (maxAgeMin || 30)) await fetchLiveRates(true);
}

// Formdaki seçime göre birim fiyat: { unit, how } ya da null.
function fxFormUnit(kind, currency, goldType, date){
  const today = date === todayISO();
  if(kind === 'doviz'){
    if(!today) return { unit: null, how: 'past' };
    const r = getRate(currency);
    return r ? { unit: r, how: rateSource(currency) === 'live' ? 'güncel kur' : 'yedek kur' } : null;
  }
  const v = fxUnitValueTRY({ kind: 'altin', goldType });
  if(!(v > 0)) return null;
  const gt = goldTypeById(goldType);
  const piece = settings.goldPrices && settings.goldPrices[gt.id] > 0;
  return { unit: v, how: piece ? 'girdiğin ziynet fiyatı' : 'güncel gram altın fiyatı', approx: !today || !piece && gt.id !== 'gram' };
}

function onFxFormInput(){
  const el = $('fx-auto-price');
  if(!el) return;
  el.classList.remove('warn');
  const qty = C.parseNumber($('fx-qty').value);
  const date = C.isValidISODate($('fx-date').value) ? $('fx-date').value : todayISO();
  const costIn = C.parseNumber($('fx-cost').value);
  const kind = currentFxType, cur = currentFxCurrency, gtId = $('fx-goldtype').value;
  if(costIn > 0){ el.textContent = 'Girdiğin tutar kullanılacak.'; return; }
  const u = fxFormUnit(kind, cur, gtId, date);
  const unitLabel = kind === 'doviz' ? `1 ${CUR_SYMBOL[cur]} = ${fmtRate(u && u.unit)} ₺` : `1 adet ${goldTypeById(gtId).label} ≈ ${fmt(u && u.unit, 'TRY')}`;
  if(u && u.how === 'past'){ el.textContent = 'Fiyatı yazmana gerek yok: o günün kuru internetten alınacak.'; return; }
  if(!u){ el.classList.add('warn'); el.textContent = 'Şu an kur alınamıyor. Eklerken ödediğin tutarı soracağım.'; return; }
  if(qty > 0) el.innerHTML = `Toplam <strong>${esc(fmt(C.round2(u.unit * qty), 'TRY'))}</strong> olarak yazılacak${u.approx ? ' (yaklaşık)' : ''} · ${esc(unitLabel)}, ${esc(u.how)}`;
  else el.textContent = `Fiyatı yazmana gerek yok · ${unitLabel}, ${u.how}`;
}
function fmtRate(v){ return v > 0 ? v.toLocaleString('tr-TR', { maximumFractionDigits: 4 }) : '—'; }

async function addFxHolding(){
  const qty = C.parseNumber($('fx-qty').value);
  if(!(qty > 0)){ $('fx-qty').focus(); UI.toast('Miktar gir'); return; }
  const costIn = C.parseNumber($('fx-cost').value);
  const date = C.isValidISODate($('fx-date').value) ? $('fx-date').value : todayISO();
  const holding = { id: uid(), kind: currentFxType, date, qty, sales: [] };
  if(currentFxType === 'doviz') holding.currency = currentFxCurrency;
  else holding.goldType = $('fx-goldtype').value;

  let cost = costIn > 0 ? C.round2(costIn) : null;
  let estimated = false, fxRate = null, how = '';
  if(!cost){
    // Fiyat girilmediyse: döviz için işlem günündeki kur, altın için güncel fiyat.
    if(date === todayISO()) await ensureFreshRates(30);
    let unit = null;
    if(holding.kind === 'doviz'){
      unit = date === todayISO() ? getRate(holding.currency) : await fetchHistoricalRate(holding.currency, date);
      if(unit){ fxRate = unit; how = date === todayISO() ? 'güncel kurla' : 'o günün kuruyla'; }
    } else {
      const u = fxFormUnit('altin', null, holding.goldType, todayISO());
      if(u){ unit = u.unit; estimated = date !== todayISO() || !!u.approx; how = 'güncel altın fiyatıyla'; }
    }
    if(unit){ cost = C.round2(unit * qty); }
    else {
      const r = await UI.form({
        title: 'Fiyat alınamadı',
        message: `${fxHoldingLabel(holding)} için şu an kur ya da fiyat alınamadı. Deftere gider olarak yazabilmem için ne kadar ödediğini gir.`,
        fields: [{ name: 'cost', label: 'Toplam ödenen (₺)', type: 'number', step: '0.01', min: '0' }],
        submitLabel: 'Ekle',
        validate: v => !(v.cost > 0) ? 'Geçerli bir tutar gir' : null,
      });
      if(!r) return;
      cost = C.round2(r.cost);
    }
  }
  holding.cost = cost;
  if(!(costIn > 0) && estimated) holding.costEstimated = true;
  invFx.unshift(holding);
  persistInvFx();
  addAutoInvestEntry('Gider', cost, 'TRY', 'Yatırım', `Yatırım alımı: ${fxHoldingLabel(holding)}${estimated ? ' (yaklaşık)' : ''}`, date, holding.id, fxRate);

  $('fx-qty').value = '';
  $('fx-cost').value = '';
  $('fx-manual').open = false;
  onFxFormInput();
  UI.toast(`Eklendi: ${fxHoldingLabel(holding)} = ${fmt(cost, 'TRY')}${how ? ' (' + how + ')' : ''}, gider olarak yazıldı`);
  closeAddSheet();
  renderInvestments();
  renderInvestTotals();
}

async function sellFxHolding(id){
  const h = invFx.find(x => x.id === id);
  if(!h || !(h.qty > 0)) return;
  const unit = fxUnitValueTRY(h);
  const r = await UI.form({
    title: 'Sat / bozdur',
    message: `Elinde ${fxHoldingLabel(h)} var.`,
    fields: [
      { name: 'qty', label: 'Satılan miktar', type: 'number', step: 'any', min: '0', value: h.qty },
      { name: 'proceeds', label: 'Eline geçen toplam tutar (₺)', type: 'number', step: '0.01', min: '0', value: unit ? C.round2(unit * h.qty) : '',
        help: unit ? 'Kutudaki değer güncel fiyatla hesaplandı; kuyumcunun/bankanın verdiği tutarla düzelt.' : '' },
      { name: 'date', label: 'Satış tarihi', type: 'date', value: todayISO() },
    ],
    submitLabel: 'Satışı Kaydet',
    validate: v => {
      if(!(v.qty > 0) || v.qty > h.qty + 1e-9) return `Miktar 0 ile ${h.qty} arasında olmalı`;
      if(!(v.proceeds > 0)) return 'Eline geçen tutarı gir';
      if(!C.isValidISODate(v.date)) return 'Tarih geçersiz';
      return null;
    },
  });
  if(!r) return;
  const frac = Math.min(1, r.qty / h.qty);
  const costPart = h.cost ? C.round2(h.cost * frac) : null;
  const realized = costPart != null ? C.round2(r.proceeds - costPart) : null;
  h.sales = h.sales || [];
  h.sales.push({ id: uid(), date: r.date, qty: r.qty, proceeds: C.round2(r.proceeds), realizedPL: realized });
  h.qty = Math.max(0, h.qty - r.qty);
  if(h.qty < 1e-9) h.qty = 0;
  if(h.cost) h.cost = C.round2(h.cost - (costPart || 0));
  persistInvFx();
  addAutoInvestEntry('Gelir', r.proceeds, 'TRY', 'Yatırım Geliri', `Yatırım satışı: ${fxHoldingLabel(h, r.qty)}`, r.date, h.id);
  UI.toast(realized == null ? 'Satış kaydedildi ve gelir olarak yazıldı' : `Satış kaydedildi — kâr/zarar: ${signed(realized,'TRY')}`);
  renderInvestments();
}

// Bir yatırımı silerken bağlı defter kayıtlarının ne olacağını sorar.
async function askDeleteInvestment(title, refId){
  const linked = linkedEntries(refId);
  const choices = linked.length
    ? [{ value: 'keep', label: 'Yalnızca varlığı sil' }, { value: 'all', label: `Defterdeki ${linked.length} kaydı da sil`, primary: true }]
    : [{ value: 'keep', label: 'Sil', primary: true }];
  const r = await UI.form({
    title, fields: [], choices, danger: true,
    message: linked.length
      ? `Bu varlığa bağlı ${linked.length} defter kaydı var (alım gideri, satış geliri). Defter kayıtlarını silersen o ayların bakiyesi geriye dönük değişir. Satılmış bir varlığı listeden kaldırıyorsan kayıtları bırakman doğru olur.`
      : 'Bu varlık listeden kaldırılacak.',
  });
  return r ? r.__choice : null;
}

async function deleteFxHolding(id){
  const h = invFx.find(x => x.id === id);
  if(!h) return;
  const choice = await askDeleteInvestment(`${fxHoldingLabel(h)} silinsin mi?`, id);
  if(!choice) return;
  withUndo('Varlık silindi', () => {
    invFx = invFx.filter(x => x.id !== id);
    persistInvFx();
    if(choice === 'all'){ entries = entries.filter(e => e.autoInvestRef !== id); persistEntries(); }
    renderInvestments();
  });
}

// ₺ olarak tutulan değerleri gösterim para biriminde yazar (bugünkü kurla).
function rcFmt(tryAmount){ const rc = reportCurrency(); return fmt(toReportCurrency(tryAmount, 'TRY'), rc); }
function rcSigned(tryAmount){ const rc = reportCurrency(); return signed(toReportCurrency(tryAmount, 'TRY'), rc); }
function renderInvestments(){
  onFxFormInput();
  const listEl = $('fx-list');
  const open = invFx.filter(h => h.qty > 0);
  const closed = invFx.filter(h => !(h.qty > 0));
  if(invFx.length === 0){
    listEl.innerHTML = '<div class="empty-note">Henüz döviz/altın varlığı eklenmedi.</div>';
  } else {
    const rows = open.map(h => {
      const val = fxHoldingValue(h);
      let gainHtml = '';
      if(h.cost && val > 0){
        const gain = val - h.cost;
        const pct = gain / h.cost * 100;
        gainHtml = `<div class="gain ${gain>=0?'positive':'negative'}">${rcSigned(gain)} (${gain>=0?'+':''}${pct.toFixed(1)}%)${h.costEstimated ? ' · tahmini maliyet' : ''}</div>`;
      }
      const realized = (h.sales || []).reduce((s, x) => s + (x.realizedPL || 0), 0);
      return `
        <div class="holding-row">
          <div class="holding-main">
            <div class="holding-title">${h.kind==='altin' ? '🪙 ' : '💱 '}${esc(fxHoldingLabel(h))}</div>
            <div class="holding-meta">${formatDate(h.date)}${h.cost ? ' · maliyet ' + rcFmt(h.cost) : ''}${h.sales && h.sales.length ? ` · ${h.sales.length} satış` : ''}</div>
          </div>
          <div class="holding-val">
            <div class="amt">${val > 0 ? rcFmt(val) : 'fiyat yok'}</div>
            ${gainHtml}
            ${realized ? `<div class="gain ${realized>=0?'positive':'negative'}">gerçekleşmiş: ${rcSigned(realized)}</div>` : ''}
          </div>
        </div>
        <div class="holding-actions">
          <button class="refresh-btn sell" data-action="sellFxHolding" data-arg="${esc(h.id)}">Sat / Bozdur</button>
          <button class="tx-del" data-action="deleteFxHolding" data-arg="${esc(h.id)}" aria-label="${esc(fxHoldingLabel(h))} varlığını sil">✕</button>
        </div>`;
    }).join('');
    const closedHtml = closed.length ? `<details class="closed-list"><summary>Satılmış varlıklar (${closed.length})</summary>${closed.map(h => {
      const realized = (h.sales || []).reduce((s, x) => s + (x.realizedPL || 0), 0);
      const qty = (h.sales || []).reduce((s, x) => s + x.qty, 0);
      return `<div class="holding-row">
        <div class="holding-main"><div class="holding-title">${esc(fxHoldingLabel(h, qty))}</div><div class="holding-meta">alım ${formatDate(h.date)}</div></div>
        <div class="holding-val">${realized ? `<div class="gain ${realized>=0?'positive':'negative'}">${rcSigned(realized)}</div>` : ''}</div>
        <button class="tx-del" data-action="deleteFxHolding" data-arg="${esc(h.id)}" aria-label="Listeden kaldır">✕</button>
      </div>`; }).join('')}</details>` : '';
    listEl.innerHTML = (rows || '<div class="empty-note">Elinde açık döviz/altın yok.</div>') + closedHtml;
  }
  renderInvestTotals();
}

// ---------- Hisse & Fon ----------
const ASSET_CLASS_LABEL = { bist: 'BIST Hisse', yabanci: 'Yabancı Hisse', fon: 'Fon' };
let currentPosClass = 'bist';
let currentPosCurrency = 'USD';
let currentPosLedger = 'TRY';
let currentDivCurrency = 'TRY';
let currentDivLedger = 'TRY';

function setPosClass(cls){
  currentPosClass = cls;
  ['bist','yabanci','fon'].forEach(c => $('pos-class-' + c).classList.toggle('active', cls === c));
  $('pos-currency-field').style.display = cls==='yabanci' ? 'block' : 'none';
  $('pos-ledger-field').style.display = cls==='yabanci' ? 'block' : 'none';
  const cur = cls==='yabanci' ? currentPosCurrency : 'TRY';
  $('pos-symbol-label').textContent = cls==='fon' ? 'Fon Kodu (örn. AFT)' : 'Sembol (borsada listelendiği gibi)';
  $('pos-lot-label').textContent = cls==='fon' ? 'Pay Adedi' : 'Lot / Adet';
  $('pos-price-label').textContent = `Alış Fiyatı (${CUR_SYMBOL[cur]}, birim başı)`;
  if($('pos-manual')) $('pos-manual').open = cls === 'fon';
  onPosFormInput();
}
function setPosCurrency(cur){
  currentPosCurrency = cur;
  $('pos-cur-usd').classList.toggle('active', cur==='USD');
  $('pos-cur-eur').classList.toggle('active', cur==='EUR');
  setPosClass(currentPosClass);
}
function setPosLedger(m){
  currentPosLedger = m;
  $('pos-ledger-try').classList.toggle('active', m === 'TRY');
  $('pos-ledger-same').classList.toggle('active', m === 'same');
}
function positionCurrency(p){ return p.assetClass === 'yabanci' ? p.currency : 'TRY'; }

function positionOpenQty(p){ return p.lots.reduce((s,l) => s + l.remainingQty, 0); }
function positionOpenCostBasis(p){ return p.lots.reduce((s,l) => s + l.remainingQty * l.price, 0); }
function positionTotalCostAllTime(p){ return p.lots.reduce((s,l) => s + l.qty * l.price, 0); }
function positionWeightedAvgCost(p){ const q = positionOpenQty(p); return q > 0 ? positionOpenCostBasis(p) / q : 0; }
function positionRealizedPL(p){ return p.sales.reduce((s,sale) => s + sale.realizedPL, 0); }
function positionUnrealizedPL(p){ return ((p.currentPrice || 0) - positionWeightedAvgCost(p)) * positionOpenQty(p); }
function positionMarketValue(p){ return (p.currentPrice || 0) * positionOpenQty(p); }

async function recordPositionBuy(p, qty, price, date, ledgerMode){
  const cur = positionCurrency(p);
  const led = await resolveLedgerAmount(qty * price, cur, date, ledgerMode, `${p.symbol} alımı`);
  if(!led) return false;
  p.lots.push({ id: uid(), date, qty, price, remainingQty: qty });
  persistInvPositions();
  addAutoInvestEntry('Gider', led.amount, led.currency, 'Yatırım', `Yatırım alımı: ${p.symbol} (${qty} adet)`, date, p.id, led.fxRate);
  return true;
}

async function addPosition(){
  const symbol = C.cleanText($('pos-symbol').value, 20).toUpperCase();
  const qty = C.parseNumber($('pos-qty').value);
  let price = C.parseNumber($('pos-price').value);
  const date = C.isValidISODate($('pos-date').value) ? $('pos-date').value : todayISO();
  if(!symbol){ $('pos-symbol').focus(); return; }
  if(!(qty > 0)){ $('pos-qty').focus(); UI.toast('Adet gir'); return; }
  const currency = currentPosClass === 'yabanci' ? currentPosCurrency : 'TRY';
  let auto = false;
  if(!(price > 0)){
    const got = await resolveBuyPrice(currentPosClass, symbol, currency, date);
    if(!got) return;
    price = got.price; auto = got.auto;
  }
  let p = invPositions.find(x => x.assetClass === currentPosClass && x.symbol === symbol && x.currency === currency);
  const isNew = !p;
  if(isNew) p = { id: uid(), assetClass: currentPosClass, symbol, currency, lots: [], sales: [], currentPrice: price, lastPriceUpdate: auto && date === todayISO() ? new Date().toISOString() : null, priceSource: auto && date === todayISO() ? 'otomatik' : undefined };
  if(isNew) invPositions.unshift(p);
  const ok = await recordPositionBuy(p, qty, price, date, currentPosLedger);
  if(!ok){ if(isNew) invPositions = invPositions.filter(x => x !== p); return; }
  if(auto && date === todayISO()){ p.currentPrice = price; p.lastPriceUpdate = new Date().toISOString(); p.priceSource = 'otomatik'; persistInvPositions(); }
  $('pos-symbol').value = ''; $('pos-qty').value = ''; $('pos-price').value = '';
  $('pos-manual').open = false;
  updatePosPreview();
  UI.toast(`Eklendi: ${qty.toLocaleString('tr-TR')} adet ${symbol}, birim ${fmt(price, currency)}${auto ? ' (otomatik fiyat)' : ''}; gider olarak yazıldı`);
  closeAddSheet();
  renderPositionsList();
  renderInvestTotals();
}

function sellFromPosition(p, qty, price, date){
  const openQty = positionOpenQty(p);
  if(qty > openQty + 1e-9) return { ok:false, msg:`Elinde sadece ${openQty} adet var` };
  let remaining = qty, realized = 0;
  for(const lot of p.lots){
    if(remaining <= 1e-12) break;
    if(lot.remainingQty <= 0) continue;
    const match = Math.min(remaining, lot.remainingQty);
    realized += (price - lot.price) * match;
    lot.remainingQty -= match;
    remaining -= match;
  }
  p.sales.push({ id: uid(), date, qty, price, realizedPL: realized });
  persistInvPositions();
  return { ok:true, realized };
}

async function sellPosition(id){
  const p = invPositions.find(x => x.id === id);
  if(!p) return;
  const openQty = positionOpenQty(p);
  if(openQty <= 0){ UI.toast('Satılacak açık pozisyon yok'); return; }
  const cur = positionCurrency(p);
  const r = await UI.form({
    title: `${p.symbol} sat`,
    message: `Elinde ${openQty.toLocaleString('tr-TR')} adet var.`,
    fields: [
      { name: 'qty', label: 'Satılan adet', type: 'number', step: 'any', min: '0', value: openQty },
      { name: 'price', label: `Satış fiyatı (${CUR_SYMBOL[cur]}, birim başı)`, type: 'number', step: 'any', min: '0', value: p.currentPrice || '' },
      { name: 'date', label: 'Satış tarihi', type: 'date', value: todayISO() },
      ...(cur !== 'TRY' ? [{ name: 'ledger', label: 'Deftere', type: 'select', value: currentPosLedger, options: [{ value: 'TRY', label: '₺ karşılığı (satış tarihindeki kurla)' }, { value: 'same', label: `${cur} olarak` }] }] : []),
    ],
    submitLabel: 'Satışı Kaydet',
    validate: v => {
      if(!(v.qty > 0) || v.qty > openQty + 1e-9) return `Adet 0 ile ${openQty} arasında olmalı`;
      if(!(v.price > 0)) return 'Geçerli bir fiyat gir';
      if(!C.isValidISODate(v.date)) return 'Tarih geçersiz';
      return null;
    },
  });
  if(!r) return;
  const led = await resolveLedgerAmount(r.qty * r.price, cur, r.date, r.ledger || 'TRY', `${p.symbol} satışı`);
  if(!led) return;
  const res = sellFromPosition(p, r.qty, r.price, r.date);
  if(!res.ok){ UI.toast(res.msg); return; }
  addAutoInvestEntry('Gelir', led.amount, led.currency, 'Yatırım Geliri', `Yatırım satışı: ${p.symbol} (${r.qty} adet)`, r.date, p.id, led.fxRate);
  UI.toast(`Satıldı — gerçekleşmiş K/Z: ${signed(res.realized, cur)}`);
  renderPositionsList();
  renderInvestTotals();
}

async function buyMorePosition(id){
  const p = invPositions.find(x => x.id === id);
  if(!p) return;
  const cur = positionCurrency(p);
  const r = await UI.form({
    title: `${p.symbol} al`,
    fields: [
      { name: 'qty', label: 'Alınan adet / lot', type: 'number', step: 'any', min: '0' },
      { name: 'date', label: 'Alış tarihi', type: 'date', value: todayISO() },
      { name: 'price', label: `Alış fiyatı (${CUR_SYMBOL[cur]}, birim başı) — isteğe bağlı`, type: 'number', step: 'any', min: '0', help: p.assetClass === 'fon' ? 'Fon fiyatı otomatik alınamıyor; buraya yazabilirsin.' : 'Boş bırakırsan fiyat internetten otomatik alınır.' },
      ...(cur !== 'TRY' ? [{ name: 'ledger', label: 'Deftere', type: 'select', value: currentPosLedger, options: [{ value: 'TRY', label: '₺ karşılığı (alış tarihindeki kurla)' }, { value: 'same', label: `${cur} olarak` }] }] : []),
    ],
    submitLabel: 'Alımı Kaydet',
    validate: v => !(v.qty > 0) ? 'Adet gir' : (v.price != null && !(v.price > 0)) ? 'Fiyat geçersiz' : !C.isValidISODate(v.date) ? 'Tarih geçersiz' : null,
  });
  if(!r) return;
  let price = r.price, auto = false;
  if(!(price > 0)){
    const got = await resolveBuyPrice(p.assetClass, p.symbol, cur, r.date);
    if(!got) return;
    price = got.price; auto = got.auto;
  }
  if(await recordPositionBuy(p, r.qty, price, r.date, r.ledger || 'TRY')){
    if(auto && r.date === todayISO()){ p.currentPrice = price; p.lastPriceUpdate = new Date().toISOString(); p.priceSource = 'otomatik'; persistInvPositions(); }
    UI.toast(`Alım eklendi: birim ${fmt(price, cur)}${auto ? ' (otomatik fiyat)' : ''}; gider olarak yazıldı`);
    renderPositionsList();
    renderInvestTotals();
  }
}

async function updatePositionPrice(id){
  const p = invPositions.find(x => x.id === id);
  if(!p) return;
  const r = await UI.form({
    title: `${p.symbol} güncel fiyat`,
    fields: [{ name: 'price', label: `Birim fiyat (${CUR_SYMBOL[positionCurrency(p)]})`, type: 'number', step: 'any', min: '0', value: p.currentPrice || '' }],
    submitLabel: 'Kaydet',
    validate: v => !(v.price >= 0) ? 'Geçerli bir fiyat gir' : null,
  });
  if(!r) return;
  p.currentPrice = r.price;
  p.lastPriceUpdate = new Date().toISOString();
  p.priceSource = 'elle';
  persistInvPositions();
  renderPositionsList();
  renderInvestTotals();
}

async function deletePosition(id){
  const p = invPositions.find(x => x.id === id);
  if(!p) return;
  const choice = await askDeleteInvestment(`${p.symbol} pozisyonu silinsin mi?`, id);
  if(!choice) return;
  withUndo('Pozisyon silindi', () => {
    invPositions = invPositions.filter(x => x.id !== id);
    persistInvPositions();
    if(choice === 'all'){ entries = entries.filter(e => e.autoInvestRef !== id); persistEntries(); }
    renderPositionsList();
    renderInvestTotals();
  });
}

// Fiyatlar Yahoo Finance'in resmi olmayan ucundan, ücretsiz aracı servisler
// üzerinden alınır (tarayıcı Yahoo'ya doğrudan bağlanamaz). Biri çalışmazsa
// sıradakine geçilir; çalışan servis hatırlanır.
const QUOTE_PROXIES = [
  u => ({ url: `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}` }),
  u => ({ url: `https://corsproxy.io/?url=${encodeURIComponent(u)}` }),
  u => ({ url: `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}` }),
  u => ({ url: `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`, wrapped: true }),
];
let quoteProxyFirst = 0;
async function fetchViaProxies(targetUrl){
  for(let k = 0; k < QUOTE_PROXIES.length; k++){
    const i = (quoteProxyFirst + k) % QUOTE_PROXIES.length;
    const { url, wrapped } = QUOTE_PROXIES[i](targetUrl);
    let d = await getJSON(url, 7000);
    if(d && wrapped){ try{ d = JSON.parse(d.contents); }catch(e){ d = null; } }
    if(d && d.chart && d.chart.result && d.chart.result[0]){ quoteProxyFirst = i; return d.chart.result[0]; }
  }
  return null;
}
function yahooSymbol(assetClass, symbol){ return assetClass === 'bist' ? `${symbol}.IS` : symbol; }

// Birim fiyat: date bugünse anlık fiyat, değilse o günün (ya da öncesindeki son
// işlem gününün) kapanışı. { price, currency } ya da null.
const quoteCache = {};
async function fetchQuote(assetClass, symbol, date){
  if(!symbol || assetClass === 'fon') return null;
  const today = !date || date === todayISO();
  const key = `${assetClass}|${symbol}|${today ? 'now' : date}`;
  const hit = quoteCache[key];
  if(hit && Date.now() - hit.at < (today ? 5 * 60000 : 864e5)) return hit.q;
  const base = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(assetClass, symbol))}`;
  let q = null;
  if(today){
    const r = await fetchViaProxies(`${base}?range=1d&interval=1d`);
    const price = r && r.meta && r.meta.regularMarketPrice;
    if(isFinite(price) && price > 0) q = { price, currency: r.meta.currency || null };
  } else {
    const d = C.parseISO(date);
    const p2 = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + 1) / 1000);
    const p1 = p2 - 10 * 86400;
    const r = await fetchViaProxies(`${base}?period1=${p1}&period2=${p2}&interval=1d`);
    const closes = r && r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close;
    if(closes){
      for(let i = closes.length - 1; i >= 0; i--){
        if(isFinite(closes[i]) && closes[i] > 0){ q = { price: closes[i], currency: (r.meta && r.meta.currency) || null }; break; }
      }
    }
  }
  if(q) quoteCache[key] = { q, at: Date.now() };
  return q;
}
// Yahoo'nun bildirdiği para birimi pozisyonunkiyle uyuşmuyorsa fiyat çevrilir.
function quoteIn(q, cur){
  if(!q) return null;
  const qc = q.currency ? q.currency.toUpperCase() : cur;
  if(qc === cur) return q.price;
  if(!['TRY','USD','EUR'].includes(qc)) return null;
  const a = getRate(qc), b = getRate(cur);
  return a && b ? q.price * a / b : null;
}

async function fetchPositionPrice(p){
  const price = quoteIn(await fetchQuote(p.assetClass, p.symbol, null), positionCurrency(p));
  if(isFinite(price) && price > 0){
    p.currentPrice = price;
    p.lastPriceUpdate = new Date().toISOString();
    p.priceSource = 'otomatik';
    return true;
  }
  return false;
}

// Pozisyon formunda sembol ve adet yazılınca fiyat önizlemesi.
let posPreviewSeq = 0, posPreviewTimer = null;
function onPosFormInput(){
  clearTimeout(posPreviewTimer);
  posPreviewTimer = setTimeout(updatePosPreview, 350);
}
async function updatePosPreview(){
  const el = $('pos-auto-price');
  if(!el) return;
  const seq = ++posPreviewSeq;
  el.classList.remove('warn');
  const symbol = C.cleanText($('pos-symbol').value, 20).toUpperCase();
  const qty = C.parseNumber($('pos-qty').value);
  const manual = C.parseNumber($('pos-price').value);
  const date = C.isValidISODate($('pos-date').value) ? $('pos-date').value : todayISO();
  const cur = currentPosClass === 'yabanci' ? currentPosCurrency : 'TRY';
  const total = unit => qty > 0 ? ` · toplam <strong>${esc(fmt(unit * qty, cur))}</strong>` : '';
  if(manual > 0){ el.innerHTML = `Girdiğin fiyat kullanılacak${total(manual)}`; return; }
  if(currentPosClass === 'fon'){ el.textContent = 'Fon fiyatları otomatik alınamıyor; eklerken birim fiyatı soracağım.'; return; }
  if(!symbol){ el.textContent = 'Fiyatı yazmana gerek yok: sembolü ve adedi gir, fiyat otomatik alınır.'; return; }
  el.textContent = `${symbol} fiyatı alınıyor…`;
  const price = quoteIn(await fetchQuote(currentPosClass, symbol, date), cur);
  if(seq !== posPreviewSeq) return;
  if(price > 0) el.innerHTML = `${esc(symbol)}: ${date === todayISO() ? 'güncel fiyat' : esc(formatDate(date)) + ' kapanışı'} <strong>${esc(fmt(price, cur))}</strong>${total(price)}`;
  else { el.classList.add('warn'); el.textContent = `${symbol} için fiyat alınamadı. Sembolü kontrol et; eklerken fiyatı soracağım.`; }
}

// Fiyat boş bırakıldıysa otomatik alınır; alınamazsa sorulur. null = vazgeçildi.
async function resolveBuyPrice(assetClass, symbol, cur, date){
  UI.toast(`${symbol} fiyatı alınıyor…`);
  const price = quoteIn(await fetchQuote(assetClass, symbol, date), cur);
  if(price > 0) return { price, auto: true };
  const r = await UI.form({
    title: 'Fiyat alınamadı',
    message: assetClass === 'fon'
      ? `${symbol} için fon fiyatı otomatik alınamıyor. Birim alış fiyatını gir.`
      : `${symbol} için ${date === todayISO() ? 'güncel fiyat' : 'o günün fiyatı'} internetten alınamadı (sembol yanlış olabilir ya da fiyat servisine şu an ulaşılamıyor). Birim alış fiyatını gir.`,
    fields: [{ name: 'price', label: `Alış fiyatı (${CUR_SYMBOL[cur]}, birim başı)`, type: 'number', step: 'any', min: '0' }],
    submitLabel: 'Ekle',
    validate: v => !(v.price > 0) ? 'Geçerli bir fiyat gir' : null,
  });
  return r ? { price: r.price, auto: false } : null;
}

async function tryFetchPositionPrice(id){
  const p = invPositions.find(x => x.id === id);
  if(!p) return;
  UI.toast('Fiyat çekiliyor…');
  if(await fetchPositionPrice(p)){
    persistInvPositions();
    renderPositionsList(); renderInvestTotals();
    UI.toast(`${p.symbol}: ${fmt(p.currentPrice, positionCurrency(p))} olarak güncellendi`);
  } else UI.toast('Otomatik çekilemedi — fiyatı elle girebilirsin');
}
// Tüm pozisyonlar aynı anda (en fazla 4'er) sorgulanır.
let pricesRefreshing = false;
async function refreshAllPositionPrices(){
  const open = invPositions.filter(p => positionOpenQty(p) > 0);
  if(open.length === 0 || pricesRefreshing) return;
  pricesRefreshing = true;
  try{
    let any = false;
    for(let i = 0; i < open.length; i += 4){
      const res = await Promise.all(open.slice(i, i + 4).map(p => fetchPositionPrice(p).catch(() => false)));
      if(res.some(Boolean)) any = true;
    }
    if(any){ persistInvPositions(); renderPositionsList(); renderInvestTotals(); }
  } finally { pricesRefreshing = false; }
}

function priceAgeHtml(p){
  if(!p.lastPriceUpdate) return `<div class="holding-meta stale">Fiyat hiç güncellenmedi — alış fiyatı gösteriliyor</div>`;
  const hours = (Date.now() - new Date(p.lastPriceUpdate)) / 3600000;
  const cls = hours > 72 ? 'stale' : '';
  return `<div class="holding-meta ${cls}">Fiyat: ${esc(formatDateTime(p.lastPriceUpdate))}${p.priceSource ? ' (' + esc(p.priceSource) + ')' : ''}${hours > 72 ? ' — eski olabilir' : ''}</div>`;
}

function renderPositionsList(){
  missingRates = new Set();
  const listEl = $('pos-list');
  if(invPositions.length === 0){
    listEl.innerHTML = '<div class="empty-note">Henüz pozisyon eklenmedi.</div>';
    renderPortfolioReturn();
    return;
  }
  listEl.innerHTML = invPositions.map(p => {
    const cur = positionCurrency(p);
    const openQty = positionOpenQty(p);
    const avgCost = positionWeightedAvgCost(p);
    const unrealized = positionUnrealizedPL(p);
    const realized = positionRealizedPL(p);
    const marketVal = positionMarketValue(p);
    const soldTag = p.sales.length > 0 ? ` · ${p.sales.length} satış` : '';
    const tryEquivalent = cur !== 'TRY' && getRate(cur) ? `<div class="holding-meta">≈ ${fmt(toTRY(marketVal,cur),'TRY')}</div>` : '';
    const unrealizedPct = avgCost > 0 && openQty > 0 ? (unrealized / (avgCost*openQty)) * 100 : 0;
    const sym = esc(p.symbol);
    return `
      <div class="holding-row">
        <div class="holding-main">
          <div class="holding-title">${p.assetClass==='fon'?'📊':'📈'} ${sym} <span style="color:var(--ink-soft);font-size:11px;">(${ASSET_CLASS_LABEL[p.assetClass]}${cur!=='TRY'?', '+cur:''})</span></div>
          <div class="holding-meta">${openQty.toLocaleString('tr-TR')} adet açık · ort. maliyet ${fmt(avgCost,cur)}${soldTag}${p.lots.length>1?` · ${p.lots.length} alım`:''}</div>
          ${priceAgeHtml(p)}
        </div>
        <div class="holding-val">
          <div class="amt">${fmt(marketVal,cur)}</div>
          ${openQty > 0 ? `<div class="gain ${unrealized>=0?'positive':'negative'}">${signed(unrealized,cur)} (${unrealizedPct>=0?'+':''}${unrealizedPct.toFixed(1)}%)</div>` : ''}
          ${realized !== 0 ? `<div class="gain ${realized>=0?'positive':'negative'}">gerçekleşmiş: ${signed(realized,cur)}</div>` : ''}
          ${tryEquivalent}
        </div>
      </div>
      <div class="holding-actions">
        <button class="refresh-btn" data-action="updatePositionPrice" data-arg="${esc(p.id)}">Fiyat Gir</button>
        <button class="refresh-btn" data-action="tryFetchPositionPrice" data-arg="${esc(p.id)}">Fiyat Çek</button>
      </div>
      <div class="holding-actions" style="margin-bottom:10px;">
        <button class="refresh-btn buy" data-action="buyMorePosition" data-arg="${esc(p.id)}">+ Al</button>
        <button class="refresh-btn sell" data-action="sellPosition" data-arg="${esc(p.id)}">Sat</button>
        <button class="tx-del" data-action="deletePosition" data-arg="${esc(p.id)}" aria-label="${sym} pozisyonunu sil">✕</button>
      </div>`;
  }).join('');
  renderPortfolioReturn();
}

// ---------- Temettü ----------
function setDivCurrency(cur){
  currentDivCurrency = cur;
  ['try','usd','eur'].forEach(c => $('div-cur-' + c).classList.toggle('active', cur === c.toUpperCase()));
  $('div-amount-label').textContent = `Tutar (${CUR_SYMBOL[cur]})`;
  $('div-ledger-field').style.display = cur === 'TRY' ? 'none' : 'block';
}
function setDivLedger(m){
  currentDivLedger = m;
  $('div-ledger-try').classList.toggle('active', m === 'TRY');
  $('div-ledger-same').classList.toggle('active', m === 'same');
}
async function addDividend(){
  const name = C.cleanText($('div-name').value, 40).toUpperCase();
  const amount = C.parseNumber($('div-amount').value);
  const date = C.isValidISODate($('div-date').value) ? $('div-date').value : todayISO();
  if(!name){ $('div-name').focus(); return; }
  if(!(amount > 0)){ $('div-amount').focus(); return; }
  const led = await resolveLedgerAmount(amount, currentDivCurrency, date, currentDivLedger, `${name} temettüsü`);
  if(!led) return;
  const div = { id: uid(), name, amount: C.round2(amount), date, currency: currentDivCurrency };
  invDividends.unshift(div);
  persistInvDividends();
  addAutoInvestEntry('Gelir', led.amount, led.currency, 'Yatırım Geliri', `Temettü: ${name}`, date, div.id, led.fxRate);
  $('div-name').value = ''; $('div-amount').value = '';
  UI.toast('Temettü eklendi ve gelir olarak kaydedildi');
  renderDividendList(); renderPortfolioReturn(); renderInvestTotals();
}
async function deleteDividend(id){
  const d = invDividends.find(x => x.id === id);
  if(!d) return;
  const choice = await askDeleteInvestment(`${d.name} temettüsü silinsin mi?`, id);
  if(!choice) return;
  withUndo('Temettü silindi', () => {
    invDividends = invDividends.filter(x => x.id !== id);
    persistInvDividends();
    if(choice === 'all'){ entries = entries.filter(e => e.autoInvestRef !== id); persistEntries(); }
    renderDividendList(); renderPortfolioReturn(); renderInvestTotals();
  });
}
function renderDividendList(){
  const listEl = $('div-list');
  if(invDividends.length === 0){ listEl.innerHTML = '<div class="empty-note">Henüz temettü kaydı yok.</div>'; return; }
  const total = invDividends.reduce((s,d) => s + toTRY(d.amount, d.currency), 0);
  const byCompany = {};
  invDividends.forEach(d => { const k = d.name.trim().toUpperCase(); byCompany[k] = (byCompany[k] || 0) + toTRY(d.amount, d.currency); });
  const yieldRows = Object.keys(byCompany).map(symbol => {
    const pos = invPositions.find(p => p.symbol === symbol);
    if(!pos) return null;
    const capital = toTRY(positionTotalCostAllTime(pos), positionCurrency(pos));
    if(capital <= 0) return null;
    return `<div class="legend-row" style="margin-bottom:4px;"><span class="lbl">${esc(symbol)} temettü verimi</span><span class="amt">${(byCompany[symbol] / capital * 100).toFixed(1)}%</span></div>`;
  }).filter(Boolean).join('');
  listEl.innerHTML =
    `<div class="section-sub" style="margin-top:12px;">Toplam temettü: <b style="color:var(--ink);">${fmt(total,'TRY')}</b></div>` +
    (yieldRows ? `<div style="margin:8px 0;">${yieldRows}</div>` : '') +
    invDividends.map(d => `
      <div class="div-row">
        <div class="div-main"><div class="div-name">💰 ${esc(d.name)}</div><div class="div-meta">${formatDate(d.date)}</div></div>
        <div class="div-amt">+${fmt(d.amount, d.currency)}</div>
        <button class="tx-del" data-action="deleteDividend" data-arg="${esc(d.id)}" aria-label="${esc(d.name)} temettüsünü sil">✕</button>
      </div>`).join('');
}

// ---------- Özel Gün Takvimi ----------
function daysUntil(dateStr){ return C.isValidISODate(dateStr) ? C.daysBetween(todayISO(), dateStr) : NaN; }
function reminderTier(days){
  if(!(days >= 0)) return null;
  if(days <= 14) return { label: '2 hafta kala', urgent: true };
  if(days <= 30) return { label: '1 ay kala', urgent: false };
  if(days <= 60) return { label: '2 ay kala', urgent: false };
  return null;
}
function addCalendarEvent(){
  const name = C.cleanText($('cal-name').value, 60);
  const date = $('cal-date').value;
  const target = C.parseNumber($('cal-target').value);
  if(!name){ $('cal-name').focus(); return; }
  if(!C.isValidISODate(date)){ $('cal-date').focus(); return; }
  if(!(target > 0)){ $('cal-target').focus(); return; }
  calendarEvents.push({ id: uid(), name, date, target: C.round2(target), saved: 0 });
  persistCalendar();
  $('cal-name').value = ''; $('cal-target').value = '';
  UI.toast('Takvime eklendi');
  renderCalendarList();
}
function deleteCalendarEvent(id){
  withUndo('Özel gün silindi', () => {
    calendarEvents = calendarEvents.filter(e => e.id !== id);
    persistCalendar(); renderCalendarList();
  });
}
async function addToCalendarSaved(id){
  const ev = calendarEvents.find(e => e.id === id);
  if(!ev) return;
  const r = await UI.form({
    title: `${ev.name} için birikim`,
    fields: [
      { name: 'amount', label: 'Eklenen tutar (₺) — eksi girersen düşer', type: 'number', step: '0.01' },
      { name: 'ledger', label: 'Deftere "Tasarruf" gideri olarak da yaz', type: 'checkbox', value: false,
        help: 'İşaretlersen bu para Özet\'te bakiyeden düşer ve İhtiyaç/İstek/Tasarruf grafiğinde görünür.' },
    ],
    submitLabel: 'Ekle',
    validate: v => (!isFinite(v.amount) || v.amount === 0) ? 'Bir tutar gir' : null,
  });
  if(!r) return;
  ev.saved = Math.max(0, C.round2((ev.saved || 0) + r.amount));
  persistCalendar();
  if(r.ledger && r.amount > 0){
    entries.unshift({ id: uid(), date: todayISO(), desc: `Birikim: ${ev.name}`, category: 'Yatırım', type: 'Gider',
      method: 'Kart', amount: C.round2(r.amount), currency: 'TRY', needWant: 'Tasarruf', autoGenerated: true, autoInvestRef: ev.id });
    persistEntries();
  }
  renderCalendarList();
}
function renderCalendarList(){
  const el = $('cal-list');
  if(!el) return;
  if(calendarEvents.length === 0){
    el.innerHTML = '<div class="empty-note">Henüz özel gün eklenmedi.</div>';
    renderCalendarReminders();
    return;
  }
  const sorted = [...calendarEvents].sort((a,b) => a.date.localeCompare(b.date));
  el.innerHTML = sorted.map(ev => {
    const days = daysUntil(ev.date);
    const tier = reminderTier(days);
    const pct = ev.target > 0 ? Math.min((ev.saved||0) / ev.target, 1) * 100 : 0;
    const remaining = Math.max(C.round2(ev.target - (ev.saved||0)), 0);
    let badge;
    if(days < 0) badge = '<span class="cal-badge past">geçti</span>';
    else if(days === 0) badge = '<span class="cal-badge urgent">bugün!</span>';
    else badge = `<span class="cal-badge ${tier && tier.urgent ? 'urgent' : ''}">${days} gün kaldı</span>`;
    const months = C.monthsUntil(todayISO(), ev.date);
    const perMonth = months >= 1 && remaining > 0 ? `<div class="section-sub" style="margin:6px 0 0;">Hedefe ulaşmak için ayda ≈ <b style="color:var(--ink);">${fmt(remaining / months,'TRY')}</b> (haftada ≈ ${fmt(remaining / (days/7),'TRY')}) ayırman gerekiyor.</div>`
      : (days > 7 && remaining > 0 ? `<div class="section-sub" style="margin:6px 0 0;">Hedefe ulaşmak için haftada ≈ <b style="color:var(--ink);">${fmt(remaining / (days/7),'TRY')}</b> ayırman gerekiyor.</div>` : '');
    return `
      <div class="cal-card">
        <div class="cal-top">
          <div><div class="cal-name">${esc(ev.name)}</div><div class="cal-date">${formatDate(ev.date)}</div></div>
          ${badge}
        </div>
        <div class="cal-money"><span>Biriken: <b>${fmt(ev.saved||0,'TRY')}</b></span><span>Hedef: <b>${fmt(ev.target,'TRY')}</b></span></div>
        <div class="cat-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${esc(ev.name)} birikimi"><div class="cat-fill" style="width:${pct}%;background:var(--green);"></div></div>
        <div class="section-sub" style="margin:6px 0 0;">%${pct.toFixed(0)} tamamlandı · kalan ${fmt(remaining,'TRY')}</div>
        ${perMonth}
        <div class="cal-actions">
          <button class="refresh-btn buy" data-action="addToCalendarSaved" data-arg="${esc(ev.id)}">+ Para Ekle</button>
          <button class="tx-del" data-action="deleteCalendarEvent" data-arg="${esc(ev.id)}" aria-label="${esc(ev.name)} özel gününü sil">✕</button>
        </div>
      </div>`;
  }).join('');
  renderCalendarReminders();
}
function renderCalendarReminders(){
  const box = $('calendar-reminder-box');
  if(!box) return;
  const due = calendarEvents.map(ev => ({ ev, days: daysUntil(ev.date) })).filter(x => reminderTier(x.days)).sort((a,b) => a.days - b.days);
  if(due.length === 0){ box.innerHTML = ''; if(typeof renderAttention === 'function') renderAttention(); return; }
  box.innerHTML = due.map(({ev, days}) => {
    const tier = reminderTier(days);
    const remaining = Math.max(C.round2(ev.target - (ev.saved||0)), 0);
    return `<div class="cal-reminder">🗓️ <b>${esc(ev.name)}</b> — ${tier.label} (${days === 0 ? 'bugün' : days + ' gün kaldı'}).
      Hedef ${fmt(ev.target,'TRY')}, biriken ${fmt(ev.saved||0,'TRY')}${remaining > 0 ? `, <b>${fmt(remaining,'TRY')} eksik</b>` : ' — <b>hedefe ulaştın!</b>'}.</div>`;
  }).join('');
  if(typeof renderAttention === 'function') renderAttention();
}

// ---------- Varlık dağılımı ----------
function renderAllocationChart(fxTotal, fundTotal, extraSavings){
  const el = $('allocation-chart');
  const sectionEl = $('allocation-section');
  const rc = reportCurrency();
  const data = [
    { label: 'Döviz & Altın', value: fxTotal, color: '#B98900' },
    { label: 'Hisse & Fon', value: fundTotal, color: '#3E5850' },
    { label: 'Nakit Birikim', value: extraSavings, color: '#A63D2F' },
  ].filter(d => d.value > 0);
  if(data.length === 0){ sectionEl.style.display = 'none'; return; }
  sectionEl.style.display = 'block';
  const total = data.reduce((s,d) => s+d.value, 0);
  const svg = buildDonut(data, 120, 18);
  const legend = data.map(d => `
    <div class="alloc-legend-row">
      <span class="alloc-dot" style="background:${d.color};"></span>
      <span class="lbl">${d.label} (${(d.value/total*100).toFixed(0)}%)</span>
      <span class="amt">${fmt(d.value,rc)}</span>
    </div>`).join('');
  el.innerHTML = `<div class="alloc-donut-wrap">${svg}<div class="alloc-legend">${legend}</div></div>`;
}

// ---------- Projeksiyon hesaplayıcı ----------
let calcMode = 'monthly';
function setCalcMode(mode){
  calcMode = mode;
  $('calc-mode-monthly').classList.toggle('active', mode==='monthly');
  $('calc-mode-lump').classList.toggle('active', mode==='lump');
  $('calc-principal-label').textContent = mode==='monthly' ? 'Aylık Yatırım Tutarı (₺)' : 'Ek Tek Seferlik Tutar (₺)';
  renderFundCalc();
}
function renderFundCalc(){
  const initial = C.parseNumber($('calc-initial').value) || 0;
  const principal = C.parseNumber($('calc-principal').value);
  const rate = C.parseNumber($('calc-rate').value);
  const term = C.parseNumber($('calc-term').value);
  const doubleEl = $('calc-double'), maturityEl = $('calc-maturity'), investedEl = $('calc-invested'), noteEl = $('calc-note');
  doubleEl.textContent = (isFinite(rate) && rate > 0) ? (Math.log(2) / Math.log(1 + rate/100)).toFixed(1) + ' yıl' : '—';
  const hasMonthly = isFinite(principal) && principal > 0;
  const hasInitial = initial > 0;
  if(!((hasMonthly || hasInitial) && isFinite(rate) && isFinite(term) && term > 0)){
    maturityEl.textContent = '—'; investedEl.textContent = '—'; noteEl.textContent = '';
    return;
  }
  if(calcMode === 'lump'){
    const base = initial + (hasMonthly ? principal : 0);
    maturityEl.textContent = fmt(base * Math.pow(1 + rate/100, term), 'TRY');
    investedEl.textContent = fmt(base, 'TRY');
    noteEl.textContent = 'Tek seferlik yatırım, yıllık bileşik getiriyle büyütülür.';
  } else {
    const months = Math.round(term * 12);
    const mr = (rate/100) / 12;
    const monthly = hasMonthly ? principal : 0;
    const fromInitial = mr === 0 ? initial : initial * Math.pow(1 + mr, months);
    const fromMonthly = mr === 0 ? monthly * months : monthly * ((Math.pow(1 + mr, months) - 1) / mr);
    maturityEl.textContent = fmt(fromInitial + fromMonthly, 'TRY');
    investedEl.textContent = fmt(initial + monthly * months, 'TRY');
    noteEl.textContent = hasInitial
      ? `${fmt(initial,'TRY')} başlangıç + her ay ${fmt(monthly,'TRY')} katkı, yıllık oranın 12'ye bölünerek aylık bileşik uygulandığı varsayılır.`
      : `Her ay ${fmt(monthly,'TRY')} yatırıldığı, yıllık oranın 12'ye bölünerek aylık bileşik uygulandığı varsayılır.`;
  }
}

// ---------- Birikim hedefi ----------
function loadSavingsIntoForm(){
  $('save-target').value = numIn(invSave.target);
  $('save-date').value = invSave.date || '';
  $('save-extra').value = numIn(invSave.extra);
}
function saveSavingsGoal(){
  invSave.target = Math.max(0, C.round2(C.parseNumber($('save-target').value) || 0));
  invSave.date = C.isValidISODate($('save-date').value) ? $('save-date').value : '';
  invSave.extra = Math.max(0, C.round2(C.parseNumber($('save-extra').value) || 0));
  persistInvSave();
  renderInvestTotals();
  UI.toast('Birikim hedefi kaydedildi');
}
function totalWealth(extra){
  const fxTotal = invFx.reduce((s,h) => s + toReportCurrency(fxHoldingValue(h), 'TRY'), 0);
  const posTotal = invPositions.reduce((s,p) => s + toReportCurrency(positionMarketValue(p), positionCurrency(p)), 0);
  return { fxTotal, posTotal, wealth: fxTotal + posTotal + toReportCurrency(extra || 0, 'TRY') };
}
function renderSavings(){
  const rc = reportCurrency();
  const target = C.parseNumber($('save-target').value) || 0;
  const extra = C.parseNumber($('save-extra').value) || 0;
  const dateVal = $('save-date').value;
  const { wealth } = totalWealth(extra);
  const targetRc = toReportCurrency(target, 'TRY');
  $('save-wealth').textContent = fmt(wealth, rc);
  const pct = targetRc > 0 ? Math.min(wealth / targetRc, 1) : 0;
  $('save-progress').textContent = (pct*100).toFixed(1) + '%';
  $('save-bar').style.width = (pct*100) + '%';
  const remaining = Math.max(targetRc - wealth, 0);
  $('save-remaining').textContent = fmt(remaining, rc);
  if(C.isValidISODate(dateVal)){
    const days = Math.max(C.daysBetween(todayISO(), dateVal), 0);
    $('save-days').textContent = days + ' gün';
    // Ay sayısı takvim ayına göre (30 gün varsayılmaz).
    const months = Math.max(C.monthsUntil(todayISO(), dateVal), 1);
    $('save-needed').textContent = fmt(remaining / months, rc);
  } else {
    $('save-days').textContent = '—';
    $('save-needed').textContent = '—';
  }
}

// ---------- toplamlar ----------
function renderInvestTotals(){
  missingRates = new Set();
  const rc = reportCurrency();
  $('inv-total-label').textContent = `Toplam Yatırım (${CUR_SYMBOL[rc]})`;
  $('inv-income-label').textContent = `Yatırım Geliri (${CUR_SYMBOL[rc]})`;
  const fxGain = invFx.reduce((s,h) => s + (h.cost && h.qty > 0 ? toReportCurrency(fxHoldingValue(h) - h.cost, 'TRY') : 0), 0);
  const fxRealized = invFx.reduce((s,h) => s + toReportCurrency((h.sales || []).reduce((a,x) => a + (x.realizedPL || 0), 0), 'TRY'), 0);
  const posUnrealized = invPositions.reduce((s,p) => s + toReportCurrency(positionUnrealizedPL(p), positionCurrency(p)), 0);
  const posRealized = invPositions.reduce((s,p) => s + toReportCurrency(positionRealizedPL(p), positionCurrency(p)), 0);
  const divTotal = invDividends.reduce((s,d) => s + toReportCurrency(d.amount, d.currency), 0);
  const extraSavings = C.parseNumber(($('save-extra') || {}).value) || invSave.extra || 0;
  const { fxTotal, posTotal } = totalWealth(0);
  const income = fxGain + fxRealized + posUnrealized + posRealized + divTotal;
  $('inv-total').textContent = fmt(fxTotal + posTotal, rc);
  const incomeEl = $('inv-income');
  incomeEl.textContent = fmt(income, rc);
  incomeEl.className = 'val ' + (income >= 0 ? 'positive' : 'negative');
  const warn = $('inv-rate-warning');
  if(missingRates.size){
    warn.innerHTML = `<div class="fetch-warning">${esc([...missingRates].join(', '))} kuru yok; bu para birimindeki varlıklar toplamlara katılmadı. "Kurları Güncelle"ye dokun ya da kuru elle gir.</div>`;
  } else warn.innerHTML = '';
  if(invRates.gold24 == null && invFx.some(h => h.kind === 'altin' && h.qty > 0 && !(settings.goldPrices[h.goldType] > 0))){
    warn.innerHTML += '<div class="fetch-warning">Altın fiyatı yok; altın varlıklar toplamlara katılmadı.</div>';
  }
  renderAllocationChart(fxTotal, posTotal, toReportCurrency(extraSavings, 'TRY'));
  renderSavings();
  renderAllHoldings();
}

function renderPortfolioReturn(){
  const el = $('portfolio-return');
  if(!el) return;
  const rc = reportCurrency();
  const capital = invPositions.reduce((s,p) => s + toReportCurrency(positionTotalCostAllTime(p), positionCurrency(p)), 0);
  const unrealized = invPositions.reduce((s,p) => s + toReportCurrency(positionUnrealizedPL(p), positionCurrency(p)), 0);
  const realized = invPositions.reduce((s,p) => s + toReportCurrency(positionRealizedPL(p), positionCurrency(p)), 0);
  const divTotal = invDividends.reduce((s,d) => s + toReportCurrency(d.amount, d.currency), 0);
  if(capital <= 0){ el.innerHTML = ''; return; }
  const pct = (unrealized + realized + divTotal) / capital * 100;
  const col = v => v >= 0 ? 'var(--green)' : 'var(--rust)';
  el.innerHTML = `
    <div class="calc-card" style="margin-top:16px;">
      <div class="calc-title">Portföy Toplam Getirisi (Hisse &amp; Fon)</div>
      <div class="calc-result-row"><span class="lbl">Toplam Yatırılan Sermaye</span><span class="val">${fmt(capital,rc)}</span></div>
      <div class="calc-result-row"><span class="lbl">Gerçekleşmemiş K/Z</span><span class="val" style="color:${col(unrealized)};">${signed(unrealized,rc)}</span></div>
      <div class="calc-result-row"><span class="lbl">Gerçekleşmiş K/Z</span><span class="val" style="color:${col(realized)};">${signed(realized,rc)}</span></div>
      <div class="calc-result-row"><span class="lbl">Temettü Geliri</span><span class="val" style="color:var(--green);">+${fmt(divTotal,rc)}</span></div>
      <div class="calc-result-row"><span class="lbl">Toplam Getiri</span><span class="val" style="color:${col(pct)};">${pct>=0?'+':''}${pct.toFixed(1)}%</span></div>
    </div>`;
}
