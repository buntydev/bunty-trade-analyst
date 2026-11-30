# Bunty Trade Analyst

A read-only desk for Hyperliquid perps. It pulls public prices and scores a trade the way Bunty trades: multi-timeframe trend, a retest instead of the breakout candle, a stop beyond that wick, and fees included.

It does not place orders. It does not ask for a wallet or a private key. No API key is required.

Markets: BTC, ETH, SOL, XRP, HYPE, BNB, and xyz:EUR. Prices are in USD. The clock is India time (IST).

## Phone

The website can be installed from the browser: Android Chrome menu, **Install app** or **Add to Home screen**. On iPhone Safari, Share, then **Add to Home Screen**. It opens full screen, without the browser bar.

The Android and iOS projects wrap that same screen and talk to the public Hyperliquid and Lighter APIs. They do not use this computer or localhost. Coinbase stays disconnected on the phone because a view-only key must not be baked into an app.

Build the static app and refresh the native projects:

```bash
npm run cap:sync
```

### Android debug APK

You need Android Studio or the Android SDK (platform 35 and build-tools 35).

```bash
export ANDROID_HOME="$HOME/android-sdk"
npm run android:apk
```

The debug APK is `android/app/build/outputs/apk/debug/app-debug.apk`. Copy it to the phone and install it. Android will ask you to allow installs from that source.

### iOS

This needs a Mac, Xcode, and an Apple developer account. After `npm run cap:sync`:

```bash
npx cap open ios
```

In Xcode, pick your team, then Product, Run, onto a simulator or a phone. A release build for the App Store uses Product, Archive.

## Run it

Install [Node.js 20](https://nodejs.org) once. Then, in this folder:

**Mac:** open Terminal.
**Windows:** open PowerShell.

```bash
npm install && npm start
```

Open [http://localhost:4317](http://localhost:4317).

BTC loads on its own. Pick another symbol, or type your own side, entry, stop, and target and press Analyze. The verdict is TAKE, WAIT, or AVOID.

Review closed trades from the Review tab. Paste CSV or JSON, or import a file. A sample list is already in the box.

## Command line

```bash
npx tsx src/cli.ts analyze BTC
npx tsx src/cli.ts analyze xyz:EUR --side long --entry 1.094 --stop 1.092 --target 1.10 --equity 1000 --risk 5 --leverage 20
npx tsx src/cli.ts review examples/trades.csv
```

## What the verdict uses

- 1m, 5m, 15m, 1h, 4h, and 1d trend
- Swing structure: higher highs / higher lows, or the reverse, plus a break of structure or change of character
- Support, resistance, prior day high and low, and daily pivots
- ATR and whether volatility is compressed, normal, or wide
- IST session VWAP, the EMA 20/50/200 stack, RSI and MACD divergence, and volume
- Funding and open interest
- Where liquidity sits in front of the target
- The playbook:
  - Do not enter on the breakout candle
  - Wait for a 1m or 5m candle that closes back holding the level
  - A market entry is allowed only as a fallback, when at least 75% of the checks pass and price is still within 1 ATR of the break
  - The stop goes beyond the retest extreme plus a buffer
  - Round-trip taker fees are about 0.09%. That cost kills tiny EUR scalps at 50x
- Position size from equity and risk percent (default equity $1,000, risk 5%)
- Reward to risk after fees, and approximate liquidation distance

Warnings count as half a pass. The percentage is on the verdict card.

## Live tape and accounts

The chart subscribes to a public WebSocket after the REST backfill.

- Hyperliquid: `wss://api.hyperliquid.xyz/ws` candles and mids
- Lighter: `wss://mainnet.zklighter.elliot.ai/stream?readonly=true` candles

A green dot means the socket is live. The price moves with each update. When a candle closes, the checklist and TAKE / WAIT / AVOID verdict are calculated again. Pick Lighter in the venue switch to load that market list into the same signal engine.

The account panels are read-only.

- Hyperliquid asks for a public wallet. It defaults to `0x43DaB3F5bE0cf1707b03d2c8a0eAA964b8A488E0` and shows equity, positions, open orders, and recent fills from the public info API.
- Lighter asks for a public L1 address or an account index. If that address has no account, the panel says so. It does not ask for a key.
- Coinbase is optional. If `COINBASE_API_KEY` and `COINBASE_API_SECRET` are unset, the panel says it is not connected. Put them in the server environment, never in the browser. Create a **view-only** key in the Coinbase Developer Platform and leave trade and transfer permissions off. A CDP key secret is the EC private key, including the BEGIN and END lines. An older HMAC secret also works, with an optional `COINBASE_API_PASSPHRASE`.

```bash
export COINBASE_API_KEY="organizations/…/apiKeys/…"
export COINBASE_API_SECRET="$(cat view-only-key.pem)"
npm start
```

There is no order, cancel, transfer, or withdraw code in this repo.

## Optional written note

The verdict is computed in code and works with no key. If you want an extra paragraph in a trader's voice, set an OpenAI key before starting:

**Mac / Linux**

```bash
export OPENAI_API_KEY=sk-...
npm start
```

**Windows PowerShell**

```powershell
$env:OPENAI_API_KEY="sk-..."
npm start
```

The model defaults to `gpt-4o-mini`. Override it with `OPENAI_MODEL` if you want a different one.

## Signals, forecast, and rules

The Signals page scans the book about once a minute. A cell is LONG or SHORT only when all of these are true:

- Confluence is at least 75%, and at least three timeframes agree with the 4h and 1d
- The entry is not the breakout candle. A 1m or 5m candle has closed back holding the level, unless the fallback applies (75% or better and the break is still within 1 ATR)
- Stop is beyond that extreme plus 0.25 ATR, and it is not widened
- Net reward is at least 2R after the 0.09% round trip
- Risk defaults to 1.5% of equity. You can change it. It cannot go above 5%
- At most two signals are active
- Suggested leverage keeps approximate liquidation at least twice as far away as the stop
- Funding is not extreme against the trade, and the clock is not within 15 minutes of the hourly funding time
- You have not marked a news window, and you are not in a cool-off after two losses
- The day is not down 6% or more. Past that, the page says STOP TRADING
- The coin is not under $0.01
- Size does not increase after a loss

The forecast is a lean and a range for the next 1 hour, 4 hours, and 24 hours, plus a short replay of recent retests (win rate, average R, sample size). It is a probability, not a promise.

Learn is a searchable glossary of the ideas the detectors use. Settings writes `config/rules.json` on this computer. Turn on browser alerts from the Signals page if you want a notification when a new LONG or SHORT appears.

## Tests

```bash
npm test
```

Those tests cover the indicator math, position size, fees, liquidation, the checklist score, the retest rule, and the trade-review tags.

## Trade file columns

`symbol, side, entry, exit, stop, target, qty, leverage, time, notes`

`side` is `long` or `short`. JSON is a list of the same fields, or `{ "trades": [ ... ] }`.
