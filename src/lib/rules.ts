import { istDateKey } from "./session";
import type { Side } from "./types";

export type RuleProfile = {
  minConfluence: number;
  minAgreeingTimeframes: number;
  fallbackMinConfluence: number;
  fallbackMaxAtr: number;
  stopBufferAtr: number;
  minNetRR: number;
  riskPct: number;
  riskCapPct: number;
  maxOpenSignals: number;
  liqMultiple: number;
  extremeFunding: number;
  fundingBlackoutMinutes: number;
  newsBlackout: boolean;
  coolOffAfterLosses: number;
  dailyMaxLossPct: number;
  minPrice: number;
  equity: number;
  consecutiveLosses: number;
  todayPnlPct: number;
  todayKey: string;
};

export type RuleCheck = {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
};

export function defaultRules(now = Date.now()): RuleProfile {
  return {
    minConfluence: 75,
    minAgreeingTimeframes: 3,
    fallbackMinConfluence: 75,
    fallbackMaxAtr: 1,
    stopBufferAtr: 0.25,
    minNetRR: 2,
    riskPct: 1.5,
    riskCapPct: 5,
    maxOpenSignals: 2,
    liqMultiple: 2,
    extremeFunding: 0.0001,
    fundingBlackoutMinutes: 15,
    newsBlackout: false,
    coolOffAfterLosses: 2,
    dailyMaxLossPct: 6,
    minPrice: 0.01,
    equity: 1000,
    consecutiveLosses: 0,
    todayPnlPct: 0,
    todayKey: istDateKey(now),
  };
}

export function sanitizeRules(input: unknown, now = Date.now()): RuleProfile {
  const base = defaultRules(now);
  const source = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const num = (key: keyof RuleProfile, min: number, max: number) => {
    const value = Number(source[key]);
    if (!Number.isFinite(value)) return base[key] as number;
    return Math.min(max, Math.max(min, value));
  };
  const rules: RuleProfile = {
    minConfluence: num("minConfluence", 50, 95),
    minAgreeingTimeframes: Math.round(num("minAgreeingTimeframes", 1, 6)),
    fallbackMinConfluence: num("fallbackMinConfluence", 50, 95),
    fallbackMaxAtr: num("fallbackMaxAtr", 0.25, 2),
    stopBufferAtr: num("stopBufferAtr", 0.05, 1),
    minNetRR: num("minNetRR", 1, 5),
    riskPct: num("riskPct", 0.25, 5),
    riskCapPct: Math.min(5, num("riskCapPct", 0.5, 5)),
    maxOpenSignals: Math.round(num("maxOpenSignals", 1, 5)),
    liqMultiple: num("liqMultiple", 1.2, 5),
    extremeFunding: num("extremeFunding", 0.00002, 0.001),
    fundingBlackoutMinutes: Math.round(num("fundingBlackoutMinutes", 0, 30)),
    newsBlackout: Boolean(source.newsBlackout),
    coolOffAfterLosses: Math.round(num("coolOffAfterLosses", 1, 5)),
    dailyMaxLossPct: num("dailyMaxLossPct", 1, 20),
    minPrice: num("minPrice", 0, 1),
    equity: num("equity", 10, 100_000_000),
    consecutiveLosses: Math.round(num("consecutiveLosses", 0, 20)),
    todayPnlPct: num("todayPnlPct", -100, 100),
    todayKey: typeof source.todayKey === "string" && source.todayKey ? source.todayKey : base.todayKey,
  };
  if (rules.riskPct > rules.riskCapPct) rules.riskPct = rules.riskCapPct;
  if (rules.todayKey !== istDateKey(now)) {
    rules.todayPnlPct = 0;
    rules.todayKey = istDateKey(now);
  }
  return rules;
}

export type RuleContext = {
  confluence: number;
  agreeingTimeframes: number;
  htfSide: Side | null;
  idea: Side | null;
  onBreakoutCandle: boolean;
  retestHeld: boolean;
  extensionAtr: number | null;
  netR: number | null;
  stopReady: boolean;
  fundingRate: number;
  now: number;
  price: number;
  liqMultiple: number | null;
  openBeforeThis: number;
};

/** Bunty's rules win. A single hard failure forces NO-TRADE. */
export function evaluateRules(rules: RuleProfile, ctx: RuleContext): { pass: boolean; checks: RuleCheck[] } {
  const checks: RuleCheck[] = [];
  const idea = ctx.idea;
  const push = (id: string, name: string, pass: boolean, detail: string) => checks.push({ id, name, pass, detail });

  push(
    "price",
    "Minimum price",
    ctx.price >= rules.minPrice,
    ctx.price >= rules.minPrice ? `Price is ${ctx.price}.` : `Price is under $${rules.minPrice}. Skip it.`,
  );
  push(
    "daily_loss",
    "Daily loss limit",
    ctx && rules.todayPnlPct > -rules.dailyMaxLossPct,
    rules.todayPnlPct <= -rules.dailyMaxLossPct
      ? `Today is ${rules.todayPnlPct.toFixed(1)}%. Stop trading.`
      : `Today is ${rules.todayPnlPct.toFixed(1)}%, inside the ${rules.dailyMaxLossPct}% limit.`,
  );
  push(
    "cooloff",
    "Cool-off after losses",
    rules.consecutiveLosses < rules.coolOffAfterLosses,
    rules.consecutiveLosses >= rules.coolOffAfterLosses
      ? `${rules.consecutiveLosses} losses in a row. Cool off before the next idea.`
      : `${rules.consecutiveLosses} consecutive losses.`,
  );
  push(
    "martingale",
    "No martingale",
    true,
    "Size stays at the base risk. It does not increase after a loss.",
  );
  push(
    "news",
    "News window",
    !rules.newsBlackout,
    rules.newsBlackout
      ? "You marked a major news window. No new signal."
      : "No news blackout is switched on. This desk does not pull a news wire.",
  );
  const fundingGap = minutesFromFunding(ctx.now);
  push(
    "funding_time",
    "Funding time",
    fundingGap > rules.fundingBlackoutMinutes,
    fundingGap <= rules.fundingBlackoutMinutes
      ? `${fundingGap.toFixed(0)} min from hourly funding (top of the UTC hour, half past in IST). Stand down.`
      : `${fundingGap.toFixed(0)} min from funding.`,
  );
  const crowded =
    idea === "long"
      ? ctx.fundingRate > rules.extremeFunding
      : idea === "short"
        ? ctx.fundingRate < -rules.extremeFunding
        : false;
  push(
    "funding",
    "Funding not extreme",
    !crowded,
    crowded
      ? `Funding ${(ctx.fundingRate * 100).toFixed(4)}%/hour is extreme against the idea.`
      : `Funding ${(ctx.fundingRate * 100).toFixed(4)}%/hour is not extreme.`,
  );
  push(
    "htf",
    "Agrees with higher timeframe",
    Boolean(idea && ctx.htfSide && idea === ctx.htfSide),
    !ctx.htfSide ? "4h and 1d do not give a side." : idea === ctx.htfSide ? `Idea matches the ${ctx.htfSide} higher timeframe.` : "Idea fights the higher timeframe.",
  );
  push(
    "timeframes",
    "Three timeframes agree",
    ctx.agreeingTimeframes >= rules.minAgreeingTimeframes,
    `${ctx.agreeingTimeframes} timeframes agree with the higher-timeframe side. Need ${rules.minAgreeingTimeframes}.`,
  );
  push(
    "confluence",
    "Confluence",
    ctx.confluence >= rules.minConfluence,
    `Confluence is ${ctx.confluence.toFixed(0)}%. Need ${rules.minConfluence}%.`,
  );

  const withinAtr = ctx.extensionAtr != null && ctx.extensionAtr <= rules.fallbackMaxAtr && ctx.extensionAtr >= -0.05;
  const fallback =
    !ctx.retestHeld &&
    withinAtr &&
    ctx.confluence >= rules.fallbackMinConfluence &&
    ctx.agreeingTimeframes >= rules.minAgreeingTimeframes;
  const entryOk = ctx.retestHeld && !ctx.onBreakoutCandle ? true : fallback;
  push(
    "retest",
    "Retest, not the breakout candle",
    entryOk,
    ctx.retestHeld && !ctx.onBreakoutCandle
      ? "A retest candle closed holding the level."
      : fallback
        ? "Fallback market entry. Confluence is high enough and the break is within 1 ATR."
        : ctx.onBreakoutCandle
          ? "This is the breakout candle. Wait for a 1m or 5m close that holds the level."
          : "No retest close yet, and the fallback conditions are not both true.",
  );
  push(
    "stop",
    "Stop beyond structure",
    ctx.stopReady,
    ctx.stopReady
      ? `Stop is beyond the retest extreme plus ${rules.stopBufferAtr} ATR. It is not widened.`
      : "There is no structural extreme to hide the stop behind.",
  );
  push(
    "rr",
    "Minimum reward",
    ctx.netR != null && ctx.netR + 0.01 >= rules.minNetRR,
    ctx.netR == null ? "Reward to risk is not defined." : `Net R:R is ${ctx.netR.toFixed(2)} after fees. Need ${rules.minNetRR}.`,
  );
  push(
    "risk_cap",
    "Risk cap",
    rules.riskPct <= rules.riskCapPct && rules.riskCapPct <= 5,
    `Risk used is ${Math.min(rules.riskPct, rules.riskCapPct)}%. Hard cap is ${rules.riskCapPct}%.`,
  );
  const liqOk = ctx.liqMultiple == null ? false : ctx.liqMultiple + 1e-6 >= rules.liqMultiple;
  push(
    "liquidation",
    "Liquidation beyond the stop",
    liqOk,
    liqOk
      ? `Suggested leverage keeps liquidation about ${ctx.liqMultiple?.toFixed(1)}x the stop distance away.`
      : "No leverage keeps liquidation at least twice as far as the stop.",
  );
  push(
    "open_cap",
    "Max open signals",
    ctx.openBeforeThis < rules.maxOpenSignals,
    ctx.openBeforeThis < rules.maxOpenSignals
      ? `${ctx.openBeforeThis} signal(s) already active. Cap is ${rules.maxOpenSignals}.`
      : `Already ${ctx.openBeforeThis} active signals. Cap is ${rules.maxOpenSignals}.`,
  );

  return { pass: checks.every((check) => check.pass), checks };
}

export function minutesFromFunding(now: number): number {
  const date = new Date(now);
  const into = date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const untilNext = into === 0 ? 0 : 60 - into;
  return Math.min(into, untilNext);
}

export function tradingHalted(rules: RuleProfile): { halted: boolean; reason: string | null } {
  if (rules.todayPnlPct <= -rules.dailyMaxLossPct) {
    return {
      halted: true,
      reason: `STOP TRADING. Today is down ${Math.abs(rules.todayPnlPct).toFixed(1)}%, past the ${rules.dailyMaxLossPct}% daily limit.`,
    };
  }
  return { halted: false, reason: null };
}

/** Highest leverage that still keeps liquidation at least `multiple` stop-distances away, then capped at 10x. */
export function suggestLeverage(
  entry: number,
  stop: number,
  maxLeverage: number,
  multiple: number,
): { leverage: number; cap: number; distanceMultiple: number | null } {
  if (!(entry > 0) || !(maxLeverage >= 1) || !(Math.abs(entry - stop) > 0)) {
    return { leverage: 1, cap: 1, distanceMultiple: null };
  }
  const stopPct = Math.abs(entry - stop) / entry;
  const mmr = 1 / (2 * maxLeverage);
  const multipleAt = (leverage: number) => (1 / leverage - mmr) / stopPct;
  let cap = 1;
  for (let leverage = 1; leverage <= Math.floor(maxLeverage); leverage++) {
    if (multipleAt(leverage) + 1e-9 >= multiple) cap = leverage;
  }
  const leverage = Math.max(1, Math.min(10, cap));
  const distanceMultiple = multipleAt(leverage);
  if (distanceMultiple + 1e-9 < multiple) return { leverage: 1, cap, distanceMultiple };
  return { leverage, cap, distanceMultiple };
}
