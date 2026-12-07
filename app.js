'use strict';

/* =====================================================================
   HAPPY OLIVA · control interno de ventas
   Los datos se guardan en el navegador (localStorage). Se mantiene la misma
   llave de la versión anterior para que NO se pierdan tus ventas al actualizar.
   ===================================================================== */

const STORAGE_KEY = 'olivacontrol_chiclayo_v1';
const SNAP_KEY = 'olivacontrol_chiclayo_prev';
const TABS = ['vender', 'rapido', 'gastos', 'reportes', 'lotes'];
const PRODUCTS = {
  economica: { label: 'Económica', short: 'Eco' },
  rica: { label: 'Rica', short: 'Rica' }
};
const QUARTER_G = 250;

/* ---------- utilidades ---------- */
const $ = id => document.getElementById(id);
const icon = name => `<svg class="ico"><use href="#i-${name}"/></svg>`;

function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
function round3(n) { return Math.round((Number(n) + Number.EPSILON) * 1000) / 1000; }
function fmtS(n) {
  const v = round2(n || 0);
  return (v < 0 ? '-S/ ' : 'S/ ') + Math.abs(v).toFixed(2);
}
function fmtS0(n) {
  const v = round2(n || 0);
  return Number.isInteger(v) ? 'S/ ' + v : fmtS(v);
}
function fmtKg(n) { return round2(n || 0).toFixed(2) + ' kg'; }
function fmtQ(grams) {
  const q = grams / QUARTER_G;
  return Number.isInteger(round2(q)) ? String(Math.round(q)) : q.toFixed(1);
}
function getLocalDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function getLocalTimeStr(d = new Date()) { return d.toTimeString().slice(0, 5); }
function fmtDate(str) {
  const [y, m, d] = String(str).split('-').map(Number);
  if (!y) return str;
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function escapeHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
}
function num(v, fallback = 0) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* sin vibración */ } }

function setAnimatedText(id, text) {
  const el = $(id);
  if (!el || el.textContent === text) return;
  const had = el.dataset.init === '1';
  el.textContent = text;
  el.dataset.init = '1';
  if (had) { el.classList.remove('kpi-pop'); void el.offsetWidth; el.classList.add('kpi-pop'); }
}

/* ---------- estado ---------- */
function createDefaultBatch(id = 1) {
  return {
    id: 'lote_' + id + '_' + uid(),
    number: id,
    name: `Lote #${id} · Inicio Chiclayo`,
    createdAt: getLocalDateStr(),
    products: {
      economica: { key: 'economica', label: 'Económica', initialKg: 31.80, investment: 120.00, pricePerKg: 12.00, adjustmentKg: 0 },
      rica: { key: 'rica', label: 'Rica', initialKg: 15.90, investment: 112.50, pricePerKg: 20.00, adjustmentKg: 0 }
    },
    sales: [],
    expenses: [],
    shrinkages: []
  };
}

function createInitialState() {
  return {
    themeV2: 'light',
    oneTapMode: false,
    keepAwake: false,
    lastTab: 'vender',
    lastZone: 'JLO',
    zones: ['JLO', 'La Victoria', 'P.J. Chiclayo', 'Ciudad Eten / Reque'],
    activeBatch: createDefaultBatch(1),
    closedBatches: [],
    meta: { lastBackup: null, bannerDay: null }
  };
}

/* Completa lo que falte (respaldos viejos, datos a medias) para que nada se rompa. */
function normalizeState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== 'object' || !raw.activeBatch || !raw.activeBatch.products) return base;
  const s = { ...base, ...raw };
  s.themeV2 = raw.themeV2 === 'dark' ? 'dark' : 'light';
  s.zones = Array.isArray(raw.zones) && raw.zones.length ? raw.zones.map(String) : base.zones;
  s.lastZone = raw.lastZone || s.zones[0];
  s.closedBatches = Array.isArray(raw.closedBatches) ? raw.closedBatches : [];
  s.meta = { ...base.meta, ...(raw.meta || {}) };
  s.lastTab = TABS.includes(raw.lastTab) ? raw.lastTab : 'vender';

  const b = raw.activeBatch;
  const def = createDefaultBatch(num(b.number, 1));
  for (const k of ['economica', 'rica']) {
    const p = (b.products && b.products[k]) || {};
    b.products = b.products || {};
    b.products[k] = {
      key: k, label: PRODUCTS[k].label,
      initialKg: num(p.initialKg, def.products[k].initialKg),
      investment: num(p.investment, def.products[k].investment),
      pricePerKg: num(p.pricePerKg, def.products[k].pricePerKg),
      adjustmentKg: num(p.adjustmentKg, 0)
    };
  }
  b.id = b.id || def.id;
  b.number = num(b.number, 1);
  b.name = b.name || def.name;
  b.createdAt = b.createdAt || getLocalDateStr();
  b.sales = (Array.isArray(b.sales) ? b.sales : []).filter(x => x && Array.isArray(x.items)).map(x => ({
    ...x,
    id: x.id || 'v_' + uid(),
    date: x.date || getLocalDateStr(),
    time: x.time || '00:00',
    total: num(x.total),
    method: x.method === 'Yape/Plin' ? 'Yape/Plin' : 'Efectivo',
    zone: x.zone || 'Sin zona'
  }));
  b.expenses = Array.isArray(b.expenses) ? b.expenses.filter(Boolean).map(e => ({ ...e, id: e.id || 'g_' + uid(), amount: num(e.amount), category: e.category || 'Otros', date: e.date || getLocalDateStr(), note: e.note || '' })) : [];
  b.shrinkages = Array.isArray(b.shrinkages) ? b.shrinkages.filter(Boolean).map(m => ({ ...m, id: m.id || 'm_' + uid(), grams: num(m.grams), product: m.product === 'rica' ? 'rica' : 'economica', date: m.date || getLocalDateStr(), reason: m.reason || '' })) : [];
  s.activeBatch = b;
  return s;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    return normalizeState(JSON.parse(raw));
  } catch (e) {
    return createInitialState();
  }
}

let saveWarned = false;
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    if (!saveWarned) {
      saveWarned = true;
      showToast('No se pudo guardar en este navegador. Haz un respaldo en Lotes.');
    }
    return false;
  }
}

let state = loadState();
let ticket = [];
let selectedPayMethod = 'Efectivo';
let reportPeriod = 'all';
let activeTab = 'vender';
let lastUndoFn = null;
let toastTimer = null;
let pendingConfirmAction = null;
let updateReady = false;
let deferredInstall = null;

/* ---------- tema ---------- */
function applyTheme() {
  const dark = state.themeV2 === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', dark ? '#0c1a12' : '#123524');
  $('theme-toggle').innerHTML = icon(dark ? 'sun' : 'moon');
}
$('theme-toggle').addEventListener('click', () => {
  state.themeV2 = state.themeV2 === 'dark' ? 'light' : 'dark';
  saveState();
  applyTheme();
});

/* ---------- navegación ---------- */
function switchTab(name) {
  if (!TABS.includes(name)) name = 'vender';
  activeTab = name;
  document.querySelectorAll('.tab').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
  document.querySelectorAll('.nav-btn').forEach(b => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  document.body.dataset.tab = name;
  closeTicketSheet();
  window.scrollTo(0, 0);
  state.lastTab = name;
  saveState();
  refresh();
}
document.querySelectorAll('.nav-btn').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

function refresh() {
  renderHeader();
  switch (activeTab) {
    case 'vender': renderVender(); break;
    case 'rapido': renderRapido(); break;
    case 'gastos': renderGastos(); break;
    case 'reportes': renderReports(); break;
    case 'lotes': renderLotes(); break;
  }
  renderBanners();
  renderCartBar();
}

/* ---------- cálculos ---------- */
function getCostPerKg(prod) {
  return prod.initialKg > 0 ? prod.investment / prod.initialKg : 0;
}

function getBatchStats(batch = state.activeBatch) {
  const prods = batch.products;
  const st = {
    totalInvestment: round2(prods.economica.investment + prods.rica.investment),
    revenue: 0, cashRevenue: 0, yapeRevenue: 0, cogs: 0, expensesTotal: 0,
    expensesByCat: { GLP: 0, Bolsas: 0, Mantenimiento: 0, Otros: 0 },
    shrinkCost: 0,
    byProd: {
      economica: { soldKg: 0, shrinkKg: 0, rev: 0, cogs: 0, shrinkCost: 0 },
      rica: { soldKg: 0, shrinkKg: 0, rev: 0, cogs: 0, shrinkCost: 0 }
    }
  };
  const cost = { economica: getCostPerKg(prods.economica), rica: getCostPerKg(prods.rica) };

  for (const s of batch.sales) {
    st.revenue += s.total;
    if (s.method === 'Yape/Plin') st.yapeRevenue += s.total; else st.cashRevenue += s.total;
    for (const it of s.items) {
      const kg = it.grams / 1000;
      const c = kg * (cost[it.product] || 0);
      st.cogs += c;
      const bp = st.byProd[it.product] || st.byProd.economica;
      bp.soldKg += kg; bp.rev += it.amount; bp.cogs += c;
    }
  }
  for (const e of batch.expenses) {
    st.expensesTotal += e.amount;
    st.expensesByCat[st.expensesByCat[e.category] !== undefined ? e.category : 'Otros'] += e.amount;
  }
  for (const sh of batch.shrinkages) {
    const kg = sh.grams / 1000;
    const c = kg * (cost[sh.product] || 0);
    st.shrinkCost += c;
    st.byProd[sh.product].shrinkKg += kg;
    st.byProd[sh.product].shrinkCost += c;
  }

  st.revenue = round2(st.revenue);
  st.cashRevenue = round2(st.cashRevenue);
  st.yapeRevenue = round2(st.yapeRevenue);
  st.cogs = round2(st.cogs);
  st.expensesTotal = round2(st.expensesTotal);
  st.shrinkCost = round2(st.shrinkCost);
  st.grossProfit = round2(st.revenue - st.cogs);
  st.netProfit = round2(st.grossProfit - st.expensesTotal - st.shrinkCost);
  st.totalSoldKg = round3(st.byProd.economica.soldKg + st.byProd.rica.soldKg);

  const rem = k => round3(prods[k].initialKg - st.byProd[k].soldKg - st.byProd[k].shrinkKg + (prods[k].adjustmentKg || 0));
  st.remainingKg = { economica: Math.max(0, rem('economica')), rica: Math.max(0, rem('rica')) };
  st.totalRemainingKg = round3(st.remainingKg.economica + st.remainingKg.rica);
  st.totalCashOut = round2(st.totalInvestment + st.expensesTotal);
  st.cashBalance = round2(st.revenue - st.totalCashOut);
  st.recoveryPct = st.totalCashOut > 0 ? Math.min(100, round2((st.revenue / st.totalCashOut) * 100)) : 0;
  return st;
}

function todaySales() {
  const t = getLocalDateStr();
  return state.activeBatch.sales.filter(s => s.date === t);
}
function sumGrams(sales, product = null, method = null) {
  let g = 0;
  for (const s of sales) {
    if (method && s.method !== method) continue;
    for (const i of s.items) if (!product || i.product === product) g += i.grams;
  }
  return g;
}
function cleanLabel(l) { return String(l || '').replace(' · Modo rápido', '').replace(/^(\d+× )?(¼ kg|½ kg) \(\d+ g\)$/, '$1$2'); }
function saleSummary(s) {
  return s.items.map(i => `${PRODUCTS[i.product] ? PRODUCTS[i.product].short : i.product} ${cleanLabel(i.label)}`).join(' + ');
}

/* =====================================================================
   VENDER
   ===================================================================== */
function getPresets(product) {
  const p = state.activeBatch.products[product].pricePerKg;
  const list = [
    { title: '¼ kg', label: '¼ kg (250 g)', grams: 250, amount: round2(p * 0.25), primary: true },
    { title: '½ kg', label: '½ kg (500 g)', grams: 500, amount: round2(p * 0.5) },
    { title: '1 kg', label: '1 kg', grams: 1000, amount: round2(p) }
  ];
  if (p > 0) {
    (product === 'economica' ? [2, 1] : [3, 2]).forEach(s =>
      list.push({ title: `De S/ ${s}`, label: `De S/ ${s}.00`, grams: Math.round((s / p) * 1000), amount: s }));
  }
  return list;
}

function renderQuickButtons() {
  for (const [prod, boxId, rateId] of [['economica', 'eco-buttons', 'eco-rate-label'], ['rica', 'rica-buttons', 'rica-rate-label']]) {
    const price = state.activeBatch.products[prod].pricePerKg;
    $(rateId).textContent = `${fmtS(price * 0.25)} el cuarto · ${fmtS(price)}/kg`;
    $(boxId).innerHTML = getPresets(prod).map((p, i) => `
      <button class="pad ${p.primary ? 'pad-primary' : ''}" data-prod="${prod}" data-key="v|${prod}|${i}" onclick="tapPreset('${prod}', ${i})">
        <span class="pad-title">${p.title}</span>
        <span class="pad-price num">${fmtS(p.amount)}</span>
        <span class="pad-meta num">${p.grams} g</span>
        <span class="pad-plus">${icon('plus')}</span>
      </button>`).join('');
  }
}

function tapPreset(product, idx) {
  const p = getPresets(product)[idx];
  if (!p) return;
  vibrate(12);
  const key = `v|${product}|${idx}`;
  const item = { product, label: p.label, grams: p.grams, amount: p.amount };
  if (state.oneTapMode) {
    recordSale([item], { flashKey: key });
  } else {
    addToTicket(item);
    flashKey(key);
  }
}

function flashKey(key) {
  if (!key) return;
  const el = document.querySelector(`[data-key="${key}"]`);
  if (!el) return;
  el.classList.remove('tap-flash');
  void el.offsetWidth;
  el.classList.add('tap-flash');
  const c = el.querySelector('.rpad-count');
  if (c) { c.classList.remove('kpi-pop'); void c.offsetWidth; c.classList.add('kpi-pop'); }
}

function setOneTap(on) {
  state.oneTapMode = !!on;
  saveState();
  renderModeSwitch();
  showToast(on ? 'Cobrar al tocar: cada toque registra la venta' : 'Armar pedido: suma porciones y calcula el vuelto');
}
function renderModeSwitch() {
  $('mode-cart').classList.toggle('active', !state.oneTapMode);
  $('mode-onetap').classList.toggle('active', state.oneTapMode);
  $('mode-hint').textContent = state.oneTapMode
    ? 'Cada toque registra una venta al instante, con el medio de pago elegido en el pedido.'
    : 'Suma porciones al pedido y calcula el vuelto antes de cobrar.';
}

function addToTicket(item) {
  const ex = ticket.find(t => t.product === item.product && t.grams === item.grams && t.amount === item.amount);
  if (ex) ex.qty += 1; else ticket.push({ ...item, qty: 1 });
  renderTicket();
  renderCartBar();
}
function updateTicketQty(idx, delta) {
  if (!ticket[idx]) return;
  ticket[idx].qty += delta;
  if (ticket[idx].qty <= 0) ticket.splice(idx, 1);
  if (!ticket.length) closeTicketSheet();
  renderTicket();
  renderCartBar();
}
function clearTicket() {
  ticket = [];
  $('paid-input').value = '';
  closeTicketSheet();
  renderTicket();
  renderCartBar();
}
function getTicketTotal() { return round2(ticket.reduce((a, t) => a + t.amount * t.qty, 0)); }

function renderTicket() {
  const list = $('ticket-list');
  const btn = $('checkout-btn');
  $('ticket-clear').disabled = !ticket.length;
  btn.disabled = !ticket.length;
  if (!ticket.length) {
    list.innerHTML = `<div class="empty"><span class="empty-ico">${icon('shopping-cart')}</span><p>Toca una porción para armar el pedido.</p></div>`;
    $('ticket-total').textContent = 'S/ 0.00';
    $('ticket-weight').textContent = '0 g';
    $('ticket-profit').textContent = 'Ganancia: S/ 0.00';
    updateChangeDisplay(0);
    return;
  }
  const prods = state.activeBatch.products;
  const cost = { economica: getCostPerKg(prods.economica), rica: getCostPerKg(prods.rica) };
  let total = 0, grams = 0, cogs = 0;
  list.innerHTML = ticket.map((t, i) => {
    const sub = round2(t.amount * t.qty);
    const g = t.grams * t.qty;
    total += sub; grams += g; cogs += (g / 1000) * cost[t.product];
    return `
      <div class="ticket-row" data-prod="${t.product}">
        <div class="ticket-row-main">
          <strong><i class="dot"></i>${PRODUCTS[t.product].label}</strong>
          <small class="num">${escapeHtml(cleanLabel(t.label))} · ${fmtS(t.amount)} c/u</small>
        </div>
        <div class="stepper">
          <button onclick="updateTicketQty(${i}, -1)" aria-label="Quitar uno">${icon('minus')}</button>
          <span class="num">${t.qty}</span>
          <button onclick="updateTicketQty(${i}, 1)" aria-label="Agregar uno">${icon('plus')}</button>
        </div>
        <strong class="ticket-sub num">${fmtS(sub)}</strong>
      </div>`;
  }).join('');
  total = round2(total);
  setAnimatedText('ticket-total', fmtS(total));
  $('ticket-weight').textContent = grams >= 1000 ? `${(grams / 1000).toFixed(2)} kg` : `${grams} g`;
  $('ticket-profit').textContent = `Ganancia: ${fmtS(total - cogs)}`;
  updateChangeDisplay(total);
}

function setPaidExact() {
  const t = getTicketTotal();
  if (t > 0) $('paid-input').value = t.toFixed(2);
  updateChangeDisplay(t);
}
function setPaidAmount(v) {
  $('paid-input').value = v === '' ? '' : Number(v);
  updateChangeDisplay(getTicketTotal());
}
$('paid-input').addEventListener('input', () => updateChangeDisplay(getTicketTotal()));

function updateChangeDisplay(total) {
  const box = $('change-display');
  const raw = $('paid-input').value;
  if (raw === '' || total <= 0) { box.hidden = true; return; }
  const diff = round2(Number(raw) - total);
  box.hidden = false;
  box.classList.toggle('short', diff < 0);
  $('change-label').textContent = diff < 0 ? 'Falta' : 'Vuelto';
  $('change-value').textContent = fmtS(Math.abs(diff));
}

function renderCartBar() {
  const bar = $('cart-bar');
  const show = activeTab === 'vender' && ticket.length > 0;
  bar.hidden = !show;
  document.body.classList.toggle('has-cart', show);
  if (!show) return;
  const qty = ticket.reduce((a, t) => a + t.qty, 0);
  $('cart-bar-count').textContent = qty;
  $('cart-bar-total').textContent = fmtS(getTicketTotal());
  $('cart-bar-sub').textContent = `${selectedPayMethod === 'Yape/Plin' ? 'Yape / Plin' : 'Efectivo'} · ver pedido`;
}

function openTicketSheet() {
  if (!ticket.length) return;
  document.body.classList.add('sheet-open');
}
function closeTicketSheet() { document.body.classList.remove('sheet-open'); }

function syncPayMethodUI() {
  document.querySelectorAll('#pay-method-chips .seg').forEach(b => b.classList.toggle('active', b.dataset.method === selectedPayMethod));
}
document.querySelectorAll('#pay-method-chips .seg').forEach(b => b.addEventListener('click', () => {
  selectedPayMethod = b.dataset.method;
  syncPayMethodUI();
  renderCartBar();
}));

function getActiveZone() {
  const custom = $('zone-custom').value.trim();
  return custom || state.lastZone || 'Sin zona';
}

function checkoutTicket() {
  if (!ticket.length) { showToast('Agrega una porción al pedido para cobrar'); return; }
  const items = ticket.map(t => ({
    product: t.product,
    label: t.qty > 1 ? `${t.qty}× ${t.label}` : t.label,
    grams: t.grams * t.qty,
    amount: round2(t.amount * t.qty)
  }));
  recordSale(items, {
    method: selectedPayMethod,
    onRecorded: () => {
      ticket = [];
      $('paid-input').value = '';
      selectedPayMethod = 'Efectivo';
      syncPayMethodUI();
      closeTicketSheet();
      renderTicket();
      renderCartBar();
    }
  });
}

/* Registro central de ventas: lo usan Vender y Modo rápido. */
function recordSale(items, opts = {}) {
  const method = opts.method || selectedPayMethod;
  const total = round2(items.reduce((s, i) => s + i.amount, 0));

  if (!opts.force) {
    const need = { economica: 0, rica: 0 };
    items.forEach(i => { need[i.product] += i.grams; });
    const rem = getBatchStats().remainingKg;
    const short = Object.keys(need).find(k => need[k] > 0 && rem[k] * 1000 + 0.5 < need[k]);
    if (short) {
      openConfirmModal({
        title: 'Stock insuficiente',
        message: `Según tu inventario quedan ${rem[short].toFixed(2)} kg de ${PRODUCTS[short].label}. ¿Registrar la venta igual? Si en el balde tienes más, corrígelo en Lotes → Ajuste físico.`,
        confirmLabel: 'Registrar igual',
        onConfirm: () => { recordSale(items, { ...opts, force: true }); }
      });
      return null;
    }
  }

  let zone = opts.zone;
  if (!zone) {
    zone = getActiveZone();
    if ($('zone-custom').value.trim()) {
      if (!state.zones.includes(zone)) state.zones.push(zone);
      state.lastZone = zone;
      $('zone-custom').value = '';
    }
  }

  const sale = {
    id: 'v_' + uid(), ts: Date.now(),
    date: getLocalDateStr(), time: getLocalTimeStr(),
    items, total, method, zone,
    source: opts.source || 'vender'
  };
  state.activeBatch.sales.unshift(sale);
  saveState();
  refresh();
  flashKey(opts.flashKey);
  if (opts.onRecorded) opts.onRecorded(sale);
  showToast(`${fmtS(total)} · ${method === 'Yape/Plin' ? 'Yape/Plin' : 'Efectivo'}`, () => removeSale(sale.id, true));
  return sale;
}

function removeSale(id, silent = false) {
  const idx = state.activeBatch.sales.findIndex(s => s.id === id);
  if (idx < 0) return;
  const [target] = state.activeBatch.sales.splice(idx, 1);
  saveState();
  refresh();
  if (!silent) {
    showToast(`Venta anulada (${fmtS(target.total)})`, () => {
      state.activeBatch.sales.splice(Math.min(idx, state.activeBatch.sales.length), 0, target);
      saveState();
      refresh();
    });
  } else {
    hideToast();
  }
}

function deleteSale(id) {
  const t = state.activeBatch.sales.find(s => s.id === id);
  if (!t) return;
  openConfirmModal({
    title: 'Anular venta',
    message: `¿Anular la venta de ${fmtS(t.total)} (${t.time}, ${t.zone})? El peso vuelve a tu stock.`,
    confirmLabel: 'Sí, anular',
    danger: true,
    onConfirm: () => removeSale(id)
  });
}

function toggleSaleMethod(id) {
  const s = state.activeBatch.sales.find(x => x.id === id);
  if (!s) return;
  const before = s.method;
  s.method = before === 'Efectivo' ? 'Yape/Plin' : 'Efectivo';
  saveState();
  refresh();
  showToast(`Esa venta ahora figura como ${s.method === 'Yape/Plin' ? 'Yape / Plin' : 'Efectivo'}`, () => {
    s.method = before; saveState(); refresh();
  });
}

function openCustomSaleModal(prodKey) {
  const prod = state.activeBatch.products[prodKey];
  const base = prod.pricePerKg;
  openModal(`Peso libre · ${prod.label}`, `
    <form onsubmit="submitCustomSale(event, '${prodKey}')">
      <div class="form-row">
        <label class="field">Peso (gramos)
          <input type="number" inputmode="numeric" id="cs-grams" min="10" step="5" value="250" oninput="syncCustomFromGrams(${base})" required />
        </label>
        <label class="field">Precio total (S/)
          <input type="number" inputmode="decimal" id="cs-amount" min="0.5" step="0.1" value="${(base * 0.25).toFixed(2)}" required />
        </label>
      </div>
      <p class="panel-note">Referencia: ${fmtS(base)}/kg (${fmtS(base * 0.25)} el cuarto). Cambia el monto si haces descuento o combo.</p>
      <button type="submit" class="btn btn-primary btn-block">Agregar</button>
    </form>`, '#cs-grams');
}
function syncCustomFromGrams(pricePerKg) {
  $('cs-amount').value = round2((Number($('cs-grams').value || 0) / 1000) * pricePerKg).toFixed(2);
}
function submitCustomSale(e, prodKey) {
  e.preventDefault();
  const grams = Number($('cs-grams').value);
  const amount = round2(Number($('cs-amount').value));
  if (grams <= 0 || amount <= 0) { showToast('Pon un peso y un monto mayores a cero'); return; }
  closeModal();
  const item = { product: prodKey, label: `Libre (${grams} g)`, grams, amount };
  if (state.oneTapMode) recordSale([item]); else addToTicket(item);
}

/* zonas */
function renderZones() {
  const html = state.zones.map((z, i) =>
    `<button class="chip ${state.lastZone === z ? 'active' : ''}" onclick="selectZoneByIndex(${i})">${escapeHtml(z)}</button>`).join('');
  $('zone-chips').innerHTML = html;
  $('rapido-zones').innerHTML = html + `<button class="chip chip-act" onclick="openZonesModal()" aria-label="Editar zonas">${icon('pencil')}Zonas</button>`;
}
function selectZoneByIndex(i) {
  if (!state.zones[i]) return;
  state.lastZone = state.zones[i];
  $('zone-custom').value = '';
  saveState();
  renderZones();
}
function openZonesModal() {
  const rows = state.zones.map((z, i) => `
    <div class="row row-slim">
      <div class="row-main"><strong>${escapeHtml(z)}</strong></div>
      <button class="btn btn-sm btn-danger" onclick="removeZone(${i})" ${state.zones.length <= 1 ? 'disabled' : ''} aria-label="Quitar ${escapeHtml(z)}">${icon('x')}</button>
    </div>`).join('');
  openModal('Zonas de venta', `
    <div class="rows">${rows}</div>
    <form class="inline-form" onsubmit="addZone(event)">
      <input type="text" id="new-zone" placeholder="Nueva zona o pueblo joven" autocomplete="off" required />
      <button class="btn btn-primary" type="submit">Agregar</button>
    </form>`);
}
function addZone(e) {
  e.preventDefault();
  const z = $('new-zone').value.trim();
  if (!z) return;
  if (!state.zones.includes(z)) state.zones.push(z);
  state.lastZone = z;
  saveState();
  renderZones();
  openZonesModal();
}
function removeZone(i) {
  if (state.zones.length <= 1) return;
  const [z] = state.zones.splice(i, 1);
  if (state.lastZone === z) state.lastZone = state.zones[0];
  saveState();
  renderZones();
  openZonesModal();
}

function renderBoard() {
  const stats = getBatchStats();
  const prods = state.activeBatch.products;
  const ts = todaySales();
  const rev = round2(ts.reduce((a, s) => a + s.total, 0));
  const quarters = sumGrams(ts) / QUARTER_G;

  setAnimatedText('pos-today-rev', fmtS(rev));
  $('pos-today-meta').textContent = `${ts.length} ${ts.length === 1 ? 'venta' : 'ventas'} · ${fmtQ(quarters * QUARTER_G)} cuartos`;

  for (const [k, ids] of [['economica', ['pos-stock-eco', 'pos-stock-eco-bar', 'pos-stock-eco-q']], ['rica', ['pos-stock-rica', 'pos-stock-rica-bar', 'pos-stock-rica-q']]]) {
    const rem = stats.remainingKg[k];
    const pct = prods[k].initialKg > 0 ? Math.max(0, Math.min(100, (rem / prods[k].initialKg) * 100)) : 0;
    setAnimatedText(ids[0], fmtKg(rem));
    $(ids[1]).style.width = pct + '%';
    const cuartos = Math.floor(rem / 0.25 + 1e-9);
    $(ids[2]).textContent = rem <= 0 ? 'Agotado' : `~${cuartos} cuartos · ${pct <= 25 ? 'poco stock' : fmtS(prods[k].pricePerKg * 0.25) + ' c/u'}`;
    $(ids[0]).closest('.meter').classList.toggle('low', pct <= 25);
  }

  const pct = stats.recoveryPct;
  $('pos-ring-label').textContent = Math.round(pct) + '%';
  $('pos-recovery-ring').style.strokeDashoffset = 131.95 - (pct / 100) * 131.95;
  const el = $('pos-breakeven-text');
  if (stats.cashBalance >= 0) {
    el.textContent = `Capital recuperado. Ganancia libre: ${fmtS(stats.cashBalance)}`;
    el.className = 'board-recover ok';
  } else {
    const need = Math.abs(stats.cashBalance);
    const remEco = stats.remainingKg.economica, remRica = stats.remainingKg.rica;
    const kg = remEco + remRica;
    const avgKg = kg > 0 ? (remEco * prods.economica.pricePerKg + remRica * prods.rica.pricePerKg) / kg : 0;
    const q = avgKg > 0 ? Math.ceil(need / (avgKg / 4)) : 0;
    el.textContent = `Falta recuperar ${fmtS(need)}${q > 0 ? ` · unos ${q} cuartos` : ''}`;
    el.className = 'board-recover';
  }
}

function renderActivity() {
  const ts = todaySales();
  $('today-count-badge').textContent = ts.length;
  const box = $('today-sales-list');
  if (!ts.length) {
    box.innerHTML = `<div class="empty"><span class="empty-ico">${icon('leaf')}</span><p>Aún no hay ventas hoy. Las que registres aparecerán aquí.</p></div>`;
    return;
  }
  box.innerHTML = ts.map(s => `
    <div class="row">
      <div class="row-main">
        <strong>${escapeHtml(saleSummary(s))}</strong>
        <small>${s.time} · ${escapeHtml(s.zone)}</small>
      </div>
      <button class="method-tag ${s.method === 'Yape/Plin' ? 'yape' : ''}" onclick="toggleSaleMethod('${s.id}')" aria-label="Cambiar medio de pago">
        ${icon(s.method === 'Yape/Plin' ? 'smartphone' : 'banknote')}${s.method === 'Yape/Plin' ? 'Yape' : 'Efectivo'}
      </button>
      <strong class="row-amt num">${fmtS(s.total)}</strong>
      <button class="icon-btn icon-btn-sm danger" onclick="deleteSale('${s.id}')" aria-label="Anular venta">${icon('x')}</button>
    </div>`).join('');
}

function renderVender() {
  renderQuickButtons();
  renderBoard();
  renderZones();
  renderModeSwitch();
  syncPayMethodUI();
  renderTicket();
  renderActivity();
}

function renderHeader() {
  const rev = round2(todaySales().reduce((a, s) => a + s.total, 0));
  $('header-batch-name').textContent = state.activeBatch.name;
  setAnimatedText('header-today-sales', fmtS(rev));
}

/* =====================================================================
   MODO RÁPIDO
   ===================================================================== */
const RAPID_COMBOS = [
  ['economica', 'Efectivo'], ['economica', 'Yape/Plin'],
  ['rica', 'Efectivo'], ['rica', 'Yape/Plin']
];

function quickModeSale(product, method) {
  vibrate(14);
  const price = round2(state.activeBatch.products[product].pricePerKg * 0.25);
  recordSale(
    [{ product, label: '¼ kg (250 g)', grams: QUARTER_G, amount: price }],
    { method, zone: state.lastZone, source: 'rapido', flashKey: `r|${product}|${method}` }
  );
}

function renderRapido() {
  const stats = getBatchStats();
  const ts = todaySales();
  const prods = state.activeBatch.products;

  const padsBox = $('rapido-pads');
  const info = RAPID_COMBOS.map(([prod, method]) => {
    const price = round2(prods[prod].pricePerKg * 0.25);
    const count = sumGrams(ts, prod, method) / QUARTER_G;
    const left = Math.floor(stats.remainingKg[prod] / 0.25 + 1e-9);
    return { prod, method, price, count: Number.isInteger(count) ? String(count) : count.toFixed(1), left: left > 0 ? 'quedan ' + left : 'sin stock' };
  });
  if (padsBox.children.length !== RAPID_COMBOS.length) {
    padsBox.innerHTML = info.map(i => {
      const yape = i.method === 'Yape/Plin';
      return `
      <button class="rpad ${yape ? 'is-yape' : ''}" data-prod="${i.prod}" data-key="r|${i.prod}|${i.method}" onclick="quickModeSale('${i.prod}','${i.method}')">
        <span class="rpad-seal" aria-hidden="true"></span>
        <span class="rpad-top">
          <span class="rpad-name">${PRODUCTS[i.prod].label}</span>
          <span class="rpad-count num"></span>
        </span>
        <span class="rpad-price num"></span>
        <span class="rpad-bottom">
          <span class="rpad-method">${icon(yape ? 'smartphone' : 'banknote')}${yape ? 'Yape / Plin' : 'Efectivo'}</span>
          <span class="rpad-left num"></span>
        </span>
      </button>`;
    }).join('');
  }
  /* Se actualiza en el mismo lugar (sin reemplazar los botones) para que los toques rápidos no se pierdan. */
  info.forEach((i, n) => {
    const el = padsBox.children[n];
    el.setAttribute('aria-label', `${PRODUCTS[i.prod].label}, ${i.method === 'Yape/Plin' ? 'Yape o Plin' : 'efectivo'}, ${fmtS(i.price)}. Van ${i.count} hoy`);
    el.querySelector('.rpad-count').textContent = i.count;
    el.querySelector('.rpad-price').textContent = fmtS0(i.price);
    el.querySelector('.rpad-left').textContent = i.left;
  });

  const rev = round2(ts.reduce((a, s) => a + s.total, 0));
  setAnimatedText('quick-today-total', fmtS(rev));
  $('quick-cash').textContent = fmtS(ts.filter(s => s.method === 'Efectivo').reduce((a, s) => a + s.total, 0));
  $('quick-digital').textContent = fmtS(ts.filter(s => s.method === 'Yape/Plin').reduce((a, s) => a + s.total, 0));
  $('quick-count').textContent = fmtQ(sumGrams(ts));

  const last = ts[0];
  const btn = $('undo-last');
  btn.disabled = !last;
  $('undo-last-text').textContent = last
    ? `Deshacer: ${saleSummary(last)} · ${fmtS(last.total)} · ${last.method === 'Yape/Plin' ? 'Yape' : 'Efectivo'}`
    : 'Sin ventas hoy para deshacer';

  renderZones();
  syncWakeUI();
}

function undoLastSale() {
  const last = todaySales()[0];
  if (!last) return;
  vibrate([10, 40, 10]);
  removeSale(last.id);
}

/* pantalla siempre encendida */
let wakeLock = null;
async function setWakeLock(on) {
  try {
    if (on && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (e) { /* el navegador puede negarlo (batería baja) */ }
}
function syncWakeUI() {
  const supported = 'wakeLock' in navigator;
  $('wake-row').hidden = !supported;
  $('wake-toggle').checked = !!state.keepAwake;
}
$('wake-toggle').addEventListener('change', e => {
  state.keepAwake = e.target.checked;
  saveState();
  setWakeLock(state.keepAwake);
  showToast(state.keepAwake ? 'La pantalla no se apagará mientras uses la app' : 'La pantalla vuelve a apagarse sola');
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (state.keepAwake) setWakeLock(true);
    refresh();
  }
});

/* =====================================================================
   CIERRE DEL DÍA
   ===================================================================== */
function buildDaySummary(date = getLocalDateStr()) {
  const m = computePeriodMetrics(getPeriodData(date, date));
  const sales = state.activeBatch.sales.filter(s => s.date === date);
  const stats = getBatchStats();
  const ecoQ = sumGrams(sales, 'economica') / QUARTER_G;
  const ricaQ = sumGrams(sales, 'rica') / QUARTER_G;
  const shrinkG = state.activeBatch.shrinkages.filter(x => x.date === date).reduce((a, x) => a + x.grams, 0);
  return {
    date, m, count: sales.length, ecoQ, ricaQ, shrinkG, stats,
    cashInHand: round2(m.cash - m.expTotal)
  };
}
function daySummaryText(d) {
  return [
    `🫒 *HAPPY OLIVA* · ${fmtDate(d.date)}`,
    `💰 *Vendido:* ${fmtS(d.m.rev)} (${d.count} ventas)`,
    `   • Efectivo: ${fmtS(d.m.cash)} | Yape/Plin: ${fmtS(d.m.yape)}`,
    `🛍️ *Cuartos:* Económica ${fmtQ(d.ecoQ * QUARTER_G)} | Rica ${fmtQ(d.ricaQ * QUARTER_G)}`,
    `⛽ *Gastos:* ${fmtS(d.m.expTotal)}`,
    `📊 *Ganancia del día:* ${fmtS(d.m.netProfit)}`,
    `💵 *Efectivo neto en mano:* ${fmtS(d.cashInHand)}`,
    `📦 *Stock:* Eco ${d.stats.remainingKg.economica.toFixed(2)} kg | Rica ${d.stats.remainingKg.rica.toFixed(2)} kg`
  ].join('\n');
}
function openDayClose() {
  const d = buildDaySummary();
  const line = (k, v, cls = '') => `<div class="sum-line ${cls}"><span>${k}</span><strong class="num">${v}</strong></div>`;
  openModal(`Cierre de hoy · ${fmtDate(d.date)}`, `
    <div class="sum">
      ${line('Vendido', fmtS(d.m.rev), 'big')}
      ${line('Efectivo', fmtS(d.m.cash))}
      ${line('Yape / Plin', fmtS(d.m.yape))}
      ${line('Cuartos Económica', fmtQ(d.ecoQ * QUARTER_G))}
      ${line('Cuartos Rica', fmtQ(d.ricaQ * QUARTER_G))}
      ${line('Gastos del día', '-' + fmtS(d.m.expTotal))}
      ${line('Merma', d.shrinkG + ' g')}
      ${line('Ganancia del día', fmtS(d.m.netProfit), d.m.netProfit >= 0 ? 'pos' : 'neg')}
      ${line('Efectivo neto en mano', fmtS(d.cashInHand), 'big')}
    </div>
    <p class="panel-note">Efectivo neto = ventas en efectivo menos los gastos de hoy.</p>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="shareText(daySummaryText(buildDaySummary()))">${icon('share-2')}Enviar por WhatsApp</button>
      <button class="btn" onclick="copyText(daySummaryText(buildDaySummary()))">${icon('copy')}Copiar</button>
    </div>`);
}
async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}
function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('Copiado'), () => showFallbackCopy(text));
  } else showFallbackCopy(text);
}
function showFallbackCopy(text) {
  openModal('Copiar texto', `<textarea rows="9" readonly onfocus="this.select()">${escapeHtml(text)}</textarea>`);
}

/* =====================================================================
   GASTOS Y MERMA
   ===================================================================== */
function pushExpense(exp, msg) {
  state.activeBatch.expenses.unshift(exp);
  saveState();
  refresh();
  showToast(msg, () => {
    state.activeBatch.expenses = state.activeBatch.expenses.filter(x => x.id !== exp.id);
    saveState(); refresh();
  });
}
function quickExpense(category, amount, note) {
  pushExpense({ id: 'g_' + uid(), date: getLocalDateStr(), category, amount: round2(amount), note }, `Gasto registrado: ${note} ${fmtS(amount)}`);
}
function submitExpense(e) {
  e.preventDefault();
  const category = $('exp-cat').value;
  const amount = round2(Number($('exp-amount').value));
  if (!amount || amount <= 0) { showToast('Pon un monto mayor a cero'); return; }
  const exp = { id: 'g_' + uid(), date: $('exp-date').value || getLocalDateStr(), category, amount, note: $('exp-note').value.trim() || category };
  $('exp-amount').value = '';
  $('exp-note').value = '';
  pushExpense(exp, `Gasto registrado: ${fmtS(amount)}`);
}

function pushShrink(sh) {
  state.activeBatch.shrinkages.unshift(sh);
  saveState();
  refresh();
  showToast(`Merma descontada: ${sh.grams} g de ${PRODUCTS[sh.product].label}`, () => {
    state.activeBatch.shrinkages = state.activeBatch.shrinkages.filter(x => x.id !== sh.id);
    saveState(); refresh();
  });
}
function quickShrink(product, grams) {
  pushShrink({ id: 'm_' + uid(), date: getLocalDateStr(), product, grams, reason: 'Degustación en ruta' });
}
function updateShrinkPreview() {
  const grams = Number($('shrink-grams').value || 0);
  const el = $('shrink-preview');
  if (grams <= 0) { el.textContent = ''; return; }
  const costKg = getCostPerKg(state.activeBatch.products[$('shrink-prod').value]);
  el.textContent = `Costo de esa merma (${fmtS(costKg)}/kg): ${fmtS((grams / 1000) * costKg)}`;
}
function submitShrink(e) {
  e.preventDefault();
  const grams = Number($('shrink-grams').value);
  if (!grams || grams <= 0) { showToast('Pon los gramos perdidos'); return; }
  const sh = { id: 'm_' + uid(), date: $('shrink-date').value || getLocalDateStr(), product: $('shrink-prod').value, grams, reason: $('shrink-reason').value };
  $('shrink-grams').value = '';
  updateShrinkPreview();
  pushShrink(sh);
}

function deleteExpense(id) {
  const t = state.activeBatch.expenses.find(e => e.id === id);
  if (!t) return;
  openConfirmModal({
    title: 'Eliminar gasto',
    message: `¿Eliminar el gasto "${t.note}" de ${fmtS(t.amount)}?`,
    confirmLabel: 'Sí, eliminar', danger: true,
    onConfirm: () => {
      state.activeBatch.expenses = state.activeBatch.expenses.filter(e => e.id !== id);
      saveState(); refresh();
      showToast('Gasto eliminado', () => { state.activeBatch.expenses.unshift(t); saveState(); refresh(); });
    }
  });
}
function deleteShrink(id) {
  const t = state.activeBatch.shrinkages.find(s => s.id === id);
  if (!t) return;
  openConfirmModal({
    title: 'Eliminar merma',
    message: `¿Eliminar la merma de ${t.grams} g de ${PRODUCTS[t.product].label}? Esos gramos vuelven a tu stock.`,
    confirmLabel: 'Sí, eliminar', danger: true,
    onConfirm: () => {
      state.activeBatch.shrinkages = state.activeBatch.shrinkages.filter(s => s.id !== id);
      saveState(); refresh();
      showToast('Merma eliminada', () => { state.activeBatch.shrinkages.unshift(t); saveState(); refresh(); });
    }
  });
}

function renderGastos() {
  const today = getLocalDateStr();
  if (!$('exp-date').value) $('exp-date').value = today;
  if (!$('shrink-date').value) $('shrink-date').value = today;
  const prods = state.activeBatch.products;
  const ecoCost = getCostPerKg(prods.economica), ricaCost = getCostPerKg(prods.rica);
  const sel = $('shrink-prod');
  sel.options[0].textContent = "Económica";
  sel.options[1].textContent = "Rica";
  updateShrinkPreview();

  const stats = getBatchStats();
  $('exp-only-badge').textContent = `Gastos: ${fmtS(stats.expensesTotal)}`;
  $('exp-total-badge').textContent = `Mermas: ${fmtS(stats.shrinkCost)}`;

  const catIcon = { GLP: 'fuel', Bolsas: 'shopping-bag', Mantenimiento: 'wallet', Otros: 'tag' };
  const rows = [
    ...state.activeBatch.expenses.map(e => ({ ...e, kind: 'expense' })),
    ...state.activeBatch.shrinkages.map(s => ({ ...s, kind: 'shrink' }))
  ].sort((a, b) => b.date.localeCompare(a.date));

  const wrap = $('expenses-table-wrap');
  if (!rows.length) {
    wrap.innerHTML = `<div class="empty"><span class="empty-ico">${icon('fuel')}</span><p>Todavía no hay gastos ni mermas en este lote.</p></div>`;
    return;
  }
  wrap.innerHTML = rows.map(r => {
    if (r.kind === 'expense') {
      return `
        <div class="row">
          <span class="row-ico">${icon(catIcon[r.category] || 'tag')}</span>
          <div class="row-main"><strong>${escapeHtml(r.note)}</strong><small>${fmtDate(r.date)} · ${escapeHtml(r.category)}</small></div>
          <strong class="row-amt neg num">-${fmtS(r.amount)}</strong>
          <button class="icon-btn icon-btn-sm danger" onclick="deleteExpense('${r.id}')" aria-label="Eliminar gasto">${icon('x')}</button>
        </div>`;
    }
    const val = (r.grams / 1000) * (r.product === 'economica' ? ecoCost : ricaCost);
    return `
      <div class="row">
        <span class="row-ico muted">${icon('scale')}</span>
        <div class="row-main"><strong>Merma · ${PRODUCTS[r.product].label} · ${r.grams} g</strong><small>${fmtDate(r.date)} · ${escapeHtml(r.reason)}</small></div>
        <strong class="row-amt muted num">-${fmtS(val)}</strong>
        <button class="icon-btn icon-btn-sm danger" onclick="deleteShrink('${r.id}')" aria-label="Eliminar merma">${icon('x')}</button>
      </div>`;
  }).join('');
}

/* =====================================================================
   REPORTES
   ===================================================================== */
document.querySelectorAll('#report-period-chips .chip').forEach(ch => ch.addEventListener('click', () => {
  reportPeriod = ch.dataset.period;
  document.querySelectorAll('#report-period-chips .chip').forEach(c => c.classList.toggle('active', c === ch));
  $('custom-date-range').hidden = reportPeriod !== 'custom';
  renderReports();
}));

function getPeriodRange() {
  const today = getLocalDateStr();
  if (reportPeriod === 'today') return { from: today, to: today };
  if (reportPeriod === '7d') { const d = new Date(); d.setDate(d.getDate() - 6); return { from: getLocalDateStr(d), to: today }; }
  if (reportPeriod === 'custom') return { from: $('rep-from').value || '0000-00-00', to: $('rep-to').value || '9999-12-31' };
  return { from: '0000-00-00', to: '9999-12-31' };
}
function getPeriodData(from, to) {
  const b = state.activeBatch;
  const inR = d => d >= from && d <= to;
  return { from, to, sales: b.sales.filter(s => inR(s.date)), expenses: b.expenses.filter(e => inR(e.date)), shrinkages: b.shrinkages.filter(s => inR(s.date)) };
}
function getFilteredPeriodData() { const r = getPeriodRange(); return getPeriodData(r.from, r.to); }

function computePeriodMetrics(f) {
  const prods = state.activeBatch.products;
  const cost = { economica: getCostPerKg(prods.economica), rica: getCostPerKg(prods.rica) };
  let rev = 0, cash = 0, yape = 0, cogs = 0, soldKg = 0;
  const byProd = { economica: { kg: 0, rev: 0, cogs: 0 }, rica: { kg: 0, rev: 0, cogs: 0 } };
  const byZone = {}, byDay = {}, byHour = {};
  const day = d => byDay[d] || (byDay[d] = { rev: 0, cost: 0, kg: 0, count: 0 });

  for (const s of f.sales) {
    rev += s.total;
    if (s.method === 'Yape/Plin') yape += s.total; else cash += s.total;
    (byZone[s.zone] = byZone[s.zone] || { rev: 0, count: 0 });
    byZone[s.zone].rev += s.total; byZone[s.zone].count += 1;
    const dd = day(s.date); dd.rev += s.total; dd.count += 1;
    const h = parseInt(String(s.time).slice(0, 2), 10);
    if (Number.isFinite(h)) byHour[h] = (byHour[h] || 0) + s.total;
    for (const it of s.items) {
      const kg = it.grams / 1000;
      const c = kg * (cost[it.product] || 0);
      cogs += c; soldKg += kg; dd.cost += c; dd.kg += kg;
      const bp = byProd[it.product] || byProd.economica;
      bp.kg += kg; bp.rev += it.amount; bp.cogs += c;
    }
  }
  let expTotal = 0;
  const expCat = { GLP: 0, Bolsas: 0, Mantenimiento: 0, Otros: 0 };
  for (const e of f.expenses) {
    expTotal += e.amount;
    expCat[e.category] = (expCat[e.category] || 0) + e.amount;
    day(e.date).cost += e.amount;
  }
  let shrinkCost = 0;
  for (const sh of f.shrinkages) {
    const c = (sh.grams / 1000) * (cost[sh.product] || 0);
    shrinkCost += c;
    day(sh.date).cost += c;
  }
  rev = round2(rev); cogs = round2(cogs); expTotal = round2(expTotal); shrinkCost = round2(shrinkCost);
  const grossProfit = round2(rev - cogs);
  const netProfit = round2(grossProfit - expTotal - shrinkCost);
  const costBase = cogs + expTotal + shrinkCost;
  return {
    rev, cash: round2(cash), yape: round2(yape), cogs, soldKg: round3(soldKg),
    expTotal, expCat, shrinkCost, grossProfit, netProfit,
    grossMargin: rev > 0 ? round2((grossProfit / rev) * 100) : 0,
    netMargin: rev > 0 ? round2((netProfit / rev) * 100) : 0,
    roi: costBase > 0 ? round2((netProfit / costBase) * 100) : 0,
    byProd, byZone, byDay, byHour
  };
}

function renderReports() {
  if (!$('rep-from').value) $('rep-from').value = state.activeBatch.createdAt || getLocalDateStr();
  if (!$('rep-to').value) $('rep-to').value = getLocalDateStr();
  const filtered = getFilteredPeriodData();
  const m = computePeriodMetrics(filtered);
  const full = getBatchStats();
  const totalHist = round2(state.closedBatches.reduce((a, b) => a + num(b.netProfit), 0) + full.netProfit);

  $('rep-accumulated-sub').textContent = `Ganancia acumulada de todos los lotes: ${fmtS(totalHist)}`;
  $('print-subtitle').textContent = `${state.activeBatch.name} · Generado: ${getLocalDateStr()} ${getLocalTimeStr()}`;

  setAnimatedText('rep-kpi-rev', fmtS(m.rev));
  $('rep-kpi-pay').textContent = `Efectivo ${fmtS(m.cash)} · Yape ${fmtS(m.yape)}`;
  setAnimatedText('rep-kpi-net', fmtS(m.netProfit));
  $('rep-kpi-net').style.color = m.netProfit >= 0 ? 'var(--pos)' : 'var(--neg)';
  $('rep-kpi-margin').textContent = `Margen neto ${m.netMargin.toFixed(1)}%`;
  setAnimatedText('rep-kpi-roi', `${m.roi.toFixed(1)}%`);
  $('rep-kpi-kg').textContent = `${m.soldKg.toFixed(2)} kg vendidos`;
  setAnimatedText('rep-kpi-cashflow', fmtS(full.cashBalance));
  $('rep-kpi-cashflow').style.color = full.cashBalance >= 0 ? 'var(--pos)' : 'var(--gold-ink)';
  $('rep-kpi-cashflow-sub').textContent = full.cashBalance >= 0 ? 'Inversión y gastos recuperados' : 'Falta recuperar inversión y gastos';

  const neg = v => `<td class="right neg">-${fmtS(v)}</td>`;
  $('pl-table').innerHTML = `
    <tbody>
      <tr class="pl-section"><td>(+) Ingresos por ventas</td><td class="right">${fmtS(m.rev)}</td></tr>
      <tr><td class="indent">Económica (${m.byProd.economica.kg.toFixed(2)} kg)</td><td class="right">${fmtS(m.byProd.economica.rev)}</td></tr>
      <tr><td class="indent">Rica (${m.byProd.rica.kg.toFixed(2)} kg)</td><td class="right">${fmtS(m.byProd.rica.rev)}</td></tr>
      <tr><td>(−) Costo de lo vendido</td>${neg(m.cogs)}</tr>
      <tr class="pl-section"><td>(=) Utilidad bruta (${m.grossMargin.toFixed(1)}%)</td><td class="right">${fmtS(m.grossProfit)}</td></tr>
      <tr><td>(−) Gastos de ruta</td>${neg(m.expTotal)}</tr>
      <tr><td class="indent">GLP / combustible</td><td class="right">-${fmtS(m.expCat.GLP || 0)}</td></tr>
      <tr><td class="indent">Bolsas / empaques</td><td class="right">-${fmtS(m.expCat.Bolsas || 0)}</td></tr>
      <tr><td class="indent">Mantenimiento y otros</td><td class="right">-${fmtS((m.expCat.Mantenimiento || 0) + (m.expCat.Otros || 0))}</td></tr>
      <tr><td>(−) Mermas y degustación</td>${neg(m.shrinkCost)}</tr>
      <tr class="pl-total"><td>(=) Utilidad neta (${m.netMargin.toFixed(1)}%)</td><td class="right" style="color:${m.netProfit >= 0 ? 'var(--pos)' : 'var(--neg)'}">${fmtS(m.netProfit)}</td></tr>
    </tbody>`;

  const pe = m.byProd.economica, pr = m.byProd.rica;
  $('prod-breakdown-table').innerHTML = `
    <thead><tr><th>Variedad</th><th class="right">Kilos</th><th class="right">Ingresos</th><th class="right">Utilidad</th></tr></thead>
    <tbody>
      <tr data-prod="economica"><td><span class="tag"><i class="dot"></i>Económica</span></td><td class="right">${pe.kg.toFixed(2)}</td><td class="right">${fmtS(pe.rev)}</td><td class="right pos">${fmtS(pe.rev - pe.cogs)}</td></tr>
      <tr data-prod="rica"><td><span class="tag"><i class="dot"></i>Rica</span></td><td class="right">${pr.kg.toFixed(2)}</td><td class="right">${fmtS(pr.rev)}</td><td class="right pos">${fmtS(pr.rev - pr.cogs)}</td></tr>
    </tbody>`;

  const prods = state.activeBatch.products;
  const avgE = full.byProd.economica.soldKg > 0 ? full.byProd.economica.rev / full.byProd.economica.soldKg : prods.economica.pricePerKg;
  const avgR = full.byProd.rica.soldKg > 0 ? full.byProd.rica.rev / full.byProd.rica.soldKg : prods.rica.pricePerKg;
  const estRem = round2(full.remainingKg.economica * avgE + full.remainingKg.rica * avgR);
  const estRev = round2(full.revenue + estRem);
  const estNet = round2(estRev - full.totalInvestment - full.expensesTotal);
  const base = full.totalInvestment + full.expensesTotal;
  const estRoi = base > 0 ? round2((estNet / base) * 100) : 0;
  $('projection-box').innerHTML = `
    <div class="sum">
      <div class="sum-line"><span>Por vender (${full.totalRemainingKg.toFixed(2)} kg)</span><strong class="num">${fmtS(estRem)}</strong></div>
      <div class="sum-line"><span>Ingresos totales del lote</span><strong class="num">${fmtS(estRev)}</strong></div>
      <div class="sum-line big pos"><span>Ganancia final estimada</span><strong class="num">${fmtS(estNet)}</strong></div>
      <div class="sum-line"><span>ROI final estimado</span><strong class="num">${estRoi.toFixed(1)}%</strong></div>
    </div>
    <p class="panel-note">Estimado con el precio promedio al que ya vendiste. Considera los gastos registrados hasta hoy.</p>`;

  renderDailyChart(m.byDay);
  renderMixDonut(m);
  renderZoneBreakdown(m.byZone, m.rev);
  renderHourChart(m.byHour);
  renderDailySummary(m.byDay);
  renderLedger(filtered.sales);
}

function emptyBlock(ico, text) {
  return `<div class="empty"><span class="empty-ico">${icon(ico)}</span><p>${text}</p></div>`;
}

function renderMixDonut(m) {
  const box = $('mix-donut');
  if (m.rev <= 0) { box.innerHTML = ''; return; }
  const ecoPct = (m.byProd.economica.rev / m.rev) * 100;
  const circ = 2 * Math.PI * 26;
  const ecoLen = (ecoPct / 100) * circ;
  box.innerHTML = `
    <div class="mix">
      <svg viewBox="0 0 68 68" width="72" height="72" style="transform:rotate(-90deg)" aria-hidden="true">
        <circle cx="34" cy="34" r="26" class="donut-bg" fill="none" stroke-width="11" />
        <circle cx="34" cy="34" r="26" class="donut-eco" fill="none" stroke-width="11" stroke-dasharray="${ecoLen.toFixed(2)} ${circ.toFixed(2)}" />
        <circle cx="34" cy="34" r="26" class="donut-rica" fill="none" stroke-width="11" stroke-dasharray="${(circ - ecoLen).toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="-${ecoLen.toFixed(2)}" />
      </svg>
      <div class="mix-legend num">
        <p><span><i class="dot dot-eco"></i>Económica</span><strong>${ecoPct.toFixed(0)}% · ${fmtS(m.byProd.economica.rev)}</strong></p>
        <p><span><i class="dot dot-rica"></i>Rica</span><strong>${(100 - ecoPct).toFixed(0)}% · ${fmtS(m.byProd.rica.rev)}</strong></p>
      </div>
    </div>`;
}

function renderZoneBreakdown(byZone, total) {
  const entries = Object.entries(byZone).sort((a, b) => b[1].rev - a[1].rev);
  $('zone-breakdown').innerHTML = !entries.length ? emptyBlock('map-pin', 'Aún no hay ventas por zona en este periodo.') :
    entries.map(([z, i]) => {
      const pct = total > 0 ? (i.rev / total) * 100 : 0;
      return `
        <div class="zone-row">
          <div class="zone-line"><strong>${escapeHtml(z)} <small>${i.count} ventas</small></strong><span class="num">${fmtS(i.rev)} · ${pct.toFixed(0)}%</span></div>
          <div class="bar"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>`;
    }).join('');
}

function renderHourChart(byHour) {
  const hours = Object.keys(byHour).map(Number);
  const box = $('hour-chart');
  if (!hours.length) { box.innerHTML = emptyBlock('clock', 'Cuando registres ventas verás en qué horas se mueve más tu carrito.'); return; }
  const lo = Math.max(0, Math.min(...hours) - 0), hi = Math.min(23, Math.max(...hours));
  const max = Math.max(...Object.values(byHour));
  const best = Object.keys(byHour).reduce((a, h) => byHour[h] > byHour[a] ? h : a);
  let cols = '';
  for (let h = lo; h <= hi; h++) {
    const v = byHour[h] || 0;
    cols += `<div class="hcol ${String(h) === String(best) ? 'best' : ''}"><span class="hval num">${v ? Math.round(v) : ''}</span><div class="hbar" style="height:${Math.max(v ? 6 : 2, (v / max) * 100)}%"></div><span class="hlab num">${h}h</span></div>`;
  }
  box.innerHTML = `<div class="hours">${cols}</div><p class="panel-note">Tu mejor hora: <strong>${best}:00 a ${Number(best) + 1}:00</strong> (S/ ${Math.round(byHour[best])} vendidos en total en esa hora).</p>`;
}

function renderDailyChart(byDay) {
  const box = $('daily-chart');
  const days = Object.keys(byDay).sort();
  if (!days.length) { box.innerHTML = emptyBlock('trending-up', 'Registra ventas o gastos para ver el gráfico diario.'); return; }
  const maxVal = Math.max(10, ...days.map(d => Math.max(byDay[d].rev, byDay[d].cost)));
  const gw = 58, padL = 44, padR = 12, padT = 22, padB = 30, ch = 150;
  const width = Math.max(320, padL + padR + days.length * gw);
  const height = ch + padT + padB;
  const mid = padT + ch / 2;
  const bars = days.map((d, i) => {
    const x0 = padL + i * gw + 8;
    const rh = (byDay[d].rev / maxVal) * ch, kh = (byDay[d].cost / maxVal) * ch;
    return `
      <g>
        <rect class="c-rev" x="${x0}" y="${padT + ch - rh}" width="18" height="${Math.max(3, rh)}" rx="5"><title>${d} Ingresos ${fmtS(byDay[d].rev)}</title></rect>
        <rect class="c-cost" x="${x0 + 21}" y="${padT + ch - kh}" width="18" height="${Math.max(3, kh)}" rx="5"><title>${d} Costos y gastos ${fmtS(byDay[d].cost)}</title></rect>
        ${days.length <= 10 && byDay[d].rev > 0 ? `<text class="c-val" x="${x0 + 9}" y="${padT + ch - rh - 5}" text-anchor="middle">${Math.round(byDay[d].rev)}</text>` : ''}
        <text class="c-lab" x="${x0 + 20}" y="${padT + ch + 17}" text-anchor="middle">${d.slice(8)}/${d.slice(5, 7)}</text>
      </g>`;
  }).join('');
  box.innerHTML = `
    <div class="legend"><span><i class="dot dot-acc"></i>Ingresos</span><span><i class="dot dot-gold"></i>Costo + gastos</span></div>
    <div class="chart-scroll">
      <svg viewBox="0 0 ${width} ${height}" style="width:${width}px;max-width:none;height:auto" role="img" aria-label="Ingresos contra costos por día">
        <line class="c-grid" x1="${padL}" y1="${padT}" x2="${width - padR}" y2="${padT}" stroke-dasharray="3 4" />
        <line class="c-grid" x1="${padL}" y1="${mid}" x2="${width - padR}" y2="${mid}" stroke-dasharray="3 4" />
        <line class="c-grid" x1="${padL}" y1="${padT + ch}" x2="${width - padR}" y2="${padT + ch}" />
        <text class="c-lab" x="${padL - 6}" y="${padT + 4}" text-anchor="end">S/${Math.ceil(maxVal)}</text>
        <text class="c-lab" x="${padL - 6}" y="${mid + 4}" text-anchor="end">S/${Math.ceil(maxVal / 2)}</text>
        <text class="c-lab" x="${padL - 6}" y="${padT + ch + 3}" text-anchor="end">0</text>
        ${bars}
      </svg>
    </div>`;
}

function renderDailySummary(byDay) {
  const wrap = $('daily-summary-wrap');
  const days = Object.keys(byDay).sort().reverse();
  if (!days.length) { wrap.innerHTML = emptyBlock('calendar', 'No hay movimientos en este periodo.'); return; }
  wrap.innerHTML = `
    <table class="num">
      <thead><tr><th>Día</th><th class="right">Ventas</th><th class="right">Ingresos</th><th class="right">Costos</th><th class="right">Utilidad</th></tr></thead>
      <tbody>${days.map(d => {
        const i = byDay[d], util = round2(i.rev - i.cost);
        return `<tr><td><strong>${fmtDate(d)}</strong></td><td class="right">${i.count}</td><td class="right">${fmtS(i.rev)}</td><td class="right muted">-${fmtS(i.cost)}</td><td class="right ${util >= 0 ? 'pos' : 'neg'}"><strong>${fmtS(util)}</strong></td></tr>`;
      }).join('')}</tbody>
    </table>`;
}

function renderLedger(sales) {
  $('rep-ledger-count').textContent = sales.length;
  const wrap = $('rep-ledger-wrap');
  if (!sales.length) { wrap.innerHTML = emptyBlock('receipt', 'No hay ventas en el periodo elegido.'); return; }
  wrap.innerHTML = sales.map(s => `
    <div class="row row-slim">
      <div class="row-main"><strong>${escapeHtml(saleSummary(s))}</strong><small>${fmtDate(s.date)} ${s.time} · ${escapeHtml(s.zone)} · ${s.method === 'Yape/Plin' ? 'Yape/Plin' : 'Efectivo'}</small></div>
      <strong class="row-amt num">${fmtS(s.total)}</strong>
    </div>`).join('');
}

/* exportar */
function csvText(v) {
  const s = String(v == null ? '' : v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}
function exportCSV() {
  const b = state.activeBatch;
  const st = getBatchStats();
  const lines = [
    ['REPORTE CONTABLE - HAPPY OLIVA', csvText(b.name)],
    ['Generado', `${getLocalDateStr()} ${getLocalTimeStr()}`],
    [],
    ['RESUMEN DEL LOTE', 'Valor'],
    ['Inversion mercaderia (S/)', st.totalInvestment.toFixed(2)],
    ['Ingresos por ventas (S/)', st.revenue.toFixed(2)],
    ['Costo de lo vendido (S/)', st.cogs.toFixed(2)],
    ['Utilidad bruta (S/)', st.grossProfit.toFixed(2)],
    ['Gastos de ruta (S/)', st.expensesTotal.toFixed(2)],
    ['Mermas al costo (S/)', st.shrinkCost.toFixed(2)],
    ['Utilidad neta (S/)', st.netProfit.toFixed(2)],
    ['Stock restante Economica (kg)', st.remainingKg.economica.toFixed(2)],
    ['Stock restante Rica (kg)', st.remainingKg.rica.toFixed(2)],
    [],
    ['LIBRO DE VENTAS'],
    ['Fecha', 'Hora', 'Detalle', 'Gramos', 'Total (S/)', 'Medio de pago', 'Zona']
  ];
  for (const s of b.sales) {
    lines.push([s.date, s.time, csvText(saleSummary(s)), s.items.reduce((a, i) => a + i.grams, 0), s.total.toFixed(2), s.method, csvText(s.zone)]);
  }
  lines.push([], ['GASTOS Y MERMAS'], ['Fecha', 'Tipo', 'Detalle', 'Monto (S/)']);
  for (const e of b.expenses) lines.push([e.date, e.category, csvText(e.note), (-e.amount).toFixed(2)]);
  const cost = { economica: getCostPerKg(b.products.economica), rica: getCostPerKg(b.products.rica) };
  for (const sh of b.shrinkages) lines.push([sh.date, `Merma ${PRODUCTS[sh.product].short}`, csvText(`${sh.grams} g - ${sh.reason}`), (-(sh.grams / 1000) * cost[sh.product]).toFixed(2)]);

  const csv = '﻿' + lines.map(r => r.map(c => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `HappyOliva_${b.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${getLocalDateStr()}.csv`);
  showToast('Excel (.csv) descargado');
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function copyWhatsAppReport() {
  const f = getFilteredPeriodData();
  const m = computePeriodMetrics(f);
  const st = getBatchStats();
  const label = { all: 'Todo el lote', today: 'Hoy', '7d': 'Últimos 7 días', custom: 'Rango elegido' }[reportPeriod];
  copyText([
    `🫒 *REPORTE HAPPY OLIVA* (${state.activeBatch.name})`,
    `📅 ${label} · ${getLocalDateStr()}`,
    `💰 *Ventas:* ${fmtS(m.rev)} (${m.soldKg.toFixed(2)} kg)`,
    `   • Efectivo: ${fmtS(m.cash)} | Yape/Plin: ${fmtS(m.yape)}`,
    `⛽ *Gastos:* ${fmtS(m.expTotal)}`,
    `📊 *Utilidad neta:* ${fmtS(m.netProfit)} (margen ${m.netMargin.toFixed(1)}%)`,
    `📦 *Stock:* Eco ${st.remainingKg.economica.toFixed(2)} kg | Rica ${st.remainingKg.rica.toFixed(2)} kg`,
    `🏦 *Caja del lote:* ${st.cashBalance >= 0 ? 'Recuperada. Libre ' + fmtS(st.cashBalance) : 'Falta recuperar ' + fmtS(Math.abs(st.cashBalance))}`
  ].join('\n'));
}

/* =====================================================================
   LOTES, INVENTARIO Y RESPALDO
   ===================================================================== */
function stockBadge(pct) {
  if (pct <= 0) return '<span class="badge badge-danger">Agotado</span>';
  if (pct <= 25) return '<span class="badge badge-gold">Stock bajo</span>';
  if (pct <= 55) return '<span class="badge badge-muted">Stock medio</span>';
  return '<span class="badge badge-success">Buen stock</span>';
}

function renderLotes() {
  const stats = getBatchStats();
  const prods = state.activeBatch.products;

  const card = key => {
    const p = prods[key];
    const rem = stats.remainingKg[key];
    const pct = p.initialKg > 0 ? Math.max(0, Math.min(100, (rem / p.initialKg) * 100)) : 0;
    const costKg = getCostPerKg(p);
    const gainQ = round2((p.pricePerKg - costKg) / 4);
    return `
      <div class="inv" data-prod="${key}">
        <div class="inv-head">
          <span class="tag"><i class="dot"></i>${PRODUCTS[key].label}</span>${stockBadge(pct)}
          <strong class="inv-kg num">${rem.toFixed(2)} kg</strong>
        </div>
        <div class="bar"><div class="bar-fill" style="width:${pct}%"></div></div>
        <p class="inv-sub num">${pct.toFixed(0)}% del lote · ~${Math.floor(rem / 0.25 + 1e-9)} cuartos</p>
        <div class="inv-grid num">
          <div><span>Inicial</span><strong>${p.initialKg.toFixed(2)} kg</strong></div>
          <div><span>Vendido</span><strong>${stats.byProd[key].soldKg.toFixed(2)} kg</strong></div>
          <div><span>Mermas</span><strong>${stats.byProd[key].shrinkKg.toFixed(2)} kg</strong></div>
          <div><span>Costo por kilo</span><strong>${fmtS(costKg)}</strong></div>
          <div><span>Ganas por cuarto</span><strong class="pos">${fmtS(gainQ)}</strong></div>
          <div><span>Lo que queda vale</span><strong>${fmtS(rem * p.pricePerKg)}</strong></div>
        </div>
      </div>`;
  };
  $('inventory-cards').innerHTML = card('economica') + card('rica');

  const totalHist = round2(state.closedBatches.reduce((a, b) => a + num(b.netProfit), 0) + stats.netProfit);
  $('wealth-total-badge').textContent = `Ganancia acumulada: ${fmtS(totalHist)}`;
  const wrap = $('closed-batches-wrap');
  wrap.innerHTML = !state.closedBatches.length
    ? emptyBlock('trophy', 'Este es tu primer lote. Cuando lo cierres, aquí verás cómo crece tu capital vuelta tras vuelta.')
    : `<table class="num">
        <thead><tr><th>Lote</th><th>Periodo</th><th class="right">Inversión</th><th class="right">Ventas</th><th class="right">Gastos</th><th class="right">Utilidad</th><th class="right">ROI</th></tr></thead>
        <tbody>${state.closedBatches.map(b => `
          <tr><td><strong>${escapeHtml(b.name)}</strong></td><td>${escapeHtml(b.createdAt)} → ${escapeHtml(b.closedAt)}</td>
          <td class="right">${fmtS(b.investment)}</td><td class="right">${fmtS(b.revenue)}</td><td class="right">${fmtS(b.expenses)}</td>
          <td class="right pos"><strong>${fmtS(b.netProfit)}</strong></td><td class="right"><span class="badge badge-success">${num(b.roi).toFixed(1)}%</span></td></tr>`).join('')}
        </tbody></table>`;

  renderBackupStatus();
  renderInstallPanel();
  const snap = readSnapshot();
  $('restore-prev-btn').hidden = !snap;
  $('share-backup-btn').hidden = !canShareFiles();
}

function backupAgeDays() {
  if (!state.meta.lastBackup) return null;
  return Math.floor((Date.now() - new Date(state.meta.lastBackup).getTime()) / 86400000);
}
function renderBackupStatus() {
  const el = $('backup-status');
  const d = backupAgeDays();
  const hasData = state.activeBatch.sales.length > 0;
  if (d === null) {
    el.className = 'backup-status ' + (hasData ? 'warn' : '');
    el.innerHTML = `${icon('triangle-alert')}Aún no guardaste ningún respaldo.`;
  } else {
    const when = d === 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
    el.className = 'backup-status ' + (d > 7 ? 'warn' : 'ok');
    el.innerHTML = `${icon(d > 7 ? 'triangle-alert' : 'shield-check')}Último respaldo: ${when}.`;
  }
}

function backupBlob() {
  state.meta.lastBackup = new Date().toISOString();
  saveState();
  return new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
}
function backupName() { return `HappyOliva_Respaldo_${getLocalDateStr()}.json`; }
function exportBackupJSON() {
  downloadBlob(backupBlob(), backupName());
  renderBackupStatus();
  renderBanners();
  showToast('Respaldo guardado en tus descargas');
}
function canShareFiles() {
  try {
    if (!navigator.canShare || !navigator.share) return false;
    return navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] });
  } catch (e) { return false; }
}
async function shareBackupJSON() {
  const file = new File([backupBlob()], backupName(), { type: 'application/json' });
  try {
    await navigator.share({ files: [file], title: 'Respaldo Happy Oliva' });
    renderBackupStatus(); renderBanners();
  } catch (e) {
    if (!e || e.name !== 'AbortError') showToast('No se pudo compartir. Usa «Guardar respaldo».');
  }
}

function snapshotBeforeDanger() {
  try { localStorage.setItem(SNAP_KEY, JSON.stringify({ at: new Date().toISOString(), state })); } catch (e) { /* sin espacio */ }
}
function readSnapshot() {
  try { const r = localStorage.getItem(SNAP_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; }
}
function restorePrevious() {
  const snap = readSnapshot();
  if (!snap) return;
  openConfirmModal({
    title: 'Volver al estado anterior',
    message: `Se restaurarán tus datos tal como estaban el ${snap.at.slice(0, 10)} a las ${snap.at.slice(11, 16)} (UTC), antes de la última acción de borrado o restauración.`,
    confirmLabel: 'Sí, restaurar',
    onConfirm: () => {
      state = normalizeState(snap.state);
      localStorage.removeItem(SNAP_KEY);
      saveState(); applyTheme(); refresh();
      showToast('Datos anteriores restaurados');
    }
  });
}

function importBackupJSON(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!parsed.activeBatch || !parsed.activeBatch.products) throw new Error('formato');
      const clean = normalizeState(parsed);
      openConfirmModal({
        title: 'Cargar respaldo',
        message: `¿Cargar el respaldo de "${clean.activeBatch.name}" (${clean.activeBatch.sales.length} ventas)? Reemplaza los datos de este celular. Antes se guarda una copia por si te arrepientes.`,
        confirmLabel: 'Sí, cargar respaldo',
        onConfirm: () => {
          snapshotBeforeDanger();
          state = clean;
          saveState(); applyTheme(); refresh();
          showToast('Respaldo cargado');
        }
      });
    } catch (err) {
      showToast('Ese archivo no es un respaldo válido de Happy Oliva');
    } finally { e.target.value = ''; }
  };
  reader.readAsText(file);
}

function openAdjustStockModal() {
  const st = getBatchStats();
  openModal('Ajustar stock físico', `
    <p class="panel-note">Pesaste tus baldes y el peso real es otro. Escribe cuántos kilos tienes ahora y la app se cuadra.</p>
    <form onsubmit="submitAdjustStock(event)">
      <div class="form-row">
        <label class="field">Económica real (kg)<input type="number" inputmode="decimal" step="0.05" min="0" id="adj-eco" value="${st.remainingKg.economica.toFixed(2)}" required /></label>
        <label class="field">Rica real (kg)<input type="number" inputmode="decimal" step="0.05" min="0" id="adj-rica" value="${st.remainingKg.rica.toFixed(2)}" required /></label>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Cuadrar inventario</button>
    </form>`, '#adj-eco');
}
function submitAdjustStock(e) {
  e.preventDefault();
  const st = getBatchStats();
  const b = state.activeBatch;
  b.products.economica.adjustmentKg = round3((b.products.economica.adjustmentKg || 0) + (Number($('adj-eco').value) - st.remainingKg.economica));
  b.products.rica.adjustmentKg = round3((b.products.rica.adjustmentKg || 0) + (Number($('adj-rica').value) - st.remainingKg.rica));
  saveState(); closeModal(); refresh();
  showToast('Inventario cuadrado');
}

function batchFields(prefix, b) {
  const e = b.products.economica, r = b.products.rica;
  return `
    <div class="form-row cols-3">
      <label class="field">Económica kg<input type="number" inputmode="decimal" step="0.1" id="${prefix}-eco-kg" value="${e.initialKg}" required /></label>
      <label class="field">Costo (S/)<input type="number" inputmode="decimal" step="0.5" id="${prefix}-eco-inv" value="${e.investment}" required /></label>
      <label class="field">Venta por kg<input type="number" inputmode="decimal" step="0.5" id="${prefix}-eco-p" value="${e.pricePerKg}" required /></label>
    </div>
    <div class="form-row cols-3">
      <label class="field">Rica kg<input type="number" inputmode="decimal" step="0.1" id="${prefix}-rica-kg" value="${r.initialKg}" required /></label>
      <label class="field">Costo (S/)<input type="number" inputmode="decimal" step="0.5" id="${prefix}-rica-inv" value="${r.investment}" required /></label>
      <label class="field">Venta por kg<input type="number" inputmode="decimal" step="0.5" id="${prefix}-rica-p" value="${r.pricePerKg}" required /></label>
    </div>`;
}
function readBatchFields(prefix, b) {
  b.products.economica.initialKg = Number($(`${prefix}-eco-kg`).value);
  b.products.economica.investment = Number($(`${prefix}-eco-inv`).value);
  b.products.economica.pricePerKg = Number($(`${prefix}-eco-p`).value);
  b.products.rica.initialKg = Number($(`${prefix}-rica-kg`).value);
  b.products.rica.investment = Number($(`${prefix}-rica-inv`).value);
  b.products.rica.pricePerKg = Number($(`${prefix}-rica-p`).value);
}
function openEditBatchModal() {
  const b = state.activeBatch;
  openModal('Editar lote actual', `
    <form onsubmit="submitEditBatch(event)">
      <label class="field">Nombre del lote<input type="text" id="eb-name" value="${escapeHtml(b.name)}" required /></label>
      ${batchFields('eb', b)}
      <p class="panel-note">Si cambias los precios, las ventas que ya hiciste conservan lo que cobraste; el costo por kilo sí se recalcula.</p>
      <button type="submit" class="btn btn-primary btn-block">Guardar cambios</button>
    </form>`);
}
function submitEditBatch(e) {
  e.preventDefault();
  const b = state.activeBatch;
  b.name = $('eb-name').value.trim() || b.name;
  readBatchFields('eb', b);
  saveState(); closeModal(); refresh();
  showToast('Lote actualizado');
}

function openNewBatchModal() {
  const next = state.activeBatch.number + 1;
  const st = getBatchStats();
  const left = st.totalRemainingKg > 0.05
    ? `<p class="callout warn">${icon('triangle-alert')}Todavía te quedan ${st.totalRemainingKg.toFixed(2)} kg sin vender. Ese stock no pasa al lote nuevo y la utilidad archivada se calcula con lo que ya cobraste.</p>` : '';
  openModal(`Cerrar lote #${state.activeBatch.number}`, `
    ${left}
    <div class="sum">
      <div class="sum-line"><span>Ventas</span><strong class="num">${fmtS(st.revenue)}</strong></div>
      <div class="sum-line"><span>Inversión + gastos</span><strong class="num">${fmtS(st.totalCashOut)}</strong></div>
      <div class="sum-line big ${st.cashBalance >= 0 ? 'pos' : 'neg'}"><span>Resultado en caja</span><strong class="num">${fmtS(st.cashBalance)}</strong></div>
    </div>
    <form onsubmit="submitNewBatch(event, ${next})">
      <label class="field">Nombre del lote nuevo<input type="text" id="nb-name" value="Lote #${next} · Recompra" required /></label>
      ${batchFields('nb', { products: { economica: { initialKg: 47.7, investment: 180, pricePerKg: state.activeBatch.products.economica.pricePerKg }, rica: { initialKg: 31.8, investment: 225, pricePerKg: state.activeBatch.products.rica.pricePerKg } } })}
      <button type="submit" class="btn btn-primary btn-block">Archivar y empezar lote #${next}</button>
    </form>`);
}
function submitNewBatch(e, next) {
  e.preventDefault();
  const b = state.activeBatch;
  const st = getBatchStats(b);
  const base = st.totalInvestment + st.expensesTotal;
  const cashNet = round2(st.revenue - base);
  snapshotBeforeDanger();
  state.closedBatches.unshift({
    name: b.name, createdAt: b.createdAt, closedAt: getLocalDateStr(),
    investment: st.totalInvestment, revenue: st.revenue, expenses: st.expensesTotal,
    netProfit: cashNet, roi: base > 0 ? round2((cashNet / base) * 100) : 0
  });
  const nb = createDefaultBatch(next);
  nb.name = $('nb-name').value.trim() || nb.name;
  readBatchFields('nb', nb);
  state.activeBatch = nb;
  ticket = [];
  saveState(); closeModal(); refresh();
  showToast(`Empezó ${nb.name}`);
}

function applyDemoDataInternal() {
  snapshotBeforeDanger();
  const today = new Date();
  const dStr = o => { const d = new Date(today); d.setDate(d.getDate() + o); return getLocalDateStr(d); };
  const S = (date, time, items, method, zone) => ({ id: 'v_' + uid(), date, time, items, total: items.reduce((a, i) => a + i.amount, 0), method, zone });
  const E = (k, g, amt, lab) => ({ product: k, label: lab, grams: g, amount: amt });
  state.activeBatch.sales = [
    S(dStr(0), '10:15', [E('rica', 1000, 20, '1 kg')], 'Yape/Plin', 'P.J. Chiclayo'),
    S(dStr(0), '09:30', [E('economica', 250, 3, '¼ kg (250 g)'), E('economica', 250, 3, '¼ kg (250 g)')], 'Efectivo', 'P.J. Chiclayo'),
    S(dStr(-1), '17:55', [E('rica', 250, 5, '¼ kg (250 g)')], 'Yape/Plin', 'La Victoria'),
    S(dStr(-1), '16:40', [E('economica', 1000, 12, '1 kg')], 'Efectivo', 'La Victoria'),
    S(dStr(-2), '18:10', [E('rica', 500, 10, '½ kg (500 g)')], 'Efectivo', 'JLO'),
    S(dStr(-2), '17:05', [E('economica', 500, 6, '½ kg (500 g)')], 'Yape/Plin', 'JLO'),
    S(dStr(-2), '16:20', [E('economica', 250, 3, '¼ kg (250 g)'), E('rica', 250, 5, '¼ kg (250 g)')], 'Efectivo', 'JLO')
  ];
  state.activeBatch.expenses = [
    { id: uid(), date: dStr(-2), category: 'GLP', amount: 20, note: 'Grifo JLO' },
    { id: uid(), date: dStr(-2), category: 'Bolsas', amount: 5, note: '2 cientos de bolsas' },
    { id: uid(), date: dStr(0), category: 'GLP', amount: 20, note: 'Recarga' }
  ];
  state.activeBatch.shrinkages = [{ id: uid(), date: dStr(-1), product: 'economica', grams: 150, reason: 'Degustación en ruta' }];
  saveState(); refresh();
  showToast('Ventas de prueba cargadas');
}
function loadDemoData() {
  const b = state.activeBatch;
  if (b.sales.length || b.expenses.length || b.shrinkages.length) {
    openConfirmModal({
      title: 'Cargar ventas de prueba',
      message: 'Esto reemplaza las ventas, gastos y mermas actuales del lote por datos de ejemplo. Se guarda una copia antes por si te arrepientes.',
      confirmLabel: 'Sí, cargar prueba', danger: true, onConfirm: applyDemoDataInternal
    });
  } else applyDemoDataInternal();
}
function resetCurrentBatchMovements() {
  openConfirmModal({
    title: 'Dejar el lote en cero',
    message: 'Se borran todas las ventas, gastos y mermas del lote actual. Se guarda una copia antes; la encuentras en «Volver al estado anterior».',
    confirmLabel: 'Sí, dejar en cero', danger: true,
    onConfirm: () => {
      snapshotBeforeDanger();
      const b = state.activeBatch;
      b.sales = []; b.expenses = []; b.shrinkages = [];
      b.products.economica.adjustmentKg = 0; b.products.rica.adjustmentKg = 0;
      saveState(); refresh();
      showToast('Lote en cero');
    }
  });
}

/* instalar la app */
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; renderInstallPanel(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; renderInstallPanel(); showToast('Happy Oliva quedó instalada'); });
function renderInstallPanel() {
  const panel = $('install-panel');
  if (isStandalone()) { panel.hidden = true; return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  panel.hidden = !(deferredInstall || ios);
  $('install-btn').hidden = !deferredInstall;
  if (ios && !deferredInstall) $('install-note').textContent = 'En iPhone: toca el botón Compartir del navegador y luego «Añadir a pantalla de inicio».';
}
async function installApp() {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice.catch(() => null);
  deferredInstall = null;
  renderInstallPanel();
}

/* avisos arriba */
function renderBanners() {
  const box = $('banners');
  const parts = [];
  const quiet = activeTab === 'rapido'; /* en Modo rápido no se muestran avisos */
  if (updateReady && !quiet) {
    parts.push(`<div class="banner info">${icon('rocket')}<span>Hay una versión nueva de la app.</span><button class="btn btn-sm" onclick="location.reload()">Actualizar</button></div>`);
  }
  const d = backupAgeDays();
  const today = getLocalDateStr();
  if (activeTab === 'vender' && state.activeBatch.sales.length >= 5 && (d === null || d > 7) && state.meta.bannerDay !== today) {
    parts.push(`<div class="banner warn">${icon('shield-check')}<span>${d === null ? 'Aún no tienes ningún respaldo de tus ventas.' : `Tu último respaldo fue hace ${d} días.`}</span><button class="btn btn-sm" onclick="switchTab('lotes')">Respaldar</button><button class="icon-btn icon-btn-sm" onclick="dismissBackupBanner()" aria-label="Ocultar aviso por hoy">${icon('x')}</button></div>`);
  }
  box.innerHTML = parts.join('');
}
function dismissBackupBanner() {
  state.meta.bannerDay = getLocalDateStr();
  saveState();
  renderBanners();
}

/* =====================================================================
   VENTANAS Y AVISOS
   ===================================================================== */
function openModal(title, html, focusSel) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = html;
  $('modal-backdrop').classList.add('open');
  document.body.classList.add('modal-open');
  if (focusSel) setTimeout(() => { const el = document.querySelector(focusSel); if (el) { el.focus(); if (el.select) el.select(); } }, 80);
}
function openConfirmModal({ title, message, confirmLabel = 'Confirmar', danger = false, onConfirm }) {
  pendingConfirmAction = onConfirm;
  openModal(title, `
    <p class="confirm-text">${escapeHtml(message)}</p>
    <div class="btn-row end">
      <button class="btn" onclick="closeModal()">Cancelar</button>
      <button class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" id="confirm-ok" onclick="executePendingConfirm()">${escapeHtml(confirmLabel)}</button>
    </div>`);
  setTimeout(() => { const b = $('confirm-ok'); if (b) b.focus(); }, 80);
}
function executePendingConfirm() {
  const fn = pendingConfirmAction;
  pendingConfirmAction = null;
  closeModal();
  if (typeof fn === 'function') fn();
}
function closeModal() {
  $('modal-backdrop').classList.remove('open');
  document.body.classList.remove('modal-open');
  pendingConfirmAction = null;
}
$('modal-backdrop').addEventListener('click', e => { if (e.target.id === 'modal-backdrop') closeModal(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('modal-backdrop').classList.contains('open')) closeModal(); else closeTicketSheet();
});

function showToast(msg, undoFn = null) {
  const t = $('toast');
  $('toast-msg').textContent = msg;
  lastUndoFn = undoFn;
  $('toast-undo').hidden = !undoFn;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undoFn ? 6000 : 3800);
}
function hideToast() { $('toast').classList.remove('show'); }
function undoLastAction() {
  if (!lastUndoFn) return;
  const fn = lastUndoFn;
  lastUndoFn = null;
  hideToast();
  fn();
}

/* =====================================================================
   ARRANQUE
   ===================================================================== */
applyTheme();
const urlTab = new URLSearchParams(location.search).get('tab');
switchTab(TABS.includes(urlTab) ? urlTab : state.lastTab);
if (state.keepAwake) setWakeLock(true);
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* opcional */ }

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./service-worker.js').catch(err => console.warn('Service worker:', err));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) { updateReady = true; renderBanners(); }
    });
  });
}
