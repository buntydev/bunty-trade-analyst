import { NextResponse } from "next/server";
import { loadMarket } from "@/lib/hyperliquid";
import { loadRules } from "@/lib/rules-store";
import { capOpenSignals, buildDesk, type DeskReport, type TradeSignal } from "@/lib/signals";
import { WATCHLIST } from "@/lib/symbols";

type Row = {
  symbol: string;
  mid: number | null;
  error: string | null;
  forecast: DeskReport["forecast"] | null;
  calibration: DeskReport["calibration"] | null;
  signals: TradeSignal[];
};

let cache: { at: number; body: unknown } | null = null;

export async function GET() {
  if (cache && Date.now() - cache.at < 45_000) return NextResponse.json(cache.body);
  const rules = await loadRules();
  const rows: Row[] = [];
  const queue = [...WATCHLIST];
  const workers = Array.from({ length: 2 }, async () => {
    while (queue.length) {
      const item = queue.shift();
      if (!item) return;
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
  });
  await Promise.all(workers);
  rows.sort((a, b) => a.symbol.localeCompare(b.symbol));
  const signals = capOpenSignals(
    rows.flatMap((row) => row.signals),
    rules.maxOpenSignals,
  );
  const body = {
    updatedAt: Date.now(),
    halted: rules.todayPnlPct <= -rules.dailyMaxLossPct,
    haltReason:
      rules.todayPnlPct <= -rules.dailyMaxLossPct
        ? `STOP TRADING. Today is down ${Math.abs(rules.todayPnlPct).toFixed(1)}%, past the ${rules.dailyMaxLossPct}% limit.`
        : null,
    rules,
    rows: rows.map((row) => ({ ...row, signals: signals.filter((signal) => signal.symbol === row.symbol) })),
    disclaimer:
      "Signals are probabilistic. A LONG or SHORT means the rules cleared. It does not mean the trade will work.",
  };
  cache = { at: Date.now(), body };
  return NextResponse.json(body);
}
