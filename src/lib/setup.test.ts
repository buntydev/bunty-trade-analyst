import { describe, expect, it } from "vitest";
import { detectPullback, detectSetup } from "./setup";
import { findSwings, structureReport, structureTrend } from "./structure";
import type { Candle } from "./types";

function bar(i: number, open: number, high: number, low: number, close: number, volume = 20): Candle {
  return { time: 1_700_000_000_000 + i * 300_000, open, high, low, close, volume };
}

describe("market structure and the retest rule", () => {
  it("reads higher highs and higher lows", () => {
    const swings = [
      { index: 2, price: 10, kind: "high" as const, time: 2 },
      { index: 4, price: 8, kind: "low" as const, time: 4 },
      { index: 6, price: 12, kind: "high" as const, time: 6 },
      { index: 8, price: 9, kind: "low" as const, time: 8 },
    ];
    expect(structureTrend(swings)).toBe("up");
  });

  it("finds a swing high only when both sides are lower", () => {
    const candles = Array.from({ length: 11 }, (_, i) => bar(i, 100, i === 5 ? 110 : 101, 99, 100));
    const swings = findSwings(candles, 2);
    expect(swings.filter((swing) => swing.kind === "high").map((swing) => swing.index)).toEqual([5]);
  });

  it("waits when the last candle is the break", () => {
    const candles: Candle[] = [];
    for (let i = 0; i < 15; i++) candles.push(bar(i, 100, 102, 99, 100));
    candles[8] = bar(8, 101, 110, 100, 102);
    candles[14] = bar(14, 105, 113, 104, 112, 40);
    const setup = detectSetup({
      side: "long",
      m5: candles,
      m1: [],
      atr: 2,
      ema20: 100,
      mid: 112,
      withTrend: true,
    });
    expect(setup.level).toBeCloseTo(110);
    expect(setup.onBreakoutCandle).toBe(true);
    expect(setup.retestHeld).toBe(false);
    expect(setup.type).toBe("breakout_live");
    expect(setup.marketExtensionAtr).toBeCloseTo(1);
  });

  it("accepts a later 5m candle that wicks to the level and closes back above it", () => {
    const candles: Candle[] = [];
    for (let i = 0; i < 22; i++) candles.push(bar(i, 100, 102, 99, 100, 15));
    candles[8] = bar(8, 101, 110, 100, 102, 15);
    candles[14] = bar(14, 105, 113, 104, 112, 40);
    candles[16] = bar(16, 111, 112.4, 110.2, 111.6, 35);
    for (let i = 17; i < 22; i++) candles[i] = bar(i, 111, 112, 110.6, 111.4, 18);
    const setup = detectSetup({
      side: "long",
      m5: candles,
      m1: [],
      atr: 2,
      ema20: 104,
      mid: 111.4,
      withTrend: true,
    });
    expect(setup.level).toBeCloseTo(110);
    expect(setup.retestHeld).toBe(true);
    expect(setup.onBreakoutCandle).toBe(false);
    expect(setup.type).toBe("breakout_retest");
    expect(setup.suggestedStop).not.toBeNull();
    expect(setup.suggestedStop as number).toBeLessThan(110.2);
  });

  it("calls a pullback when price tags the prior swing low and closes back up", () => {
    const candles: Candle[] = [];
    for (let i = 0; i < 16; i++) candles.push(bar(i, 100, 108, 99, 104));
    candles[5] = bar(5, 100, 103, 95, 101);
    candles[8] = bar(8, 104, 112, 103, 108);
    candles[15] = bar(15, 96, 99, 95.1, 98);
    const pullback = detectPullback({
      candles,
      side: "long",
      atr: 2,
      buffer: 0.3,
      ema20: null,
      mid: 98,
    });
    expect(pullback?.retestHeld).toBe(true);
    expect(pullback?.type).toBe("pullback");
    expect(pullback?.level).toBeCloseTo(95);
    expect(structureReport(candles).swings.some((swing) => swing.kind === "low" && swing.price === 95)).toBe(true);
  });
});
