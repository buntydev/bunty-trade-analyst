import type { Candle } from "./types";

export type TapeStatus = "connecting" | "live" | "reconnecting" | "offline";

/** Fold one candle into a backfilled series. A newer open time means the previous candle closed. */
export function mergeCandle(candles: Candle[], next: Candle): { candles: Candle[]; closed: boolean } {
  if (!Number.isFinite(next.time) || !Number.isFinite(next.close)) return { candles, closed: false };
  if (!candles.length) return { candles: [next], closed: false };
  const last = candles[candles.length - 1];
  if (next.time === last.time) {
    const copy = candles.slice();
    copy[copy.length - 1] = next;
    return { candles: copy, closed: false };
  }
  if (next.time > last.time) return { candles: [...candles, next].slice(-500), closed: true };
  return { candles, closed: false };
}

export function parseHyperliquidCandle(data: unknown): Candle | null {
  const row = Array.isArray(data) ? data[data.length - 1] : data;
  if (!row || typeof row !== "object") return null;
  const candle = row as Record<string, unknown>;
  const time = Number(candle.t);
  const open = Number(candle.o);
  const high = Number(candle.h);
  const low = Number(candle.l);
  const close = Number(candle.c);
  const volume = Number(candle.v ?? 0);
  if (![time, open, high, low, close].every(Number.isFinite)) return null;
  return { time, open, high, low, close, volume: Number.isFinite(volume) ? volume : 0 };
}

export function parseHyperliquidMid(data: unknown, coin: string): number | null {
  if (!data || typeof data !== "object") return null;
  const record = data as { mids?: Record<string, string> };
  const book = record.mids ?? (data as Record<string, string>);
  const raw = book[coin];
  const price = Number(raw);
  return Number.isFinite(price) && price > 0 ? price : null;
}

export function parseLighterCandle(message: unknown): Candle | null {
  if (!message || typeof message !== "object") return null;
  const body = message as { candles?: unknown };
  const rows = Array.isArray(body.candles) ? body.candles : [];
  const row = rows[rows.length - 1] as Record<string, unknown> | undefined;
  if (!row) return null;
  const time = Number(row.t);
  const open = Number(row.o);
  const high = Number(row.h);
  const low = Number(row.l);
  const close = Number(row.c);
  const volume = Number(row.v ?? 0);
  if (![time, open, high, low, close].every(Number.isFinite)) return null;
  return { time, open, high, low, close, volume: Number.isFinite(volume) ? volume : 0 };
}

export function isWalletAddress(value: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(value.trim());
}
