import { glossaryById } from "./glossary";
import { bollinger, ichimoku, obv, stochastic, supertrend, volumeProfile } from "./indicators-extra";
import { atr, closes, ema, lastNumber, macd, rsi, sma } from "./indicators";
import { sessionAt } from "./session";
import { findSwings, structureReport } from "./structure";
import type { Candle, MarketKind, Side, Timeframe, Trend } from "./types";

export type DetectorHit = {
  id: string;
  glossaryId: string;
  concept: string;
  category: string;
  score: number;
  weight: number;
  why: string;
};

export type DetectorBook = {
  closed: Record<Timeframe, Candle[]>;
  mid: number;
  atr: number;
  funding: number;
  oiUsd: number;
  dayVolumeUsd: number;
  mark: number;
  oracle: number | null;
  now: number;
  kind: MarketKind;
  htf: Trend;
};

export function runDetectors(book: DetectorBook): DetectorHit[] {
  const hits = [
    trendHit(book),
    structureHit(book),
    candleHit(book),
    orderBlockHit(book),
    fvgHit(book),
    sweepHit(book),
    wyckoffHit(book),
    zoneHit(book),
    fibHit(book),
    elliottHit(book),
    rsiHit(book),
    macdHit(book),
    bollingerHit(book),
    stochasticHit(book),
    obvHit(book),
    ichimokuHit(book),
    supertrendHit(book),
    vwapNote(book),
    profileHit(book),
    fundingHit(book),
    oiHit(book),
    basisHit(book),
    sessionHit(book),
    psychologyHit(),
    managementHit(),
    liquidationHit(),
  ];
  return hits.filter((hit): hit is DetectorHit => hit != null);
}

export function confluenceFor(side: Side, hits: DetectorHit[]): number {
  let weight = 0;
  let score = 0;
  for (const hit of hits) {
    if (!(hit.weight > 0)) continue;
    const directional = side === "long" ? hit.score : -hit.score;
    weight += hit.weight;
    score += directional * hit.weight;
  }
  if (!(weight > 0)) return 50;
  const average = score / weight;
  return clamp((average + 1) * 50, 0, 100);
}

function hit(id: string, score: number, weight: number, why: string): DetectorHit {
  const entry = glossaryById(id);
  return {
    id,
    glossaryId: id,
    concept: entry?.title ?? id,
    category: entry?.category ?? "General",
    score: clamp(score, -1, 1),
    weight,
    why,
  };
}

function trendHit(book: DetectorBook): DetectorHit {
  const series = closes(book.closed["1h"]);
  const fast = lastNumber(ema(series, 20));
  const mid = lastNumber(ema(series, 50));
  const slow = lastNumber(ema(series, 200));
  const smaFast = lastNumber(sma(series, 50));
  const smaSlow = lastNumber(sma(series, 200));
  let score = 0;
  if (fast != null && mid != null && slow != null) {
    if (fast > mid && mid > slow) score += 0.7;
    else if (fast < mid && mid < slow) score -= 0.7;
  }
  if (smaFast != null && smaSlow != null) score += smaFast > smaSlow ? 0.3 : -0.3;
  const word = score > 0.2 ? "up" : score < -0.2 ? "down" : "flat";
  return hit("ma", score, 1.2, `1h EMA stack and SMA 50/200 are ${word}. Averages filter the side. They do not time the click.`);
}

function structureHit(book: DetectorBook): DetectorHit {
  const report = structureReport(book.closed["1h"]);
  const score = report.trend === "up" ? 0.8 : report.trend === "down" ? -0.8 : 0;
  const event =
    report.event === "bos_up" || report.event === "choch_up"
      ? " A bullish break just closed."
      : report.event === "bos_down" || report.event === "choch_down"
        ? " A bearish break just closed."
        : "";
  return hit("structure", score, 1.3, `1h structure is ${report.label}.${event}`);
}

function candleHit(book: DetectorBook): DetectorHit {
  const candles = book.closed["15m"];
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  if (!last || !prev) return hit("candles", 0, 0.4, "Not enough 15m candles.");
  const body = Math.abs(last.close - last.open);
  const range = last.high - last.low || 1;
  const bullishEngulf = last.close > last.open && prev.close < prev.open && last.close >= prev.open && last.open <= prev.close;
  const bearishEngulf = last.close < last.open && prev.close > prev.open && last.close <= prev.open && last.open >= prev.close;
  const lowerWick = Math.min(last.open, last.close) - last.low;
  const upperWick = last.high - Math.max(last.open, last.close);
  const hammer = lowerWick > body * 2 && upperWick < body;
  const star = upperWick > body * 2 && lowerWick < body;
  if (bullishEngulf) return hit("candles", 0.6, 0.6, "The last 15m candle engulfed the prior bearish candle.");
  if (bearishEngulf) return hit("candles", -0.6, 0.6, "The last 15m candle engulfed the prior bullish candle.");
  if (hammer) return hit("candles", 0.35, 0.5, "The last 15m candle has a long lower wick. Buyers pushed it back. One candle is not the entry.");
  if (star) return hit("candles", -0.35, 0.5, "The last 15m candle has a long upper wick. Sellers pushed it back.");
  if (body / range < 0.15) return hit("candles", 0, 0.3, "The last 15m candle is a doji. No side from the candle itself.");
  return hit("candles", last.close > last.open ? 0.15 : -0.15, 0.3, "The last 15m candle has no strong reversal pattern.");
}

function orderBlockHit(book: DetectorBook): DetectorHit {
  const candles = book.closed["15m"];
  const report = structureReport(candles);
  const last = candles[candles.length - 1];
  if (!last || report.event == null) return hit("order-block", 0, 0.5, "No fresh 15m break, so no active order block.");
  const bullish = report.event === "bos_up" || report.event === "choch_up";
  for (let i = candles.length - 2; i >= Math.max(0, candles.length - 20); i--) {
    const candle = candles[i];
    const opposite = bullish ? candle.close < candle.open : candle.close > candle.open;
    if (!opposite) continue;
    const low = Math.min(candle.open, candle.close);
    const high = Math.max(candle.open, candle.close);
    const inside = last.close >= low && last.close <= high;
    if (!inside) return hit("order-block", 0, 0.5, "The last opposite candle before the break is not being retested.");
    return hit(
      "order-block",
      bullish ? 0.55 : -0.55,
      0.8,
      bullish
        ? "Price is back inside the bullish order block, the last down candle before the break."
        : "Price is back inside the bearish order block, the last up candle before the break.",
    );
  }
  return hit("order-block", 0, 0.4, "No clear order block behind the latest break.");
}

function fvgHit(book: DetectorBook): DetectorHit {
  const candles = book.closed["15m"];
  const price = book.mid;
  for (let i = candles.length - 3; i >= Math.max(0, candles.length - 30); i--) {
    const a = candles[i];
    const c = candles[i + 2];
    if (!a || !c) continue;
    if (a.high < c.low && price >= a.high && price <= c.low) {
      return hit("fvg", 0.45, 0.7, "Price is inside a bullish fair value gap on the 15m.");
    }
    if (a.low > c.high && price <= a.low && price >= c.high) {
      return hit("fvg", -0.45, 0.7, "Price is inside a bearish fair value gap on the 15m.");
    }
  }
  return hit("fvg", 0, 0.4, "Price is not sitting in a recent 15m fair value gap.");
}

function sweepHit(book: DetectorBook): DetectorHit {
  const candles = book.closed["5m"];
  const swings = findSwings(candles, 2);
  const last = candles[candles.length - 1];
  const low = [...swings].reverse().find((swing) => swing.kind === "low" && swing.index < candles.length - 2);
  const high = [...swings].reverse().find((swing) => swing.kind === "high" && swing.index < candles.length - 2);
  if (last && low && last.low < low.price && last.close > low.price) {
    return hit("sweep", 0.6, 0.9, "The last 5m candle swept a prior swing low and closed back above it.");
  }
  if (last && high && last.high > high.price && last.close < high.price) {
    return hit("sweep", -0.6, 0.9, "The last 5m candle swept a prior swing high and closed back below it.");
  }
  return hit("sweep", 0, 0.4, "No fresh liquidity sweep on the 5m.");
}

function wyckoffHit(book: DetectorBook): DetectorHit {
  const candles = book.closed["1h"].slice(-40);
  if (candles.length < 20) return hit("wyckoff", 0, 0.3, "Not enough hourly bars for a phase sketch.");
  const high = Math.max(...candles.map((candle) => candle.high));
  const low = Math.min(...candles.map((candle) => candle.low));
  const span = high - low;
  if (!(span > 0)) return hit("wyckoff", 0, 0.3, "Hourly range is flat.");
  const position = (book.mid - low) / span;
  const earlyVol = average(candles.slice(0, 10).map((candle) => candle.volume));
  const lateVol = average(candles.slice(-10).map((candle) => candle.volume));
  const drying = lateVol < earlyVol * 0.8;
  if (position < 0.35 && drying) return hit("wyckoff", 0.25, 0.45, "Rough Wyckoff sketch: lower part of a range with quieter volume. This is not a full accumulation count.");
  if (position > 0.65 && !drying) return hit("wyckoff", -0.25, 0.45, "Rough Wyckoff sketch: upper part of a range with active volume. This is not a full distribution count.");
  return hit("wyckoff", 0, 0.3, "No clear Wyckoff phase. The label would be a guess.");
}

function zoneHit(book: DetectorBook): DetectorHit {
  const candles = book.closed["1h"];
  const base = candles.slice(-30, -3);
  const impulse = candles.slice(-3);
  if (base.length < 8 || impulse.length < 3) return hit("supply-demand", 0, 0.3, "Not enough hourly bars for a supply or demand zone.");
  const baseHigh = Math.max(...base.slice(-6).map((candle) => candle.high));
  const baseLow = Math.min(...base.slice(-6).map((candle) => candle.low));
  const move = impulse[impulse.length - 1].close - impulse[0].open;
  if (move > book.atr && book.mid >= baseLow && book.mid <= baseHigh) {
    return hit("supply-demand", 0.4, 0.7, "Price is back in the base that launched the last hourly push. That is a demand retest only if the retest candle closes.");
  }
  if (move < -book.atr && book.mid >= baseLow && book.mid <= baseHigh) {
    return hit("supply-demand", -0.4, 0.7, "Price is back in the base that launched the last hourly drop.");
  }
  return hit("supply-demand", 0, 0.4, "Price is not inside a fresh hourly supply or demand base.");
}

function fibHit(book: DetectorBook): DetectorHit {
  const swings = findSwings(book.closed["1h"], 2);
  const highs = swings.filter((swing) => swing.kind === "high");
  const lows = swings.filter((swing) => swing.kind === "low");
  const high = highs[highs.length - 1];
  const low = lows[lows.length - 1];
  if (!high || !low) return hit("fibonacci", 0, 0.3, "Not enough hourly swings for a fib.");
  const impulseUp = low.index < high.index;
  const start = impulseUp ? low.price : high.price;
  const end = impulseUp ? high.price : low.price;
  const span = end - start;
  if (Math.abs(span) < book.atr) return hit("fibonacci", 0, 0.3, "The last impulse is smaller than one ATR. Fib levels would be noise.");
  const retrace = impulseUp ? (high.price - book.mid) / (high.price - low.price) : (book.mid - low.price) / (high.price - low.price);
  if (retrace >= 0.5 && retrace <= 0.618) {
    return hit("fibonacci", impulseUp ? 0.45 : -0.45, 0.7, `Price is in the 0.5–0.618 retracement of the last hourly impulse (${(retrace * 100).toFixed(0)}% given back).`);
  }
  return hit("fibonacci", 0, 0.4, `Retracement of the last impulse is ${(retrace * 100).toFixed(0)}%. Not in the 50–62% pocket.`);
}

function elliottHit(book: DetectorBook): DetectorHit {
  const swings = findSwings(book.closed["1h"], 2).slice(-6);
  if (swings.length < 4) return hit("elliott", 0, 0.2, "Not enough swings for even a rough wave count.");
  const rising = swings.filter((swing, i) => i > 0 && swing.price > swings[i - 1].price).length;
  const score = book.htf === "up" ? 0.15 : book.htf === "down" ? -0.15 : 0;
  return hit("elliott", score, 0.25, `${swings.length} recent hourly swings, ${rising} stepping higher. This is not a tradable wave count. Weight is intentionally small.`);
}

function rsiHit(book: DetectorBook): DetectorHit {
  const value = lastNumber(rsi(closes(book.closed["15m"]), 14));
  if (value == null) return hit("rsi", 0, 0.3, "RSI is not ready.");
  if (value >= 75) return hit("rsi", -0.25, 0.6, `15m RSI is ${value.toFixed(0)}. Stretched. Not a short by itself.`);
  if (value <= 25) return hit("rsi", 0.25, 0.6, `15m RSI is ${value.toFixed(0)}. Stretched. Not a long by itself.`);
  return hit("rsi", value > 55 ? 0.2 : value < 45 ? -0.2 : 0, 0.5, `15m RSI is ${value.toFixed(0)}.`);
}

function macdHit(book: DetectorBook): DetectorHit {
  const series = macd(closes(book.closed["1h"]));
  const hist = lastNumber(series.hist);
  const prev = series.hist.filter((value) => value != null).slice(-2)[0];
  if (hist == null) return hit("macd", 0, 0.3, "MACD is not ready.");
  const expanding = prev != null && Math.abs(hist) > Math.abs(prev);
  const score = hist > 0 ? (expanding ? 0.35 : 0.15) : expanding ? -0.35 : -0.15;
  return hit("macd", score, 0.6, `1h MACD histogram is ${hist > 0 ? "positive" : "negative"}${expanding ? " and expanding" : ""}. It lags the turn.`);
}

function bollingerHit(book: DetectorBook): DetectorHit {
  const series = closes(book.closed["1h"]);
  const bands = bollinger(series);
  const i = series.length - 1;
  const upper = bands.upper[i];
  const lower = bands.lower[i];
  const mid = bands.mid[i];
  if (upper == null || lower == null || mid == null) return hit("bollinger", 0, 0.3, "Bollinger Bands are not ready.");
  const width = (upper - lower) / mid;
  const prevWidth = (() => {
    const u = bands.upper[i - 10];
    const l = bands.lower[i - 10];
    const m = bands.mid[i - 10];
    return u != null && l != null && m ? (u - l) / m : width;
  })();
  if (width < prevWidth * 0.75) return hit("bollinger", 0, 0.5, "Hourly bands are squeezed. The next break fails more often until a retest holds.");
  if (book.mid > upper) return hit("bollinger", 0.2, 0.4, "Price is outside the upper band. That can be strength or a climax.");
  if (book.mid < lower) return hit("bollinger", -0.2, 0.4, "Price is outside the lower band. That can be weakness or a climax.");
  return hit("bollinger", book.mid >= mid ? 0.1 : -0.1, 0.4, "Price is inside the hourly bands.");
}

function stochasticHit(book: DetectorBook): DetectorHit {
  const osc = stochastic(book.closed["15m"]);
  const k = osc.k[osc.k.length - 1];
  if (k == null) return hit("stochastic", 0, 0.3, "Stochastic is not ready.");
  if (book.htf === "range" && k <= 20) return hit("stochastic", 0.3, 0.45, `Stochastic is ${k.toFixed(0)} in a range. A fade only works if the range is still the higher timeframe.`);
  if (book.htf === "range" && k >= 80) return hit("stochastic", -0.3, 0.45, `Stochastic is ${k.toFixed(0)} in a range.`);
  return hit("stochastic", 0, 0.3, `Stochastic is ${k.toFixed(0)}. Ignored as a trigger while a trend is the higher timeframe.`);
}

function obvHit(book: DetectorBook): DetectorHit {
  const candles = book.closed["1h"];
  const series = obv(candles);
  if (series.length < 12) return hit("obv", 0, 0.3, "OBV is not ready.");
  const obvSlope = series[series.length - 1] - series[series.length - 11];
  const priceSlope = candles[candles.length - 1].close - candles[candles.length - 11].close;
  if (priceSlope > 0 && obvSlope > 0) return hit("obv", 0.35, 0.6, "Hourly price and on-balance volume are both rising.");
  if (priceSlope < 0 && obvSlope < 0) return hit("obv", -0.35, 0.6, "Hourly price and on-balance volume are both falling.");
  if (priceSlope > 0 && obvSlope < 0) return hit("obv", -0.3, 0.6, "Price is up and on-balance volume is not. The rally is poorly sponsored.");
  if (priceSlope < 0 && obvSlope > 0) return hit("obv", 0.3, 0.6, "Price is down and on-balance volume is not confirming the drop.");
  return hit("obv", 0, 0.3, "On-balance volume is flat.");
}

function ichimokuHit(book: DetectorBook): DetectorHit {
  const cloud = ichimoku(book.closed["1h"]);
  if (cloud.spanA == null || cloud.spanB == null) return hit("ichimoku", 0, 0.3, "The Ichimoku cloud is not ready.");
  const top = Math.max(cloud.spanA, cloud.spanB);
  const bottom = Math.min(cloud.spanA, cloud.spanB);
  if (book.mid > top) return hit("ichimoku", 0.45, 0.7, "Price is above the hourly cloud.");
  if (book.mid < bottom) return hit("ichimoku", -0.45, 0.7, "Price is below the hourly cloud.");
  return hit("ichimoku", 0, 0.4, "Price is inside the hourly cloud. Regime is undecided.");
}

function supertrendHit(book: DetectorBook): DetectorHit {
  const trend = supertrend(book.closed["1h"]);
  if (!trend.value) return hit("supertrend", 0, 0.3, "Supertrend is not ready.");
  return hit("supertrend", trend.trend === "up" ? 0.4 : -0.4, 0.7, `1h supertrend is ${trend.trend}. It will be late at the turn.`);
}

function vwapNote(book: DetectorBook): DetectorHit {
  return hit("vwap", 0, 0, "Session VWAP is scored in the main checklist. This line is the definition, not a second vote.");
}

function profileHit(book: DetectorBook): DetectorHit {
  const profile = volumeProfile(book.closed["15m"].slice(-120));
  if (!profile) return hit("volume-profile", 0, 0.3, "Volume profile needs more 15m bars.");
  const nearPoc = Math.abs(book.mid - profile.poc) <= book.atr * 0.4;
  if (nearPoc) return hit("volume-profile", 0, 0.5, `Price is near the recent point of control around ${profile.poc.toPrecision(6)}. Expect rotation, not a gift.`);
  const score = book.mid > profile.poc ? 0.2 : -0.2;
  return hit("volume-profile", score, 0.5, `Point of control is ${profile.poc.toPrecision(6)}. Value sits between ${profile.val.toPrecision(6)} and ${profile.vah.toPrecision(6)}. Built from candle volume, not a full footprint.`);
}

function fundingHit(book: DetectorBook): DetectorHit {
  const rate = book.funding;
  if (rate > 0.0001) return hit("funding", -0.45, 0.8, `Funding is ${(rate * 100).toFixed(4)}%/hour. Longs are paying a lot.`);
  if (rate < -0.0001) return hit("funding", 0.45, 0.8, `Funding is ${(rate * 100).toFixed(4)}%/hour. Shorts are paying a lot.`);
  return hit("funding", rate > 0 ? -0.05 : 0.05, 0.4, `Funding is ${(rate * 100).toFixed(4)}%/hour. Not extreme.`);
}

function oiHit(book: DetectorBook): DetectorHit {
  return hit(
    "open-interest",
    0,
    0,
    `Open interest is about $${formatCompact(book.oiUsd)} and 24h volume is $${formatCompact(book.dayVolumeUsd)}. One snapshot cannot say whether open interest is rising.`,
  );
}

function basisHit(book: DetectorBook): DetectorHit {
  if (book.oracle == null || !(book.oracle > 0)) return hit("basis", 0, 0.2, "No oracle price on this read, so basis is unknown.");
  const basis = (book.mark - book.oracle) / book.oracle;
  if (Math.abs(basis) < 0.0005) return hit("basis", 0, 0.3, "Mark and oracle are close.");
  return hit("basis", basis > 0 ? -0.2 : 0.2, 0.4, `Mark is ${(basis * 100).toFixed(3)}% ${basis > 0 ? "above" : "below"} the oracle. Crowding tell only.`);
}

function sessionHit(book: DetectorBook): DetectorHit {
  const session = sessionAt(book.now, book.kind);
  const score = session.quality === "best" ? 0.15 : session.quality === "good" ? 0.05 : session.quality === "thin" ? -0.1 : -0.3;
  return hit("sessions", score, 0.4, `${session.label} in IST is a ${session.quality} window for this market.`);
}

function psychologyHit(): DetectorHit {
  return hit(
    "psychology",
    0,
    0,
    "Before you click: are you revenge trading, widening a stop, or chasing because you missed the break? If yes, the signal is void. The desk cannot see your mood.",
  );
}

function managementHit(): DetectorHit {
  return hit(
    "management",
    0,
    0,
    "If a signal clears, TP1 is the fee-adjusted 2R. Take a partial there if you want. Move the stop only after a new swing, and never wider.",
  );
}

function liquidationHit(): DetectorHit {
  return hit(
    "liquidations",
    0,
    0,
    "No liquidation feed is wired. The leverage cap is there so your own liquidation sits at least twice as far as the stop.",
  );
}

function average(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatCompact(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return value.toFixed(0);
}
