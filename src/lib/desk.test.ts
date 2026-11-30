import { describe, expect, it } from "vitest";
import { detectPatterns } from "./patterns";
import { replay } from "./backtest";
import { defaultRules, evaluateRules, sanitizeRules, suggestLeverage } from "./rules";
import { buildDesk } from "./signals";
import { TIMEFRAMES, type Candle, type MarketSnapshot, type Timeframe } from "./types";

describe("rule profile", () => {
  it("caps risk at 5% even if someone asks for more", () => {
    const rules = sanitizeRules({ riskPct: 12, riskCapPct: 20 });
    expect(rules.riskCapPct).toBe(5);
    expect(rules.riskPct).toBeLessThanOrEqual(5);
  });

  it("keeps liquidation at least twice the stop away", () => {
    const sized = suggestLeverage(100, 95, 40, 2);
    expect(sized.cap).toBe(8);
    expect(sized.leverage).toBeLessThanOrEqual(sized.cap);
    expect(sized.distanceMultiple).toBeGreaterThanOrEqual(2);
  });

  it("allows the fallback only inside 1 ATR with 75% confluence", () => {
    const now = Date.UTC(2026, 10, 29, 12, 30, 0);
    const base = {
      agreeingTimeframes: 4,
      htfSide: "long" as const,
      idea: "long" as const,
      onBreakoutCandle: true,
      retestHeld: false,
      netR: 2.2,
      stopReady: true,
      fundingRate: 0.0000125,
      now,
      price: 100,
      liqMultiple: 3,
      openBeforeThis: 0,
    };
    expect(evaluateRules(defaultRules(now), { ...base, confluence: 80, extensionAtr: 0.4 }).pass).toBe(true);
    const chased = evaluateRules(defaultRules(now), { ...base, confluence: 90, extensionAtr: 1.4 });
    expect(chased.pass).toBe(false);
    expect(chased.checks.find((check) => check.id === "retest")?.pass).toBe(false);
  });

  it("blocks penny prices, funding windows, and a 6% down day", () => {
    const now = Date.UTC(2026, 10, 29, 12, 5, 0);
    const rules = { ...defaultRules(now), todayPnlPct: -6 };
    const result = evaluateRules(rules, {
      confluence: 90,
      agreeingTimeframes: 5,
      htfSide: "long",
      idea: "long",
      onBreakoutCandle: false,
      retestHeld: true,
      extensionAtr: 0.2,
      netR: 2.4,
      stopReady: true,
      fundingRate: 0.0002,
      now,
      price: 0.005,
      liqMultiple: 3,
      openBeforeThis: 2,
    });
    const failed = result.checks.filter((check) => !check.pass).map((check) => check.id);
    expect(failed).toEqual(expect.arrayContaining(["price", "daily_loss", "funding_time", "funding", "open_cap"]));
  });
});

describe("patterns and replay", () => {
  it("marks a double top when two highs match and the neckline breaks", () => {
    const candles: Candle[] = [];
    for (let i = 0; i < 30; i++) candles.push(bar(i, 100, 101, 99, 100));
    candles[8] = bar(8, 100, 110, 100, 104);
    candles[12] = bar(12, 104, 105, 96, 98);
    candles[18] = bar(18, 100, 110.1, 100, 103);
    candles[24] = bar(24, 100, 101, 94, 95);
    candles[29] = bar(29, 96, 97, 93, 94);
    const patterns = detectPatterns(candles, "1h", 2);
    expect(patterns.some((pattern) => pattern.kind === "double_top")).toBe(true);
  });

  it("returns an empty calibration when history is short", () => {
    const result = replay([bar(0, 1, 1, 1, 1)], "1h");
    expect(result.samples).toBe(0);
    expect(result.winRate).toBeNull();
    expect(result.note.toLowerCase()).toContain("not a promise");
  });
});

describe("desk", () => {
  it("emits a signal per timeframe and a probabilistic forecast", () => {
    const desk = buildDesk(snapshot(), defaultRules(1_700_000_000_000));
    expect(desk.signals.map((signal) => signal.timeframe)).toEqual(["15m", "1h", "4h"]);
    expect(desk.signals.every((signal) => ["LONG", "SHORT", "NO-TRADE"].includes(signal.action))).toBe(true);
    expect(desk.forecast.up + desk.forecast.down).toBeCloseTo(1);
    expect(desk.forecast.disclaimer.toLowerCase()).toContain("not a guarantee");
    expect(desk.knowledge.length).toBeGreaterThan(10);
    expect(desk.forecast.horizons.map((horizon) => horizon.horizon)).toEqual(["1h", "4h", "24h"]);
  });
});

function bar(i: number, open: number, high: number, low: number, close: number): Candle {
  return { time: 1_700_000_000_000 + i * 3_600_000, open, high, low, close, volume: 10 };
}

function snapshot(): MarketSnapshot {
  const candles = Object.fromEntries(TIMEFRAMES.map((timeframe) => [timeframe, series(timeframe)])) as Record<Timeframe, Candle[]>;
  const last = candles["1m"][candles["1m"].length - 1];
  return {
    symbol: "BTC",
    kind: "crypto",
    now: last.time + 30_000,
    mid: last.close,
    mark: last.close,
    oracle: last.close,
    prevDayPx: candles["1d"][candles["1d"].length - 2].close,
    funding: 0.0000125,
    fundingHistory: [],
    openInterest: 1000,
    dayVolumeUsd: 2_000_000_000,
    maxLeverage: 40,
    szDecimals: 5,
    isolatedOnly: false,
    candles,
    btcTrend1h: "up",
  };
}

function series(timeframe: Timeframe): Candle[] {
  const step: Record<Timeframe, number> = {
    "1m": 60_000,
    "5m": 300_000,
    "15m": 900_000,
    "1h": 3_600_000,
    "4h": 14_400_000,
    "1d": 86_400_000,
  };
  const count = timeframe === "1d" ? 120 : 180;
  const candles: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const close = 100 + i * 0.2;
    candles.push({
      time: 1_700_000_000_000 + i * step[timeframe],
      open: close - 0.1,
      high: close + 0.4,
      low: close - 0.5,
      close,
      volume: 20,
    });
  }
  return candles;
}
