"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPrice, formatUsd } from "@/lib/format";
import { DEFAULT_HL_ADDRESS, type HlAccount } from "@/lib/hl-account";
import type { CoinbaseView } from "@/lib/coinbase-read";
import type { LighterAccount } from "@/lib/lighter";

export function AccountsPanel() {
  const [address, setAddress] = useState(DEFAULT_HL_ADDRESS);
  const [hl, setHl] = useState<HlAccount | null>(null);
  const [hlError, setHlError] = useState<string | null>(null);
  const [hlLoading, setHlLoading] = useState(true);
  const [lighterQuery, setLighterQuery] = useState("");
  const [lighter, setLighter] = useState<LighterAccount | null>(null);
  const [lighterError, setLighterError] = useState<string | null>(null);
  const [coinbase, setCoinbase] = useState<CoinbaseView | null>(null);

  async function loadHl(next = address) {
    setHlLoading(true);
    setHlError(null);
    try {
      if (process.env.NEXT_PUBLIC_DIRECT === "1") {
        const { loadHyperliquidAccount } = await import("@/lib/hl-account");
        setHl(await loadHyperliquidAccount(next));
        return;
      }
      const response = await fetch(`/api/account/hyperliquid?address=${encodeURIComponent(next)}`);
      const body = (await response.json()) as HlAccount & { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not read that address.");
      setHl(body);
    } catch (error) {
      setHl(null);
      setHlError(error instanceof Error ? error.message : "Could not read that address.");
    } finally {
      setHlLoading(false);
    }
  }

  async function loadLighter() {
    setLighterError(null);
    const value = lighterQuery.trim();
    if (process.env.NEXT_PUBLIC_DIRECT === "1") {
      const { loadLighterAccount } = await import("@/lib/lighter");
      try {
        setLighter(await loadLighterAccount(/^\d+$/.test(value) ? { index: value } : { address: value }));
      } catch (error) {
        setLighterError(error instanceof Error ? error.message : "Could not read Lighter.");
      }
      return;
    }
    const params = /^\d+$/.test(value) ? `index=${value}` : `address=${encodeURIComponent(value)}`;
    const response = await fetch(`/api/account/lighter?${value ? params : ""}`);
    const body = (await response.json()) as LighterAccount & { error?: string };
    if (!response.ok) {
      setLighterError(body.error || "Could not read Lighter.");
      return;
    }
    setLighter(body);
  }

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DIRECT === "1") {
      void import("@/lib/hl-account").then(({ loadHyperliquidAccount }) =>
        loadHyperliquidAccount(DEFAULT_HL_ADDRESS).then(setHl).catch((error: Error) => setHlError(error.message)).finally(() => setHlLoading(false)),
      );
      setCoinbase({
        connected: false,
        reason: "Coinbase view-only keys stay on a server. This phone build talks only to public Hyperliquid and Lighter APIs.",
        balances: [],
        positions: [],
        fills: [],
      });
      setLighter({
        found: false,
        index: null,
        address: null,
        collateral: 0,
        available: 0,
        positions: [],
        openOrderCount: 0,
        note: "Enter a public L1 address or an account index. The phone reads Lighter's public API directly.",
      });
      return;
    }
    void loadHl(DEFAULT_HL_ADDRESS);
    void fetch("/api/account/coinbase")
      .then((response) => response.json())
      .then((body: CoinbaseView) => setCoinbase(body))
      .catch(() => setCoinbase({ connected: false, reason: "Coinbase view is not reachable.", balances: [], positions: [], fills: [] }));
    void fetch("/api/account/lighter")
      .then((response) => response.json())
      .then((body: LighterAccount) => setLighter(body));
    // The first read uses the published default address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section id="accounts" className="grid gap-4 lg:grid-cols-3">
      <article className="rounded-lg border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Hyperliquid account</h2>
        <p className="mt-1 text-xs leading-5 text-muted">Public address only. No key, no orders.</p>
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void loadHl();
          }}
        >
          <Input value={address} onChange={(event) => setAddress(event.target.value)} spellCheck={false} className="w-full font-mono text-[11px]" />
          <Button type="submit" size="sm" className="shrink-0">
            {hlLoading ? "Reading…" : "Load"}
          </Button>
        </form>
        {hlError ? <p className="mt-2 text-sm text-avoid">{hlError}</p> : null}
        {hl ? (
          <div className="mt-3 space-y-2 text-sm">
            <p className="font-mono">Equity {formatUsd(hl.equity)}</p>
            <p className="text-xs text-muted">Withdrawable {formatUsd(hl.withdrawable)} · margin used {formatUsd(hl.marginUsed)}</p>
            <Mini title="Positions" empty="No open perp." rows={hl.positions.map((row) => `${row.coin} ${row.side} ${row.size} @ ${formatPrice(row.entry)} pnl ${formatUsd(row.pnl)}`)} />
            <Mini title="Open orders" empty="No open orders." rows={hl.orders.map((row) => `${row.coin} ${row.side} ${row.size} @ ${formatPrice(row.price)}`)} />
            <Mini title="Recent fills" empty="No fills." rows={hl.fills.map((row) => `${row.coin} ${row.direction || row.side} ${row.size} @ ${formatPrice(row.price)}`)} />
            {hl.spot.length ? <Mini title="Spot" empty="" rows={hl.spot.map((row) => `${row.coin} ${row.total}`)} /> : null}
          </div>
        ) : null}
      </article>

      <article className="rounded-lg border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Lighter account</h2>
        <p className="mt-1 text-xs leading-5 text-muted">Public L1 address or account index. No key, no orders.</p>
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void loadLighter();
          }}
        >
          <Input value={lighterQuery} placeholder="0x… or index" onChange={(event) => setLighterQuery(event.target.value)} className="font-mono text-xs" />
          <Button type="submit" size="sm" variant="outline" className="shrink-0">
            Load
          </Button>
        </form>
        {lighterError ? <p className="mt-2 text-sm text-avoid">{lighterError}</p> : null}
        {lighter ? (
          <div className="mt-3 space-y-2 text-sm">
            <p className="font-mono">{lighter.found ? `Collateral ${formatUsd(lighter.collateral)}` : "Not connected"}</p>
            <p className="text-xs leading-5 text-muted">{lighter.note}</p>
            {lighter.found ? (
              <Mini
                title="Positions"
                empty="No open position."
                rows={lighter.positions.map((row) => `${row.symbol} ${row.side} ${row.size} @ ${formatPrice(row.entry)} pnl ${formatUsd(row.pnl)}`)}
              />
            ) : null}
            {lighter.openOrderCount > 0 ? <p className="text-xs text-muted">{lighter.openOrderCount} open orders are counted, not listed.</p> : null}
          </div>
        ) : null}
      </article>

      <article className="rounded-lg border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Coinbase</h2>
        <Label className="mt-1 block normal-case tracking-normal text-muted">View-only key, server side</Label>
        {!coinbase ? <p className="mt-3 text-sm text-muted">Checking the server…</p> : null}
        {coinbase && !coinbase.connected ? (
          <p className="mt-3 text-sm leading-6 text-muted">{coinbase.reason}</p>
        ) : null}
        {coinbase?.connected ? (
          <div className="mt-3 space-y-2 text-sm">
            <Mini title="Balances" empty="No balances." rows={coinbase.balances.map((row) => `${row.currency} ${row.available}`)} />
            <Mini title="Positions" empty="No perp positions returned." rows={coinbase.positions.map((row) => `${row.product} ${row.side} ${row.size}`)} />
            <Mini title="Recent fills" empty="No fills." rows={coinbase.fills.map((row) => `${row.product} ${row.side} ${row.size} @ ${row.price}`)} />
          </div>
        ) : null}
      </article>
    </section>
  );
}

function Mini({ title, empty, rows }: { title: string; empty: string; rows: string[] }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-[0.14em] text-muted">{title}</p>
      {rows.length === 0 ? <p className="text-xs text-muted">{empty}</p> : null}
      <ul className="mt-1 max-h-36 space-y-1 overflow-auto font-mono text-[11px] leading-5">
        {rows.map((row) => (
          <li key={row} className="break-all">
            {row}
          </li>
        ))}
      </ul>
    </div>
  );
}
