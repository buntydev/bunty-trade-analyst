import { formatPrice } from "./format";
import type { MarketKind, Side, Trend, Verdict } from "./types";

export function writeReasoning(args: {
  symbol: string;
  side: Side | null;
  trend4h: Trend;
  trend1d: Trend;
  trend1h: Trend;
  setupNote: string;
  entry: number | null;
  stop: number | null;
  target: number | null;
  netR: number | null;
  sessionLabel: string;
  path: "retest" | "fallback" | "none";
  headline: string;
  verdict: Verdict;
  kind: MarketKind;
}): string[] {
  const lines = [
    `${args.symbol} is ${trendWord(args.trend4h)} on the 4h and ${trendWord(args.trend1d)} on the 1d.`,
    args.setupNote,
  ];
  const want = args.side === "long" ? "up" : args.side === "short" ? "down" : null;
  if (want && args.trend1h !== "range" && args.trend1h !== want) {
    lines.push(`The 1h is ${trendWord(args.trend1h)}, so the lower timeframe is not confirming.`);
  }
  if (args.side && args.entry != null && args.stop != null && args.target != null) {
    const word = args.side === "long" ? "Long" : "Short";
    lines.push(`${word} ${formatPrice(args.entry)}, stop ${formatPrice(args.stop)}, target ${formatPrice(args.target)}.`);
  }
  if (args.netR != null) {
    lines.push(`Net reward is ${args.netR.toFixed(2)}R after the 0.09% round trip.`);
  }
  lines.push(`${args.sessionLabel} session, clocked in IST.`);
  if (args.path === "fallback") {
    lines.push("This is the fallback market entry. The preferred entry is still a closed retest.");
  }
  if (args.kind === "fx") {
    lines.push("EUR at high leverage looks big on margin and small on price. Price has to clear the fee.");
  }
  lines.push(args.headline);
  return lines.slice(0, 7);
}

function trendWord(trend: Trend): string {
  if (trend === "up") return "pointing up";
  if (trend === "down") return "pointing down";
  return "choppy";
}
