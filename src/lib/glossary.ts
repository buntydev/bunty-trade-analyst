export type GlossaryEntry = {
  id: string;
  title: string;
  category: string;
  summary: string;
  desk: string;
};

export const GLOSSARY: GlossaryEntry[] = [
  {
    id: "candles",
    title: "Candlestick patterns",
    category: "Price action",
    summary:
      "A candle records open, high, low, and close. Engulfing candles, pin bars, and inside bars show who won that bar. One candle is not a trade.",
    desk: "The last closed 15m candle can support or oppose the higher-timeframe side. It never overrides the retest rule.",
  },
  {
    id: "structure",
    title: "Market structure",
    category: "Market structure",
    summary:
      "An uptrend prints higher highs and higher lows. A downtrend prints lower highs and lower lows. Overlapping swings are a range, not a trend.",
    desk: "1h structure has to agree with the idea, or the signal stays NO-TRADE.",
  },
  {
    id: "bos",
    title: "Break of structure and change of character",
    category: "Market structure",
    summary:
      "BOS is a close through a swing in the direction of the existing trend. CHoCH is a close through a swing against that trend. It is the first sign the trend may be changing, not a reason to chase.",
    desk: "A BOS or CHoCH only counts after a candle closes. The breakout candle itself is not an entry.",
  },
  {
    id: "order-block",
    title: "Order blocks",
    category: "Smart money",
    summary:
      "An order block is the last opposite candle before a strong move that breaks structure. Traders expect unfilled orders there. It is a zone, not a guarantee of a bounce.",
    desk: "A long is supported when price has come back into a bullish order block and a retest candle has closed.",
  },
  {
    id: "fvg",
    title: "Fair value gaps",
    category: "Smart money",
    summary:
      "A fair value gap is a three-candle imbalance: the wick of the first does not overlap the wick of the third. Price often returns to trade through the gap.",
    desk: "Sitting inside a gap in the trade's direction adds confluence. It does not replace a stop beyond structure.",
  },
  {
    id: "sweep",
    title: "Liquidity sweeps",
    category: "Smart money",
    summary:
      "Equal highs and lows collect stops. A sweep runs those stops and closes back inside the range. The close is the tell. The wick alone is not.",
    desk: "A sweep of a prior swing that closes back with the trend supports the idea. The stop goes beyond the sweep wick plus 0.25 ATR.",
  },
  {
    id: "wyckoff",
    title: "Wyckoff phases",
    category: "Wyckoff",
    summary:
      "Wyckoff describes accumulation, markup, distribution, and markdown. Springs and upthrusts are failed breaks of a range. Volume should confirm the phase, and a real count needs more than a few bars.",
    desk: "The phase label is a sketch from range position and volume. It is low weight and never a signal by itself.",
  },
  {
    id: "supply-demand",
    title: "Supply and demand",
    category: "Supply and demand",
    summary:
      "A demand zone is a tight base before a strong rally. A supply zone is a tight base before a strong drop. Fresh zones matter more than zones price has already chopped through.",
    desk: "Price leaning on a fresh zone in the trade's direction adds confluence after a retest close.",
  },
  {
    id: "fibonacci",
    title: "Fibonacci retracements and extensions",
    category: "Fibonacci",
    summary:
      "Retracements mark how much of the last impulse price has given back. 0.5 and 0.618 are the usual areas. Extensions such as 1.272 and 1.618 are possible targets, not magnets.",
    desk: "A pullback into 0.5–0.618 of the last impulse supports the trend. Extensions are used only if they still clear 2R after fees.",
  },
  {
    id: "elliott",
    title: "Elliott wave basics",
    category: "Elliott",
    summary:
      "A simple impulse is five swings with the trend and a correction is three swings against it. Wave counts are ambiguous and easy to force. Treat them as a map, not a clock.",
    desk: "The desk only notes whether the latest swing count looks extended. The weight is small on purpose.",
  },
  {
    id: "chart-patterns",
    title: "Classic chart patterns",
    category: "Chart patterns",
    summary:
      "Ranges, flags, double tops, and double bottoms are pauses or traps around a level. The pattern is confirmed by a close, then a retest, not by the break candle.",
    desk: "Detected patterns are drawn on the chart. A break still has to retest and hold.",
  },
  {
    id: "ma",
    title: "EMA and SMA",
    category: "Indicators",
    summary:
      "A moving average smooths closes. EMA weights recent prices more than SMA. A stack of 20 over 50 over 200 is a trend filter, not an entry trigger.",
    desk: "1h EMA 20/50/200 and SMA 50/200 are confluence. They do not get a vote to enter on a breakout candle.",
  },
  {
    id: "vwap",
    title: "VWAP",
    category: "Indicators",
    summary:
      "VWAP is the volume-weighted average price. This desk resets it at midnight IST. Institutions often defend the session VWAP. Crossing it is not automatically a trade.",
    desk: "Longs want price above the IST VWAP. Shorts want it below.",
  },
  {
    id: "rsi",
    title: "RSI",
    category: "Indicators",
    summary:
      "RSI measures the size of recent up closes against down closes. Above 70 is stretched, below 30 is stretched. Divergence, a new price extreme with a weaker RSI, matters more than the level alone.",
    desk: "Divergence against the trade fails the momentum check. A stretched RSI is only a warning.",
  },
  {
    id: "macd",
    title: "MACD",
    category: "Indicators",
    summary:
      "MACD is the difference between a fast and a slow EMA, with a signal line on that difference. The histogram shows whether momentum is expanding. It lags.",
    desk: "Histogram divergence is read with RSI. MACD does not create a signal on its own.",
  },
  {
    id: "bollinger",
    title: "Bollinger Bands",
    category: "Indicators",
    summary:
      "Bands sit a number of standard deviations around a moving average. A squeeze is compressed volatility. A close outside the band can be a break or an exhaustion.",
    desk: "A squeeze warns that the next break will fake out more often. The retest rule still applies.",
  },
  {
    id: "stochastic",
    title: "Stochastic",
    category: "Indicators",
    summary:
      "Stochastic shows where the close sits inside the recent high-low range. It is useful in ranges and noisy in trends.",
    desk: "In a range, an extreme stochastic can support mean reversion. In a trend it is not allowed to fade the higher timeframe.",
  },
  {
    id: "atr",
    title: "ATR and volatility regime",
    category: "Indicators",
    summary:
      "ATR is the average true range. It is a distance, not a direction. Compare it with its own recent median to see if the market is compressed, normal, or wild.",
    desk: "Stops use 0.25 ATR beyond structure. A chase is a break more than 1 ATR past the level with no retest.",
  },
  {
    id: "obv",
    title: "On-balance volume",
    category: "Volume",
    summary:
      "OBV adds volume on up closes and subtracts it on down closes. If price rises and OBV does not, the move is poorly sponsored.",
    desk: "OBV slope against the trade lowers confluence. It is confirmation, not a trigger.",
  },
  {
    id: "ichimoku",
    title: "Ichimoku",
    category: "Indicators",
    summary:
      "The cloud is a forward-shifted average of midpoints. Price above the cloud is a bullish regime, below it a bearish one. The lines lag, which is the point of a regime filter.",
    desk: "Cloud side agrees or disagrees with the higher timeframe. A cloud twist is not an entry.",
  },
  {
    id: "supertrend",
    title: "Supertrend",
    category: "Indicators",
    summary:
      "Supertrend trails an ATR band. It stays long while closes hold the lower band and flips when a close breaks the band. It will be late at turns.",
    desk: "The 1h supertrend has to agree with the idea or confluence drops.",
  },
  {
    id: "volume-profile",
    title: "Volume profile",
    category: "Volume",
    summary:
      "Volume profile bins volume by price. The point of control is the busiest price. The value area is where most of the volume traded. Price often rotates back to the point of control.",
    desk: "The profile is built from recent candles on this desk, not from a full exchange footprint. Treat the level as approximate.",
  },
  {
    id: "funding",
    title: "Funding",
    category: "Derivatives",
    summary:
      "Funding is the periodic payment between longs and shorts so the perp stays near spot. When it is extremely positive, longs are crowded and paying. Extreme funding can keep going, then unwind violently.",
    desk: "Extreme funding against the side blocks the signal. The desk also stands down within 15 minutes of the hourly funding time.",
  },
  {
    id: "open-interest",
    title: "Open interest",
    category: "Derivatives",
    summary:
      "Open interest is the stock of open contracts. Rising price with rising open interest is new money. Rising price with falling open interest is shorts covering. A single snapshot cannot show the change.",
    desk: "OI and 24h volume are shown as context. The desk does not invent an OI delta it cannot see.",
  },
  {
    id: "liquidations",
    title: "Liquidations",
    category: "Derivatives",
    summary:
      "A liquidation closes a position when margin is gone. Clusters of liquidations can accelerate a move. Your own liquidation must sit much farther away than your stop, or the stop is fiction.",
    desk: "Suggested leverage is capped so approximate liquidation is at least twice the stop distance. There is no public liquidation tape wired in.",
  },
  {
    id: "basis",
    title: "Basis",
    category: "Derivatives",
    summary:
      "Basis here is the mark price versus the oracle. A rich mark means the perp is bidding above the reference. It is a crowding tell, small on its own.",
    desk: "A large premium against the trade is a warning, not a signal.",
  },
  {
    id: "sessions",
    title: "Sessions and time of day",
    category: "Sessions",
    summary:
      "Crypto trades all day, but liquidity follows Asia, London, and New York. The London and New York overlap is the cleanest window in IST. EUR perps are a London-hours market.",
    desk: "Times are India standard time. Dead-zone EUR trades fail the session check.",
  },
  {
    id: "mtf",
    title: "Multi-timeframe confluence",
    category: "Strategies",
    summary:
      "Higher timeframes set the side. Lower timeframes time the entry. Three or more timeframes should agree with the 4h and 1d before a signal is allowed.",
    desk: "A pretty 5m setup against the 4h and 1d is NO-TRADE.",
  },
  {
    id: "strategies",
    title: "Strategy types",
    category: "Strategies",
    summary:
      "Trend-follow buys pullbacks in a trend. Mean reversion fades a range extreme. Breakout-retest waits for a level to break and then hold on a retest. Scalping uses tiny targets and dies when fees are larger than the move.",
    desk: "The desk names the strategy the setup resembles. Scalps that cannot clear 0.09% round trip are blocked, especially EUR at high leverage.",
  },
  {
    id: "risk",
    title: "Risk, R, and Kelly",
    category: "Risk",
    summary:
      "Risk a small percent of equity so one loss does not matter. R is the result divided by that risk. Full Kelly sizing from a short backtest is how accounts blow up. A fraction of Kelly, capped, is the only sane use.",
    desk: "Default risk is 1.5% and the hard cap is 5%. Kelly from the quick backtest is shown only as a ceiling, and only when the sample is large enough. It never raises the default.",
  },
  {
    id: "drawdown",
    title: "Drawdown and no martingale",
    category: "Risk",
    summary:
      "Martingale adds size after a loss. It turns a streak into a hole. A daily loss limit and a cool-off after consecutive losses exist so the next trade is not a repair job.",
    desk: "Two losses in a row suggest a cool-off and block new signals. A 6% down day shows STOP TRADING. Size does not increase after a loss.",
  },
  {
    id: "management",
    title: "Partials, trailing, breakeven",
    category: "Trade management",
    summary:
      "Take a partial at the first target, move the stop to breakeven only after price has actually left the entry, and trail behind new structure. Never widen a stop to avoid being wrong.",
    desk: "TP1 is the net 2R price. TP2 is the next level or net 3R. The stop stays where structure put it.",
  },
  {
    id: "psychology",
    title: "Trading psychology",
    category: "Psychology",
    summary:
      "Revenge trading, moving a stop, and entering because you missed the move are the usual ways a good setup becomes a bad trade. If you need the trade, you are not allowed to take it.",
    desk: "The checklist is a veto. The desk cannot see your mood. It can see a loss streak, and it will tell you to stop.",
  },
];

export function glossaryById(id: string): GlossaryEntry | undefined {
  return GLOSSARY.find((entry) => entry.id === id);
}
