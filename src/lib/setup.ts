import { volumeRatio } from "./indicators";
import { findSwings, type Swing } from "./structure";
import { RETEST_BUFFER_ATR, type Candle, type SetupType, type Side } from "./types";

export type Setup = {
  type: SetupType;
  level: number | null;
  levelLabel: string;
  onBreakoutCandle: boolean;
  retestHeld: boolean;
  retestTimeframe: "1m" | "5m" | null;
  retestExtreme: number | null;
  /** How far the live price is beyond the level, in ATRs. Negative means the level was lost. */
  marketExtensionAtr: number | null;
  atr: number;
  suggestedStop: number | null;
  suggestedEntry: number | null;
  volumeRatio: number | null;
  note: string;
};

type Break = { level: number; swing: Swing; breakIndex: number };
type RetestHit = { timeframe: "1m" | "5m"; extreme: number; time: number };

export function detectSetup(args: {
  side: Side | null;
  m5: Candle[];
  m1: Candle[];
  atr: number;
  ema20: number | null;
  mid: number;
  withTrend: boolean;
}): Setup {
  const atr = args.atr > 0 ? args.atr : averageRange(args.m5);
  if (!args.side || args.m5.length < 10) {
    return blank(args.mid, atr, "Not enough 5m structure to judge a level.", args.m5);
  }
  const buffer = Math.max(atr * RETEST_BUFFER_ATR, args.mid * 0.00015);
  const recent = findRecentBreak(args.m5, args.side);
  if (recent) return describeBreak({ ...args, side: args.side, atr, buffer, recent });
  if (args.withTrend) {
    const pullback = detectPullback({
      candles: args.m5,
      side: args.side,
      atr,
      buffer,
      ema20: args.ema20,
      mid: args.mid,
    });
    if (pullback) return pullback;
  }
  return blank(args.mid, atr, "No recent break and no clean pullback. Wait for a level.", args.m5);
}

export function detectPullback(args: {
  candles: Candle[];
  side: Side;
  atr: number;
  buffer: number;
  ema20: number | null;
  mid: number;
}): Setup | null {
  const last = args.candles[args.candles.length - 1];
  if (!last) return null;
  const swings = findSwings(args.candles, 2);
  const swingLevel =
    args.side === "long"
      ? [...swings].reverse().find((swing) => swing.kind === "low")
      : [...swings].reverse().find((swing) => swing.kind === "high");
  const opposing =
    args.side === "long"
      ? [...swings].reverse().find((swing) => swing.kind === "high")
      : [...swings].reverse().find((swing) => swing.kind === "low");
  const candidates: Array<{ price: number; label: string }> = [];
  if (swingLevel) {
    candidates.push({
      price: swingLevel.price,
      label: args.side === "long" ? "prior 5m swing low" : "prior 5m swing high",
    });
  }
  if (args.ema20 != null) candidates.push({ price: args.ema20, label: "5m EMA 20" });

  for (const candidate of candidates) {
    const directional = args.side === "long" ? last.close > last.open : last.close < last.open;
    const tagged =
      args.side === "long"
        ? last.low <= candidate.price + args.buffer && last.close > candidate.price
        : last.high >= candidate.price - args.buffer && last.close < candidate.price;
    const notBreakingOut = opposing
      ? args.side === "long"
        ? last.close <= opposing.price
        : last.close >= opposing.price
      : true;
    if (!directional || !tagged || !notBreakingOut) continue;
    const extreme = args.side === "long" ? last.low : last.high;
    const extension = extensionOf(args.mid, candidate.price, args.atr, args.side);
    return {
      type: "pullback",
      level: candidate.price,
      levelLabel: candidate.label,
      onBreakoutCandle: false,
      retestHeld: true,
      retestTimeframe: "5m",
      retestExtreme: extreme,
      marketExtensionAtr: extension,
      atr: args.atr,
      suggestedStop: args.side === "long" ? extreme - args.buffer : extreme + args.buffer,
      suggestedEntry: Math.abs(args.mid - candidate.price) <= args.atr * 0.35 ? candidate.price : args.mid,
      volumeRatio: volumeRatio(args.candles, args.candles.length - 1),
      note: `Pullback tagged ${candidate.label} and the 5m candle closed back with the trend.`,
    };
  }
  return null;
}

export function extensionOf(price: number, level: number, atr: number, side: Side): number | null {
  if (!(atr > 0) || !Number.isFinite(price) || !Number.isFinite(level)) return null;
  return side === "long" ? (price - level) / atr : (level - price) / atr;
}

function describeBreak(args: {
  side: Side;
  m5: Candle[];
  m1: Candle[];
  atr: number;
  buffer: number;
  mid: number;
  recent: Break;
}): Setup {
  const { side, m5, m1, atr, buffer, mid, recent } = args;
  const level = recent.level;
  const breakCandle = m5[recent.breakIndex];
  const fiveMinute = retestAfter(m5, side, level, buffer, "5m", recent.breakIndex);
  const oneMinute = retestAfter(m1, side, level, buffer, "1m", undefined, recent.swing.time);
  const retest = oneMinute ?? fiveMinute;
  const marketExtension = extensionOf(mid, level, atr, side);
  const failed = marketExtension != null && marketExtension < -0.3;
  const extended = marketExtension != null && marketExtension > 1;
  const onBreakoutCandle = retest ? false : isOnBreakoutCandle(m1, m5, side, level, recent);
  const type: SetupType = failed
    ? "failed_break"
    : retest
      ? "breakout_retest"
      : extended
        ? "breakout_extended"
        : "breakout_live";
  const fallbackExtreme =
    side === "long"
      ? Math.min(...m5.slice(recent.breakIndex).map((candle) => candle.low))
      : Math.max(...m5.slice(recent.breakIndex).map((candle) => candle.high));
  const extreme = retest?.extreme ?? fallbackExtreme;
  const suggestedEntry = retest ? level : mid;
  const volumeIndex =
    retest?.timeframe === "5m" ? m5.findIndex((candle) => candle.time === retest.time) : recent.breakIndex;
  return {
    type,
    level,
    levelLabel: side === "long" ? "broken 5m swing high" : "broken 5m swing low",
    onBreakoutCandle,
    retestHeld: Boolean(retest) && !failed,
    retestTimeframe: retest?.timeframe ?? null,
    retestExtreme: extreme,
    marketExtensionAtr: marketExtension,
    atr,
    suggestedStop: side === "long" ? extreme - buffer : extreme + buffer,
    suggestedEntry,
    volumeRatio: volumeRatio(m5, volumeIndex >= 0 ? volumeIndex : recent.breakIndex),
    note: failed
      ? "Price lost the broken level. The break failed."
      : retest
        ? `A ${retest.timeframe} candle came back to the level and closed holding it.`
        : onBreakoutCandle
          ? "This is still the breakout candle. Do not enter it."
          : extended
            ? "Price ran more than 1 ATR past the break without a retest."
            : "The break is live and a retest candle has not closed yet.",
  };
}

function findRecentBreak(candles: Candle[], side: Side): Break | null {
  const swings = findSwings(candles, 2).filter((swing) => (side === "long" ? swing.kind === "high" : swing.kind === "low"));
  let best: Break | null = null;
  for (const swing of swings) {
    for (let i = swing.index + 1; i < candles.length; i++) {
      const broke = side === "long" ? candles[i].close > swing.price : candles[i].close < swing.price;
      if (!broke) continue;
      if (best == null || i > best.breakIndex) best = { level: swing.price, swing, breakIndex: i };
      break;
    }
  }
  if (!best) return null;
  if (candles.length - 1 - best.breakIndex > 24) return null;
  return best;
}

function retestAfter(
  candles: Candle[],
  side: Side,
  level: number,
  buffer: number,
  timeframe: "1m" | "5m",
  breakIndex?: number,
  notBefore = 0,
): RetestHit | null {
  if (!candles.length) return null;
  let start = 0;
  if (timeframe === "5m") start = (breakIndex ?? -1) + 1;
  else {
    const first = candles.findIndex(
      (candle) => candle.time >= notBefore && (side === "long" ? candle.close > level : candle.close < level),
    );
    if (first === -1) return null;
    start = first + 1;
  }
  let extreme: number | null = null;
  let time = 0;
  for (let i = start; i < candles.length; i++) {
    const candle = candles[i];
    const touched = side === "long" ? candle.low <= level + buffer : candle.high >= level - buffer;
    const held = side === "long" ? candle.close > level : candle.close < level;
    if (!touched || !held) continue;
    const wick = side === "long" ? candle.low : candle.high;
    extreme = extreme == null ? wick : side === "long" ? Math.min(extreme, wick) : Math.max(extreme, wick);
    time = candle.time;
  }
  if (extreme == null) return null;
  return { timeframe, extreme, time };
}

function isOnBreakoutCandle(m1: Candle[], m5: Candle[], side: Side, level: number, recent: Break): boolean {
  if (m1.length) {
    const index = m1.findIndex(
      (candle) => candle.time >= recent.swing.time && (side === "long" ? candle.close > level : candle.close < level),
    );
    return index !== -1 && index === m1.length - 1;
  }
  return recent.breakIndex === m5.length - 1;
}

function averageRange(candles: Candle[]): number {
  const sample = candles.slice(-14);
  const ranges = sample.map((candle) => candle.high - candle.low).filter((range) => range > 0);
  if (!ranges.length) return 1;
  return ranges.reduce((sum, range) => sum + range, 0) / ranges.length;
}

function blank(mid: number, atr: number, note: string, candles: Candle[] = []): Setup {
  return {
    type: "none",
    level: null,
    levelLabel: "No fresh level",
    onBreakoutCandle: false,
    retestHeld: false,
    retestTimeframe: null,
    retestExtreme: null,
    marketExtensionAtr: null,
    atr,
    suggestedStop: null,
    suggestedEntry: Number.isFinite(mid) ? mid : null,
    volumeRatio: candles.length > 21 ? volumeRatio(candles, candles.length - 1) : null,
    note,
  };
}
