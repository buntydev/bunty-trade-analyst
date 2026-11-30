import type { Check, CheckStatus, MarketKind, Score, Side, Trend, Verdict } from "./types";
import type { SessionQuality } from "./session";
import type { VolRegime } from "./indicators";

export type PlaybookContext = {
  side: Side | null;
  kind: MarketKind;
  isBtc: boolean;
  trend1d: Trend;
  trend4h: Trend;
  trend1h: Trend;
  event1h: string | null;
  onBreakoutCandle: boolean;
  retestHeld: boolean;
  retestDetail: string;
  entryExtensionAtr: number | null;
  marketExtensionAtr: number | null;
  stopOk: boolean;
  stopStatus: CheckStatus;
  stopDetail: string;
  emaStatus: CheckStatus;
  emaDetail: string;
  vwapStatus: CheckStatus;
  vwapDetail: string;
  divergenceStatus: CheckStatus;
  divergenceDetail: string;
  volumeRatio: number | null;
  fundingRate: number;
  fundingSlope: number;
  oiDetail: string;
  thinTape: boolean;
  liquidityStatus: CheckStatus;
  liquidityDetail: string;
  netR: number | null;
  rrStatus: CheckStatus;
  feeStatus: CheckStatus;
  feeDetail: string;
  liqFail: boolean;
  liqDetail: string;
  sessionQuality: SessionQuality;
  sessionLabel: string;
  volRegime: VolRegime;
  volDetail: string;
  btcTrend: Trend | null;
};

export type Decision = {
  verdict: Verdict;
  path: "retest" | "fallback" | "none";
  headline: string;
};

export function runChecks(ctx: PlaybookContext): Check[] {
  return [
    htfCheck(ctx),
    structureCheck(ctx),
    breakoutCheck(ctx),
    retestCheck(ctx),
    extensionCheck(ctx),
    stopCheck(ctx),
    { id: "ema_stack", name: "EMA stack", status: ctx.emaStatus, critical: false, detail: ctx.emaDetail },
    { id: "vwap", name: "Session VWAP", status: ctx.vwapStatus, critical: false, detail: ctx.vwapDetail },
    {
      id: "divergence",
      name: "RSI / MACD divergence",
      status: ctx.divergenceStatus,
      critical: false,
      detail: ctx.divergenceDetail,
    },
    volumeCheck(ctx),
    fundingCheck(ctx),
    {
      id: "liquidity",
      name: "Liquidity and room",
      status: ctx.liquidityStatus,
      critical: false,
      detail: ctx.liquidityDetail,
    },
    rrCheck(ctx),
    {
      id: "fees",
      name: "Fees vs the target",
      status: ctx.feeStatus,
      critical: true,
      detail: ctx.feeDetail,
    },
    {
      id: "liquidation",
      name: "Liquidation beyond the stop",
      status: ctx.side == null ? "warn" : ctx.liqFail ? "fail" : "pass",
      critical: true,
      detail: ctx.liqDetail,
    },
    sessionCheck(ctx),
    volatilityCheck(ctx),
    correlationCheck(ctx),
  ];
}

export function scoreChecks(checks: Check[]): Score {
  let earned = 0;
  let pass = 0;
  let fail = 0;
  let warn = 0;
  for (const check of checks) {
    if (check.status === "pass") {
      earned += 1;
      pass += 1;
    } else if (check.status === "warn") {
      earned += 0.5;
      warn += 1;
    } else fail += 1;
  }
  const raw = checks.length ? (earned / checks.length) * 100 : 0;
  return { pass, fail, warn, percent: Math.round(raw), raw };
}

export function decideVerdict(args: {
  checks: Check[];
  score: Score;
  side: Side | null;
  retestHeld: boolean;
  onBreakoutCandle: boolean;
  marketExtensionAtr: number | null;
  entryExtensionAtr: number | null;
  entryIsMarket: boolean;
  failedBreak: boolean;
  stopOk: boolean;
  netR: number | null;
  feeFail: boolean;
  liqFail: boolean;
  htfOpposes: boolean;
}): Decision {
  const ext = args.marketExtensionAtr;
  const withinOneAtr = ext != null && ext <= 1 && ext >= -0.05;
  const chased = ext != null && ext > 1;
  if (!args.side) {
    return { verdict: "WAIT", path: "none", headline: "No clean directional bias on the higher timeframes." };
  }
  if (args.netR != null && args.netR + 0.01 < 1) {
    return {
      verdict: "AVOID",
      path: "none",
      headline: "The next level is too close. Net reward does not cover the risk after fees.",
    };
  }
  if (args.feeFail) {
    return { verdict: "AVOID", path: "none", headline: "Fees consume the edge. Skip it." };
  }
  if (args.liqFail) {
    return { verdict: "AVOID", path: "none", headline: "Liquidation sits at or inside the stop." };
  }
  if (args.htfOpposes) {
    return { verdict: "AVOID", path: "none", headline: "The 4h and the 1d both oppose this side." };
  }
  if (args.failedBreak) {
    return { verdict: "AVOID", path: "none", headline: "The break failed. Price lost the level." };
  }
  if (args.marketExtensionAtr == null && !args.retestHeld) {
    return {
      verdict: "WAIT",
      path: "none",
      headline: "No fresh break or pullback. Wait for a level before you pick an entry.",
    };
  }
  if (!args.retestHeld && chased && args.entryIsMarket) {
    return {
      verdict: "AVOID",
      path: "none",
      headline: "Price is more than 1 ATR past the break and there is no retest. That is a chase.",
    };
  }

  const entryFresh = args.entryExtensionAtr == null || args.entryExtensionAtr <= 1;
  const marketFresh = ext == null || ext <= 1.25;
  const primary =
    args.retestHeld &&
    !args.onBreakoutCandle &&
    args.stopOk &&
    entryFresh &&
    marketFresh &&
    args.score.raw >= 70 &&
    args.netR != null &&
    args.netR + 0.01 >= 2;
  if (primary) {
    return {
      verdict: "TAKE",
      path: "retest",
      headline: "The retest candle closed holding the level. This is not a breakout-candle entry.",
    };
  }

  const fallback =
    !args.retestHeld &&
    args.entryIsMarket &&
    withinOneAtr &&
    args.stopOk &&
    args.score.raw >= 75 &&
    args.netR != null &&
    args.netR + 0.01 >= 2;
  if (fallback) {
    return {
      verdict: "TAKE",
      path: "fallback",
      headline: "Fallback market entry. At least 75% of the checks pass and the break is within 1 ATR.",
    };
  }

  if (args.retestHeld && ext != null && ext > 1.25) {
    return {
      verdict: "WAIT",
      path: "none",
      headline: "The retest already happened, but price has left it. Wait for price to come back.",
    };
  }
  if (args.retestHeld && args.stopOk && args.netR != null && args.netR + 0.01 < 2 && !chased) {
    return {
      verdict: "WAIT",
      path: "none",
      headline: "The retest is valid, but net reward is under 2R after fees.",
    };
  }

  if (args.onBreakoutCandle || (!args.retestHeld && withinOneAtr)) {
    return {
      verdict: "WAIT",
      path: "none",
      headline: "Do not enter on the breakout candle. Wait for a 1m or 5m candle to close holding the level.",
    };
  }
  if (!args.stopOk) {
    return {
      verdict: "WAIT",
      path: "none",
      headline: "The stop is not beyond the retest extreme plus a buffer.",
    };
  }
  if (args.score.raw >= 45) {
    return { verdict: "WAIT", path: "none", headline: "The setup is incomplete. Leave it alone." };
  }
  return { verdict: "AVOID", path: "none", headline: "Too many checks fail." };
}

function htfCheck(ctx: PlaybookContext): Check {
  if (!ctx.side) {
    return { id: "htf_trend", name: "Higher-timeframe trend", status: "warn", critical: true, detail: "4h and 1d do not agree on a side." };
  }
  const want: Trend = ctx.side === "long" ? "up" : "down";
  const oppose: Trend = ctx.side === "long" ? "down" : "up";
  const four = ctx.trend4h;
  const day = ctx.trend1d;
  if (four === want && day === want) {
    return { id: "htf_trend", name: "Higher-timeframe trend", status: "pass", critical: true, detail: "4h and 1d both agree with the trade." };
  }
  if (four === oppose && day === oppose) {
    return { id: "htf_trend", name: "Higher-timeframe trend", status: "fail", critical: true, detail: "4h and 1d both point the other way." };
  }
  if (four === want || day === want) {
    return { id: "htf_trend", name: "Higher-timeframe trend", status: "warn", critical: true, detail: "Only one of the 4h and 1d agrees. The other is flat or opposed." };
  }
  return { id: "htf_trend", name: "Higher-timeframe trend", status: "fail", critical: true, detail: "Higher timeframes do not support this side." };
}

function structureCheck(ctx: PlaybookContext): Check {
  if (!ctx.side) {
    return { id: "structure", name: "Market structure", status: "warn", critical: false, detail: "No side, so structure is not confirmed." };
  }
  const want: Trend = ctx.side === "long" ? "up" : "down";
  const oppose: Trend = ctx.side === "long" ? "down" : "up";
  const eventAgrees =
    (ctx.side === "long" && (ctx.event1h === "bos_up" || ctx.event1h === "choch_up")) ||
    (ctx.side === "short" && (ctx.event1h === "bos_down" || ctx.event1h === "choch_down"));
  if (ctx.trend1h === want || eventAgrees) {
    const eventText = ctx.event1h ? ` ${labelEvent(ctx.event1h)}.` : ".";
    return {
      id: "structure",
      name: "Market structure",
      status: "pass",
      critical: false,
      detail: `1h structure ${ctx.trend1h === "up" ? "is printing higher highs and higher lows" : ctx.trend1h === "down" ? "is printing lower highs and lower lows" : "is mixed"}${eventText}`,
    };
  }
  if (ctx.trend1h === oppose) {
    return { id: "structure", name: "Market structure", status: "fail", critical: false, detail: "1h swings oppose the trade." };
  }
  return { id: "structure", name: "Market structure", status: "warn", critical: false, detail: "1h swings are overlapping. No clean BOS or CHoCH." };
}

function breakoutCheck(ctx: PlaybookContext): Check {
  if (ctx.onBreakoutCandle) {
    return {
      id: "breakout_candle",
      name: "Not the breakout candle",
      status: "fail",
      critical: true,
      detail: "The current candle is the one that broke the level. Stand aside.",
    };
  }
  return {
    id: "breakout_candle",
    name: "Not the breakout candle",
    status: "pass",
    critical: true,
    detail: "You are not entering on the breakout candle.",
  };
}

function retestCheck(ctx: PlaybookContext): Check {
  if (ctx.retestHeld) {
    return { id: "retest", name: "1m / 5m retest hold", status: "pass", critical: true, detail: ctx.retestDetail };
  }
  return {
    id: "retest",
    name: "1m / 5m retest hold",
    status: "fail",
    critical: true,
    detail: ctx.retestDetail || "No 1m or 5m candle has closed back holding the level.",
  };
}

function extensionCheck(ctx: PlaybookContext): Check {
  const ext = ctx.entryExtensionAtr ?? ctx.marketExtensionAtr;
  if (ext == null) {
    return { id: "extension", name: "Extension within 1 ATR", status: "warn", critical: true, detail: "No broken level to measure extension against." };
  }
  const text = `${ext.toFixed(2)} ATR from the level.`;
  if (ext < -0.3) {
    return { id: "extension", name: "Extension within 1 ATR", status: "fail", critical: true, detail: `Price lost the level (${text})` };
  }
  if (ext <= 1) {
    return { id: "extension", name: "Extension within 1 ATR", status: "pass", critical: true, detail: `The entry is ${text}` };
  }
  if (ext <= 1.5) {
    return { id: "extension", name: "Extension within 1 ATR", status: "warn", critical: true, detail: `Getting late. ${text}` };
  }
  return { id: "extension", name: "Extension within 1 ATR", status: "fail", critical: true, detail: `Too extended. ${text}` };
}

function stopCheck(ctx: PlaybookContext): Check {
  return {
    id: "stop",
    name: "Stop beyond the retest",
    status: ctx.side == null ? "warn" : ctx.stopStatus,
    critical: true,
    detail: ctx.stopDetail,
  };
}

function volumeCheck(ctx: PlaybookContext): Check {
  const ratio = ctx.volumeRatio;
  if (ratio == null) {
    return { id: "volume", name: "Volume confirmation", status: "warn", critical: false, detail: "Not enough volume history to compare." };
  }
  if (ratio >= 1.1) {
    return { id: "volume", name: "Volume confirmation", status: "pass", critical: false, detail: `Active candle volume is ${ratio.toFixed(2)}x the prior 20.` };
  }
  if (ratio >= 0.8) {
    return { id: "volume", name: "Volume confirmation", status: "warn", critical: false, detail: `Volume is only ${ratio.toFixed(2)}x average. Soft confirmation.` };
  }
  return { id: "volume", name: "Volume confirmation", status: "fail", critical: false, detail: `Volume is ${ratio.toFixed(2)}x average. The move lacks participation.` };
}

function fundingCheck(ctx: PlaybookContext): Check {
  const rate = ctx.fundingRate;
  const paying = ctx.side === "long" ? rate > 0.00003 : ctx.side === "short" ? rate < -0.00003 : Math.abs(rate) > 0.00005;
  const extreme = ctx.side === "long" ? rate > 0.0001 : ctx.side === "short" ? rate < -0.0001 : Math.abs(rate) > 0.0001;
  const hourly = `${(rate * 100).toFixed(4)}% per hour`;
  const detail = `Funding is ${hourly}. ${ctx.oiDetail}`;
  if (!ctx.side) return { id: "funding", name: "Funding and open interest", status: "warn", critical: false, detail };
  if (extreme) return { id: "funding", name: "Funding and open interest", status: "fail", critical: false, detail: `Crowded. ${detail}` };
  if (
    paying ||
    ctx.thinTape ||
    (ctx.side === "long" && ctx.fundingSlope > 0.00002) ||
    (ctx.side === "short" && ctx.fundingSlope < -0.00002)
  ) {
    const prefix = ctx.thinTape ? "Tape is thin. " : "Positioning is leaning with the crowd. ";
    return { id: "funding", name: "Funding and open interest", status: "warn", critical: false, detail: `${prefix}${detail}` };
  }
  return { id: "funding", name: "Funding and open interest", status: "pass", critical: false, detail };
}

function rrCheck(ctx: PlaybookContext): Check {
  if (ctx.netR == null) {
    return { id: "reward_risk", name: "Net reward to risk", status: ctx.rrStatus, critical: true, detail: "Entry, stop, and target are not all defined." };
  }
  const text = `Net R:R is ${ctx.netR.toFixed(2)} after the 0.09% round trip.`;
  if (ctx.netR >= 2) return { id: "reward_risk", name: "Net reward to risk", status: "pass", critical: true, detail: text };
  if (ctx.netR >= 1.5) return { id: "reward_risk", name: "Net reward to risk", status: "warn", critical: true, detail: `${text} Prefer at least 2.` };
  return { id: "reward_risk", name: "Net reward to risk", status: "fail", critical: true, detail: text };
}

function sessionCheck(ctx: PlaybookContext): Check {
  const detail = `${ctx.sessionLabel} session.`;
  if (ctx.sessionQuality === "best" || ctx.sessionQuality === "good") {
    return { id: "session", name: "IST session", status: "pass", critical: false, detail: `${detail} Liquidity is usable.` };
  }
  if (ctx.sessionQuality === "thin") {
    return { id: "session", name: "IST session", status: "warn", critical: false, detail: `${detail} Liquidity is thinner. Fakeouts are more common.` };
  }
  return {
    id: "session",
    name: "IST session",
    status: "fail",
    critical: false,
    detail: ctx.kind === "fx" ? `${detail} EUR is not worth trading outside London hours.` : `${detail} Dead zone. Spreads and wicks get messy.`,
  };
}

function volatilityCheck(ctx: PlaybookContext): Check {
  if (ctx.volRegime === "normal") {
    return { id: "volatility", name: "ATR regime", status: "pass", critical: false, detail: ctx.volDetail };
  }
  if (ctx.volRegime === "abnormal") {
    return { id: "volatility", name: "ATR regime", status: "fail", critical: false, detail: ctx.volDetail };
  }
  return { id: "volatility", name: "ATR regime", status: "warn", critical: false, detail: ctx.volDetail };
}

function correlationCheck(ctx: PlaybookContext): Check {
  if (ctx.isBtc) {
    return { id: "correlation", name: "BTC alignment", status: "pass", critical: false, detail: "This is BTC. It is the benchmark." };
  }
  if (ctx.kind === "fx") {
    return { id: "correlation", name: "BTC alignment", status: "pass", critical: false, detail: "EUR is an FX perp. BTC direction is not required." };
  }
  if (!ctx.side || ctx.btcTrend == null) {
    return { id: "correlation", name: "BTC alignment", status: "warn", critical: false, detail: "BTC 1h trend was not available." };
  }
  const want: Trend = ctx.side === "long" ? "up" : "down";
  if (ctx.btcTrend === want) {
    return { id: "correlation", name: "BTC alignment", status: "pass", critical: false, detail: "BTC 1h agrees with this alt." };
  }
  if (ctx.btcTrend === "range") {
    return { id: "correlation", name: "BTC alignment", status: "warn", critical: false, detail: "BTC 1h is ranging. The alt can diverge, but do not ignore a BTC impulse." };
  }
  return { id: "correlation", name: "BTC alignment", status: "fail", critical: false, detail: "BTC 1h opposes this alt. Alts usually follow that push." };
}

function labelEvent(event: string): string {
  if (event === "bos_up" || event === "bos_down") return "Break of structure is in the trade's direction";
  if (event === "choch_up" || event === "choch_down") return "Change of character is in the trade's direction";
  return event;
}

export function htfOpposes(side: Side | null, trend4h: Trend, trend1d: Trend): boolean {
  if (!side) return false;
  const oppose: Trend = side === "long" ? "down" : "up";
  return trend4h === oppose && trend1d === oppose;
}
