import type { Candle, Side } from "./types";
import { findSwings } from "./structure";

export type PriceLevel = {
  price: number;
  label: string;
  side: "support" | "resistance";
};

export type Pivots = {
  p: number;
  r1: number;
  r2: number;
  r3: number;
  s1: number;
  s2: number;
  s3: number;
};

export function classicPivots(previous: Candle): Pivots {
  const p = (previous.high + previous.low + previous.close) / 3;
  const range = previous.high - previous.low;
  return {
    p,
    r1: 2 * p - previous.low,
    s1: 2 * p - previous.high,
    r2: p + range,
    s2: p - range,
    r3: previous.high + 2 * (p - previous.low),
    s3: previous.low - 2 * (previous.high - p),
  };
}

export function lastClosedDaily(daily: Candle[], now: number): Candle | null {
  if (!daily.length) return null;
  const step = daily.length >= 2 ? daily[daily.length - 1].time - daily[daily.length - 2].time : 86_400_000;
  const closed = daily.filter((candle) => candle.time + Math.max(step, 60_000) <= now + 1500);
  if (closed.length) return closed[closed.length - 1];
  return daily.length >= 2 ? daily[daily.length - 2] : null;
}

export function roundStep(price: number): number {
  if (price >= 10_000) return 1000;
  if (price >= 1000) return 100;
  if (price >= 100) return 10;
  if (price >= 10) return 1;
  if (price >= 1) return 0.005;
  return 0.0005;
}

export function buildLevels(args: {
  mid: number;
  daily: Candle | null;
  hourly: Candle[];
}): { pivots: Pivots | null; levels: PriceLevel[] } {
  const levels: PriceLevel[] = [];
  let pivots: Pivots | null = null;
  if (args.daily) {
    pivots = classicPivots(args.daily);
    levels.push(
      { price: args.daily.high, label: "Prior day high", side: "resistance" },
      { price: args.daily.low, label: "Prior day low", side: "support" },
      { price: pivots.p, label: "Daily pivot", side: args.mid >= pivots.p ? "support" : "resistance" },
      { price: pivots.r1, label: "R1", side: "resistance" },
      { price: pivots.r2, label: "R2", side: "resistance" },
      { price: pivots.s1, label: "S1", side: "support" },
      { price: pivots.s2, label: "S2", side: "support" },
    );
  }
  const swings = findSwings(args.hourly, 2).slice(-8);
  for (const swing of swings) {
    levels.push({
      price: swing.price,
      label: swing.kind === "high" ? "1h swing high" : "1h swing low",
      side: swing.kind === "high" ? "resistance" : "support",
    });
  }
  const step = roundStep(args.mid);
  const below = Math.floor(args.mid / step) * step;
  levels.push({ price: below, label: "Round number", side: "support" });
  levels.push({ price: below + step, label: "Round number", side: "resistance" });
  return { pivots, levels: dedupeLevels(levels) };
}

function dedupeLevels(levels: PriceLevel[]): PriceLevel[] {
  const kept: PriceLevel[] = [];
  for (const level of levels) {
    if (!Number.isFinite(level.price)) continue;
    const twin = kept.find((item) => Math.abs(item.price - level.price) / level.price < 0.0004);
    if (!twin) kept.push(level);
  }
  return kept.sort((a, b) => a.price - b.price);
}

export function nextOpposing(levels: PriceLevel[], entry: number, side: Side): PriceLevel | null {
  const pool = levels.filter((level) => (side === "long" ? level.price > entry * 1.0008 : level.price < entry * 0.9992));
  pool.sort((a, b) => (side === "long" ? a.price - b.price : b.price - a.price));
  return pool[0] ?? null;
}

/** A nearer level would stop the trade before the planned target. */
export function levelBlocksTarget(args: {
  levels: PriceLevel[];
  entry: number;
  stop: number;
  target: number;
  side: Side;
}): { blocked: boolean; detail: string } {
  const opposing = nextOpposing(args.levels, args.entry, args.side);
  if (!opposing) return { blocked: false, detail: "No close opposing level inside the target." };
  const toLevel = Math.abs(opposing.price - args.entry);
  const toTarget = Math.abs(args.target - args.entry);
  const risk = Math.abs(args.entry - args.stop);
  if (toTarget <= 0 || risk <= 0) return { blocked: false, detail: "Target is not measured yet." };
  const sameLevel = Math.abs(opposing.price - args.target) / args.target < 0.0015;
  if (sameLevel) {
    return { blocked: false, detail: `${opposing.label} at the target is the liquidity to take.` };
  }
  if (toLevel < toTarget * 0.85 && toLevel < risk * 1.25) {
    return {
      blocked: true,
      detail: `${opposing.label} sits in front of the target, inside about 1R. Price can stall there.`,
    };
  }
  return { blocked: false, detail: `Next level is ${opposing.label}. There is room before it.` };
}
