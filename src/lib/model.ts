import { formatCompactUsd, formatPrice } from "./format";
import {
  anchoredVwap,
  atr,
  atrRegime,
  closes,
  closedCandles,
  ema,
  lastNumber,
  macd,
  rsi,
  type VolRegime,
} from "./indicators";
import { buildLevels, lastClosedDaily, levelBlocksTarget, nextOpposing, type Pivots, type PriceLevel } from "./levels";
import { decideVerdict, htfOpposes, runChecks, scoreChecks, type PlaybookContext } from "./playbook";
import { writeReasoning } from "./reasoning";
import { assessFees, plannedNetR, priceForNetR, sizePosition, type RiskPlan } from "./risk";
import { istDateKey, sessionAt } from "./session";
import { detectSetup, extensionOf, type Setup } from "./setup";
import { structureReport, swingDivergence } from "./structure";
import {
  DEFAULT_EQUITY,
  DEFAULT_LEVERAGE,
  DEFAULT_RISK_PCT,
  MAX_RISK_PCT,
  TIMEFRAMES,
  type AnalyzeInput,
  type Candle,
  type Check,
  type CheckStatus,
  type MarketSnapshot,
  type Score,
  type SetupType,
  type Side,
  type Timeframe,
  type Trend,
  type Verdict,
} from "./types";

export type ChartBundle = {
  candles: Candle[];
  ema20: Array<number | null>;
  ema50: Array<number | null>;
  vwap: Array<number | null>;
};

export type MtfRow = {
  timeframe: Timeframe;
  trend: Trend;
  structure: Trend;
  event: string | null;
  label: string;
  rsi: number | null;
};

export type Analysis = {
  symbol: string;
  kind: MarketSnapshot["kind"];
  isolatedOnly: boolean;
  maxLeverage: number;
  szDecimals: number;
  asOf: number;
  clock: string;
  mid: number;
  mark: number;
  changePct: number | null;
  verdict: Verdict;
  path: "retest" | "fallback" | "none";
  headline: string;
  reasoning: string[];
  narrative: string | null;
  score: Score;
  checks: Check[];
  side: Side | null;
  setupType: SetupType;
  setupNote: string;
  level: number | null;
  levelLabel: string;
  onBreakoutCandle: boolean;
  retestHeld: boolean;
  extensionAtr: number | null;
  plan: {
    source: "proposed" | "suggested";
    entry: number | null;
    stop: number | null;
    targets: Array<{ price: number; label: string; netR: number | null }>;
  };
  adjustments: string[];
  risk: RiskPlan | null;
  mtf: MtfRow[];
  market: {
    funding: number;
    oiUsd: number;
    dayVolumeUsd: number;
    atr: number;
    atrPct: number;
    volRegime: VolRegime;
    volDetail: string;
    vwap: number | null;
    rsi15: number | null;
    sessionLabel: string;
    sessionQuality: string;
    pivots: Pivots | null;
    levels: PriceLevel[];
  };
  charts: Record<Timeframe, ChartBundle>;
  readonly: true;
};

export function buildAnalysis(input: AnalyzeInput, data: MarketSnapshot): Analysis {
  const closed = Object.fromEntries(
    TIMEFRAMES.map((timeframe) => [timeframe, closedCandles(data.candles[timeframe], data.now)]),
  ) as Record<Timeframe, Candle[]>;

  const frames = Object.fromEntries(TIMEFRAMES.map((timeframe) => [timeframe, frameOf(closed[timeframe])])) as Record<
    Timeframe,
    ReturnType<typeof frameOf>
  >;
  const side = input.side ?? inferSide(frames["1d"].trend, frames["4h"].trend, frames["1h"].trend);
  const atrSeries = atr(closed["5m"], 14);
  const atrValue = lastNumber(atrSeries) ?? averageRange(closed["5m"]);
  const withTrend =
    side === "long"
      ? frames["1h"].trend === "up" || frames["4h"].trend === "up"
      : side === "short"
        ? frames["1h"].trend === "down" || frames["4h"].trend === "down"
        : false;
  const setup = detectSetup({
    side,
    m5: closed["5m"],
    m1: closed["1m"],
    atr: atrValue,
    ema20: lastNumber(ema(closes(closed["5m"]), 20)),
    mid: data.mid,
    withTrend,
  });

  const daily = lastClosedDaily(data.candles["1d"], data.now);
  const { pivots, levels } = buildLevels({ mid: data.mid, daily, hourly: closed["1h"] });
  const prices = planPrices(input, data, setup, side, levels);
  const session = sessionAt(data.now, data.kind);
  const equity = positive(input.equity, DEFAULT_EQUITY);
  const requestedRisk = positive(input.riskPct, DEFAULT_RISK_PCT);
  const riskPct = Math.min(requestedRisk, MAX_RISK_PCT);
  const leverage = Math.min(positive(input.leverage, DEFAULT_LEVERAGE), data.maxLeverage);
  const risk =
    side && prices.entry != null && prices.stop != null && prices.target != null
      ? sizePosition({
          equity,
          riskPct,
          leverage,
          maxLeverage: data.maxLeverage,
          entry: prices.entry,
          stop: prices.stop,
          target: prices.target,
          side,
        })
      : null;

  const fees =
    side && prices.entry != null && prices.target != null
      ? assessFees({ entry: prices.entry, target: prices.target, leverage, kind: data.kind })
      : null;
  const feeStatus: CheckStatus = fees == null ? "warn" : fees.fail ? "fail" : "pass";
  const feeDetail = fees?.detail ?? "No target yet, so the fee test is waiting.";
  const netR =
    side && prices.entry != null && prices.stop != null && prices.target != null
      ? plannedNetR(prices.entry, prices.stop, prices.target, side)
      : null;

  const entryExtension =
    side && prices.entry != null && setup.level != null ? extensionOf(prices.entry, setup.level, setup.atr, side) : setup.marketExtensionAtr;
  const entryIsMarket =
    input.entry == null || (setup.atr > 0 && prices.entry != null && Math.abs(input.entry - data.mid) <= setup.atr * 0.25);

  const emaState = emaStateOf(closed["1h"], side);
  const vwapSeries = anchoredVwap(closed["5m"], istDateKey);
  const vwap = lastNumber(vwapSeries);
  const vwapState = vwapStateOf(vwap, data.mid, atrValue, side);
  const divergence = divergenceOf(closed["15m"], side);
  const blocked =
    side && prices.entry != null && prices.stop != null && prices.target != null
      ? levelBlocksTarget({ levels, entry: prices.entry, stop: prices.stop, target: prices.target, side })
      : { blocked: false, detail: "Room to the target is not measured yet." };

  const regime = atrRegime(atr(closed["1h"], 14));
  const volDetail =
    regime.regime === "compressed"
      ? "Volatility is compressed. Breakouts fail more often until range expands."
      : regime.regime === "expanded"
        ? "ATR is wide. The same percent risk means a smaller position."
        : regime.regime === "abnormal"
          ? "ATR is abnormally wide. Stops are easy to run."
          : "ATR is in its normal range.";
  const fundingSlope = slope(data.fundingHistory.map((item) => item.rate));
  const oiUsd = data.openInterest * (data.mark || data.mid);
  const thinTape = data.kind === "fx" ? data.dayVolumeUsd < 5_000_000 : data.dayVolumeUsd < 1_000_000;
  const oiDetail = `Open interest is ${formatCompactUsd(oiUsd)}. 24h volume is ${formatCompactUsd(data.dayVolumeUsd)}.`;

  const liqFail = Boolean(risk && !risk.stopBeforeLiquidation);
  const liqDetail = !risk
    ? "Liquidation needs an entry and a stop."
    : risk.liquidation == null
      ? "Liquidation could not be estimated at this leverage."
      : risk.stopBeforeLiquidation
        ? `Approx. liquidation is ${formatPrice(risk.liquidation)}, beyond the stop.`
        : `Approx. liquidation is ${formatPrice(risk.liquidation)}, which is inside the stop. The stop would not save you.`;

  const ctx: PlaybookContext = {
    side,
    kind: data.kind,
    isBtc: data.symbol === "BTC",
    trend1d: frames["1d"].trend,
    trend4h: frames["4h"].trend,
    trend1h: frames["1h"].trend,
    event1h: frames["1h"].event,
    onBreakoutCandle: setup.onBreakoutCandle,
    retestHeld: setup.retestHeld,
    retestDetail: setup.note,
    entryExtensionAtr: entryExtension,
    marketExtensionAtr: setup.marketExtensionAtr,
    stopOk: prices.stopOk,
    stopStatus: prices.stopStatus,
    stopDetail: prices.stopDetail,
    emaStatus: emaState.status,
    emaDetail: emaState.detail,
    vwapStatus: vwapState.status,
    vwapDetail: vwapState.detail,
    divergenceStatus: divergence.status,
    divergenceDetail: divergence.detail,
    volumeRatio: setup.volumeRatio,
    fundingRate: data.funding,
    fundingSlope,
    oiDetail,
    thinTape,
    liquidityStatus: prices.target == null ? "warn" : blocked.blocked ? "fail" : "pass",
    liquidityDetail: prices.target == null ? "No target yet, so room in front of it is unknown." : blocked.detail,
    netR,
    rrStatus: netR == null && setup.level == null ? "warn" : "fail",
    feeStatus,
    feeDetail,
    liqFail,
    liqDetail,
    sessionQuality: session.quality,
    sessionLabel: session.label,
    volRegime: regime.regime,
    volDetail,
    btcTrend: data.btcTrend1h,
  };

  const checks = runChecks(ctx);
  const score = scoreChecks(checks);
  const decision = decideVerdict({
    checks,
    score,
    side,
    retestHeld: setup.retestHeld,
    onBreakoutCandle: setup.onBreakoutCandle,
    marketExtensionAtr: setup.marketExtensionAtr,
    entryExtensionAtr: entryExtension,
    entryIsMarket,
    failedBreak: setup.type === "failed_break",
    stopOk: prices.stopOk,
    netR,
    feeFail: feeStatus === "fail",
    liqFail,
    htfOpposes: htfOpposes(side, frames["4h"].trend, frames["1d"].trend),
  });

  const reasoning = writeReasoning({
    symbol: data.symbol,
    side,
    trend4h: frames["4h"].trend,
    trend1d: frames["1d"].trend,
    trend1h: frames["1h"].trend,
    setupNote: setup.note,
    entry: prices.entry,
    stop: prices.stop,
    target: prices.target,
    netR,
    sessionLabel: session.label,
    path: decision.path,
    headline: decision.headline,
    verdict: decision.verdict,
    kind: data.kind,
  });

  const rsi15 = lastNumber(rsi(closes(closed["15m"]), 14));
  const changePct =
    data.prevDayPx && data.prevDayPx > 0 ? ((data.mid - data.prevDayPx) / data.prevDayPx) * 100 : null;

  return {
    symbol: data.symbol,
    kind: data.kind,
    isolatedOnly: data.isolatedOnly,
    maxLeverage: data.maxLeverage,
    szDecimals: data.szDecimals,
    asOf: data.now,
    clock: session.clock,
    mid: data.mid,
    mark: data.mark,
    changePct,
    verdict: decision.verdict,
    path: decision.path,
    headline: decision.headline,
    reasoning,
    narrative: null,
    score,
    checks,
    side,
    setupType: setup.type,
    setupNote: setup.note,
    level: setup.level,
    levelLabel: setup.levelLabel,
    onBreakoutCandle: setup.onBreakoutCandle,
    retestHeld: setup.retestHeld,
    extensionAtr: setup.marketExtensionAtr,
    plan: {
      source: input.entry != null || input.stop != null || input.target != null ? "proposed" : "suggested",
      entry: prices.entry,
      stop: prices.stop,
      targets: prices.targets,
    },
    adjustments: [
      ...prices.adjustments,
      ...(requestedRisk > MAX_RISK_PCT ? [`Risk is hard-capped at ${MAX_RISK_PCT}% of equity.`] : []),
    ],
    risk,
    mtf: TIMEFRAMES.map((timeframe) => ({
      timeframe,
      trend: frames[timeframe].trend,
      structure: frames[timeframe].structure,
      event: frames[timeframe].event,
      label: frames[timeframe].label,
      rsi: frames[timeframe].rsi,
    })),
    market: {
      funding: data.funding,
      oiUsd,
      dayVolumeUsd: data.dayVolumeUsd,
      atr: atrValue,
      atrPct: data.mid > 0 ? (atrValue / data.mid) * 100 : 0,
      volRegime: regime.regime,
      volDetail,
      vwap,
      rsi15,
      sessionLabel: session.label,
      sessionQuality: session.quality,
      pivots,
      levels: levels.filter((level) => Math.abs(level.price - data.mid) / data.mid < 0.08).slice(0, 10),
    },
    charts: Object.fromEntries(TIMEFRAMES.map((timeframe) => [timeframe, chartOf(data.candles[timeframe])])) as Record<
      Timeframe,
      ChartBundle
    >,
    readonly: true,
  };
}

export function narrativeSummary(analysis: Analysis) {
  return {
    symbol: analysis.symbol,
    verdict: analysis.verdict,
    path: analysis.path,
    headline: analysis.headline,
    scorePct: analysis.score.percent,
    side: analysis.side,
    mid: analysis.mid,
    entry: analysis.plan.entry,
    stop: analysis.plan.stop,
    targets: analysis.plan.targets,
    netR: analysis.risk?.netR ?? null,
    feeUsd: analysis.risk?.feeUsd ?? null,
    session: analysis.market.sessionLabel,
    clock: analysis.clock,
    checks: analysis.checks.map((check) => ({ name: check.name, status: check.status, detail: check.detail })),
    reasoning: analysis.reasoning,
  };
}

function planPrices(
  input: AnalyzeInput,
  data: MarketSnapshot,
  setup: Setup,
  side: Side | null,
  levels: PriceLevel[],
) {
  const adjustments: string[] = [];
  const entry = finite(input.entry) ?? setup.suggestedEntry ?? data.mid;
  const recommended = setup.suggestedStop;
  const requestedStop = finite(input.stop);
  let stop = requestedStop ?? recommended;
  let stopOk = false;
  let stopStatus: "pass" | "fail" | "warn" = "warn";
  let stopDetail = "There is no retest extreme to hide the stop behind.";
  if (!side || entry == null || stop == null) {
    stopDetail = recommended == null
      ? "No structural extreme yet. Wait for a retest candle, then put the stop beyond its wick plus a buffer."
      : "Entry and stop are not both set.";
    stopStatus = "warn";
  } else if (side === "long" && stop >= entry) {
    stopDetail = "A long stop has to sit below the entry.";
    stopStatus = "fail";
  } else if (side === "short" && stop <= entry) {
    stopDetail = "A short stop has to sit above the entry.";
    stopStatus = "fail";
  } else if (recommended == null) {
    stopDetail = "No structural extreme yet. Wait for the retest candle, then put the stop beyond its wick plus a buffer.";
    stopStatus = "warn";
  } else {
    const slack = Math.max(Math.abs(recommended) * 0.0003, setup.atr * 0.05);
    stopOk = side === "long" ? stop <= recommended + slack : stop >= recommended - slack;
    stopStatus = stopOk ? "pass" : "fail";
    stopDetail = stopOk
      ? `Stop is beyond the ${setup.retestHeld ? "retest" : "impulse"} extreme plus a buffer (${formatPrice(recommended)}).`
      : `Stop is inside the extreme. Move it to ${formatPrice(recommended)} or further.`;
    if (requestedStop != null && !stopOk) adjustments.push(`A valid stop is ${formatPrice(recommended)} or further out.`);
  }

  const requestedTarget = finite(input.target);
  let target = requestedTarget;
  let stretch: number | null = null;
  if (target == null && side && entry != null && stop != null && (side === "long" ? stop < entry : stop > entry)) {
    const twoR = priceForNetR(entry, stop, side, 2);
    const threeR = priceForNetR(entry, stop, side, 3);
    const opposing = nextOpposing(levels, entry, side);
    if (twoR != null && opposing) {
      const beyond = Math.abs(opposing.price - entry) >= Math.abs(twoR - entry) * 0.98;
      target = beyond ? twoR : opposing.price;
      stretch = beyond ? opposing.price : threeR;
      if (!beyond) adjustments.push(`${opposing.label} is inside 2R, so the target is that level, not a forced 2R.`);
    } else {
      target = twoR;
      stretch = threeR;
    }
  } else if (target != null && side && entry != null && stop != null) {
    stretch = priceForNetR(entry, stop, side, 3);
  }

  const targets = [target, stretch]
    .map((price, index) => {
      if (price == null || !side || entry == null || stop == null) return null;
      if (index === 1 && target != null && Math.abs(price - target) / Math.abs(target) < 0.001) return null;
      const net = plannedNetR(entry, stop, price, side);
      return { price, label: index === 0 ? "T1" : "T2", netR: net };
    })
    .filter((item): item is { price: number; label: string; netR: number | null } => item != null);

  return { entry, stop, target, stopOk, stopStatus, stopDetail, targets, adjustments };
}

function frameOf(candles: Candle[]) {
  const report = candles.length > 12 ? structureReport(candles) : { trend: "range" as Trend, event: null, label: "Not enough swings", swings: [] };
  const series = closes(candles);
  const fast = lastNumber(ema(series, 20));
  const slow = lastNumber(ema(series, 50));
  const slowest = lastNumber(ema(series, 200));
  let emaTrend: Trend = "range";
  if (fast != null && slow != null && slowest != null && fast > slow && slow > slowest) emaTrend = "up";
  else if (fast != null && slow != null && slowest != null && fast < slow && slow < slowest) emaTrend = "down";
  else if (slowest == null && fast != null && slow != null && fast > slow) emaTrend = "up";
  else if (slowest == null && fast != null && slow != null && fast < slow) emaTrend = "down";
  const trend = report.trend !== "range" ? report.trend : emaTrend;
  const label =
    report.trend === "range" && emaTrend !== "range" ? `${report.label}, EMA ${emaTrend}` : report.label;
  return {
    trend,
    structure: report.trend,
    event: report.event,
    label,
    rsi: lastNumber(rsi(series, 14)),
  };
}

function emaStateOf(candles: Candle[], side: Side | null): { status: CheckStatus; detail: string } {
  const series = closes(candles);
  const fast = lastNumber(ema(series, 20));
  const mid = lastNumber(ema(series, 50));
  const slow = lastNumber(ema(series, 200));
  if (fast == null || mid == null || !side) {
    return { status: "warn", detail: "EMA 20/50/200 is not ready on the 1h." };
  }
  const stackedUp = slow != null ? fast > mid && mid > slow : fast > mid;
  const stackedDown = slow != null ? fast < mid && mid < slow : fast < mid;
  if (side === "long" && stackedUp) return { status: "pass", detail: "1h EMA 20, 50, and 200 are stacked up." };
  if (side === "short" && stackedDown) return { status: "pass", detail: "1h EMA 20, 50, and 200 are stacked down." };
  if ((side === "long" && fast > mid) || (side === "short" && fast < mid)) {
    return { status: "warn", detail: "EMA 20 and 50 agree, but the 200 is not stacked with them." };
  }
  return { status: "fail", detail: "The 1h EMA stack opposes the trade. Indicators do not get a vote by themselves, and here they vote no." };
}

function vwapStateOf(
  vwap: number | null,
  mid: number,
  atrValue: number,
  side: Side | null,
): { status: CheckStatus; detail: string } {
  if (vwap == null) return { status: "warn", detail: "IST session VWAP is not ready." };
  const detail = `IST VWAP is ${formatPrice(vwap)}. Price is ${formatPrice(mid)}.`;
  if (!side) return { status: "warn", detail };
  const right = side === "long" ? mid >= vwap : mid <= vwap;
  if (right) return { status: "pass", detail: `${detail} Price is on the right side.` };
  if (atrValue > 0 && Math.abs(mid - vwap) <= atrValue * 0.15) return { status: "warn", detail: `${detail} Price is pinned to VWAP.` };
  return { status: "fail", detail: `${detail} Price is on the wrong side of VWAP.` };
}

function divergenceOf(candles: Candle[], side: Side | null): { status: CheckStatus; detail: string } {
  const series = closes(candles);
  const rsiSeries = rsi(series, 14);
  const hist = macd(series).hist;
  const rsiDiv = swingDivergence(candles, rsiSeries);
  const macdDiv = swingDivergence(candles, hist);
  const rsiNow = lastNumber(rsiSeries);
  const against =
    (side === "long" && (rsiDiv === "bearish" || macdDiv === "bearish")) ||
    (side === "short" && (rsiDiv === "bullish" || macdDiv === "bullish"));
  if (against) {
    return { status: "fail", detail: "RSI or MACD is diverging against the trade on the 15m." };
  }
  if (side === "long" && rsiNow != null && rsiNow >= 75) {
    return { status: "warn", detail: `No bearish divergence, but 15m RSI is ${rsiNow.toFixed(0)} and stretched.` };
  }
  if (side === "short" && rsiNow != null && rsiNow <= 25) {
    return { status: "warn", detail: `No bullish divergence, but 15m RSI is ${rsiNow.toFixed(0)} and stretched.` };
  }
  const withTrend =
    (side === "long" && (rsiDiv === "bullish" || macdDiv === "bullish")) ||
    (side === "short" && (rsiDiv === "bearish" || macdDiv === "bearish"));
  if (withTrend) return { status: "pass", detail: "Momentum divergence agrees with the trade." };
  return { status: "pass", detail: "No RSI or MACD divergence against the trade." };
}

function chartOf(candles: Candle[]): ChartBundle {
  const count = 220;
  const series = closes(candles);
  return {
    candles: candles.slice(-count),
    ema20: ema(series, 20).slice(-count),
    ema50: ema(series, 50).slice(-count),
    vwap: anchoredVwap(candles, istDateKey).slice(-count),
  };
}

function inferSide(daily: Trend, fourHour: Trend, hourly: Trend): Side | null {
  const vote = (trend: Trend) => (trend === "up" ? 1 : trend === "down" ? -1 : 0);
  const score = vote(daily) * 2 + vote(fourHour) * 2 + vote(hourly);
  if (score >= 2) return "long";
  if (score <= -2) return "short";
  return null;
}

function slope(values: number[]): number {
  if (values.length < 2) return 0;
  const window = values.slice(-8);
  return window[window.length - 1] - window[0];
}

function finite(value: number | null | undefined): number | null {
  if (value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function positive(value: number | null | undefined, fallback: number): number {
  const number = finite(value);
  return number != null && number > 0 ? number : fallback;
}

function averageRange(candles: Candle[]): number {
  const sample = candles.slice(-14);
  if (!sample.length) return 1;
  const total = sample.reduce((sum, candle) => sum + (candle.high - candle.low), 0);
  return total / sample.length || 1;
}
