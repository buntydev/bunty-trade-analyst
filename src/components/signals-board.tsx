"use client";

import { useEffect, useState } from "react";
import { HaltBanner } from "@/components/desk-panels";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import type { TradeSignal } from "@/lib/signals";

type Row = {
  symbol: string;
  mid: number | null;
  error: string | null;
  forecast: { bias: string; up: number; down: number } | null;
  calibration: { samples: number; winRate: number | null; avgR: number | null } | null;
  signals: TradeSignal[];
};

type Book = {
  updatedAt: number;
  halted: boolean;
  haltReason: string | null;
  disclaimer: string;
  rows: Row[];
};

export function SignalsBoard({ refreshMs = 60_000 }: { refreshMs?: number }) {
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [alerts, setAlerts] = useState(false);

  async function load() {
    try {
      if (process.env.NEXT_PUBLIC_DIRECT === "1") {
        const { scanHyperliquidDirect } = await import("@/lib/direct");
        setBook(await scanHyperliquidDirect());
        setError(null);
        return;
      }
      const response = await fetch("/api/signals", { cache: "no-store" });
      const body = (await response.json()) as Book & { error?: string };
      if (!response.ok) throw new Error(body.error || "The book did not load.");
      setBook(body);
      setError(null);
      notifyNew(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The book did not load.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), refreshMs);
    return () => clearInterval(id);
    // The poll is the feature. load closes over the latest alert flag via localStorage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshMs]);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium">Live book</h2>
          <p className="text-xs text-muted">Refreshes about once a minute. Two signals max. Predictions are not guaranteed.</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            if (typeof Notification === "undefined") return;
            const permission = await Notification.requestPermission();
            setAlerts(permission === "granted");
          }}
        >
          {alerts ? "Alerts on" : "Enable alerts"}
        </Button>
      </div>
      <HaltBanner reason={book?.haltReason} />
      {error ? <p className="text-sm text-avoid">{error}</p> : null}
      {loading && !book ? <p className="text-sm text-muted">Scanning BTC, ETH, SOL, XRP, HYPE, BNB, and EUR…</p> : null}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-card text-[11px] uppercase tracking-[0.14em] text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Market</th>
              <th className="px-3 py-2 font-medium">15m</th>
              <th className="px-3 py-2 font-medium">1h</th>
              <th className="px-3 py-2 font-medium">4h</th>
              <th className="px-3 py-2 font-medium">Lean</th>
              <th className="px-3 py-2 font-medium">Replay</th>
            </tr>
          </thead>
          <tbody>
            {book?.rows.map((row) => (
              <tr key={row.symbol} className="border-t border-border bg-card/70">
                <td className="px-3 py-2 font-mono">
                  {row.symbol}
                  <span className="mt-0.5 block text-[11px] text-muted">{row.mid == null ? row.error : formatPrice(row.mid)}</span>
                </td>
                {(["15m", "1h", "4h"] as const).map((timeframe) => {
                  const signal = row.signals.find((item) => item.timeframe === timeframe);
                  return (
                    <td key={timeframe} className="px-3 py-2">
                      <SignalPill signal={signal} />
                    </td>
                  );
                })}
                <td className="px-3 py-2 text-xs text-muted">
                  {row.forecast ? `${(row.forecast.up * 100).toFixed(0)}% up` : "—"}
                </td>
                <td className="px-3 py-2 text-xs text-muted">
                  {row.calibration && row.calibration.samples > 0
                    ? `${row.calibration.samples} · ${((row.calibration.winRate ?? 0) * 100).toFixed(0)}% · ${row.calibration.avgR?.toFixed(2)}R`
                    : "thin"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {book ? <p className="text-xs leading-5 text-muted">{book.disclaimer}</p> : null}
    </section>
  );
}

function SignalPill({ signal }: { signal: TradeSignal | undefined }) {
  if (!signal) return <span className="text-muted">—</span>;
  const tone = signal.action === "LONG" ? "text-take" : signal.action === "SHORT" ? "text-avoid" : "text-wait";
  return (
    <span className={`font-mono text-xs ${tone}`}>
      {signal.action}
      <span className="ml-2 text-muted">{signal.confidence}%</span>
    </span>
  );
}

function notifyNew(book: Book) {
  if (typeof window === "undefined" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const active = book.rows.flatMap((row) => row.signals).filter((signal) => signal.action !== "NO-TRADE");
  const key = "bunty-signal-ids";
  const previous = new Set(JSON.parse(localStorage.getItem(key) || "[]") as string[]);
  const next = active.map((signal) => signal.id);
  for (const signal of active) {
    if (previous.has(signal.id)) continue;
    new Notification(`${signal.symbol} ${signal.action}`, {
      body: `${signal.timeframe} confluence ${signal.confidence}%. Entry ${signal.entry ?? "—"}. Not a guarantee.`,
    });
  }
  localStorage.setItem(key, JSON.stringify(next));
}
