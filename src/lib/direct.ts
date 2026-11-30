import { loadMarket } from "./hyperliquid";
import { listLighterMarkets, loadLighterMarket } from "./lighter";
import { buildAnalysis } from "./model";
import { defaultRules, sanitizeRules, type RuleProfile } from "./rules";
import { buildDesk, capOpenSignals, type DeskReport } from "./signals";
import { WATCHLIST } from "./symbols";
import type { AnalyzeInput } from "./types";
import type { LiveAnalysis } from "./analyze";

export const DIRECT_DATA = process.env.NEXT_PUBLIC_DIRECT === "1";

const RULES_KEY = "bunty-rules";

export function loadLocalRules(): RuleProfile {
  if (typeof window === "undefined") return defaultRules();
  try {
    const raw = window.localStorage.getItem(RULES_KEY);
    if (!raw) return defaultRules();
    return sanitizeRules(JSON.parse(raw));
  } catch {
    return defaultRules();
  }
}

export function saveLocalRules(input: unknown): RuleProfile {
  const rules = sanitizeRules(input);
  if (typeof window !== "undefined") window.localStorage.setItem(RULES_KEY, JSON.stringify(rules));
  return rules;
}

/** Analysis against the public exchange APIs. No app server and no secrets. */
export async function analyzeDirect(input: AnalyzeInput): Promise<LiveAnalysis> {
  const symbol = input.symbol?.trim();
  if (!symbol) throw new Error("Pick a symbol. BTC is a good start.");
  const venue = input.venue === "lighter" ? "lighter" : "hyperliquid";
  const rules = loadLocalRules();
  const data = venue === "lighter" ? await loadLighterMarket(symbol) : await loadMarket(symbol);
  const analysis = buildAnalysis(
    {
      ...input,
      symbol: data.symbol,
      equity: input.equity ?? rules.equity,
      riskPct: input.riskPct ?? rules.riskPct,
    },
    data,
  );
  const desk = buildDesk(data, { ...rules, equity: input.equity ?? rules.equity, riskPct: input.riskPct ?? rules.riskPct });
  return { ...analysis, ...desk, narrative: null };
}

export async function scanHyperliquidDirect(): Promise<{
  updatedAt: number;
  halted: boolean;
  haltReason: string | null;
  disclaimer: string;
  rows: Array<{
    symbol: string;
    mid: number | null;
    error: string | null;
    forecast: DeskReport["forecast"] | null;
    calibration: DeskReport["calibration"] | null;
    signals: DeskReport["signals"];
  }>;
}> {
  const rules = loadLocalRules();
  const rows = [];
  for (const item of WATCHLIST) {
    try {
      const data = await loadMarket(item.symbol);
      const desk = buildDesk(data, rules);
      rows.push({
        symbol: data.symbol,
        mid: data.mid,
        error: null,
        forecast: desk.forecast,
        calibration: desk.calibration,
        signals: desk.signals,
      });
    } catch (error) {
      rows.push({
        symbol: item.symbol,
        mid: null,
        error: error instanceof Error ? error.message : "No tape.",
        forecast: null,
        calibration: null,
        signals: [],
      });
    }
  }
  const signals = capOpenSignals(
    rows.flatMap((row) => row.signals),
    rules.maxOpenSignals,
  );
  return {
    updatedAt: Date.now(),
    halted: rules.todayPnlPct <= -rules.dailyMaxLossPct,
    haltReason:
      rules.todayPnlPct <= -rules.dailyMaxLossPct
        ? `STOP TRADING. Today is down ${Math.abs(rules.todayPnlPct).toFixed(1)}%.`
        : null,
    disclaimer: "Signals are read from the public exchange APIs on this phone. They are not guaranteed.",
    rows: rows.map((row) => ({ ...row, signals: signals.filter((signal) => signal.symbol === row.symbol) })),
  };
}

export { listLighterMarkets };
