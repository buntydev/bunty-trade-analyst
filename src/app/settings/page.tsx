"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RuleProfile } from "@/lib/rules";

const FIELDS: Array<{ key: keyof RuleProfile; label: string; step?: string; hint: string }> = [
  { key: "minConfluence", label: "Minimum confluence %", hint: "Signal only at or above this. Default 75." },
  { key: "minAgreeingTimeframes", label: "Timeframes that must agree", hint: "With the 4h and 1d side. Default 3." },
  { key: "fallbackMinConfluence", label: "Fallback confluence %", hint: "Market entry without a retest only at this score, and within 1 ATR." },
  { key: "fallbackMaxAtr", label: "Fallback max extension (ATR)", hint: "Default 1." },
  { key: "stopBufferAtr", label: "Stop buffer (ATR)", hint: "Beyond the retest extreme. Default 0.25. The stop is never widened." },
  { key: "minNetRR", label: "Minimum net R", hint: "After the 0.09% round trip. Default 2." },
  { key: "riskPct", label: "Risk % per trade", hint: "Default 1.5. Cannot exceed the cap." },
  { key: "riskCapPct", label: "Risk hard cap %", hint: "Cannot be set above 5." },
  { key: "maxOpenSignals", label: "Max active signals", hint: "Default 2." },
  { key: "liqMultiple", label: "Liquidation vs stop", hint: "Liquidation must be at least this many stop-distances away. Default 2." },
  { key: "extremeFunding", label: "Extreme funding (hourly)", hint: "0.0001 is 0.01% per hour." },
  { key: "fundingBlackoutMinutes", label: "Minutes around funding", hint: "No signal inside this window of the hourly funding time." },
  { key: "coolOffAfterLosses", label: "Cool-off after losses", hint: "New signals block after this many in a row." },
  { key: "dailyMaxLossPct", label: "Daily max loss %", hint: "Shows STOP TRADING and blocks signals." },
  { key: "minPrice", label: "Skip price below", hint: "Default $0.01." },
  { key: "equity", label: "Equity USD", hint: "Used when the analyze form leaves equity to the profile." },
  { key: "consecutiveLosses", label: "Consecutive losses now", hint: "Update this from your own results. Reset it when you are done cooling off." },
  { key: "todayPnlPct", label: "Today's PnL %", hint: "Negative means a down day. Resets when the IST date changes." },
];

export default function SettingsPage() {
  const [rules, setRules] = useState<RuleProfile | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DIRECT === "1") {
      void import("@/lib/direct").then(({ loadLocalRules }) => setRules(loadLocalRules()));
      return;
    }
    void fetch("/api/settings")
      .then((response) => response.json())
      .then((body: RuleProfile) => setRules(body))
      .catch(() => setError("Could not read config/rules.json."));
  }, []);

  async function save() {
    if (!rules) return;
    setMessage(null);
    setError(null);
    if (process.env.NEXT_PUBLIC_DIRECT === "1") {
      const { saveLocalRules } = await import("@/lib/direct");
      setRules(saveLocalRules(rules));
      setMessage("Saved on this phone. Rules stay in local storage.");
      return;
    }
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...rules, newsBlackout: rules.newsBlackout }),
    });
    const body = (await response.json()) as RuleProfile & { error?: string };
    if (!response.ok) {
      setError(body.error || "Save failed.");
      return;
    }
    setRules(body);
    setMessage("Saved to config/rules.json on this machine.");
  }

  return (
    <div className="min-h-full">
      <SiteHeader active="settings" />
      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold">Rules</h1>
          <p className="mt-1 text-sm leading-6 text-muted">
            These override the indicators. Risk cannot be saved above 5%. The file stays local.
          </p>
        </div>
        {rules?.todayPnlPct != null && rules.todayPnlPct <= -rules.dailyMaxLossPct ? (
          <div className="rounded-lg border border-avoid bg-avoid/15 px-4 py-3 text-sm text-avoid">
            STOP TRADING. Today is past the daily loss limit.
          </div>
        ) : null}
        {!rules ? <p className="text-sm text-muted">Loading the profile…</p> : null}
        {rules ? (
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            {FIELDS.map((field) => (
              <label key={field.key} className="flex flex-col gap-1">
                <Label>{field.label}</Label>
                <Input
                  value={String(rules[field.key] ?? "")}
                  inputMode="decimal"
                  onChange={(event) => setRules({ ...rules, [field.key]: Number(event.target.value) })}
                />
                <span className="text-[11px] leading-4 text-muted">{field.hint}</span>
              </label>
            ))}
            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={rules.newsBlackout}
                onChange={(event) => setRules({ ...rules, newsBlackout: event.target.checked })}
              />
              <span className="text-sm">Major news in the next 15 minutes. This desk does not fetch a calendar, so you flip this yourself.</span>
            </label>
            <div className="sm:col-span-2">
              <Button type="submit">Save rules</Button>
            </div>
          </form>
        ) : null}
        {message ? <p className="text-sm text-take">{message}</p> : null}
        {error ? <p className="text-sm text-avoid">{error}</p> : null}
      </main>
    </div>
  );
}
