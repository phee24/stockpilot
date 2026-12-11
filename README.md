# StockPilot - Programmable Stock Markets on Base

Entry for the **Base Stocks Maxxing Builder Quest 2026**, track **Programmable Stock Markets**.
Network: **Base Sepolia** (simulation). No real transactions, no wallet needed.

## What it does

StockPilot turns tokenized stocks into programmable money. Create automation rules
and the simulation engine evaluates them against **live prices** from the CoinGecko
public API. When a condition is met, the engine executes a simulated trade with
virtual USDC at the live price and records it in the execution history.

## Live data (no hardcoded prices)

Prices come from CoinGecko `/coins/markets` (xStocks by Backed Finance):

| Token | CoinGecko id | Price verified 11 Dec 2026, 16:23 UTC |
|---|---|---|
| NVIDIA xStock (NVDAx) | `nvidia-xstock` | $126.86 (-0.82% 24h) |
| Tesla xStock (TSLAx) | `tesla-xstock` | $345.41 (-2.05% 24h) |
| Apple xStock (AAPLX) | `apple-xstock` | $340.93 (-1.81% 24h) |
| Strategy xStock (MSTRx) | `microstrategy-xstock` | $61.99 (-5.02% 24h) |
| S&P 500 xStock (SPYx) | `sp500-xstock` | $708.71 (-0.49% 24h) |

Verified with:
`curl "https://api.coingecko.com/api/v3/simple/price?ids=apple-xstock,tesla-xstock,nvidia-xstock,microstrategy-xstock,sp500-xstock&vs_currencies=usd&include_24hr_change=true"`

If the CoinGecko API is unreachable, the app shows "unavailable" instead of
invented prices, and rule evaluation is skipped until live data returns.

## Rules (stored in localStorage)

1. **DCA** - buy a fixed USDC amount of an xStock every day or every week.
   First run executes on the next tick, then on schedule.
2. **Limit buy** - buy once when the live price drops X% below the price at
   rule creation (reference price is the live price, shown on the rule).
3. **Stop-loss** - sell the whole position when the live price drops Y%
   below the entry (average cost). Needs an open position; otherwise the
   rule shows "Waiting for position".

## Simulation engine

- Evaluates every active rule against live prices every **30 seconds**.
- **Simulate tick** button: evaluate immediately.
- **Demo trigger** button (per rule and global): forces execution at the
  current live price, for video demos. Executions are labelled "Demo trigger"
  in the history so a demo run is never confused with a condition met.
- Every execution records time, rule, action, execution price, quantity and
  USDC amount. Portfolio starts at $10,000 virtual USDC.

## Run locally

```bash
cd ~/workspace/base-stocks-maxxing/programmable-markets
python3 -m http.server 8000
```

Open http://localhost:8000 in a browser. Internet access is required for the
CoinGecko feed (the page itself has zero external dependencies).

## Demo script (for the video)

1. Open the page, show the live prices and the CoinGecko source note.
2. Click "Sim buy $100" on NVDAx to open a position.
3. Create a stop-loss rule for NVDAx at 8%, then press its "Demo trigger"
   to show a simulated sell at the live price.
4. Create a weekly DCA rule for TSLAx ($100) and press "Simulate tick"
   to show the first scheduled buy executing at the live price.
5. Show the execution history and the portfolio summary updating.

## Files

- `index.html` - app shell and layout
- `styles.css` - dark Base-style theme, animations
- `app.js` - CoinGecko fetch, charts (canvas), rules, engine, portfolio
- `README.md` - this file

## Disclaimer

Simulation for the builder quest. Not investment advice. xStocks are issued
by Backed Finance and track the underlying shares; this app does not trade
them on-chain.
