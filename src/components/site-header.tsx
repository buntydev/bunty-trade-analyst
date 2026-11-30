"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const RULES = [
  "Never enter on the breakout candle. Wait for a 1m or 5m candle that comes back to the level and closes holding it.",
  "A market entry is the fallback, and only when at least 75% of the checks pass and price is still within 1 ATR of the break.",
  "The stop goes beyond the retest wick plus 0.25 ATR. It is never widened.",
  "Round trip fees are about 0.09% if both sides pay taker. A few pips on EUR at 50x looks like a big margin gain and still loses to the fee.",
  "Net reward should be at least 2R after fees. If the next level is closer than that, the target is the level, not a wish.",
  "Liquidation has to sit beyond the stop. If it does not, the leverage is too high for that stop.",
  "EMA, RSI, MACD, and VWAP confirm a trade. They do not start one.",
  "4h and 1d both against the trade is a no. Alts also need BTC on their side. EUR does not.",
  "London and the London/New York overlap are the useful hours in IST. EUR outside London is a pass.",
  "Default risk is 1.5% of equity, adjustable, hard-capped at 5%. No martingale. Two losses and the desk says cool off. A 6% down day means stop trading.",
];

export function SiteHeader({ active }: { active: "analyze" | "signals" | "learn" | "review" | "settings" }) {
  const clock = useIstClock();
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-md bg-accent font-mono text-sm font-semibold text-black">B</span>
          <span>
            <span className="block text-sm font-semibold tracking-[0.18em]">BUNTY</span>
            <span className="block text-[11px] uppercase tracking-[0.16em] text-muted">Trade Analyst</span>
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link
            href="/"
            className={`rounded-md px-3 py-1.5 ${active === "analyze" ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground"}`}
          >
            Analyze
          </Link>
          <Link
            href="/signals"
            className={`rounded-md px-3 py-1.5 ${active === "signals" ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground"}`}
          >
            Signals
          </Link>
          <Link
            href="/learn"
            className={`rounded-md px-3 py-1.5 ${active === "learn" ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground"}`}
          >
            Learn
          </Link>
          <Link
            href="/review"
            className={`rounded-md px-3 py-1.5 ${active === "review" ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground"}`}
          >
            Review
          </Link>
          <Link
            href="/settings"
            className={`rounded-md px-3 py-1.5 ${active === "settings" ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground"}`}
          >
            Settings
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="font-mono text-xs text-muted">{clock}</span>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                Playbook
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogTitle>Bunty&apos;s playbook</DialogTitle>
              <p className="mt-2 text-sm text-muted">
                Read-only. No orders, no wallet, no private key. The desk scores the trade. You still decide.
              </p>
              <ol className="mt-4 space-y-3 text-sm leading-6">
                {RULES.map((rule, index) => (
                  <li key={rule} className="flex gap-3">
                    <span className="font-mono text-xs text-accent">{String(index + 1).padStart(2, "0")}</span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ol>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}

function useIstClock() {
  const [clock, setClock] = useState("IST");
  useEffect(() => {
    const tick = () => {
      const text = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date());
      setClock(`${text} IST`);
    };
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, []);
  return clock;
}
