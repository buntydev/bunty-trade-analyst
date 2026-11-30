import { kellyCap, replay, type Calibration } from "./backtest";
import { confluenceFor, runDetectors, type DetectorHit } from "./detectors";
import { atr, closedCandles, closes, ema, lastNumber } from "./indicators";
import { detectPatterns, type PatternMark } from "./patterns";
import { plannedNetR, priceForNetR } from "./risk";
import { evaluateRules, suggestLeverage, tradingHalted, type RuleCheck, type RuleProfile } from "./rules";
import { detectSetup } from "./setup";
import { structureReport } from "./structure";
import type { Candle, MarketSnapshot, Side, Timeframe, Trend } from "./types";

const SIGNAL_TFS: Timeframe[] = ["15m", "1h", "4h"];

export type SignalAction = "LONG" | "SHORT" | "NO-TRADE";

export type TradeSignal = {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  action: SignalAction;
  idea: Side | "none";
  entry: number | null;
  stop: number | null;
  tp1: number | null;
  tp2: number | null;
  rr: number | null;
  confidence: number;
  confluence: number;
  agreeingTimeframes: number;
  leverage: number | null;
  leverageCap: number | null;
  setup: string;
  why: string[];
  rules: RuleCheck[];
};

export type HorizonForecast = {
  horizon: "1h" | "4h" | "24h";
  up: number;
  down: number;
  low: number;
  high: number;
};

export type DeskReport = {
  symbol: string;
  mid: number;
  rules: RuleProfile;
  halted: boolean;
  haltReason: string | null;
  signals: TradeSignal[];
  forecast: {
    horizons: HorizonForecast[];
    bias: "up" | "down" | "flat";
    up: number;
    down: number;
    disclaimer: string;
  };
  calibration: Calibration;
  kellyCap: number | null;
  patterns: PatternMark[];
  knowledge: DetectorHit[];
};

const DISCLAIMER =
  "These are probabilities from the confluence of the tape, not a forecast you can bank. The calibration numbers are a short replay of recent candles on this symbol. They are not a guarantee, and a small sample can lie.";

export function buildDesk(data: MarketSnapshot, rules: RuleProfile): DeskReport {
  const closed = mapClosed(data);
  const htf = higherTimeframeSide(closed);
  const atr1h = lastNumber(atr(closed["1h"], 14)) ?? data.mid * 0.01;
  const book = runDetectors({
    closed,
    mid: data.mid,
    atr: atr1h,
    funding: data.funding,
    oiUsd: data.openInterest * (data.mark || data.mid),
    dayVolumeUsd: data.dayVolumeUsd,
    mark: data.mark,
    oracle: data.oracle ?? null,
    now: data.now,
    kind: data.kind,
    htf: htf === "long" ? "up" : htf === "short" ? "down" : "range",
  });
  const agreeing = countAgreement(closed, htf);
  const halt = tradingHalted(rules);
  const signals = SIGNAL_TFS.map((timeframe) => buildSignal(data, closed, rules, book, htf, agreeing, timeframe));
  const patterns = [
    ...detectPatterns(closed["15m"], "15m", lastNumber(atr(closed["15m"], 14)) ?? atr1h),
    ...detectPatterns(closed["1h"], "1h", atr1h),
    ...detectPatterns(closed["4h"], "4h", lastNumber(atr(closed["4h"], 14)) ?? atr1h * 2),
    ...retestMarks(data.symbol, signals, closed),
  ];
  const calibration = replay(closed["1h"], "1h");
  const bullish = htf === "short" ? 100 - confluenceFor("short", book) : htf === "long" ? confluenceFor("long", book) : 50;
  const up = clamp(0.5 + (bullish - 50) / 220, 0.38, 0.68);
  return {
    symbol: data.symbol,
    mid: data.mid,
    rules,
    halted: halt.halted,
    haltReason: halt.reason,
    signals,
    forecast: {
      horizons: horizons(data.mid, closed, up),
      bias: up > 0.54 ? "up" : up < 0.46 ? "down" : "flat",
      up,
      down: 1 - up,
      disclaimer: DISCLAIMER,
    },
    calibration,
    kellyCap: kellyCap(calibration),
    patterns,
    knowledge: book.sort((a, b) => Math.abs(b.score) * b.weight - Math.abs(a.score) * a.weight),
  };
}

export function capOpenSignals(signals: TradeSignal[], max: number): TradeSignal[] {
  const ranked = signals.filter((signal) => signal.action !== "NO-TRADE").sort((a, b) => b.confidence - a.confidence);
  const allowed = new Set(ranked.slice(0, max).map((signal) => signal.id));
  return signals.map((signal) => {
    if (signal.action === "NO-TRADE" || allowed.has(signal.id)) return signal;
    return {
      ...signal,
      action: "NO-TRADE",
      rules: signal.rules.map((rule) =>
        rule.id === "open_cap"
          ? { ...rule, pass: false, detail: `Only ${max} signals stay active. This one ranks lower.` }
          : rule,
      ),
    };
  });
}

function buildSignal(
  data: MarketSnapshot,
  closed: Record<Timeframe, Candle[]>,
  rules: RuleProfile,
  book: DetectorHit[],
  htf: Side | null,
  agreeing: number,
  timeframe: Timeframe,
): TradeSignal {
  const structure = closed[timeframe];
  const atrValue = lastNumber(atr(structure, 14)) ?? data.mid * 0.01;
  const fast = lastNumber(ema(closes(structure), 20));
  const side = htf;
  const setup = side
    ? detectSetup({
        side,
        m5: structure,
        m1: closed["5m"],
        atr: atrValue,
        ema20: fast,
        mid: data.mid,
        withTrend: true,
      })
    : null;
  const confluence = side ? confluenceFor(side, book) : 50;
  const entry = setup?.suggestedEntry ?? null;
  const stop = setup?.suggestedStop ?? null;
  const tp1 = side && entry != null && stop != null ? priceForNetR(entry, stop, side, rules.minNetRR) : null;
  const tp2 = side && entry != null && stop != null ? priceForNetR(entry, stop, side, rules.minNetRR + 1) : null;
  const rr = side && entry != null && stop != null && tp1 != null ? plannedNetR(entry, stop, tp1, side) : null;
  const sized = entry != null && stop != null && side ? suggestLeverage(entry, stop, data.maxLeverage, rules.liqMultiple) : null;
  const verdict = evaluateRules(rules, {
    confluence,
    agreeingTimeframes: agreeing,
    htfSide: htf,
    idea: side,
    onBreakoutCandle: setup?.onBreakoutCandle ?? false,
    retestHeld: setup?.retestHeld ?? false,
    extensionAtr: setup?.marketExtensionAtr ?? null,
    netR: rr,
    stopReady: stop != null,
    fundingRate: data.funding,
    now: data.now,
    price: data.mid,
    liqMultiple: sized?.distanceMultiple ?? null,
    openBeforeThis: 0,
  });
  const cleared = Boolean(side) && verdict.pass && !tradingHalted(rules).halted;
  const why = book
    .filter((item) => item.weight > 0)
    .filter((item) => (side === "short" ? item.score < -0.2 : item.score > 0.2))
    .slice(0, 3)
    .map((item) => item.why);
  if (!why.length) why.push(setup?.note ?? "No fresh level on this timeframe.");
  return {
    id: `${data.symbol}-${timeframe}-${side ?? "none"}-${entry == null ? "x" : Math.round(entry * 100)}`,
    symbol: data.symbol,
    timeframe,
    action: cleared && side ? (side === "long" ? "LONG" : "SHORT") : "NO-TRADE",
    idea: side ?? "none",
    entry,
    stop,
    tp1,
    tp2,
    rr,
    confidence: Math.round(confluence),
    confluence: Math.round(confluence),
    agreeingTimeframes: agreeing,
    leverage: sized?.leverage ?? null,
    leverageCap: sized?.cap ?? null,
    setup: setup?.type ?? "none",
    why,
    rules: verdict.checks,
  };
}

function retestMarks(symbol: string, signals: TradeSignal[], closed: Record<Timeframe, Candle[]>): PatternMark[] {
  return signals
    .filter((signal) => signal.setup === "breakout_retest" && signal.entry != null && signal.stop != null)
    .map((signal) => {
      const candles = closed[signal.timeframe];
      const last = candles[candles.length - 1];
      return {
        id: `${symbol}-${signal.timeframe}-retest`,
        name: "Breakout retest",
        kind: "breakout_retest" as const,
        timeframe: signal.timeframe,
        bias: signal.idea === "none" ? "neutral" : signal.idea,
        startTime: candles[Math.max(0, candles.length - 12)]?.time ?? last?.time ?? 0,
        endTime: last?.time ?? 0,
        high: Math.max(signal.entry ?? 0, signal.tp1 ?? 0),
        low: Math.min(signal.entry ?? 0, signal.stop ?? 0),
        level: signal.entry,
        detail: "Level that broke and then held on a retest close.",
      };
    });
}

function horizons(mid: number, closed: Record<Timeframe, Candle[]>, up: number): HorizonForecast[] {
  const hour = lastNumber(atr(closed["1h"], 14)) ?? mid * 0.008;
  const four = lastNumber(atr(closed["4h"], 14)) ?? hour * 2;
  const day = lastNumber(atr(closed["1d"], 14)) ?? hour * Math.sqrt(24);
  return [
    band("1h", mid, hour, up),
    band("4h", mid, four, up),
    band("24h", mid, day, up),
  ];
}

function band(horizon: HorizonForecast["horizon"], mid: number, range: number, up: number): HorizonForecast {
  return { horizon, up, down: 1 - up, low: mid - range, high: mid + range };
}

function higherTimeframeSide(closed: Record<Timeframe, Candle[]>): Side | null {
  const day = bias(closed["1d"]);
  const four = bias(closed["4h"]);
  if (day === "down" && four === "up") return null;
  if (day === "up" && four === "down") return null;
  if (day === "up" || four === "up") return "long";
  if (day === "down" || four === "down") return "short";
  return null;
}

function countAgreement(closed: Record<Timeframe, Candle[]>, side: Side | null): number {
  if (!side) return 0;
  const want: Trend = side === "long" ? "up" : "down";
  return (["5m", "15m", "1h", "4h", "1d"] as Timeframe[]).filter((timeframe) => bias(closed[timeframe]) === want).length;
}

function bias(candles: Candle[]): Trend {
  if (candles.length < 20) return "range";
  const report = structureReport(candles);
  if (report.trend !== "range") return report.trend;
  const fast = lastNumber(ema(closes(candles), 20));
  const slow = lastNumber(ema(closes(candles), 50));
  if (fast == null || slow == null) return "range";
  if (fast > slow) return "up";
  if (fast < slow) return "down";
  return "range";
}

function mapClosed(data: MarketSnapshot): Record<Timeframe, Candle[]> {
  return {
    "1m": closedCandles(data.candles["1m"], data.now),
    "5m": closedCandles(data.candles["5m"], data.now),
    "15m": closedCandles(data.candles["15m"], data.now),
    "1h": closedCandles(data.candles["1h"], data.now),
    "4h": closedCandles(data.candles["4h"], data.now),
    "1d": closedCandles(data.candles["1d"], data.now),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
