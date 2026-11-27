'use strict';

const API = 'https://api.twelvedata.com';
const FX_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR';
const QUOTE_TTL = 30 * 60 * 1000;
const STORE = 'portfolio.v1';

const empty = { key: '', watchlist: [], transactions: [], quotes: {}, fx: null };
let state = load();

const $ = (id) => document.getElementById(id);
const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    return saved ? Object.assign({}, empty, saved) : Object.assign({}, empty);
  } catch {
    return Object.assign({}, empty);
  }
}

function save() {
  localStorage.setItem(STORE, JSON.stringify(state));
}

function money(v) {
  return v === null || !Number.isFinite(v) ? '—' : eur.format(v);
}

function pct(v) {
  return v === null || !Number.isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function tone(v) {
  if (v === null || !Number.isFinite(v)) return 'flat';
  return v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
}

function status(text) {
  const el = $('status');
  el.textContent = text || '';
  el.hidden = !text;
}

async function api(path, params) {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('apikey', state.key);
  const res = await fetch(url);
  const json = await res.json();
  if (!res.ok || json.status === 'error' || json.code >= 400) {
    const message = json.message || `Errore HTTP ${res.status}`;
    throw new Error(message);
  }
  return json;
}

async function refreshFx(force) {
  if (!force && state.fx && Date.now() - state.fx.at < QUOTE_TTL) return;
  const res = await fetch(FX_URL);
  if (!res.ok) throw new Error('Cambio EUR/USD non disponibile');
  const json = await res.json();
  const rate = json?.rates?.EUR;
  if (!rate) throw new Error('Cambio EUR/USD non disponibile');
  state.fx = { rate, at: Date.now() };
}

function symbols() {
  return [...new Set([...state.watchlist.map((w) => w.symbol), ...state.transactions.map((t) => t.symbol)])];
}

async function refreshQuotes(force) {
  const failed = [];
  for (const symbol of symbols()) {
    const cached = state.quotes[symbol];
    if (!force && cached && Date.now() - cached.at < QUOTE_TTL) continue;
    try {
      const q = await api('/quote', { symbol });
      if (q.close === undefined) throw new Error('Dati assenti');
      state.quotes[symbol] = {
        price: num(q.close),
        prev: num(q.previous_close),
        change: num(q.percent_change),
        currency: q.currency || 'USD',
        name: q.name || symbol,
        at: Date.now()
      };
    } catch {
      failed.push(symbol);
    }
  }
  return failed;
}

function compute() {
  const rate = state.fx?.rate ?? null;
  const ordered = [...state.transactions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const map = new Map();
  for (const tx of ordered) {
    const h = map.get(tx.symbol) || { qty: 0, cost: 0, costKnown: true };
    const toEur = tx.currency === 'EUR' ? 1 : rate && rate > 0 ? rate : null;
    if (tx.type === 'buy') {
      h.qty += tx.qty;
      if (toEur) h.cost += tx.qty * tx.price * toEur;
      else h.costKnown = false;
    } else if (tx.type === 'sell' && h.qty > 0) {
      const sold = Math.min(h.qty, tx.qty);
      h.cost -= (sold * h.cost) / h.qty;
      h.qty -= sold;
      if (h.qty <= 1e-6) {
        h.qty = 0;
        h.cost = 0;
        h.costKnown = true;
      }
    }
    map.set(tx.symbol, h);
  }

  const holdings = [];
  for (const [symbol, h] of map) {
    if (h.qty <= 1e-4) continue;
    const quote = state.quotes[symbol];
    const fx = quote?.currency === 'USD' ? rate : 1;
    const priceEur = quote && fx ? quote.price * fx : null;
    const prevEur = quote?.prev && fx ? quote.prev * fx : null;
    const value = priceEur === null ? null : priceEur * h.qty;
    holdings.push({
      symbol,
      quote,
      qty: h.qty,
      cost: h.cost,
      costKnown: h.costKnown,
      priceEur,
      prevEur,
      value,
      gain: value === null || !h.costKnown ? null : value - h.cost,
      gainPct: value === null || !h.costKnown || h.cost <= 0 ? null : ((value - h.cost) / h.cost) * 100,
      dayPct: priceEur && prevEur > 0 ? (priceEur / prevEur - 1) * 100 : null
    });
  }

  const complete = holdings.length > 0 && holdings.every((h) => h.value !== null && h.costKnown);
  const totalValue = complete ? holdings.reduce((s, h) => s + h.value, 0) : null;
  const totalCost = complete ? holdings.reduce((s, h) => s + h.cost, 0) : null;
  const previous = complete && holdings.every((h) => h.prevEur > 0) ? holdings.reduce((s, h) => s + h.qty * h.prevEur, 0) : null;
  const dayAbs = totalValue !== null && previous !== null ? totalValue - previous : null;
  const dayPct = dayAbs !== null && previous > 0 ? (dayAbs / previous) * 100 : null;
  return { holdings, totalValue, totalCost, dayAbs, dayPct };
}

function render() {
  const { holdings, totalValue, totalCost, dayAbs, dayPct } = compute();
  const gain = totalValue !== null && totalCost !== null ? totalValue - totalCost : null;
  const gainPct = gain !== null && totalCost > 0 ? (gain / totalCost) * 100 : null;

  $('total').textContent = money(totalValue);
  const day = $('day');
  day.textContent = dayAbs === null ? 'Oggi non disponibile' : `Oggi ${dayAbs >= 0 ? '+' : ''}${money(dayAbs)} (${pct(dayPct)})`;
  day.className = `day ${tone(dayAbs)}`;
  $('extra').textContent = totalCost === null ? 'Costo e resa non disponibili' : `Costo ${money(totalCost)} · Resa ${money(gain)} (${pct(gainPct)})`;

  const watch = $('watchlist');
  watch.innerHTML = '';
  if (!state.watchlist.length) {
    watch.innerHTML = '<li class="empty">Cerca un titolo per aggiungerlo.</li>';
  }
  for (const item of state.watchlist) {
    const q = state.quotes[item.symbol];
    const li = document.createElement('li');
    const change = q?.change ?? null;
    li.innerHTML = `
      <div class="grow"><span class="name"></span><span class="sub"></span></div>
      <div class="right">
        <span class="name">${q ? money(q.price) : '—'}</span>
        <span class="sub ${tone(change)}">${pct(change)}</span>
      </div>
      <button class="ghost" aria-label="Rimuovi">✕</button>`;
    li.querySelector('.name').textContent = item.name || item.symbol;
    li.querySelector('.sub').textContent = `${item.symbol} · ${item.exchange || ''}`;
    li.querySelector('button').onclick = () => {
      state.watchlist = state.watchlist.filter((w) => w.symbol !== item.symbol);
      save();
      render();
    };
    watch.append(li);
  }

  const list = $('positions');
  list.innerHTML = '';
  $('positionsEmpty').hidden = holdings.length > 0;
  for (const h of holdings) {
    const li = document.createElement('li');
    li.innerHTML = `<div class="grow"><span class="name"></span><span class="sub"></span><span class="sub"></span></div>
      <div class="right"><span class="name">${money(h.value)}</span><span class="sub ${tone(h.dayPct)}">${pct(h.dayPct)}</span></div>`;
    li.querySelector('.name').textContent = h.quote?.name || h.symbol;
    const subs = li.querySelectorAll('.sub');
    subs[0].textContent = `${h.symbol} · ${h.qty.toLocaleString('it-IT')} quote · ${money(h.priceEur)}`;
    subs[1].textContent = `Costo medio ${money(h.costKnown ? h.cost / h.qty : null)} · Resa ${pct(h.gainPct)}`;
    list.append(li);
  }

  const txs = $('transactions');
  txs.innerHTML = '';
  if (!state.transactions.length) txs.innerHTML = '<li class="empty">Nessuna operazione.</li>';
  for (const tx of [...state.transactions].sort((a, b) => (a.date < b.date ? 1 : -1))) {
    const li = document.createElement('li');
    li.innerHTML = `<div class="grow"><span class="name"></span><span class="sub"></span></div>
      <div class="right"><span class="name">${tx.currency === 'EUR' ? eur.format(tx.qty * tx.price) : `$${(tx.qty * tx.price).toFixed(2)}`}</span></div>
      <button class="ghost" aria-label="Elimina">✕</button>`;
    li.querySelector('.name').textContent = `${tx.symbol} · ${tx.type === 'buy' ? 'Acquisto' : 'Vendita'}`;
    li.querySelector('.sub').textContent = `${tx.date} · ${tx.qty} × ${tx.price} ${tx.currency}`;
    li.querySelector('button').onclick = () => {
      state.transactions = state.transactions.filter((t) => t.id !== tx.id);
      save();
      render();
    };
    txs.append(li);
  }

  const dl = $('symbols');
  dl.innerHTML = state.watchlist.map((w) => `<option value="${w.symbol}">${w.name || ''}</option>`).join('');
  $('setup').hidden = Boolean(state.key);
}

async function refresh(force) {
  if (!state.key) return;
  status('');
  $('refresh').textContent = '…';
  const problems = [];
  try {
    await refreshFx(force);
  } catch (error) {
    problems.push(error.message);
  }
  if (symbols().length) problems.push(...(await refreshQuotes(force)).map((s) => `quotazione ${s}`));
  save();
  render();
  $('refresh').textContent = '↻';
  if (problems.length) status(`Non aggiornato: ${problems.join(', ')}. Restano i dati precedenti.`);
}

async function search() {
  const query = $('search').value.trim();
  const results = $('results');
  results.innerHTML = '';
  if (!state.key || query.length < 2) return;
  status('');
  try {
    const json = await api('/symbol_search', { symbol: query, outputsize: 12 });
    const rows = (json.data || []).filter((r) => r.symbol && r.instrument_type !== 'Crypto');
    if (!rows.length) {
      results.innerHTML = '<li class="empty">Nessun risultato.</li>';
      return;
    }
    for (const row of rows.slice(0, 10)) {
      const li = document.createElement('li');
      li.innerHTML = `<div class="grow"><span class="name"></span><span class="sub"></span></div><button>+</button>`;
      li.querySelector('.name').textContent = row.instrument_name || row.symbol;
      li.querySelector('.sub').textContent = `${row.symbol} · ${row.exchange || ''} · ${row.currency || ''}`;
      li.querySelector('button').onclick = () => {
        if (!state.watchlist.some((w) => w.symbol === row.symbol)) {
          state.watchlist.push({ symbol: row.symbol, name: row.instrument_name, exchange: row.exchange, currency: row.currency });
          save();
          render();
          refresh(false);
        }
        results.innerHTML = '';
        $('search').value = '';
      };
      results.append(li);
    }
  } catch (error) {
    status(`Ricerca non disponibile: ${error.message}`);
  }
}

$('saveKey').onclick = () => {
  const key = $('key').value.trim();
  if (key.length < 10) {
    status('Chiave troppo corta.');
    return;
  }
  state.key = key;
  $('key').value = '';
  save();
  render();
  refresh(true);
};

$('doSearch').onclick = search;
$('search').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    search();
  }
});
$('refresh').onclick = () => refresh(true);

$('txForm').onsubmit = (event) => {
  event.preventDefault();
  const symbol = $('txSymbol').value.trim().toUpperCase();
  const qty = num($('txQty').value);
  const price = num($('txPrice').value);
  const date = $('txDate').value;
  if (!symbol || !date || !(qty > 0) || !(price > 0)) {
    status('Compila titolo, data, quantità e prezzo.');
    return;
  }
  const tx = { id: crypto.randomUUID(), symbol, type: $('txType').value, date, qty, price, currency: $('txCurrency').value };
  const available = [...state.transactions, tx]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .reduce((acc, t) => {
      const q = (acc[t.symbol] || 0) + (t.type === 'buy' ? t.qty : -t.qty);
      acc[t.symbol] = q;
      return acc;
    }, {})[symbol];
  if (available < -1e-6) {
    status('Vendita non valida: le quote disponibili a quella data non bastano.');
    return;
  }
  state.transactions.push(tx);
  save();
  event.target.reset();
  $('txDate').value = new Date().toISOString().slice(0, 10);
  render();
  refresh(false);
};

$('reset').onclick = () => {
  if (!confirm('Cancellare tutti i dati salvati su questo dispositivo?')) return;
  state = Object.assign({}, empty);
  localStorage.removeItem(STORE);
  render();
};

if ($('txDate')) $('txDate').value = new Date().toISOString().slice(0, 10);
render();
refresh(false);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
