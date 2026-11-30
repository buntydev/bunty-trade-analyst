"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccountsPanel } from "@/components/accounts-panel";
import { ChartPanel } from "@/components/chart-panel";
import { ForecastCard, HaltBanner, KnowledgeList, SignalCards } from "@/components/desk-panels";
import { SignalsBoard } from "@/components/signals-board";
import { useLiveTape } from "@/components/use-live-tape";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCompactUsd, formatPct, formatPrice, formatQty, formatUsd } from "@/lib/format";
import type { Analysis } from "@/lib/model";
import type { DeskReport } from "@/lib/signals";

type Live = Analysis & Partial<DeskReport>;
import type { LighterMarket } from "@/lib/lighter";
import { WATCHLIST } from "@/lib/symbols";
import { TIMEFRAMES, type Side, type Timeframe, type Venue } from "@/lib/types";

type FormState = {
  side: "" | Side;
  entry: string;
  stop: string;
  target: string;
  equity: string;
  riskPct: string;
  leverage: string;
};

const EMPTY: FormState = { side: "", entry: "", stop: "", target: "", equity: "1000", riskPct: "1.5", leverage: "10" };

export function Dashboard() {
  const [venue, setVenue] = useState<Venue>("hyperliquid");
  const [lighterMarkets, setLighterMarkets] = useState<LighterMarket[]>([]);
  const [symbol, setSymbol] = useState("BTC");
  const [form, setForm] = useState<FormState>(EMPTY);
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [analysis, setAnalysis] = useState<Live | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function run(nextSymbol = symbol, nextForm = form, nextVenue = venue) {
    setLoading(true);
    setError(null);
    try {
      if (process.env.NEXT_PUBLIC_DIRECT === "1") {
        const { analyzeDirect } = await import("@/lib/direct");
        const body = await analyzeDirect({
          symbol: nextSymbol,
          venue: nextVenue,
          side: nextForm.side || null,
          entry: blankNumber(nextForm.entry),
          stop: blankNumber(nextForm.stop),
          target: blankNumber(nextForm.target),
          equity: blankNumber(nextForm.equity) ?? undefined,
          riskPct: blankNumber(nextForm.riskPct) ?? undefined,
          leverage: blankNumber(nextForm.leverage) ?? undefined,
        });
        setAnalysis(body);
        return;
      }
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: nextSymbol,
          venue: nextVenue,
          side: nextForm.side || null,
          entry: blankNumber(nextForm.entry),
          stop: blankNumber(nextForm.stop),
          target: blankNumber(nextForm.target),
          equity: blankNumber(nextForm.equity),
          riskPct: blankNumber(nextForm.riskPct),
          leverage: blankNumber(nextForm.leverage),
        }),
      });
      const body = (await response.json()) as Live & { error?: string };
      if (!response.ok) throw new Error(body.error || "Hyperliquid did not answer.");
      setAnalysis(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setLoading(false);
    }
  }

  const lighterMarket = lighterMarkets.find((market) => market.symbol === symbol) ?? null;
  const tape = useLiveTape({
    venue,
    coin: symbol,
    marketId: lighterMarket?.marketId ?? null,
    interval: timeframe,
    dex: symbol.startsWith("xyz:") ? "xyz" : null,
  });
  const formRef = useRef(form);
  const symbolRef = useRef(symbol);
  const venueRef = useRef(venue);
  const runRef = useRef(run);
  venueRef.current = venue;
  formRef.current = form;
  symbolRef.current = symbol;
  runRef.current = run;

  useEffect(() => {
    if (venue !== "lighter") return;
    const load = process.env.NEXT_PUBLIC_DIRECT === "1"
      ? import("@/lib/lighter").then(({ listLighterMarkets }) => listLighterMarkets())
      : fetch("/api/lighter/markets")
          .then((response) => response.json())
          .then((body: { markets?: LighterMarket[] }) => body.markets ?? []);
    void load.then((markets) => setLighterMarkets(markets)).catch(() => setLighterMarkets([]));
  }, [venue]);

  useEffect(() => {
    if (tape.closes === 0) return;
    const timer = setTimeout(() => void runRef.current(symbolRef.current, formRef.current, venueRef.current), 800);
    return () => clearTimeout(timer);
  }, [tape.closes]);

  useEffect(() => {
    void run("BTC", EMPTY);
    // First paint is BTC at the default risk. Later runs are explicit clicks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function choose(next: string) {
    const cleared = { ...form, side: "" as const, entry: "", stop: "", target: "" };
    setSymbol(next);
    setForm(cleared);
    void run(next, cleared);
  }

  return (
    <div className="min-h-full">
      <SiteHeader active="analyze" />
      <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {(["hyperliquid", "lighter"] as Venue[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setVenue(item);
                setSymbol("BTC");
                const cleared = { ...form, side: "" as const, entry: "", stop: "", target: "" };
                setForm(cleared);
                void run("BTC", cleared, item);
              }}
              className={`rounded-md border px-3 py-1.5 text-sm ${venue === item ? "border-accent text-accent" : "border-border text-muted"}`}
            >
              {item === "hyperliquid" ? "Hyperliquid" : "Lighter"}
            </button>
          ))}
          <span className="inline-flex items-center gap-2 font-mono text-xs text-muted">
            <span className={`h-2 w-2 rounded-full ${tape.status === "live" ? "bg-take" : tape.status === "offline" ? "bg-avoid" : "bg-wait"}`} />
            {tape.status === "live" ? "Live" : tape.status === "offline" ? "Offline" : "Connecting"}
          </span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {venue === "lighter" ? (
            <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
              <span className="text-[11px] uppercase tracking-[0.14em] text-muted">Lighter market</span>
              <select
                value={symbol}
                onChange={(event) => choose(event.target.value)}
                className="h-9 rounded-md border border-border bg-card-2 px-2 text-sm"
              >
                {lighterMarkets.length === 0 ? <option value={symbol}>Loading markets…</option> : null}
                {lighterMarkets.map((market) => (
                  <option key={market.marketId} value={market.symbol}>
                    {market.symbol}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {venue === "hyperliquid"
            ? WATCHLIST.map((item) => (
            <button
              key={item.symbol}
              type="button"
              onClick={() => choose(item.symbol)}
              className={`shrink-0 rounded-md border px-3 py-1.5 font-mono text-sm ${
                symbol === item.symbol ? "border-accent bg-accent/15 text-accent" : "border-border text-muted hover:text-foreground"
              }`}
            >
              {item.label}
              {item.kind === "fx" ? <span className="ml-1 text-[10px] tracking-wider">FX</span> : null}
            </button>
          ))
            : null}
        </div>

        {error ? (
          <div className="rounded-lg border border-avoid/40 bg-avoid/10 px-4 py-3 text-sm">
            <p className="font-medium text-avoid">The tape did not load.</p>
            <p className="mt-1 text-foreground/80">{error}</p>
            <Button className="mt-3" size="sm" onClick={() => void run()}>
              Try again
            </Button>
          </div>
        ) : null}

        <section className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.86fr)]">
          <div className="order-2 self-start overflow-hidden rounded-lg border border-border bg-card lg:order-1">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border px-4 py-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">
                  {analysis?.symbol ?? symbol}
                  {analysis?.isolatedOnly ? " · isolated" : ""} · {venue === "lighter" ? "Lighter" : "Hyperliquid"} perp
                </p>
                <p className="mt-1 font-mono text-2xl">
                  {formatPrice(tape.mid ?? analysis?.mid ?? null)}
                  {analysis?.changePct != null ? (
                    <span className={`ml-2 text-sm ${analysis.changePct >= 0 ? "text-take" : "text-avoid"}`}>
                      {formatPct(analysis.changePct)}
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="flex gap-1">
                {TIMEFRAMES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setTimeframe(item)}
                    className={`rounded px-2 py-1 font-mono text-xs ${timeframe === item ? "bg-white/10 text-foreground" : "text-muted"}`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            {analysis ? (
              <ChartPanel analysis={analysis} timeframe={timeframe} patterns={analysis.patterns} liveCandle={tape.candle} />
            ) : (
              <div className="grid h-[300px] place-items-center text-sm text-muted sm:h-[460px]">
                {loading ? "Pulling candles, funding, and open interest…" : "No chart yet."}
              </div>
            )}
            <p className="border-t border-border px-4 py-2 font-mono text-[11px] text-muted">
              Gold EMA 20 · blue EMA 50 · cyan IST VWAP · dashed entry, stop, targets
            </p>
          </div>

          <div className="order-1 flex flex-col gap-4 lg:order-2">
            <VerdictCard analysis={analysis} loading={loading} />
            <form
              className="rounded-lg border border-border bg-card p-4"
              onSubmit={(event) => {
                event.preventDefault();
                void run();
              }}
            >
              <div className="grid grid-cols-2 gap-3">
                <Field label="Side">
                  <select
                    value={form.side}
                    onChange={(event) => setForm({ ...form, side: event.target.value as FormState["side"] })}
                    className="h-9 w-full rounded-md border border-border bg-card-2 px-2 text-sm"
                  >
                    <option value="">Read the tape</option>
                    <option value="long">Long</option>
                    <option value="short">Short</option>
                  </select>
                </Field>
                <Field label="Equity USD">
                  <Input value={form.equity} inputMode="decimal" onChange={(event) => setForm({ ...form, equity: event.target.value })} />
                </Field>
                <Field label="Entry">
                  <Input value={form.entry} inputMode="decimal" placeholder="optional" onChange={(event) => setForm({ ...form, entry: event.target.value })} />
                </Field>
                <Field label="Stop">
                  <Input value={form.stop} inputMode="decimal" placeholder="optional" onChange={(event) => setForm({ ...form, stop: event.target.value })} />
                </Field>
                <Field label="Target">
                  <Input value={form.target} inputMode="decimal" placeholder="optional" onChange={(event) => setForm({ ...form, target: event.target.value })} />
                </Field>
                <Field label="Risk %">
                  <Input value={form.riskPct} inputMode="decimal" onChange={(event) => setForm({ ...form, riskPct: event.target.value })} />
                </Field>
                <Field label="Leverage">
                  <Input value={form.leverage} inputMode="decimal" onChange={(event) => setForm({ ...form, leverage: event.target.value })} />
                </Field>
              </div>
              <Button className="mt-4 w-full" type="submit" disabled={loading}>
                {loading ? "Reading the tape…" : "Analyze"}
              </Button>
              <p className="mt-2 text-xs leading-5 text-muted">
                Leave entry, stop, and target blank and the desk will propose them. Fill them in to score your own plan.
              </p>
            </form>
          </div>
        </section>

        {analysis?.haltReason ? <HaltBanner reason={analysis.haltReason} /> : null}
        {analysis?.forecast && analysis.calibration && analysis.knowledge && analysis.signals ? (
          <>
            <ForecastCard desk={analysis as Live & DeskReport} />
            <SignalCards desk={analysis as Live & DeskReport} />
            <KnowledgeList desk={analysis as Live & DeskReport} />
          </>
        ) : null}
        {analysis ? <Detail analysis={analysis} /> : null}
        <SignalsBoard />
        <AccountsPanel />
        <p className="pb-6 text-center text-xs text-muted">
          Analysis only. Nothing here can send an order. Prices are USD. The clock is IST. Not a promise of profit.
        </p>
      </main>
    </div>
  );
}

function VerdictCard({ analysis, loading }: { analysis: Analysis | null; loading: boolean }) {
  if (!analysis) {
    return (
      <section className="rounded-lg border border-border bg-card p-4">
        <p className="text-sm text-muted">{loading ? "Scoring BTC against the playbook…" : "Run an analysis."}</p>
      </section>
    );
  }
  const tone = analysis.verdict === "TAKE" ? "text-take border-take/40" : analysis.verdict === "WAIT" ? "text-wait border-wait/40" : "text-avoid border-avoid/40";
  return (
    <section className={`rounded-lg border bg-card p-4 ${tone}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted">Verdict</p>
          <p className="font-mono text-4xl font-semibold tracking-wide">{analysis.verdict}</p>
        </div>
        <div className="text-right">
          <p className="font-mono text-3xl text-foreground">{analysis.score.percent}%</p>
          <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
            {analysis.score.pass} pass · {analysis.score.warn} warn · {analysis.score.fail} fail
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-foreground">{analysis.headline}</p>
      <dl className="mt-4 grid grid-cols-2 gap-2 font-mono text-xs">
        <Stat label="Side" value={analysis.side ?? "—"} />
        <Stat label="Path" value={analysis.path} />
        <Stat label="Entry" value={formatPrice(analysis.plan.entry)} />
        <Stat label="Stop" value={formatPrice(analysis.plan.stop)} />
        {analysis.plan.targets.map((target) => (
          <Stat key={target.label} label={target.label} value={`${formatPrice(target.price)}${target.netR != null ? `  ${target.netR.toFixed(2)}R` : ""}`} />
        ))}
      </dl>
      <div className="mt-4 space-y-2 text-sm leading-6 text-foreground/90">
        {analysis.reasoning.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {analysis.narrative ? (
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted">Desk note</p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{analysis.narrative}</p>
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted">Checklist verdict stands on its own. Set OPENAI_API_KEY if you also want a written desk note.</p>
      )}
    </section>
  );
}

function Detail({ analysis }: { analysis: Live }) {
  return (
    <>
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {analysis.mtf.map((row) => (
          <div key={row.timeframe} className="rounded-lg border border-border bg-card px-3 py-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{row.timeframe}</p>
            <p className={`mt-1 font-mono text-sm ${row.trend === "up" ? "text-take" : row.trend === "down" ? "text-avoid" : "text-wait"}`}>
              {row.trend === "up" ? "Up" : row.trend === "down" ? "Down" : "Range"}
            </p>
            <p className="mt-1 text-[11px] leading-4 text-muted">{row.label}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Info label="Funding" value={`${(analysis.market.funding * 100).toFixed(4)}% / hour`} />
        <Info label="Open interest" value={formatCompactUsd(analysis.market.oiUsd)} />
        <Info label="24h volume" value={formatCompactUsd(analysis.market.dayVolumeUsd)} />
        <Info label="5m ATR" value={`${formatPrice(analysis.market.atr)} · ${analysis.market.atrPct.toFixed(2)}%`} />
        <Info label="Volatility" value={analysis.market.volRegime} />
        <Info label="IST VWAP" value={formatPrice(analysis.market.vwap)} />
        <Info label="15m RSI" value={analysis.market.rsi15 == null ? "—" : analysis.market.rsi15.toFixed(1)} />
        <Info label="Session" value={`${analysis.market.sessionLabel} · ${analysis.market.sessionQuality}`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <div className="rounded-lg border border-border bg-card">
          <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
            <h2 className="text-sm font-medium">Checklist</h2>
            <p className="font-mono text-xs text-muted">{analysis.score.percent}% · warnings count half</p>
          </div>
          <ul>
            {analysis.checks.map((check) => (
              <li key={check.id} className="grid grid-cols-[72px_minmax(0,1fr)] gap-3 border-b border-border/70 px-4 py-3 last:border-b-0 sm:grid-cols-[88px_180px_minmax(0,1fr)]">
                <span className={`font-mono text-xs uppercase ${check.status === "pass" ? "text-take" : check.status === "fail" ? "text-avoid" : "text-wait"}`}>
                  {check.status}
                </span>
                <span className="text-sm">{check.name}</span>
                <span className="col-span-2 text-sm leading-5 text-muted sm:col-span-1">{check.detail}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-medium">Risk</h2>
            {analysis.risk ? (
              <dl className="mt-3 space-y-2 font-mono text-xs">
                <Row label="Qty" value={formatQty(analysis.risk.qty, analysis.szDecimals)} />
                <Row label="Notional" value={formatUsd(analysis.risk.notional)} />
                <Row label="Risk $" value={`${formatUsd(analysis.risk.actualRiskUsd)} · ${analysis.risk.actualRiskPct.toFixed(2)}%`} />
                <Row label="Leverage" value={`${analysis.risk.leverage}x used · ${analysis.risk.requiredLeverage.toFixed(1)}x needed`} />
                <Row label="Liquidation" value={`${formatPrice(analysis.risk.liquidation)} · ${analysis.risk.liquidationDistancePct?.toFixed(2) ?? "—"}% away`} />
                <Row label="Fees" value={formatUsd(analysis.risk.feeUsd)} />
                <Row label="Net at target" value={formatUsd(analysis.risk.netTargetUsd)} />
                <Row label="Net loss at stop" value={formatUsd(analysis.risk.netLossUsd)} />
                <Row label="Net R" value={analysis.risk.netR == null ? "—" : analysis.risk.netR.toFixed(2)} />
              </dl>
            ) : (
              <p className="mt-3 text-sm text-muted">Risk appears once the side, entry, and stop are real numbers.</p>
            )}
            {analysis.risk?.capped ? (
              <p className="mt-3 text-xs leading-5 text-wait">Size was capped by leverage, so the dollar risk is under the {analysis.risk.riskPct}% ask.</p>
            ) : null}
            {analysis.adjustments.map((note) => (
              <p key={note} className="mt-2 text-xs leading-5 text-wait">
                {note}
              </p>
            ))}
            <p className="mt-3 text-xs leading-5 text-muted">{analysis.market.volDetail}</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-medium">Levels</h2>
            <ul className="mt-3 space-y-1.5 font-mono text-xs">
              {analysis.market.levels.map((level) => (
                <li key={`${level.label}-${level.price}`} className="flex justify-between gap-3">
                  <span className="text-muted">{level.label}</span>
                  <span>{formatPrice(level.price)}</span>
                </li>
              ))}
              {analysis.market.pivots ? (
                <li className="flex justify-between gap-3">
                  <span className="text-muted">Pivot</span>
                  <span>{formatPrice(analysis.market.pivots.p)}</span>
                </li>
              ) : null}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-card-2 px-2 py-1.5">
      <dt className="text-[10px] uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className="mt-0.5 text-foreground">{value}</dd>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2">
      <p className="text-[11px] uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="mt-1 font-mono text-sm">{value}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right text-foreground">{value}</dd>
    </div>
  );
}

function blankNumber(value: string): number | null {
  if (!value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
