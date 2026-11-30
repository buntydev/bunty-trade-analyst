import { findSwings } from "./structure";
import type { Candle, Side, Timeframe } from "./types";

export type PatternKind = "breakout_retest" | "flag" | "double_top" | "double_bottom" | "range";

export type PatternMark = {
  id: string;
  name: string;
  kind: PatternKind;
  timeframe: Timeframe;
  bias: Side | "neutral";
  startTime: number;
  endTime: number;
  high: number;
  low: number;
  level: number | null;
  detail: string;
};

export function detectPatterns(candles: Candle[], timeframe: Timeframe, atr: number): PatternMark[] {
  if (candles.length < 20 || !(atr > 0)) return [];
  const found: PatternMark[] = [];
  const range = detectRange(candles, timeframe, atr);
  const flag = detectFlag(candles, timeframe, atr);
  const doubles = detectDoubles(candles, timeframe, atr).filter((pattern) => pattern.bias !== "neutral");
  if (range) found.push(range);
  if (flag) found.push(flag);
  found.push(...doubles);
  return found.slice(0, 4);
}

function detectRange(candles: Candle[], timeframe: Timeframe, atr: number): PatternMark | null {
  const window = candles.slice(-40);
  const high = Math.max(...window.map((candle) => candle.high));
  const low = Math.min(...window.map((candle) => candle.low));
  if (high - low > atr * 6) return null;
  const swings = findSwings(window, 2);
  const highs = swings.filter((swing) => swing.kind === "high" && swing.price > high - atr * 0.8);
  const lows = swings.filter((swing) => swing.kind === "low" && swing.price < low + atr * 0.8);
  if (highs.length < 2 || lows.length < 2) return null;
  const last = window[window.length - 1];
  const mid = (high + low) / 2;
  return {
    id: `${timeframe}-range`,
    name: "Range",
    kind: "range",
    timeframe,
    bias: "neutral",
    startTime: window[0].time,
    endTime: last.time,
    high,
    low,
    level: mid,
    detail: `Price is rotating between ${low.toPrecision(6)} and ${high.toPrecision(6)}. Wait for a close outside, then a retest.`,
  };
}

function detectFlag(candles: Candle[], timeframe: Timeframe, atr: number): PatternMark | null {
  if (candles.length < 16) return null;
  const pole = candles.slice(-14, -6);
  const flag = candles.slice(-6);
  const poleMove = pole[pole.length - 1].close - pole[0].open;
  if (Math.abs(poleMove) < atr * 2) return null;
  const flagHigh = Math.max(...flag.map((candle) => candle.high));
  const flagLow = Math.min(...flag.map((candle) => candle.low));
  if (flagHigh - flagLow > Math.abs(poleMove) * 0.6) return null;
  const bias: Side = poleMove > 0 ? "long" : "short";
  const drifting =
    bias === "long" ? flag[flag.length - 1].close <= flag[0].close : flag[flag.length - 1].close >= flag[0].close;
  if (!drifting) return null;
  return {
    id: `${timeframe}-flag`,
    name: bias === "long" ? "Bull flag" : "Bear flag",
    kind: "flag",
    timeframe,
    bias,
    startTime: pole[0].time,
    endTime: flag[flag.length - 1].time,
    high: Math.max(flagHigh, ...pole.map((candle) => candle.high)),
    low: Math.min(flagLow, ...pole.map((candle) => candle.low)),
    level: bias === "long" ? flagHigh : flagLow,
    detail: "Impulse, then a tight drift against it. The entry is a retest of the flag break, not the break candle.",
  };
}

function detectDoubles(candles: Candle[], timeframe: Timeframe, atr: number): PatternMark[] {
  const swings = findSwings(candles, 2);
  const highs = swings.filter((swing) => swing.kind === "high");
  const lows = swings.filter((swing) => swing.kind === "low");
  const out: PatternMark[] = [];
  const pairHigh = similarPair(highs, atr * 0.45);
  if (pairHigh) {
    const between = candles.slice(pairHigh[0].index, pairHigh[1].index + 1);
    const neck = Math.min(...between.map((candle) => candle.low));
    const last = candles[candles.length - 1];
    out.push({
      id: `${timeframe}-double-top`,
      name: "Double top",
      kind: "double_top",
      timeframe,
      bias: last.close < neck ? "short" : "neutral",
      startTime: candles[pairHigh[0].index].time,
      endTime: last.time,
      high: Math.max(pairHigh[0].price, pairHigh[1].price),
      low: neck,
      level: neck,
      detail:
        last.close < neck
          ? "Two highs, then a close under the neckline. Still wait for a retest of that neckline."
          : "Two similar highs. The neckline has not broken on a close.",
    });
  }
  const pairLow = similarPair(lows, atr * 0.45);
  if (pairLow) {
    const between = candles.slice(pairLow[0].index, pairLow[1].index + 1);
    const neck = Math.max(...between.map((candle) => candle.high));
    const last = candles[candles.length - 1];
    out.push({
      id: `${timeframe}-double-bottom`,
      name: "Double bottom",
      kind: "double_bottom",
      timeframe,
      bias: last.close > neck ? "long" : "neutral",
      startTime: candles[pairLow[0].index].time,
      endTime: last.time,
      high: neck,
      low: Math.min(pairLow[0].price, pairLow[1].price),
      level: neck,
      detail:
        last.close > neck
          ? "Two lows, then a close above the neckline. The entry is the retest of that neckline."
          : "Two similar lows. The neckline has not broken on a close.",
    });
  }
  return out;
}

function similarPair<T extends { index: number; price: number }>(points: T[], tolerance: number): [T, T] | null {
  const recent = points.slice(-5);
  for (let i = recent.length - 1; i >= 1; i--) {
    for (let j = i - 1; j >= 0; j--) {
      if (recent[i].index - recent[j].index < 4) continue;
      if (Math.abs(recent[i].price - recent[j].price) <= tolerance) return [recent[j], recent[i]];
    }
  }
  return null;
}
