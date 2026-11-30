export type Side = "long" | "short";
export type Timeframe = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
export type Trend = "up" | "down" | "range";
export type Verdict = "TAKE" | "WAIT" | "AVOID";
export type CheckStatus = "pass" | "fail" | "warn";
export type MarketKind = "crypto" | "fx";
export type SetupType =
  | "breakout_retest"
  | "breakout_live"
  | "breakout_extended"
  | "pullback"
  | "failed_break"
  | "none";

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type Venue = "hyperliquid" | "lighter";

export type AnalyzeInput = {
  symbol: string;
  venue?: Venue;
  side?: Side | null;
  entry?: number | null;
  stop?: number | null;
  target?: number | null;
  equity?: number;
  riskPct?: number;
  leverage?: number;
};

export type Check = {
  id: string;
  name: string;
  status: CheckStatus;
  critical: boolean;
  detail: string;
};

export type Score = {
  pass: number;
  fail: number;
  warn: number;
  percent: number;
  raw: number;
};

export const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "1h", "4h", "1d"];

/** Taker in and taker out on Hyperliquid. About 0.09% round trip. */
export const FEE_PER_SIDE = 0.00045;
export const ROUND_TRIP_FEE = FEE_PER_SIDE * 2;
export const RETEST_BUFFER_ATR = 0.25;
export const DEFAULT_EQUITY = 1000;
export const DEFAULT_RISK_PCT = 1.5;
export const MAX_RISK_PCT = 5;
export const DEFAULT_LEVERAGE = 10;

export type FundingPrint = { time: number; rate: number };

export type MarketSnapshot = {
  symbol: string;
  kind: MarketKind;
  now: number;
  mid: number;
  mark: number;
  oracle?: number | null;
  prevDayPx: number | null;
  funding: number;
  fundingHistory: FundingPrint[];
  openInterest: number;
  dayVolumeUsd: number;
  maxLeverage: number;
  szDecimals: number;
  isolatedOnly: boolean;
  candles: Record<Timeframe, Candle[]>;
  btcTrend1h: Trend | null;
};

export const CHECK_IDS = [
  "htf_trend",
  "structure",
  "breakout_candle",
  "retest",
  "extension",
  "stop",
  "ema_stack",
  "vwap",
  "divergence",
  "volume",
  "funding",
  "liquidity",
  "reward_risk",
  "fees",
  "liquidation",
  "session",
  "volatility",
  "correlation",
] as const;
