import { describe, expect, it } from "vitest";
import { parseTrades, reviewTrades } from "./review";
import { buildAnalysis } from "./model";
import { CHECK_IDS, TIMEFRAMES, type Candle, type MarketSnapshot, type Timeframe } from "./types";
import { assertReadOnlyInfo } from "./hyperliquid";

const CSV = `symbol,side,entry,exit,stop,target,qty,leverage,time
BTC,long,100,110,95,112,1,5,2026-11-01T10:00:00Z
BTC,long,100,96,95,110,1,5,2026-11-01T12:00:00Z
ETH,long,100,90,95,110,1,5,2026-11-02T10:00:00Z
xyz:EUR,long,1.0940,1.0944,1.0930,1.0960,1000,50,2026-11-02T12:00:00Z
SOL,long,100,101,,,1,5,2026-11-03T10:00:00Z
XRP,short,1,1.1,0.9,0.7,10,5,2026-11-04T10:00:00Z
XRP,short,1,1.1,0.9,0.7,10,5,2026-11-04T11:00:00Z
XRP,short,1,1.1,0.9,0.7,10,5,2026-11-04T12:00:00Z
`;

describe("trade review", () => {
  it("parses CSV and tags playbook mistakes", () => {
    const report = reviewTrades(parseTrades(CSV));
    expect(report.trades).toBe(8);
    expect(report.wins).toBe(2);
    expect(report.losses).toBeGreaterThanOrEqual(5);
    expect(report.winRate).toBeCloseTo(report.wins / report.trades);
    expect(report.avgR).not.toBeNull();
    expect(report.expectancyR).not.toBeNull();
    const ids = report.mistakes.map((mistake) => mistake.id);
    expect(ids).toContain("fx_scalp");
    expect(ids).toContain("no_stop");
    expect(ids).toContain("stop_violated");
    expect(ids).toContain("revenge");
    expect(ids).toContain("fee_eaten");
    const eur = report.rows.find((row) => row.symbol === "xyz:EUR");
    expect(eur?.mistakes.some((mistake) => mistake.id === "fx_scalp")).toBe(true);
  });

  it("reads a JSON list", () => {
    const trades = parseTrades(
      JSON.stringify([{ symbol: "ETH", side: "short", entry: 2000, exit: 1900, stop: 2050, target: 1700, qty: 1 }]),
    );
    expect(trades[0].side).toBe("short");
    expect(reviewTrades(trades).wins).toBe(1);
  });
});

describe("full analysis pipeline", () => {
  it("scores a synthetic market without throwing and keeps every check", () => {
    const analysis = buildAnalysis({ symbol: "BTC", equity: 1000, riskPct: 5, leverage: 10 }, snapshot());
    expect(analysis.readonly).toBe(true);
    expect(analysis.checks.map((check) => check.id)).toEqual([...CHECK_IDS]);
    expect(analysis.score.percent).toBeGreaterThanOrEqual(0);
    expect(analysis.score.percent).toBeLessThanOrEqual(100);
    expect(["TAKE", "WAIT", "AVOID"]).toContain(analysis.verdict);
    expect(analysis.reasoning.length).toBeGreaterThan(2);
    expect(analysis.narrative).toBeNull();
    expect(analysis.charts["15m"].candles.length).toBeGreaterThan(20);
  });

  it("refuses anything that is not a public market read", () => {
    expect(() => assertReadOnlyInfo({ type: "order" })).toThrow(/never places orders/i);
    expect(() => assertReadOnlyInfo({ type: "candleSnapshot" })).not.toThrow();
  });
});

function snapshot(): MarketSnapshot {
  const candles = Object.fromEntries(TIMEFRAMES.map((timeframe) => [timeframe, series(timeframe)])) as Record<
    Timeframe,
    Candle[]
  >;
  return {
    symbol: "BTC",
    kind: "crypto",
    now: candles["1d"][candles["1d"].length - 1].time + 60_000,
    mid: candles["1m"][candles["1m"].length - 1].close,
    mark: candles["1m"][candles["1m"].length - 1].close,
    prevDayPx: candles["1d"][candles["1d"].length - 2].close,
    funding: 0.0000125,
    fundingHistory: [
      { time: 1, rate: 0.00001 },
      { time: 2, rate: 0.0000125 },
    ],
    openInterest: 1000,
    dayVolumeUsd: 2_000_000_000,
    maxLeverage: 40,
    szDecimals: 5,
    isolatedOnly: false,
    candles,
    btcTrend1h: null,
  };
}

function series(timeframe: Timeframe): Candle[] {
  const stepMs: Record<Timeframe, number> = {
    "1m": 60_000,
    "5m": 300_000,
    "15m": 900_000,
    "1h": 3_600_000,
    "4h": 14_400_000,
    "1d": 86_400_000,
  };
  const count: Record<Timeframe, number> = { "1m": 240, "5m": 240, "15m": 200, "1h": 220, "4h": 180, "1d": 120 };
  const candles: Candle[] = [];
  for (let i = 0; i < count[timeframe]; i++) {
    const close = 100 + i * 0.15 + Math.sin(i / 4) * 0.4;
    candles.push({
      time: 1_700_000_000_000 + i * stepMs[timeframe],
      open: close - 0.1,
      high: close + 0.5,
      low: close - 0.5,
      close,
      volume: 20 + (i % 7),
    });
  }
  return candles;
}
