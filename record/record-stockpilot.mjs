// StockPilot demo recorder — screenshot loop with timestamps + CDP-free capture.
// Serves real CoinGecko data fetched via curl (record/cg-markets.json) through
// route interception, because Chrome on this VM has no direct internet.
// Timeline is wall-clock driven; frames carry timestamps for exact re-assembly.
import { chromium } from 'playwright-core';
import fs from 'fs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = '/home/hatch/workspace/base-stocks-maxxing/programmable-markets/record/frames';
const CG = JSON.parse(fs.readFileSync('/home/hatch/workspace/base-stocks-maxxing/programmable-markets/record/cg-markets.json', 'utf8'));
const TOTAL = 112; // seconds of video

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

  // Real CoinGecko data (fetched via curl 2026-12-11 16:26:52 UTC) served to the app.
  await page.route('**/api.coingecko.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CG) });
  });

  await page.goto('http://127.0.0.1:8123/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await sleep(2000);

  // Red cursor ring that follows the mouse + pulses on click.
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
    feed: document.querySelector('#feedStatus')?.textContent,
    usdc: document.querySelector('#usdcBalance')?.textContent,
    total: document.querySelector('#totalValue')?.textContent,
    history: document.querySelector('#historyCount')?.textContent,
    rules: JSON.parse(localStorage.getItem('stockpilot_rules_v1') || '[]').map(r => ({ type: r.type, token: r.token, status: r.status })),
    hist: JSON.parse(localStorage.getItem('stockpilot_history_v1') || '[]').map(h => ({ action: h.action, token: h.token, price: h.price, qty: h.qty, amount: h.amount, mode: h.mode })),
  }));
  console.log('loaded:', JSON.stringify(await state()));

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
    // ---- 0-10: hook, dashboard + live prices ----
    await glide(page, [[300, 300], [640, 300], [980, 300], [640, 420]]);
    await waitUntil(8);
    // Select TSLAx card so the chart shows Tesla.
    await page.click('.price-card:nth-child(2)');
    await sleep(1200);
    console.log('after TSLAx select:', JSON.stringify(await state()));
    await waitUntil(12);

    // ---- 12-24: portfolio panel, $10,000 virtual USDC ----
    await scrollToEl('#portfolioPanel');
    await glide(page, [[640, 250], [640, 380]]);
    await waitUntil(24);

    // ---- 24-40: rules panel, create weekly DCA for TSLAx ($100) ----
    await scrollToEl('#rulesPanel');
    await sleep(800);
    await page.selectOption('#ruleType', 'dca');
    await page.selectOption('#ruleToken', 'tesla-xstock');
    await page.selectOption('#ruleInterval', 'weekly');
    await page.fill('#ruleAmount', '100');
    await page.fill('#ruleName', 'Weekly TSLA DCA');
    await sleep(600);
    await page.click('#ruleForm button[type="submit"]');
    await sleep(1500);
    console.log('after DCA create:', JSON.stringify(await state()));
    await waitUntil(40);

    // ---- 40-52: Simulate tick -> first DCA buy executes ----
    await scrollToEl('#enginePanel');
    await sleep(500);
    await page.mouse.move(640, 300); // hover Simulate tick area
    await page.click('#tickBtn');
    await sleep(2000);
    console.log('after tick:', JSON.stringify(await state()));
    await waitUntil(48);
    await scrollToEl('#historyPanel');
    await waitUntil(54);

    // ---- 54-66: Sim buy $100 NVDAx, then create stop-loss ----
    await scrollToEl('#marketPanel');
    await sleep(600);
    await page.click('[data-buy="nvidia-xstock"][data-amount="100"]');
    await sleep(1800);
    console.log('after NVDA sim buy:', JSON.stringify(await state()));
    await waitUntil(64);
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
    await waitUntil(74);

    // ---- 74-84: Demo trigger on the stop-loss rule ----
    const slId = await page.evaluate(() => {
      const r = JSON.parse(localStorage.getItem('stockpilot_rules_v1') || '[]').find(x => x.type === 'stoploss');
      return r ? r.id : null;
    });
    console.log('stoploss rule id:', slId);
    if (slId) {
      await page.click(`[data-demo-rule="${slId}"]`);
      await sleep(2000);
    }
    console.log('after demo trigger:', JSON.stringify(await state()));
    await waitUntil(84);

    // ---- 84-98: history + portfolio update ----
    await scrollToEl('#historyPanel');
    await sleep(1500);
    await scrollToEl('#portfolioPanel');
    await glide(page, [[640, 250], [640, 380]]);
    await waitUntil(98);

    // ---- 98-112: closing, rules summary + dashboard ----
    await scrollToEl('#rulesPanel');
    await sleep(1500);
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
  console.log('FINAL STATE:', JSON.stringify(await (async () => ({}))()));
  console.log('DONE');
})().catch(e => { console.error('ERR', e); process.exit(1); });
