import { describe, expect, it } from "vitest";
import { atr, ema, macd, rsi, sma, vwap } from "./indicators";
import type { Candle } from "./types";

function candle(partial: Partial<Candle> & Pick<Candle, "close">): Candle {
  return {
    time: partial.time ?? 0,
    open: partial.open ?? partial.close,
    high: partial.high ?? partial.close,
    low: partial.low ?? partial.close,
    close: partial.close,
    volume: partial.volume ?? 1,
  };
}

describe("indicators", () => {
  it("seeds EMA with an SMA and then applies the multiplier", () => {
    const series = ema([1, 2, 3, 4, 5], 3);
    expect(series[0]).toBeNull();
    expect(series[1]).toBeNull();
    expect(series[2]).toBeCloseTo(2);
    expect(series[3]).toBeCloseTo(3);
    expect(series[4]).toBeCloseTo(4);
  });

  it("returns the constant itself for a flat EMA", () => {
    const series = ema([7, 7, 7, 7, 7], 3);
    expect(series[4]).toBeCloseTo(7);
  });

  it("computes a simple moving average", () => {
    expect(sma([1, 2, 3, 4], 2)[3]).toBeCloseTo(3.5);
  });

  it("pins RSI at 100 when every change is up", () => {
    const values = Array.from({ length: 20 }, (_, i) => 10 + i);
    const series = rsi(values, 14);
    expect(series[14]).toBe(100);
    expect(series[19]).toBe(100);
  });

  it("pins RSI at 0 when every change is down", () => {
    const values = Array.from({ length: 20 }, (_, i) => 50 - i);
    expect(rsi(values, 14)[14]).toBe(0);
  });

  it("returns ATR equal to the constant true range", () => {
    const candles = Array.from({ length: 20 }, (_, i) =>
      candle({ time: i, open: 10, high: 12, low: 10, close: 11 }),
    );
    const series = atr(candles, 14);
    expect(series[13]).toBeCloseTo(2);
    expect(series[19]).toBeCloseTo(2);
  });

  it("makes MACD the difference of the fast and slow EMAs", () => {
    const values = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 3) * 2 + i * 0.1);
    const fast = ema(values, 12);
    const slow = ema(values, 26);
    const result = macd(values);
    const index = 40;
    expect(result.line[index]).toBeCloseTo((fast[index] as number) - (slow[index] as number));
    expect(result.hist[index]).toBeCloseTo((result.line[index] as number) - (result.signal[index] as number));
  });

  it("computes VWAP from typical price and volume", () => {
    const candles = [
      candle({ high: 3, low: 1, close: 2, volume: 10 }),
      candle({ high: 5, low: 3, close: 4, volume: 10 }),
    ];
    const series = vwap(candles);
    expect(series[0]).toBeCloseTo(2);
    expect(series[1]).toBeCloseTo(3);
  });
});
