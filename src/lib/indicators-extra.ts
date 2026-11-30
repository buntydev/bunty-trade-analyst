import { atr, sma } from "./indicators";
import type { Candle } from "./types";

export function bollinger(values: number[], period = 20, mult = 2) {
  const mid = sma(values, period);
  const upper: Array<number | null> = Array(values.length).fill(null);
  const lower: Array<number | null> = Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const mean = mid[i];
    if (mean == null) continue;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) variance += (values[j] - mean) ** 2;
    const sd = Math.sqrt(variance / period);
    upper[i] = mean + mult * sd;
    lower[i] = mean - mult * sd;
  }
  return { mid, upper, lower };
}

export function stochastic(candles: Candle[], period = 14, smooth = 3) {
  const k: Array<number | null> = Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      high = Math.max(high, candles[j].high);
      low = Math.min(low, candles[j].low);
    }
    const span = high - low;
    k[i] = span === 0 ? 50 : ((candles[i].close - low) / span) * 100;
  }
  const d: Array<number | null> = Array(candles.length).fill(null);
  for (let i = 0; i < candles.length; i++) {
    if (i < smooth - 1) continue;
    let sum = 0;
    let count = 0;
    for (let j = i - smooth + 1; j <= i; j++) {
      if (k[j] == null) continue;
      sum += k[j] as number;
      count += 1;
    }
    if (count === smooth) d[i] = sum / smooth;
  }
  return { k, d };
}

export function obv(candles: Candle[]): number[] {
  const out: number[] = [];
  let total = 0;
  candles.forEach((candle, i) => {
    if (i > 0) {
      if (candle.close > candles[i - 1].close) total += candle.volume;
      else if (candle.close < candles[i - 1].close) total -= candle.volume;
    }
    out.push(total);
  });
  return out;
}

function donchianMid(candles: Candle[], index: number, length: number): number | null {
  if (index < length - 1) return null;
  let high = -Infinity;
  let low = Infinity;
  for (let i = index - length + 1; i <= index; i++) {
    high = Math.max(high, candles[i].high);
    low = Math.min(low, candles[i].low);
  }
  return (high + low) / 2;
}

export function ichimoku(candles: Candle[]) {
  const i = candles.length - 1;
  const tenkan = donchianMid(candles, i, 9);
  const kijun = donchianMid(candles, i, 26);
  const past = i - 26;
  const pastTenkan = donchianMid(candles, past, 9);
  const pastKijun = donchianMid(candles, past, 26);
  const spanA = pastTenkan != null && pastKijun != null ? (pastTenkan + pastKijun) / 2 : null;
  const spanB = donchianMid(candles, past, 52);
  return { tenkan, kijun, spanA, spanB };
}

export function supertrend(candles: Candle[], period = 10, mult = 3): { trend: "up" | "down"; value: number | null } {
  const ranges = atr(candles, period);
  let trend: "up" | "down" = "up";
  let upper = 0;
  let lower = 0;
  let started = false;
  for (let i = 0; i < candles.length; i++) {
    const range = ranges[i];
    if (range == null) continue;
    const basis = (candles[i].high + candles[i].low) / 2;
    const basicUpper = basis + mult * range;
    const basicLower = basis - mult * range;
    if (!started) {
      upper = basicUpper;
      lower = basicLower;
      trend = "up";
      started = true;
      continue;
    }
    const prevClose = candles[i - 1].close;
    upper = basicUpper < upper || prevClose > upper ? basicUpper : upper;
    lower = basicLower > lower || prevClose < lower ? basicLower : lower;
    if (trend === "up" && candles[i].close < lower) trend = "down";
    else if (trend === "down" && candles[i].close > upper) trend = "up";
  }
  return { trend, value: started ? (trend === "up" ? lower : upper) : null };
}

export type VolumeProfile = { poc: number; vah: number; val: number };

export function volumeProfile(candles: Candle[], bins = 24): VolumeProfile | null {
  if (candles.length < 10) return null;
  const high = Math.max(...candles.map((candle) => candle.high));
  const low = Math.min(...candles.map((candle) => candle.low));
  if (!(high > low)) return null;
  const size = (high - low) / bins;
  const volumes = Array(bins).fill(0) as number[];
  for (const candle of candles) {
    const typical = (candle.high + candle.low + candle.close) / 3;
    let index = Math.floor((typical - low) / size);
    if (index >= bins) index = bins - 1;
    if (index < 0) index = 0;
    volumes[index] += candle.volume;
  }
  let poc = 0;
  for (let i = 1; i < bins; i++) if (volumes[i] > volumes[poc]) poc = i;
  const total = volumes.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return null;
  let used = volumes[poc];
  let lo = poc;
  let hi = poc;
  while (used < total * 0.7 && (lo > 0 || hi < bins - 1)) {
    const left = lo > 0 ? volumes[lo - 1] : -1;
    const right = hi < bins - 1 ? volumes[hi + 1] : -1;
    if (right >= left && hi < bins - 1) {
      hi += 1;
      used += volumes[hi];
    } else if (lo > 0) {
      lo -= 1;
      used += volumes[lo];
    } else break;
  }
  return {
    poc: low + (poc + 0.5) * size,
    vah: low + (hi + 1) * size,
    val: low + lo * size,
  };
}
