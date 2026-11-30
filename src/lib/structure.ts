import type { Candle, Trend } from "./types";

export type Swing = {
  index: number;
  price: number;
  kind: "high" | "low";
  time: number;
};

export type StructureEvent = "bos_up" | "bos_down" | "choch_up" | "choch_down" | null;

export type StructureReport = {
  trend: Trend;
  swings: Swing[];
  event: StructureEvent;
  label: string;
};

export function findSwings(candles: Candle[], wing = 2): Swing[] {
  const swings: Swing[] = [];
  for (let i = wing; i < candles.length - wing; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = 1; j <= wing; j++) {
      if (candles[i].high <= candles[i - j].high || candles[i].high <= candles[i + j].high) isHigh = false;
      if (candles[i].low >= candles[i - j].low || candles[i].low >= candles[i + j].low) isLow = false;
    }
    if (isHigh) swings.push({ index: i, price: candles[i].high, kind: "high", time: candles[i].time });
    if (isLow) swings.push({ index: i, price: candles[i].low, kind: "low", time: candles[i].time });
  }
  return swings;
}

export function structureTrend(swings: Swing[]): Trend {
  const highs = swings.filter((swing) => swing.kind === "high");
  const lows = swings.filter((swing) => swing.kind === "low");
  if (highs.length < 2 || lows.length < 2) return "range";
  const higherHigh = highs[highs.length - 1].price > highs[highs.length - 2].price;
  const higherLow = lows[lows.length - 1].price > lows[lows.length - 2].price;
  const lowerHigh = highs[highs.length - 1].price < highs[highs.length - 2].price;
  const lowerLow = lows[lows.length - 1].price < lows[lows.length - 2].price;
  if (higherHigh && higherLow) return "up";
  if (lowerHigh && lowerLow) return "down";
  return "range";
}

export function structureReport(candles: Candle[], wing = 2): StructureReport {
  const swings = findSwings(candles, wing);
  const trend = structureTrend(swings);
  const highs = swings.filter((swing) => swing.kind === "high");
  const lows = swings.filter((swing) => swing.kind === "low");
  const last = candles[candles.length - 1];
  const lastHigh = highs[highs.length - 1];
  const lastLow = lows[lows.length - 1];
  const recent = (index: number) => candles.length - 1 - index <= 10;
  const brokeHigh = Boolean(last && lastHigh && last.close > lastHigh.price && recent(lastHigh.index));
  const brokeLow = Boolean(last && lastLow && last.close < lastLow.price && recent(lastLow.index));
  let event: StructureEvent = null;
  if (brokeHigh && (!brokeLow || (lastHigh && lastLow && lastHigh.index >= lastLow.index))) {
    event = trend === "down" ? "choch_up" : "bos_up";
  } else if (brokeLow) {
    event = trend === "up" ? "choch_down" : "bos_down";
  }
  const eventLabel =
    event === "bos_up"
      ? "bullish BOS"
      : event === "bos_down"
        ? "bearish BOS"
        : event === "choch_up"
          ? "bullish CHoCH"
          : event === "choch_down"
            ? "bearish CHoCH"
            : null;
  const trendLabel = trend === "up" ? "HH/HL" : trend === "down" ? "LH/LL" : "overlapping swings";
  return {
    trend,
    swings,
    event,
    label: eventLabel ? `${trendLabel}, ${eventLabel}` : trendLabel,
  };
}

export type Divergence = "bullish" | "bearish" | null;

export function swingDivergence(
  candles: Candle[],
  oscillator: Array<number | null>,
): Divergence {
  const swings = findSwings(candles, 2);
  const highs = swings.filter((swing) => swing.kind === "high").slice(-2);
  const lows = swings.filter((swing) => swing.kind === "low").slice(-2);
  let bearish = false;
  let bullish = false;
  if (highs.length === 2) {
    const [older, newer] = highs;
    const a = oscillator[older.index];
    const b = oscillator[newer.index];
    if (newer.price > older.price && a != null && b != null && b < a) bearish = true;
  }
  if (lows.length === 2) {
    const [older, newer] = lows;
    const a = oscillator[older.index];
    const b = oscillator[newer.index];
    if (newer.price < older.price && a != null && b != null && b > a) bullish = true;
  }
  if (bearish && bullish) {
    const highTime = highs[1]?.index ?? 0;
    const lowTime = lows[1]?.index ?? 0;
    return highTime > lowTime ? "bearish" : "bullish";
  }
  if (bearish) return "bearish";
  if (bullish) return "bullish";
  return null;
}
