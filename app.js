/* StockPilot - Programmable Stock Markets on Base Sepolia (simulation).
   All prices come from the CoinGecko public API. Nothing is hardcoded:
   if the API is unreachable the UI says so instead of showing invented prices.
   All executions are simulated with virtual USDC at the live price. */
"use strict";

const TOKENS = [
  { id: "nvidia-xstock",  symbol: "NVDAx", name: "NVIDIA xStock",  underlying: "NVDA" },
  { id: "tesla-xstock",   symbol: "TSLAx", name: "Tesla xStock",   underlying: "TSLA" },
  { id: "apple-xstock",   symbol: "AAPLX", name: "Apple xStock",   underlying: "AAPL" },
  { id: "microstrategy-xstock", symbol: "MSTRx", name: "Strategy xStock", underlying: "MSTR" },
  { id: "sp500-xstock",   symbol: "SPYx",  name: "S&P 500 xStock", underlying: "SPY" },
];
const CG_MARKETS = "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=" +
  TOKENS.map(t => t.id).join(",") + "&sparkline=true&price_change_percentage=24h";
const EVAL_INTERVAL_MS = 30000;
const START_USDC = 10000;

const LS_RULES = "stockpilot_rules_v1";
const LS_HISTORY = "stockpilot_history_v1";
const LS_PORTFOLIO = "stockpilot_portfolio_v1";

let prices = {};          // id -> {price, change24h, sparkline[], lastUpdated}
let selectedId = "nvidia-xstock";
let lastFetchOk = false;
let countdown = EVAL_INTERVAL_MS / 1000;

const $ = s => document.querySelector(s);
const fmtUSD = n => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPrice = n => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtQty = n => Number(n).toLocaleString("en-US", { maximumFractionDigits: 6 });
const fmtPct = n => (n >= 0 ? "+" : "") + n.toFixed(2) + "%";
const fmtTime = ts => new Date(ts).toLocaleString("en-US", { hour12: false });
const tokenById = id => TOKENS.find(t => t.id === id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- persistence ---------- */
function loadRules() { try { return JSON.parse(localStorage.getItem(LS_RULES)) || []; } catch { return []; } }
function saveRules(r) { localStorage.setItem(LS_RULES, JSON.stringify(r)); }
function loadHistory() { try { return JSON.parse(localStorage.getItem(LS_HISTORY)) || []; } catch { return []; } }
function saveHistory(h) { localStorage.setItem(LS_HISTORY, JSON.stringify(h)); }
function loadPortfolio() {
  try {
    const p = JSON.parse(localStorage.getItem(LS_PORTFOLIO));
    if (p && typeof p.usdc === "number" && p.positions) return p;
  } catch { /* fall through */ }
  return { usdc: START_USDC, positions: {} };
}
function savePortfolio(p) { localStorage.setItem(LS_PORTFOLIO, JSON.stringify(p)); }

/* ---------- live prices: CoinGecko only, no fallback numbers ---------- */
async function fetchPrices() {
  const status = $("#feedStatus");
  try {
    const res = await fetch(CG_MARKETS);
    if (!res.ok) throw new Error("CoinGecko HTTP " + res.status);
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) throw new Error("CoinGecko returned no market data");
    const now = Date.now();
    data.forEach(c => {
      prices[c.id] = {
        price: c.current_price,
        change24h: c.price_change_percentage_24h,
        sparkline: (c.sparkline_in_7d && c.sparkline_in_7d.price) || [],
        lastUpdated: c.last_updated || new Date(now).toISOString(),
      };
    });
    lastFetchOk = true;
    status.innerHTML = '<span class="dot"></span>Live feed: CoinGecko connected';
    $("#lastUpdated").textContent = "Last update: " + fmtTime(now) + " | Source: CoinGecko";
    renderPrices();
    renderPortfolio();
    renderRules();
  } catch (err) {
    lastFetchOk = false;
    status.innerHTML = '<span class="dot off"></span>Live feed: unavailable (' + err.message + ') - retrying';
    if (Object.keys(prices).length === 0) {
      $("#priceGrid").innerHTML = '<p class="muted">Live prices are unavailable right now. The CoinGecko public API could not be reached, so no prices are shown rather than invented ones. Press Refresh now to retry.</p>';
    }
  }
}

/* ---------- charts (canvas, no libraries) ---------- */
function drawSpark(canvas, series, up) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width = canvas.clientWidth * 2;
  const h = canvas.height = canvas.clientHeight * 2;
  ctx.clearRect(0, 0, w, h);
  if (!series || series.length < 2) return;
  const min = Math.min(...series), max = Math.max(...series);
  const span = (max - min) || 1;
  const color = up ? "#22c55e" : "#ef4444";
  ctx.beginPath();
  series.forEach((v, i) => {
    const x = (i / (series.length - 1)) * (w - 8) + 4;
    const y = h - 8 - ((v - min) / span) * (h - 16);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.stroke();
  ctx.lineTo(w - 4, h); ctx.lineTo(4, h); ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, up ? "rgba(34,197,94,.25)" : "rgba(239,68,68,.25)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad; ctx.fill();
}

function renderPrices() {
  const grid = $("#priceGrid");
  grid.innerHTML = "";
  TOKENS.forEach(t => {
    const p = prices[t.id];
    const card = document.createElement("div");
    card.className = "price-card" + (t.id === selectedId ? " selected" : "");
    if (!p) {
      card.innerHTML = `<div class="sym">${t.symbol}</div><div class="name">${t.name}</div><div class="price">--</div><div class="muted">Price unavailable</div>`;
      grid.appendChild(card);
      return;
    }
    const up = p.change24h >= 0;
    card.innerHTML = `
      <div class="sym">${t.symbol}</div>
      <div class="name">${t.name} - tracks ${t.underlying}</div>
      <div class="price" data-price="${t.id}">${fmtPrice(p.price)}</div>
      <div class="chg ${up ? "up" : "down"}">${fmtPct(p.change24h)} (24h)</div>
      <canvas></canvas>
      <div class="quick-buy">
        <button data-buy="${t.id}" data-amount="100">Sim buy $100</button>
        <button data-buy="${t.id}" data-amount="500">Sim buy $500</button>
      </div>`;
    card.addEventListener("click", e => {
      if (e.target.closest("[data-buy]")) return;
      selectedId = t.id;
      renderPrices();
      renderMainChart();
    });
    grid.appendChild(card);
    requestAnimationFrame(() => drawSpark(card.querySelector("canvas"), p.sparkline, up));
  });
  // flash price direction on refresh
  document.querySelectorAll("[data-price]").forEach(el => {
    const p = prices[el.dataset.price];
    const prev = parseFloat(el.dataset.prev || "0");
    if (prev && p.price !== prev) {
      el.classList.add(p.price > prev ? "flash-up" : "flash-down");
      setTimeout(() => el.classList.remove("flash-up", "flash-down"), 900);
    }
    el.dataset.prev = p.price;
  });
  // tabs + chart
  const tabs = $("#tokenTabs");
  tabs.innerHTML = "";
  TOKENS.forEach(t => {
    const b = document.createElement("button");
    b.textContent = t.symbol;
    b.className = t.id === selectedId ? "active" : "";
    b.addEventListener("click", () => { selectedId = t.id; renderPrices(); renderMainChart(); });
    tabs.appendChild(b);
  });
  renderMainChart();
}

function renderMainChart() {
  const t = tokenById(selectedId);
  const p = prices[selectedId];
  $("#chartTitle").textContent = t.name + " (" + t.symbol + ") - 7 day price";
  const canvas = $("#mainChart");
  if (p) drawSpark(canvas, p.sparkline, p.change24h >= 0);
}

/* ---------- portfolio ---------- */
function portfolioValue() {
  const pf = loadPortfolio();
  let posValue = 0, cost = 0;
  Object.entries(pf.positions).forEach(([id, pos]) => {
    const price = prices[id] ? prices[id].price : null;
    if (price) posValue += pos.qty * price;
    cost += pos.qty * pos.avgCost;
  });
  return { pf, posValue, pnl: posValue - cost, total: pf.usdc + posValue };
}

function renderPortfolio() {
  const { pf, posValue, pnl, total } = portfolioValue();
  $("#usdcBalance").textContent = fmtUSD(pf.usdc);
  $("#positionsValue").textContent = fmtUSD(posValue);
  $("#totalValue").textContent = fmtUSD(total);
  const pnlEl = $("#pnl");
  pnlEl.textContent = (pnl >= 0 ? "+" : "") + fmtUSD(pnl);
  pnlEl.className = pnl >= 0 ? "pos" : "neg";
  const list = $("#positionsList");
  const ids = Object.keys(pf.positions).filter(id => pf.positions[id].qty > 0.0000001);
  if (!ids.length) {
    list.innerHTML = '<p class="muted">No positions yet. Create a DCA or limit rule, or use a Sim buy button on a price card. All buys use virtual USDC at the live CoinGecko price.</p>';
    return;
  }
  list.innerHTML = "";
  ids.forEach(id => {
    const pos = pf.positions[id];
    const t = tokenById(id);
    const price = prices[id] ? prices[id].price : null;
    const value = price ? pos.qty * price : null;
    const row = document.createElement("div");
    row.className = "pos-row";
    row.innerHTML = `<span><strong>${t.symbol}</strong> - ${fmtQty(pos.qty)} @ avg ${fmtPrice(pos.avgCost)}</span>
      <span>${price ? fmtPrice(price) + " live | value " + fmtUSD(value) : "live price unavailable"}</span>`;
    list.appendChild(row);
  });
}

/* ---------- rules ---------- */
function ruleLabel(r) {
  const t = tokenById(r.token);
  if (r.type === "dca") return `DCA ${fmtUSD(r.amount)} of ${t.symbol} ${r.interval}`;
  if (r.type === "limit") return `Limit buy ${fmtUSD(r.amount)} of ${t.symbol} if price drops ${r.drop}% from ${fmtPrice(r.refPrice)}`;
  return `Stop-loss: sell all ${t.symbol} if price drops ${r.stop}% below entry ${fmtPrice(r.entryPrice || 0)}`;
}

function ruleStatus(r) {
  if (r.status === "triggered") return ["triggered", "Triggered"];
  if (r.status === "paused") return ["paused", "Paused"];
  if (r.type === "stoploss") {
    const pf = loadPortfolio();
    const pos = pf.positions[r.token];
    if (!pos || pos.qty <= 0.0000001) return ["waiting", "Waiting for position"];
  }
  return ["active", "Active"];
}

function renderRules() {
  const rules = loadRules();
  const list = $("#rulesList");
  if (!rules.length) {
    list.innerHTML = '<p class="muted">No rules yet. Rules are stored in your browser (localStorage) and survive a page reload.</p>';
    return;
  }
  list.innerHTML = "";
  rules.forEach(r => {
    const [cls, label] = ruleStatus(r);
    const t = tokenById(r.token);
    const row = document.createElement("div");
    row.className = "rule-row";
    row.innerHTML = `
      <div>
        <div class="r-name">${escapeHtml(r.name || ruleLabel(r))} <span class="badge ${cls}">${label}</span></div>
        <div class="r-desc">${ruleLabel(r)}${r.lastRun ? " | last run " + fmtTime(r.lastRun) : " | never run"}${r.type === "stoploss" && r.entryPrice ? " | entry " + fmtPrice(r.entryPrice) : ""}</div>
      </div>
      <div class="rule-actions">
        <button class="btn btn-small" data-demo-rule="${r.id}">Demo trigger</button>
        <button class="btn btn-small" data-toggle-rule="${r.id}">${r.status === "paused" ? "Resume" : "Pause"}</button>
        <button class="btn btn-small" data-del-rule="${r.id}">Delete</button>
      </div>`;
    list.appendChild(row);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- execution: simulated, at the live price, recorded ---------- */
function executeBuy(rule, price, mode) {
  const pf = loadPortfolio();
  const t = tokenById(rule.token);
  if (pf.usdc < rule.amount) {
    logLine(`SKIP ${rule.name || ruleLabel(rule)}: insufficient virtual USDC (${fmtUSD(pf.usdc)} available, ${fmtUSD(rule.amount)} needed).`, "skip");
    return false;
  }
  const qty = rule.amount / price;
  pf.usdc -= rule.amount;
  const pos = pf.positions[rule.token] || { qty: 0, avgCost: 0 };
  pos.avgCost = (pos.qty * pos.avgCost + rule.amount) / (pos.qty + qty);
  pos.qty += qty;
  pf.positions[rule.token] = pos;
  savePortfolio(pf);
  recordHistory(rule, "BUY", price, qty, rule.amount, mode);
  logLine(`EXECUTED BUY ${fmtQty(qty)} ${t.symbol} @ ${fmtPrice(price)} = ${fmtUSD(rule.amount)} (${mode}).`, "exec");
  return true;
}

function executeSell(rule, price, mode) {
  const pf = loadPortfolio();
  const pos = pf.positions[rule.token];
  const t = tokenById(rule.token);
  if (!pos || pos.qty <= 0.0000001) {
    logLine(`SKIP ${rule.name || ruleLabel(rule)}: no ${t.symbol} position to sell.`, "skip");
    return false;
  }
  const proceeds = pos.qty * price;
  const qty = pos.qty;
  pf.usdc += proceeds;
  delete pf.positions[rule.token];
  savePortfolio(pf);
  recordHistory(rule, "SELL", price, qty, proceeds, mode);
  logLine(`EXECUTED SELL ${fmtQty(qty)} ${t.symbol} @ ${fmtPrice(price)} = ${fmtUSD(proceeds)} (${mode}).`, "exec");
  return true;
}

function recordHistory(rule, action, price, qty, amount, mode) {
  const h = loadHistory();
  h.unshift({ time: Date.now(), rule: rule.name || ruleLabel(rule), action, token: tokenById(rule.token).symbol, price, qty, amount, mode });
  saveHistory(h.slice(0, 200));
  renderHistory();
}

function renderHistory() {
  const h = loadHistory();
  $("#historyCount").textContent = h.length + " execution" + (h.length === 1 ? "" : "s");
  const body = $("#historyBody");
  if (!h.length) {
    body.innerHTML = '<tr><td colspan="8" class="muted">No executions yet. Create a rule and press Simulate tick, or use Demo trigger.</td></tr>';
    return;
  }
  body.innerHTML = "";
  h.forEach(e => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${fmtTime(e.time)}</td><td>${escapeHtml(e.rule)}</td>
      <td class="${e.action === "BUY" ? "action-buy" : "action-sell"}">${e.action}</td>
      <td>${e.token}</td><td>${fmtPrice(e.price)}</td><td>${fmtQty(e.qty)}</td>
      <td>${fmtUSD(e.amount)}</td><td>${escapeHtml(e.mode)}</td>`;
    body.appendChild(tr);
  });
}

/* ---------- engine: evaluate rules against live prices ---------- */
function evaluateRules(mode) {
  if (!lastFetchOk || !Object.keys(prices).length) {
    logLine("Tick skipped: no live prices available. Prices are fetched from CoinGecko first; nothing is evaluated on stale or invented data.", "skip");
    toast("Live prices unavailable, tick skipped.");
    return;
  }
  const rules = loadRules();
  const now = Date.now();
  let ran = 0, skipped = 0;
  rules.forEach(r => {
    if (r.status !== "active") { skipped++; return; }
    const p = prices[r.token];
    if (!p) { skipped++; return; }
    const t = tokenById(r.token);
    if (r.type === "dca") {
      const intervalMs = r.interval === "weekly" ? 7 * 86400000 : 86400000;
      const due = !r.lastRun || (now - r.lastRun) >= intervalMs;
      if (mode === "demo" || due) {
        if (executeBuy(r, p.price, mode === "demo" ? "Demo trigger" : "DCA tick")) { r.lastRun = now; ran++; }
        else skipped++;
      } else {
        const next = new Date(r.lastRun + intervalMs);
        logLine(`SKIP DCA ${t.symbol}: next run ${fmtTime(next)}.`, "skip");
        skipped++;
      }
    } else if (r.type === "limit") {
      const trigger = p.price <= r.refPrice * (1 - r.drop / 100);
      if (mode === "demo" || trigger) {
        if (executeBuy(r, p.price, mode === "demo" ? "Demo trigger" : "Limit tick")) {
          r.status = "triggered"; r.lastRun = now; ran++;
        } else skipped++;
      } else {
        logLine(`SKIP Limit ${t.symbol}: live ${fmtPrice(p.price)} has not dropped ${r.drop}% from ref ${fmtPrice(r.refPrice)} (trigger at ${fmtPrice(r.refPrice * (1 - r.drop / 100))}).`, "skip");
        skipped++;
      }
    } else if (r.type === "stoploss") {
      const pf = loadPortfolio();
      const pos = pf.positions[r.token];
      if (!pos || pos.qty <= 0.0000001) {
        logLine(`SKIP Stop-loss ${t.symbol}: no open position. Buy first, then the stop-loss guards the entry.`, "skip");
        skipped++;
        return;
      }
      const entry = r.entryPrice || pos.avgCost;
      const trigger = p.price <= entry * (1 - r.stop / 100);
      if (mode === "demo" || trigger) {
        if (executeSell(r, p.price, mode === "demo" ? "Demo trigger" : "Stop-loss tick")) {
          r.status = "triggered"; r.lastRun = now; ran++;
        } else skipped++;
      } else {
        logLine(`SKIP Stop-loss ${t.symbol}: live ${fmtPrice(p.price)} is above the stop ${fmtPrice(entry * (1 - r.stop / 100))} (entry ${fmtPrice(entry)}, -${r.stop}%).`, "skip");
        skipped++;
      }
    }
  });
  saveRules(rules);
  renderRules();
  renderPortfolio();
  if (mode === "tick") toast(`Tick done: ${ran} execution(s), ${skipped} rule(s) skipped (condition not met).`);
  if (mode === "demo") toast(`Demo trigger done: ${ran} execution(s) at live prices.`);
}

function logLine(text, cls) {
  const log = $("#engineLog");
  const div = document.createElement("div");
  div.className = "log-line " + (cls || "");
  div.textContent = new Date().toLocaleTimeString("en-US", { hour12: false }) + " - " + text;
  log.prepend(div);
  while (log.children.length > 40) log.removeChild(log.lastChild);
}

let toastTimer = null;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 4200);
}

/* ---------- wiring ---------- */
function syncRuleForm() {
  const type = $("#ruleType").value;
  $("#intervalLabel").classList.toggle("hidden", type !== "dca");
  $("#dropLabel").classList.toggle("hidden", type !== "limit");
  $("#stopLabel").classList.toggle("hidden", type !== "stoploss");
  $("#amountLabel").firstChild.textContent = type === "stoploss" ? "Amount per buy (USDC) - not used by stop-loss " : "Amount per buy (USDC) ";
  $("#ruleHint").textContent =
    type === "dca" ? "DCA buys the amount above every interval at the live price, as long as virtual USDC is available. First run executes on the next tick." :
    type === "limit" ? "Limit buy watches the live price against the price at rule creation. When it drops by the % above, it buys once at the live price." :
    "Stop-loss sells your whole position when the live price falls the % above below your entry (average cost, or the entry shown on the rule). It needs an open position to guard.";
}

function init() {
  // token selects
  const sel = $("#ruleToken");
  TOKENS.forEach(t => {
    const o = document.createElement("option");
    o.value = t.id; o.textContent = t.symbol + " - " + t.name;
    sel.appendChild(o);
  });
  $("#ruleType").addEventListener("change", syncRuleForm);
  syncRuleForm();

  $("#ruleForm").addEventListener("submit", e => {
    e.preventDefault();
    const type = $("#ruleType").value;
    const tokenId = $("#ruleToken").value;
    const live = prices[tokenId];
    if (!live) { toast("Live price for that token is not loaded yet. Wait for the CoinGecko feed, then create the rule."); return; }
    const rule = {
      id: uid(),
      type, token: tokenId,
      name: $("#ruleName").value.trim(),
      amount: Math.max(1, parseFloat($("#ruleAmount").value) || 0),
      interval: $("#ruleInterval").value,
      drop: parseFloat($("#ruleDrop").value) || 5,
      stop: parseFloat($("#ruleStop").value) || 8,
      refPrice: live.price,
      entryPrice: null,
      status: "active",
      lastRun: null,
      createdAt: Date.now(),
    };
    if (type === "stoploss") {
      const pf = loadPortfolio();
      const pos = pf.positions[tokenId];
      rule.entryPrice = pos && pos.qty > 0 ? pos.avgCost : live.price;
    }
    const rules = loadRules();
    rules.push(rule);
    saveRules(rules);
    renderRules();
    toast("Rule created: " + ruleLabel(rule) + " (reference price " + fmtPrice(live.price) + ", live from CoinGecko).");
    $("#ruleName").value = "";
  });

  document.addEventListener("click", e => {
    const buyBtn = e.target.closest("[data-buy]");
    if (buyBtn) {
      const id = buyBtn.dataset.buy;
      const amount = parseFloat(buyBtn.dataset.amount);
      const p = prices[id];
      if (!p) { toast("Live price unavailable for that token."); return; }
      const pf = loadPortfolio();
      if (pf.usdc < amount) { toast("Insufficient virtual USDC."); return; }
      const qty = amount / p.price;
      pf.usdc -= amount;
      const pos = pf.positions[id] || { qty: 0, avgCost: 0 };
      pos.avgCost = (pos.qty * pos.avgCost + amount) / (pos.qty + qty);
      pos.qty += qty;
      pf.positions[id] = pos;
      savePortfolio(pf);
      recordHistory({ name: "Manual sim buy", token: id }, "BUY", p.price, qty, amount, "Manual");
      renderPortfolio();
      toast(`Simulated buy: ${fmtQty(qty)} ${tokenById(id).symbol} @ ${fmtPrice(p.price)} (live).`);
      return;
    }
    const demoBtn = e.target.closest("[data-demo-rule]");
    if (demoBtn) {
      const rules = loadRules();
      const r = rules.find(x => x.id === demoBtn.dataset.demoRule);
      if (r) {
        const wasPaused = r.status === "paused";
        if (wasPaused) r.status = "active";
        evaluateSingleDemo(r);
        saveRules(loadRules());
      }
      return;
    }
    const togBtn = e.target.closest("[data-toggle-rule]");
    if (togBtn) {
      const rules = loadRules();
      const r = rules.find(x => x.id === togBtn.dataset.toggleRule);
      if (r) {
        r.status = r.status === "paused" ? "active" : "paused";
        if (r.status === "active" && r.type === "limit") r.refPrice = prices[r.token] ? prices[r.token].price : r.refPrice;
        saveRules(rules); renderRules();
        toast("Rule " + (r.status === "paused" ? "paused." : "resumed."));
      }
      return;
    }
    const delBtn = e.target.closest("[data-del-rule]");
    if (delBtn) {
      saveRules(loadRules().filter(x => x.id !== delBtn.dataset.delRule));
      renderRules();
      toast("Rule deleted.");
      return;
    }
  });

  $("#refreshBtn").addEventListener("click", () => { fetchPrices(); toast("Refreshing live prices from CoinGecko..."); });
  $("#tickBtn").addEventListener("click", () => { logLine("Manual tick requested.", ""); evaluateRules("tick"); });
  $("#demoBtn").addEventListener("click", () => { logLine("Demo trigger requested: forcing all active rules to execute at the current live price.", ""); evaluateRules("demo"); });
  $("#resetBtn").addEventListener("click", () => {
    if (!confirm("Reset the simulation? This clears the virtual portfolio, rules and execution history.")) return;
    localStorage.removeItem(LS_RULES); localStorage.removeItem(LS_HISTORY); localStorage.removeItem(LS_PORTFOLIO);
    renderRules(); renderHistory(); renderPortfolio();
    $("#engineLog").innerHTML = "";
    toast("Simulation reset to $10,000 virtual USDC.");
  });

  // engine loop: refresh prices + evaluate every 30s
  setInterval(async () => {
    countdown = EVAL_INTERVAL_MS / 1000;
    await fetchPrices();
    evaluateRules("auto");
  }, EVAL_INTERVAL_MS);
  setInterval(() => {
    countdown = Math.max(0, countdown - 1);
    $("#engineStatus").textContent = "Next automatic evaluation in " + countdown + "s (prices refresh on the same cycle)";
  }, 1000);

  renderRules();
  renderHistory();
  renderPortfolio();
  fetchPrices();
  logLine("StockPilot started. Waiting for live prices from CoinGecko before any rule can execute.", "");
}

function evaluateSingleDemo(rule) {
  if (!lastFetchOk || !prices[rule.token]) { toast("Live price unavailable, demo trigger skipped."); return; }
  const p = prices[rule.token];
  const rules = loadRules();
  const now = Date.now();
  if (rule.type === "dca") {
    if (executeBuy(rule, p.price, "Demo trigger")) { rule.lastRun = now; }
  } else if (rule.type === "limit") {
    if (executeBuy(rule, p.price, "Demo trigger")) { rule.status = "triggered"; rule.lastRun = now; }
  } else if (rule.type === "stoploss") {
    if (executeSell(rule, p.price, "Demo trigger")) { rule.status = "triggered"; rule.lastRun = now; }
  }
  const idx = rules.findIndex(x => x.id === rule.id);
  if (idx >= 0) rules[idx] = rule;
  saveRules(rules);
  renderRules();
  renderPortfolio();
  toast("Demo trigger executed at live price " + fmtPrice(p.price) + ".");
}

document.addEventListener("DOMContentLoaded", init);
