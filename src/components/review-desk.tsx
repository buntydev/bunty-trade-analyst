"use client";

import { useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { formatPct, formatPrice, formatUsd } from "@/lib/format";
import { parseTrades, reviewTrades, type ReviewReport } from "@/lib/review";

const SAMPLE = `symbol,side,entry,exit,stop,target,qty,leverage,time,notes
BTC,long,60000,62400,58800,64800,0.05,8,2026-11-20T14:30:00Z,retest held
BTC,long,61000,59800,59400,64200,0.04,10,2026-11-20T16:10:00Z,stopped
ETH,long,3200,3000,3100,3500,1,10,2026-11-21T09:00:00Z,held past the stop
xyz:EUR,long,1.0940,1.0945,1.0932,1.0960,5000,50,2026-11-21T11:05:00Z,five pip scalp
SOL,long,140,142,,,2,8,2026-11-22T15:00:00Z,no plan
XRP,short,1.40,1.48,1.32,1.20,200,8,2026-11-23T18:00:00Z,
XRP,short,1.42,1.50,1.34,1.22,200,8,2026-11-23T18:40:00Z,
XRP,short,1.45,1.55,1.36,1.24,200,8,2026-11-23T19:20:00Z,third loss
`;

export function ReviewDesk() {
  const [text, setText] = useState(SAMPLE);
  const [report, setReport] = useState<ReviewReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  function run(source = text) {
    try {
      const trades = parseTrades(source);
      if (!trades.length) throw new Error("That file has no trades.");
      setReport(reviewTrades(trades));
      setError(null);
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : "Could not read that list.");
    }
  }

  return (
    <div className="min-h-full">
      <SiteHeader active="review" />
      <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6">
        <section className="rounded-lg border border-border bg-card p-4">
          <h1 className="text-lg font-semibold">Closed trades</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            Paste CSV or JSON. Required columns are symbol, side, entry, and exit. Stop, target, qty, leverage, and time let the desk tag the playbook mistakes.
          </p>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            spellCheck={false}
            className="mt-3 h-48 w-full rounded-md border border-border bg-card-2 p-3 font-mono text-xs leading-5 outline-none focus:border-accent"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" onClick={() => run()}>
              Review
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setText(SAMPLE);
                run(SAMPLE);
              }}
            >
              Load sample
            </Button>
            <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 text-sm hover:bg-white/5">
              Import file
              <input
                type="file"
                accept=".csv,.json,text/csv,application/json"
                className="sr-only"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const contents = await file.text();
                  setText(contents);
                  run(contents);
                }}
              />
            </label>
          </div>
          {error ? <p className="mt-3 text-sm text-avoid">{error}</p> : null}
        </section>

        {report ? <ReportView report={report} /> : <Empty onSample={() => run(SAMPLE)} />}
      </main>
    </div>
  );
}

function Empty({ onSample }: { onSample: () => void }) {
  return (
    <section className="rounded-lg border border-dashed border-border px-4 py-10 text-center">
      <p className="text-sm text-muted">No review yet. The sample list includes a fee-killed EUR scalp and a revenge streak.</p>
      <Button className="mt-4" variant="outline" onClick={onSample}>
        Review the sample
      </Button>
    </section>
  );
}

function ReportView({ report }: { report: ReviewReport }) {
  return (
    <>
      <section className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        <Metric label="Trades" value={String(report.trades)} />
        <Metric label="Win rate" value={report.winRate == null ? "—" : formatPct(report.winRate * 100, 1)} />
        <Metric label="Avg R" value={report.avgR == null ? "—" : report.avgR.toFixed(2)} />
        <Metric label="Expectancy R" value={report.expectancyR == null ? "—" : report.expectancyR.toFixed(2)} />
        <Metric label="Expectancy $" value={formatUsd(report.expectancyUsd)} />
        <Metric label="Profit factor" value={report.profitFactor == null ? "—" : report.profitFactor.toFixed(2)} />
      </section>
      <p className="text-xs text-muted">
        {report.wins} wins · {report.losses} losses · {report.scratches} scratches. Avg R is the price move divided by the stop. Expectancy R weights the average winning R and the average losing R by how often each happens.
      </p>
      <section className="flex flex-wrap gap-2">
        {report.mistakes.length ? (
          report.mistakes.map((mistake) => (
            <span key={mistake.id} className="rounded-full border border-avoid/40 px-3 py-1 text-xs text-avoid">
              {mistake.label} · {mistake.count}
            </span>
          ))
        ) : (
          <span className="text-sm text-take">No playbook tags on this list.</span>
        )}
      </section>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-card text-[11px] uppercase tracking-[0.14em] text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Market</th>
              <th className="px-3 py-2 font-medium">Side</th>
              <th className="px-3 py-2 font-medium">Entry</th>
              <th className="px-3 py-2 font-medium">Exit</th>
              <th className="px-3 py-2 font-medium">R</th>
              <th className="px-3 py-2 font-medium">Net</th>
              <th className="px-3 py-2 font-medium">Result</th>
              <th className="px-3 py-2 font-medium">Tags</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row, index) => (
              <tr key={`${row.symbol}-${row.time}-${index}`} className="border-t border-border bg-card/60">
                <td className="px-3 py-2 font-mono">{row.symbol}</td>
                <td className="px-3 py-2">{row.side}</td>
                <td className="px-3 py-2 font-mono">{formatPrice(row.entry)}</td>
                <td className="px-3 py-2 font-mono">{formatPrice(row.exit)}</td>
                <td className="px-3 py-2 font-mono">{row.rMultiple == null ? "—" : row.rMultiple.toFixed(2)}</td>
                <td className="px-3 py-2 font-mono">{formatUsd(row.netUsd)}</td>
                <td className={`px-3 py-2 ${row.result === "win" ? "text-take" : row.result === "loss" ? "text-avoid" : "text-wait"}`}>{row.result}</td>
                <td className="px-3 py-2 text-xs text-muted">{row.mistakes.map((mistake) => mistake.label).join(" · ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-3">
      <p className="text-[11px] uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="mt-1 font-mono text-xl">{value}</p>
    </div>
  );
}
