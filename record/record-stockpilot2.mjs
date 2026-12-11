// StockPilot demo recorder v2 — screenshot loop with timestamps.
// Real CoinGecko data (curl-fetched 2026-12-11 16:26:52 UTC) served via route
// interception, because Chrome on this VM has no direct internet.
// Timeline is event-driven around the app's 30s auto-evaluation cycle:
// the DCA rule is created only AFTER the first auto refresh (no rules yet),
// so the Simulate tick click is what executes the first DCA buy.
import { chromium } from 'playwright-core';
import fs from 'fs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = '/home/hatch/workspace/base-stocks-maxxing/programmable-markets/record/frames';
const CG = JSON.parse(fs.readFileSync('/home/hatch/workspace/base-stocks-maxxing/programmable-markets/record/cg-markets.json', 'utf8'));
const TOTAL = 106; // seconds of video

fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) fs.unlinkSync(`${OUT}/${f}`);

async function smoothScrollTo(page, y, steps = 14, stepMs = 100) {
  const from = await page.evaluate(() => window.scrollY);
  for (let i = 1; i <= steps; i++) {
    const target = from + ((y - from) * i) / steps;
    await page.evaluate((t) => window.scrollTo(0, t), target);
    await sleep(stepMs);
  }
}
async function glide(page, points) {
  for (const [x, y] of points) {
    await page.mouse.move(x, y);
    await sleep(400);
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/home/hatch/.cache/puppeteer/chrome/linux-157.0.8103.78/chrome-linux64/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message));

  let cgFetches = 0;
  await page.route('**/api.coingecko.com/**', async (route) => {
    cgFetches++;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CG) });
  });

  await page.goto('http://127.0.0.1:8123/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await sleep(2000);

  await page.evaluate(() => {
    const ring = document.createElement('div');
    ring.id = 'cursor-ring';
    ring.style.cssText = 'position:fixed;width:34px;height:34px;border:3px solid #ff3b30;border-radius:50%;pointer-events:none;z-index:99999;transform:translate(-50%,-50%);transition:width .15s,height .15s,opacity .3s;box-shadow:0 0 0 2px rgba(255,255,255,.6);left:-100px;top:-100px;';
    document.body.appendChild(ring);
    document.addEventListener('mousemove', (e) => { ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'; });
    document.addEventListener('mousedown', () => { ring.style.width = '52px'; ring.style.height = '52px'; });
    document.addEventListener('mouseup', () => { ring.style.width = '34px'; ring.style.height = '34px'; });
  });

  const state = async () => page.evaluate(() => ({
    usdc: document.querySelector('#usdcBalance')?.textContent,
    total: document.querySelector('#totalValue')?.textContent,
    history: document.querySelector('#historyCount')?.textContent,
    rules: JSON.parse(localStorage.getItem('stockpilot_rules_v1') || '[]').map(r => ({ type: r.type, token: r.token, status: r.status })),
    hist: JSON.parse(localStorage.getItem('stockpilot_history_v1') || '[]').map(h => ({ action: h.action, token: h.token, price: h.price, qty: +h.qty.toFixed(6), amount: h.amount, mode: h.mode })),
  }));
  console.log('loaded:', JSON.stringify(await state()));

  cgFetches = 0; // count only auto refreshes after t0
  const frames = [];
  const t0 = Date.now();
  let capturing = false, stopped = false;
  const elapsed = () => (Date.now() - t0) / 1000;
  const waitUntil = async (sec) => { const ms = Math.max(0, (sec - elapsed()) * 1000); if (ms > 0) await sleep(ms); };

  const captureLoop = (async () => {
    let i = 0;
    while (!stopped) {
      const t = elapsed();
      if (t > TOTAL + 0.5) break;
      if (!capturing) {
        capturing = true;
        try {
          const buf = await page.screenshot({ type: 'jpeg', quality: 78 });
          frames.push({ t: elapsed(), file: `f${String(i).padStart(4, '0')}.jpg`, data: buf });
          i++;
        } catch (e) { console.log('CAPERR', e.message); }
        capturing = false;
      }
      await sleep(80);
    }
  })();

  const scrollToEl = async (sel) => {
    const y = await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      return Math.max(0, el.getBoundingClientRect().top + window.scrollY - 70);
    }, sel);
    if (y !== null) await smoothScrollTo(page, y);
    return y !== null;
  };

  try {
    // ---- Hook: dashboard + live prices (0-12s) ----
    await glide(page, [[300, 300], [640, 300], [980, 300], [640, 420]]);
    await waitUntil(8);
    await page.click('.price-card:nth-child(2)'); // select TSLAx, chart follows
    await sleep(1200);
    console.log('after TSLAx select:', JSON.stringify(await state()));
    await waitUntil(12);

    // ---- Portfolio: $10,000 virtual USDC; wait for 1st auto refresh ----
    await scrollToEl('#portfolioPanel');
    await glide(page, [[640, 250], [640, 380]]);
    console.log('waiting for first auto refresh, t=', elapsed().toFixed(1));
    while (cgFetches < 1 && elapsed() < 45) await sleep(500);
    console.log('first auto refresh seen at t=', elapsed().toFixed(1), '| state:', JSON.stringify(await state()));

    // ---- Create weekly DCA for TSLAx ($100), then Simulate tick ----
    await scrollToEl('#rulesPanel');
    await sleep(600);
    await page.selectOption('#ruleType', 'dca');
    await page.selectOption('#ruleToken', 'tesla-xstock');
    await page.selectOption('#ruleInterval', 'weekly');
    await page.fill('#ruleAmount', '100');
    await page.fill('#ruleName', 'Weekly TSLA DCA');
    await sleep(600);
    await page.click('#ruleForm button[type="submit"]');
    await sleep(1500);
    console.log('after DCA create (must be 0 executions):', JSON.stringify(await state()));
    await scrollToEl('#enginePanel');
    await sleep(500);
    await page.click('#tickBtn');
    await sleep(2000);
    console.log('after Simulate tick (must be 1 BUY TSLAx):', JSON.stringify(await state()));
    await waitUntil(48);
    await scrollToEl('#historyPanel');
    await sleep(1200);

    // ---- Sim buy $100 NVDAx ----
    await scrollToEl('#marketPanel');
    await sleep(600);
    await page.click('[data-buy="nvidia-xstock"][data-amount="100"]');
    await sleep(1800);
    console.log('after NVDA sim buy (must be 2 executions):', JSON.stringify(await state()));

    // ---- Create stop-loss NVDAx 8% ----
    await scrollToEl('#rulesPanel');
    await sleep(600);
    await page.selectOption('#ruleType', 'stoploss');
    await page.selectOption('#ruleToken', 'nvidia-xstock');
    await page.fill('#ruleStop', '8');
    await page.fill('#ruleName', 'NVDA stop-loss 8%');
    await sleep(600);
    await page.click('#ruleForm button[type="submit"]');
    await sleep(1500);
    console.log('after SL create:', JSON.stringify(await state()));

    // ---- Demo trigger on the stop-loss rule ----
    const slId = await page.evaluate(() => {
      const r = JSON.parse(localStorage.getItem('stockpilot_rules_v1') || '[]').find(x => x.type === 'stoploss');
      return r ? r.id : null;
    });
    console.log('stoploss rule id:', slId);
    if (slId) {
      await page.click(`[data-demo-rule="${slId}"]`);
      await sleep(2000);
    }
    console.log('after demo trigger (must be 3 executions, SL triggered):', JSON.stringify(await state()));
    await sleep(1500);

    // ---- History + portfolio update ----
    await scrollToEl('#historyPanel');
    await sleep(2000);
    await scrollToEl('#portfolioPanel');
    await glide(page, [[640, 250], [640, 380]]);
    await waitUntil(94);

    // ---- Closing: rules summary + dashboard ----
    await scrollToEl('#rulesPanel');
    await sleep(1800);
    await smoothScrollTo(page, 0);
    await glide(page, [[300, 300], [640, 300], [980, 300]]);
    await waitUntil(TOTAL);
  } finally {
    stopped = true;
    await captureLoop.catch(() => {});
    await sleep(300);
    await ctx.close();
    await browser.close();
  }

  for (const f of frames) fs.writeFileSync(`${OUT}/${f.file}`, f.data);
  fs.writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ total: TOTAL, frames: frames.map(f => ({ t: +f.t.toFixed(3), file: f.file })) }, null, 2));
  console.log('FRAMES:', frames.length, 'last t:', frames.length ? frames[frames.length - 1].t.toFixed(2) : 0);
  console.log('DONE');
})().catch(e => { console.error('ERR', e); process.exit(1); });
