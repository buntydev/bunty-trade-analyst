"use client";

import { formatPrice } from "@/lib/format";
import type { DeskReport } from "@/lib/signals";

export function HaltBanner({ reason }: { reason: string | null | undefined }) {
  if (!reason) return null;
  return (
    <div className="rounded-lg border border-avoid bg-avoid/15 px-4 py-3">
      <p className="font-mono text-sm font-semibold tracking-wide text-avoid">STOP TRADING</p>
      <p className="mt-1 text-sm">{reason}</p>
    </div>
  );
}

export function ForecastCard({ desk }: { desk: DeskReport }) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted">Next move</p>
          <p className="mt-1 font-mono text-2xl">
            {desk.forecast.bias === "up" ? "Lean higher" : desk.forecast.bias === "down" ? "Lean lower" : "No lean"}
            <span className="ml-3 text-base text-muted">
              {(desk.forecast.up * 100).toFixed(0)}% up · {(desk.forecast.down * 100).toFixed(0)}% down
            </span>
          </p>
        </div>
        <p className="max-w-xl text-xs leading-5 text-muted">{desk.forecast.disclaimer}</p>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {desk.forecast.horizons.map((horizon) => (
          <div key={horizon.horizon} className="rounded-md border border-border bg-card-2 px-3 py-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">Next {horizon.horizon}</p>
            <p className="mt-1 font-mono text-sm">
              {formatPrice(horizon.low)} – {formatPrice(horizon.high)}
            </p>
            <p className="mt-1 text-xs text-muted">Expected range, not a target.</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-5 text-muted">
        Calibration on {desk.calibration.timeframe}:{" "}
        {desk.calibration.samples === 0
          ? "not enough bars."
          : `${desk.calibration.samples} retests, win rate ${((desk.calibration.winRate ?? 0) * 100).toFixed(0)}%, average R ${desk.calibration.avgR?.toFixed(2) ?? "—"}.`}{" "}
        {desk.calibration.note}
        {desk.kellyCap != null ? ` Quarter-Kelly ceiling from that sample is ${(desk.kellyCap * 100).toFixed(1)}% and does not raise the default risk.` : ""}
      </p>
    </section>
  );
}

export function SignalCards({ desk }: { desk: DeskReport }) {
  return (
    <section className="grid gap-3 lg:grid-cols-3">
      {desk.signals.map((signal) => (
        <article key={signal.id} className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">{signal.timeframe}</p>
            <p className={`font-mono text-lg ${signal.action === "LONG" ? "text-take" : signal.action === "SHORT" ? "text-avoid" : "text-wait"}`}>
              {signal.action}
            </p>
          </div>
          <p className="mt-1 text-sm text-muted">Confluence {signal.confidence}%. Not a win probability. {signal.agreeingTimeframes} timeframes agree.</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-xs">
            <Line label="Entry" value={formatPrice(signal.entry)} />
            <Line label="Stop" value={formatPrice(signal.stop)} />
            <Line label="TP1" value={formatPrice(signal.tp1)} />
            <Line label="TP2" value={formatPrice(signal.tp2)} />
            <Line label="Net R" value={signal.rr == null ? "—" : signal.rr.toFixed(2)} />
            <Line label="Lev cap" value={signal.leverage == null ? "—" : `${signal.leverage}x`} />
          </dl>
          <ul className="mt-3 space-y-1 text-xs leading-5 text-muted">
            {signal.why.slice(0, 2).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <ul className="mt-3 max-h-40 space-y-1 overflow-auto text-[11px]">
            {signal.rules.map((rule) => (
              <li key={rule.id} className={rule.pass ? "text-take" : "text-avoid"}>
                {rule.pass ? "Pass" : "Fail"} · {rule.name}
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}

export function KnowledgeList({ desk }: { desk: DeskReport }) {
  const rows = desk.knowledge.filter((item) => item.weight > 0).slice(0, 8);
  return (
    <section className="rounded-lg border border-border bg-card">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-medium">Why the tape leans this way</h2>
        <p className="mt-1 text-xs text-muted">Each line is a detector. Bunty&apos;s rules still override the whole stack.</p>
      </div>
      <ul>
        {rows.map((item) => (
          <li key={item.id} className="grid gap-1 border-b border-border/70 px-4 py-3 last:border-b-0 sm:grid-cols-[160px_minmax(0,1fr)]">
            <span className="text-sm">{item.concept}</span>
            <span className="text-sm leading-5 text-muted">{item.why}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
