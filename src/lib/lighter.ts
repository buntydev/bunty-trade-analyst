import type { Candle, MarketSnapshot, Timeframe } from "./types";
import { TIMEFRAMES } from "./types";
import { isWalletAddress } from "./tape";

const BASE = "https://mainnet.zklighter.elliot.ai";

const LOOKBACK_MS: Record<Timeframe, number> = {
  "1m": 14 * 60 * 60 * 1000,
  "5m": 4 * 24 * 60 * 60 * 1000,
  "15m": 12 * 24 * 60 * 60 * 1000,
  "1h": 30 * 24 * 60 * 60 * 1000,
  "4h": 120 * 24 * 60 * 60 * 1000,
  "1d": 400 * 24 * 60 * 60 * 1000,
};

export type LighterMarket = {
  marketId: number;
  symbol: string;
  priceDecimals: number;
  maxLeverage: number;
  mark: number;
  last: number;
  openInterestUsd: number;
  dayVolumeUsd: number;
  status: string;
};

export type LighterPosition = {
  marketId: number;
  symbol: string;
  side: "long" | "short";
  size: number;
  entry: number;
  pnl: number;
  liquidation: number | null;
  value: number;
};

export type LighterAccount = {
  found: boolean;
  index: number | null;
  address: string | null;
  collateral: number;
  available: number;
  positions: LighterPosition[];
  openOrderCount: number;
  note: string;
};

type Book = Record<string, unknown>;

let booksCache: { at: number; rows: Book[] } | null = null;

export async function listLighterMarkets(): Promise<LighterMarket[]> {
  const rows = await books();
  return rows
    .filter((row) => String(row.status ?? "active") === "active" && String(row.market_type ?? "perp") === "perp")
    .map(toMarket)
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export async function loadLighterMarket(symbolInput: string, now = Date.now()): Promise<MarketSnapshot> {
  const symbol = symbolInput.trim().toUpperCase();
  const rows = await books();
  const book = rows.find((row) => String(row.symbol).toUpperCase() === symbol);
  if (!book) throw new Error(`Lighter has no active perp named ${symbol}.`);
  const marketId = Number(book.market_id);
  const market = toMarket(book);
  const [candles, funding] = await Promise.all([
    Promise.all(TIMEFRAMES.map((timeframe) => fetchCandles(marketId, timeframe, now))),
    latestFunding(marketId, market.mark, now),
  ]);
  const byTimeframe = Object.fromEntries(TIMEFRAMES.map((timeframe, index) => [timeframe, candles[index]])) as Record<
    Timeframe,
    Candle[]
  >;
  for (const timeframe of TIMEFRAMES) {
    if (byTimeframe[timeframe].length < 5) throw new Error(`Not enough Lighter ${timeframe} candles for ${symbol}.`);
  }
  const mid = market.mark || market.last;
  return {
    symbol,
    kind: "crypto",
    now,
    mid,
    mark: mid,
    oracle: Number(book.index_price) || mid,
    prevDayPx: mid / (1 + Number(book.daily_price_change || 0) / 100) || null,
    funding,
    fundingHistory: [],
    openInterest: Number(book.open_interest) || 0,
    dayVolumeUsd: market.dayVolumeUsd,
    maxLeverage: market.maxLeverage,
    szDecimals: Number(book.size_decimals ?? book.supported_size_decimals ?? 4) || 4,
    isolatedOnly: false,
    candles: byTimeframe,
    btcTrend1h: null,
  };
}

export async function loadLighterAccount(query: { address?: string; index?: string }): Promise<LighterAccount> {
  const index = query.index?.trim();
  const address = query.address?.trim();
  if (index && /^\d+$/.test(index)) return accountBy("index", index);
  if (address) {
    if (!isWalletAddress(address)) throw new Error("Enter a public 0x address or a numeric account index.");
    return accountBy("l1_address", address);
  }
  throw new Error("Enter a public L1 address or an account index.");
}

async function accountBy(by: "index" | "l1_address", value: string): Promise<LighterAccount> {
  const url =
    by === "index"
      ? `${BASE}/api/v1/account?by=index&value=${encodeURIComponent(value)}`
      : `${BASE}/api/v1/accountsByL1Address?l1_address=${encodeURIComponent(value)}`;
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message = String(body.message ?? "");
    if (response.status === 400 && /not found/i.test(message)) {
      return emptyAccount(value, "No Lighter account for that address.");
    }
    throw new Error(message || `Lighter account read failed (${response.status}).`);
  }
  if (by === "l1_address") {
    const subs = (body.sub_accounts as Array<{ index?: number }> | undefined) ?? [];
    const master = subs[0]?.index;
    if (master == null) return emptyAccount(value, "That address has no Lighter account yet.");
    return accountBy("index", String(master));
  }
  const accounts = (body.accounts as Book[] | undefined) ?? [];
  const account = accounts[0];
  if (!account) return emptyAccount(value, "No Lighter account for that index.");
  const positions = Array.isArray(account.positions) ? (account.positions as Book[]) : [];
  const openOrderCount = positions.reduce((sum, row) => sum + Number(row.open_order_count ?? 0), 0);
  return {
    found: true,
    index: Number(account.account_index ?? account.index) || null,
    address: account.l1_address ? String(account.l1_address) : null,
    collateral: Number(account.collateral) || 0,
    available: Number(account.available_balance) || 0,
    openOrderCount,
    note:
      openOrderCount > 0
        ? "The public snapshot counts open orders. It does not list them. This desk does not ask for an auth token."
        : "Read-only public snapshot. No orders can be sent from here.",
    positions: positions
      .map((row) => {
        const size = Math.abs(Number(row.position) || 0);
        const sign = Number(row.sign ?? 1);
        return {
          marketId: Number(row.market_id) || 0,
          symbol: String(row.symbol ?? row.market_id ?? ""),
          side: sign < 0 ? ("short" as const) : ("long" as const),
          size,
          entry: Number(row.avg_entry_price) || 0,
          pnl: Number(row.unrealized_pnl) || 0,
          liquidation: row.liquidation_price == null ? null : Number(row.liquidation_price) || null,
          value: Number(row.position_value) || 0,
        };
      })
      .filter((row) => row.size > 0),
  };
}

function emptyAccount(value: string, note: string): LighterAccount {
  return {
    found: false,
    index: /^\d+$/.test(value) ? Number(value) : null,
    address: value.startsWith("0x") ? value : null,
    collateral: 0,
    available: 0,
    positions: [],
    openOrderCount: 0,
    note,
  };
}

async function books(): Promise<Book[]> {
  if (booksCache && Date.now() - booksCache.at < 60_000) return booksCache.rows;
  const response = await fetch(`${BASE}/api/v1/orderBookDetails`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Lighter markets failed (${response.status}).`);
  const body = (await response.json()) as { order_book_details?: Book[] };
  const rows = body.order_book_details ?? [];
  booksCache = { at: Date.now(), rows };
  return rows;
}

async function fetchCandles(marketId: number, timeframe: Timeframe, now: number): Promise<Candle[]> {
  const url = new URL(`${BASE}/api/v1/candles`);
  url.searchParams.set("market_id", String(marketId));
  url.searchParams.set("resolution", timeframe);
  url.searchParams.set("start_timestamp", String(now - LOOKBACK_MS[timeframe]));
  url.searchParams.set("end_timestamp", String(now));
  url.searchParams.set("count_back", "500");
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Lighter ${timeframe} candles failed (${response.status}).`);
  const body = (await response.json()) as { c?: Book[] };
  return (body.c ?? [])
    .map((row) => ({
      time: Number(row.t),
      open: Number(row.o),
      high: Number(row.h),
      low: Number(row.l),
      close: Number(row.c),
      volume: Number(row.v ?? 0),
    }))
    .filter((candle) => Number.isFinite(candle.time) && Number.isFinite(candle.close))
    .sort((a, b) => a.time - b.time);
}

async function latestFunding(marketId: number, mark: number, now: number): Promise<number> {
  const url = new URL(`${BASE}/api/v1/fundings`);
  url.searchParams.set("market_id", String(marketId));
  url.searchParams.set("resolution", "1h");
  url.searchParams.set("start_timestamp", String(now - 6 * 60 * 60 * 1000));
  url.searchParams.set("end_timestamp", String(now));
  url.searchParams.set("count_back", "3");
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
    if (!response.ok) return 0;
    const body = (await response.json()) as { fundings?: Book[] };
    const last = body.fundings?.[body.fundings.length - 1];
    if (!last) return 0;
    const value = Number(last.value);
    if (mark > 0 && Number.isFinite(value)) return value / mark;
    const rate = Number(last.rate);
    return Number.isFinite(rate) ? rate / 100 : 0;
  } catch {
    return 0;
  }
}

function toMarket(row: Book): LighterMarket {
  return {
    marketId: Number(row.market_id),
    symbol: String(row.symbol),
    priceDecimals: Number(row.price_decimals ?? row.supported_price_decimals ?? 2) || 2,
    maxLeverage: leverageOf(row),
    mark: Number(row.mark_price) || Number(row.last_trade_price) || 0,
    last: Number(row.last_trade_price) || 0,
    openInterestUsd: Number(row.open_interest_usd) || 0,
    dayVolumeUsd: Number(row.daily_quote_token_volume) || 0,
    status: String(row.status ?? "active"),
  };
}

function leverageOf(row: Book): number {
  const raw = Number(row.default_initial_margin_fraction ?? row.min_initial_margin_fraction);
  if (!Number.isFinite(raw) || raw <= 0) return 20;
  if (raw >= 50) return Math.max(1, Math.round(10_000 / raw));
  if (raw > 1) return Math.max(1, Math.round(100 / raw));
  return Math.max(1, Math.round(1 / raw));
}
