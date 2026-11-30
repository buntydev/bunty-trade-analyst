import { readFileSync } from "node:fs";
import { analyzeSymbol } from "./lib/analyze";
import { formatPrice, formatUsd } from "./lib/format";
import type { LiveAnalysis } from "./lib/analyze";
import { parseTrades, reviewTrades, type ReviewReport } from "./lib/review";
import type { Side } from "./lib/types";

const args = process.argv.slice(2);

async function main() {
  const command = args[0];
  if (!command || command === "help" || command === "--help") {
    printHelp();
    return;
  }
  if (command === "review") {
    const file = args.slice(1).find((arg) => !arg.startsWith("--"));
    if (!file) {
      console.error("Add a CSV or JSON file. Example: npx tsx src/cli.ts review examples/trades.csv");
      process.exit(1);
    }
    printReview(reviewTrades(parseTrades(readFileSync(file, "utf8"))));
    return;
  }
  const symbol = command === "analyze" ? args.slice(1).find((arg) => !arg.startsWith("--")) : command;
  if (!symbol || symbol.startsWith("--")) {
    printHelp();
    process.exit(1);
  }
  const side = flag("side");
  const analysis = await analyzeSymbol({
    symbol,
    side: side === "long" || side === "short" ? (side as Side) : null,
    entry: num("entry"),
    stop: num("stop"),
    target: num("target"),
    equity: num("equity") ?? undefined,
    riskPct: num("risk") ?? undefined,
    leverage: num("leverage") ?? undefined,
  });
  printAnalysis(analysis);
}

function printAnalysis(analysis: LiveAnalysis) {
  const change = analysis.changePct == null ? "" : `  ${analysis.changePct >= 0 ? "+" : ""}${analysis.changePct.toFixed(2)}%`;
  console.log("");
  console.log("BUNTY TRADE ANALYST");
  console.log(`${analysis.symbol}  ${formatPrice(analysis.mid)}${change}  ${analysis.clock}`);
  console.log(`${analysis.verdict}  ${analysis.path}  checklist ${analysis.score.percent}%  (${analysis.score.pass} pass, ${analysis.score.warn} warn, ${analysis.score.fail} fail)`);
  console.log("");
  for (const line of analysis.reasoning) console.log(line);
  if (analysis.forecast) {
    console.log("");
    console.log(
      `Lean ${analysis.forecast.bias}  ${(analysis.forecast.up * 100).toFixed(0)}% up / ${(analysis.forecast.down * 100).toFixed(0)}% down`,
    );
    for (const horizon of analysis.forecast.horizons) {
      console.log(`  ${horizon.horizon.padEnd(4)} ${formatPrice(horizon.low)} to ${formatPrice(horizon.high)}`);
    }
    const cal = analysis.calibration;
    console.log(
      cal.samples
        ? `Replay ${cal.samples} trades, win rate ${((cal.winRate ?? 0) * 100).toFixed(0)}%, avg R ${cal.avgR?.toFixed(2)}`
        : "Replay sample is empty.",
    );
    console.log(analysis.forecast.disclaimer);
    for (const signal of analysis.signals) {
      const failed = signal.rules.filter((rule) => !rule.pass).map((rule) => rule.name);
      console.log(`${signal.timeframe.padEnd(3)} ${signal.action.padEnd(8)} ${signal.confidence}%  ${failed.length ? `blocked: ${failed.join(", ")}` : "rules cleared"}`);
    }
  }
  if (analysis.narrative) {
    console.log("");
    console.log(analysis.narrative);
  }
  console.log("");
  console.log(`Side    ${analysis.side ?? "—"}`);
  console.log(`Entry   ${formatPrice(analysis.plan.entry)}`);
  console.log(`Stop    ${formatPrice(analysis.plan.stop)}`);
  for (const target of analysis.plan.targets) {
    console.log(`${target.label}      ${formatPrice(target.price)}${target.netR != null ? `   ${target.netR.toFixed(2)}R net` : ""}`);
  }
  if (analysis.risk) {
    console.log(`Size    ${analysis.risk.qty.toFixed(analysis.szDecimals)}   notional ${formatUsd(analysis.risk.notional)}`);
    console.log(`Risk    ${formatUsd(analysis.risk.actualRiskUsd)} (${analysis.risk.actualRiskPct.toFixed(2)}%) at ${analysis.risk.leverage}x`);
    console.log(`Liq     ${formatPrice(analysis.risk.liquidation)}   fees ${formatUsd(analysis.risk.feeUsd)}`);
    console.log(`Net     ${formatUsd(analysis.risk.netTargetUsd)} at target, ${formatUsd(-analysis.risk.netLossUsd)} at stop`);
  }
  console.log("");
  console.log(`${analysis.market.sessionLabel}. Funding ${(analysis.market.funding * 100).toFixed(4)}%/hour. 5m ATR ${formatPrice(analysis.market.atr)}.`);
  console.log("");
  for (const check of analysis.checks) {
    const mark = check.status === "pass" ? "PASS" : check.status === "fail" ? "FAIL" : "WARN";
    console.log(`${mark.padEnd(4)}  ${check.name}`);
    console.log(`      ${check.detail}`);
  }
  console.log("");
}

function printReview(report: ReviewReport) {
  console.log("");
  console.log("BUNTY TRADE REVIEW");
  console.log(`Trades ${report.trades}   wins ${report.wins}   losses ${report.losses}   scratches ${report.scratches}`);
  console.log(`Win rate ${report.winRate == null ? "—" : `${(report.winRate * 100).toFixed(1)}%`}`);
  console.log(`Avg R ${report.avgR == null ? "—" : report.avgR.toFixed(2)}   expectancy R ${report.expectancyR == null ? "—" : report.expectancyR.toFixed(2)}`);
  console.log(`Expectancy USD ${formatUsd(report.expectancyUsd)}   profit factor ${report.profitFactor == null ? "—" : report.profitFactor.toFixed(2)}`);
  console.log("");
  if (!report.mistakes.length) console.log("No playbook tags.");
  for (const mistake of report.mistakes) console.log(`${mistake.count}  ${mistake.label}`);
  console.log("");
  for (const row of report.rows) {
    const tags = row.mistakes.map((mistake) => mistake.label).join("; ") || "clean";
    console.log(`${row.result.toUpperCase().padEnd(7)} ${row.symbol.padEnd(10)} ${row.side.padEnd(5)} R ${row.rMultiple == null ? "  —" : row.rMultiple.toFixed(2).padStart(5)}  ${tags}`);
  }
  console.log("");
}

function flag(name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return args[index + 1];
}

function num(name: string): number | null {
  const raw = flag(name);
  if (raw == null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function printHelp() {
  console.log(`Bunty Trade Analyst

  npx tsx src/cli.ts analyze BTC
  npx tsx src/cli.ts analyze xyz:EUR --side long --entry 1.094 --stop 1.092 --target 1.10 --equity 1000 --risk 5 --leverage 20
  npx tsx src/cli.ts review examples/trades.csv

The browser app is: npm start
Then open http://localhost:4317
`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
