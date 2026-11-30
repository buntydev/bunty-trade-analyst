import type { Candle } from "./types";

export function lastNumber(values: Array<number | null>): number | null {
  for (let i = values.length - 1; i >= 0; i--) {
    if (values[i] != null) return values[i];
  }
  return null;
}

/** EMA seeded with the SMA of the first `period` values. */
export function ema(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function sma(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/**
 * Wilder RSI. The first value sits at index `period`
 * (after `period` close-to-close changes).
 */
export function rsi(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (period < 1 || values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change >= 0) gain += change;
    else loss -= change;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  const calc = (g: number, l: number) => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
  out[period] = calc(avgGain, avgLoss);
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    const g = change > 0 ? change : 0;
    const l = change < 0 ? -change : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = calc(avgGain, avgLoss);
  }
  return out;
}

export function trueRanges(candles: Candle[]): number[] {
  return candles.map((candle, i) => {
    if (i === 0) return candle.high - candle.low;
    const prevClose = candles[i - 1].close;
    return Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - prevClose),
      Math.abs(candle.low - prevClose),
    );
  });
}

/** Wilder ATR. First value is the SMA of the first `period` true ranges, at that index. */
export function atr(candles: Candle[], period = 14): Array<number | null> {
  const out: Array<number | null> = Array(candles.length).fill(null);
  if (period < 1 || candles.length < period) return out;
  const tr = trueRanges(candles);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

export function macd(values: number[], fast = 12, slow = 26, signalPeriod = 9) {
  const fastEma = ema(values, fast);
  const slowEma = ema(values, slow);
  const line: Array<number | null> = values.map((_, i) =>
    fastEma[i] != null && slowEma[i] != null ? (fastEma[i] as number) - (slowEma[i] as number) : null,
  );
  const compact: number[] = [];
  const indexes: number[] = [];
  line.forEach((value, i) => {
    if (value != null) {
      compact.push(value);
      indexes.push(i);
    }
  });
  const signalCompact = ema(compact, signalPeriod);
  const signal: Array<number | null> = Array(values.length).fill(null);
  const hist: Array<number | null> = Array(values.length).fill(null);
  signalCompact.forEach((value, j) => {
    if (value == null) return;
    const i = indexes[j];
    signal[i] = value;
    hist[i] = (line[i] as number) - value;
  });
  return { line, signal, hist };
}

export function vwap(candles: Candle[]): Array<number | null> {
  let pv = 0;
  let volume = 0;
  return candles.map((candle) => {
    const typical = (candle.high + candle.low + candle.close) / 3;
    volume += candle.volume;
    pv += typical * candle.volume;
    return volume > 0 ? pv / volume : null;
  });
}

/** VWAP reset whenever `bucket` changes. Used for the IST session. */
export function anchoredVwap(candles: Candle[], bucket: (time: number) => string): Array<number | null> {
  let key = "";
  let pv = 0;
  let volume = 0;
  return candles.map((candle) => {
    const next = bucket(candle.time);
    if (next !== key) {
      key = next;
      pv = 0;
      volume = 0;
    }
    const typical = (candle.high + candle.low + candle.close) / 3;
    volume += candle.volume;
    pv += typical * candle.volume;
    return volume > 0 ? pv / volume : null;
  });
}

export function closes(candles: Candle[]): number[] {
  return candles.map((candle) => candle.close);
}

export function closedCandles(candles: Candle[], now: number): Candle[] {
  if (candles.length < 2) return candles;
  const step = candles[candles.length - 1].time - candles[candles.length - 2].time;
  if (step <= 0) return candles;
  const last = candles[candles.length - 1];
  if (last.time + step > now + 1500) return candles.slice(0, -1);
  return candles;
}

export function volumeRatio(candles: Candle[], index: number, period = 20): number | null {
  if (index < period || index >= candles.length) return null;
  let sum = 0;
  for (let i = index - period; i < index; i++) sum += candles[i].volume;
  const avg = sum / period;
  if (avg <= 0) return null;
  return candles[index].volume / avg;
}

export type VolRegime = "compressed" | "normal" | "expanded" | "abnormal";

export function atrRegime(series: Array<number | null>): { regime: VolRegime; ratio: number | null } {
  const values = series.filter((value): value is number => value != null);
  if (values.length < 20) return { regime: "normal", ratio: null };
  const current = values[values.length - 1];
  const window = values.slice(-50);
  const sorted = [...window].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (median <= 0) return { regime: "normal", ratio: null };
  const ratio = current / median;
  if (ratio < 0.75) return { regime: "compressed", ratio };
  if (ratio > 2.5) return { regime: "abnormal", ratio };
  if (ratio > 1.6) return { regime: "expanded", ratio };
  return { regime: "normal", ratio };
}
