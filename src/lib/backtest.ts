import { atr, closes, ema, lastNumber } from "./indicators";
import { priceForNetR } from "./risk";
import { detectSetup } from "./setup";
import type { Candle, Side, Timeframe } from "./types";

export type Calibration = {
  timeframe: Timeframe;
  samples: number;
  wins: number;
  winRate: number | null;
  avgR: number | null;
  note: string;
};

/**
 * Replay recent candles. A signal is a closed retest in the direction of the EMA stack.
 * The next bars are walked until the stop or the net-2R price prints. Same-bar conflicts count as a loss.
 */
export function replay(candles: Candle[], timeframe: Timeframe = "1h"): Calibration {
  const noteBase =
    "Quick replay of retest entries on the candles in this response. Same-bar stop and target counts as a loss. This is not a walk-forward of every rule, and it is not a promise.";
  if (candles.length < 80) {
    return { timeframe, samples: 0, wins: 0, winRate: null, avgR: null, note: `${noteBase} Not enough bars.` };
  }
  const window = candles.slice(-240);
  const results: number[] = [];
  let i = 70;
  while (i < window.length - 4) {
    const slice = window.slice(0, i + 1);
    const idea = ideaAt(slice);
    if (!idea) {
      i += 1;
      continue;
    }
    const outcome = walk(window, i, idea.side, idea.entry, idea.stop);
    if (!outcome) {
      i += 1;
      continue;
    }
    results.push(outcome.r);
    i = Math.max(outcome.exitIndex + 1, i + 1);
  }
  const samples = results.length;
  const wins = results.filter((value) => value > 0).length;
  const avgR = samples ? results.reduce((sum, value) => sum + value, 0) / samples : null;
  const small = samples < 20 ? " Sample is small. Do not treat the win rate as stable." : "";
  return {
    timeframe,
    samples,
    wins,
    winRate: samples ? wins / samples : null,
    avgR,
    note: `${noteBase}${small}`,
  };
}

function ideaAt(slice: Candle[]): { side: Side; entry: number; stop: number } | null {
  const series = closes(slice);
  const fast = lastNumber(ema(series, 20));
  const slow = lastNumber(ema(series, 50));
  if (fast == null || slow == null || fast === slow) return null;
  const side: Side = fast > slow ? "long" : "short";
  const range = lastNumber(atr(slice, 14)) ?? 0;
  const mid = slice[slice.length - 1].close;
  const setup = detectSetup({ side, m5: slice, m1: [], atr: range, ema20: fast, mid, withTrend: true });
  if (!setup.retestHeld || setup.onBreakoutCandle || setup.suggestedEntry == null || setup.suggestedStop == null) return null;
  if (setup.marketExtensionAtr != null && setup.marketExtensionAtr > 1) return null;
  return { side, entry: setup.suggestedEntry, stop: setup.suggestedStop };
}

function walk(
  candles: Candle[],
  index: number,
  side: Side,
  entry: number,
  stop: number,
): { r: number; exitIndex: number } | null {
  const risk = side === "long" ? entry - stop : stop - entry;
  if (!(risk > 0)) return null;
  const target = priceForNetR(entry, stop, side, 2);
  if (target == null) return null;
  const last = Math.min(candles.length - 1, index + 24);
  for (let i = index + 1; i <= last; i++) {
    const candle = candles[i];
    const stopped = side === "long" ? candle.low <= stop : candle.high >= stop;
    const reached = side === "long" ? candle.high >= target : candle.low <= target;
    if (stopped) return { r: -1, exitIndex: i };
    if (reached) return { r: 2, exitIndex: i };
  }
  const close = candles[last].close;
  const move = side === "long" ? close - entry : entry - close;
  return { r: move / risk, exitIndex: last };
}

/** A ceiling, never a reason to risk more than the profile. Ignored when the sample is thin. */
export function kellyCap(calibration: Calibration): number | null {
  if (calibration.winRate == null || calibration.avgR == null || calibration.samples < 30) return null;
  if (!(calibration.avgR > 0)) return null;
  const edge = calibration.winRate - (1 - calibration.winRate) / Math.max(calibration.avgR, 0.1);
  if (!(edge > 0)) return 0;
  return Math.min(0.02, edge * 0.25);
}
