import { loadMarket } from "./hyperliquid";
import { loadLighterMarket } from "./lighter";
import { buildAnalysis, narrativeSummary, type Analysis } from "./model";
import { writeNarrative } from "./narrative";
import { loadRules } from "./rules-store";
import { buildDesk, type DeskReport } from "./signals";
import type { AnalyzeInput } from "./types";

export type LiveAnalysis = Analysis & DeskReport;

export async function analyzeSymbol(input: AnalyzeInput): Promise<LiveAnalysis> {
  const symbol = input.symbol?.trim();
  if (!symbol) throw new Error("Pick a symbol. BTC is a good start.");
  const venue = input.venue === "lighter" ? "lighter" : "hyperliquid";
  const [data, rules] = await Promise.all([
    venue === "lighter" ? loadLighterMarket(symbol) : loadMarket(symbol),
    loadRules(),
  ]);
  const sized = { ...input, symbol: data.symbol, equity: input.equity ?? rules.equity, riskPct: input.riskPct ?? rules.riskPct };
  const analysis = buildAnalysis(sized, data);
  const desk = buildDesk(data, rules);
  const narrative = await writeNarrative({
    ...narrativeSummary(analysis),
    forecast: desk.forecast,
    signals: desk.signals.map((signal) => ({
      timeframe: signal.timeframe,
      action: signal.action,
      confidence: signal.confidence,
      rr: signal.rr,
    })),
    disclaimer: desk.forecast.disclaimer,
  });
  return { ...analysis, ...desk, narrative };
}

export type { Analysis };
