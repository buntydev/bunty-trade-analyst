import { closes, ema, lastNumber } from "./indicators";
import { structureReport } from "./structure";
import { resolveSymbol } from "./symbols";
import type { Candle, MarketSnapshot, Timeframe, Trend } from "./types";
import { TIMEFRAMES } from "./types";

const INFO_URL = "https://api.hyperliquid.xyz/info";

/** Public info reads only. There is no order, wallet, or signing path. */
const ALLOWED_INFO = new Set(["candleSnapshot", "allMids", "metaAndAssetCtxs", "fundingHistory"]);

const LOOKBACK_MS: Record<Timeframe, number> = {
  "1m": 14 * 60 * 60 * 1000,
  "5m": 4 * 24 * 60 * 60 * 1000,
  "15m": 12 * 24 * 60 * 60 * 1000,
  "1h": 40 * 24 * 60 * 60 * 1000,
  "4h": 150 * 24 * 60 * 60 * 1000,
  "1d": 500 * 24 * 60 * 60 * 1000,
};

type RawCandle = { t: number; o: string; h: string; l: string; c: string; v: string };
type AssetMeta = { name: string; szDecimals: number; maxLeverage: number; onlyIsolated?: boolean };
type AssetCtx = {
  funding?: string;
  openInterest?: string;
  prevDayPx?: string;
  dayNtlVlm?: string;
  markPx?: string;
  midPx?: string;
  oraclePx?: string;
};

export function assertReadOnlyInfo(body: { type?: string }) {
  if (!body.type || !ALLOWED_INFO.has(body.type)) {
    throw new Error("Refusing a non-market request. This tool never places orders.");
  }
}

async function info<T>(body: Record<string, unknown>, attempt = 0): Promise<T> {
  assertReadOnlyInfo(body as { type?: string });
  try {
    const response = await fetch(INFO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`Hyperliquid responded ${response.status}`);
    return (await response.json()) as T;
  } catch (error) {
    if (attempt < 1) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      return info(body, attempt + 1);
    }
    throw error instanceof Error ? error : new Error("Hyperliquid request failed");
  }
}

export async function loadMarket(symbolInput: string, now = Date.now()): Promise<MarketSnapshot> {
  const watch = resolveSymbol(symbolInput);
  const dexBody = watch.dex ? { dex: watch.dex } : {};
  const [metaAndCtx, mids, candles, fundingHistory, btcTrend1h] = await Promise.all([
    info<[ { universe: AssetMeta[] }, AssetCtx[] ]>({ type: "metaAndAssetCtxs", ...dexBody }),
    info<Record<string, string>>({ type: "allMids", ...dexBody }),
    Promise.all(TIMEFRAMES.map((timeframe) => fetchCandles(watch.symbol, timeframe, now))),
    fetchFunding(watch.symbol, now),
    watch.symbol === "BTC" || watch.kind === "fx" ? Promise.resolve(null) : btcTrend(now),
  ]);

  const universe = metaAndCtx[0]?.universe ?? [];
  const contexts = metaAndCtx[1] ?? [];
  const index = universe.findIndex((asset) => asset.name === watch.symbol);
  if (index < 0) throw new Error(`Hyperliquid has no perp named ${watch.symbol}.`);
  const meta = universe[index];
  const ctx = contexts[index] ?? {};
  const mark = number(ctx.markPx) ?? number(mids[watch.symbol]) ?? 0;
  const mid = number(mids[watch.symbol]) ?? number(ctx.midPx) ?? mark;
  if (!(mid > 0)) throw new Error(`No live price for ${watch.symbol}.`);

  const byTimeframe = Object.fromEntries(TIMEFRAMES.map((timeframe, i) => [timeframe, candles[i]])) as Record<
    Timeframe,
    Candle[]
  >;
  for (const timeframe of TIMEFRAMES) {
    if (byTimeframe[timeframe].length < 5) {
      throw new Error(`Not enough ${timeframe} candles for ${watch.symbol}.`);
    }
  }

  return {
    symbol: watch.symbol,
    kind: watch.kind,
    now,
    mid,
    mark: mark || mid,
    oracle: number(ctx.oraclePx),
    prevDayPx: number(ctx.prevDayPx),
    funding: number(ctx.funding) ?? 0,
    fundingHistory,
    openInterest: number(ctx.openInterest) ?? 0,
    dayVolumeUsd: number(ctx.dayNtlVlm) ?? 0,
    maxLeverage: meta.maxLeverage || 1,
    szDecimals: meta.szDecimals ?? 4,
    isolatedOnly: Boolean(meta.onlyIsolated),
    candles: byTimeframe,
    btcTrend1h,
  };
}

async function fetchCandles(coin: string, timeframe: Timeframe, now: number): Promise<Candle[]> {
  const raw = await info<RawCandle[] | { error?: string }>({
    type: "candleSnapshot",
    req: { coin, interval: timeframe, startTime: now - LOOKBACK_MS[timeframe], endTime: now },
  });
  if (!Array.isArray(raw)) throw new Error(`Hyperliquid did not return ${timeframe} candles for ${coin}.`);
  const candles = raw
    .map((item) => ({
      time: Number(item.t),
      open: Number(item.o),
      high: Number(item.h),
      low: Number(item.l),
      close: Number(item.c),
      volume: Number(item.v),
    }))
    .filter((candle) => Number.isFinite(candle.time) && Number.isFinite(candle.close))
    .sort((a, b) => a.time - b.time);
  const deduped: Candle[] = [];
  for (const candle of candles) {
    if (deduped.length && deduped[deduped.length - 1].time === candle.time) deduped[deduped.length - 1] = candle;
    else deduped.push(candle);
  }
  return deduped;
}

async function fetchFunding(coin: string, now: number): Promise<Array<{ time: number; rate: number }>> {
  try {
    const raw = await info<Array<{ time: number; fundingRate: string }>>({
      type: "fundingHistory",
      coin,
      startTime: now - 24 * 60 * 60 * 1000,
    });
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item) => ({ time: Number(item.time), rate: Number(item.fundingRate) }))
      .filter((item) => Number.isFinite(item.rate))
      .sort((a, b) => a.time - b.time);
  } catch {
    return [];
  }
}

async function btcTrend(now: number): Promise<Trend | null> {
  try {
    const candles = await fetchCandles("BTC", "1h", now);
    return trendOf(candles);
  } catch {
    return null;
  }
}

function trendOf(candles: Candle[]): Trend {
  const structure = structureReport(candles).trend;
  if (structure !== "range") return structure;
  const series = closes(candles);
  const fast = lastNumber(ema(series, 20));
  const slow = lastNumber(ema(series, 50));
  if (fast == null || slow == null) return "range";
  if (fast > slow) return "up";
  if (fast < slow) return "down";
  return "range";
}

function number(value: string | number | undefined | null): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
