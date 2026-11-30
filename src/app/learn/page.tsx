"use client";

import { useMemo, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { Input } from "@/components/ui/input";
import { GLOSSARY } from "@/lib/glossary";

export default function LearnPage() {
  const [query, setQuery] = useState("");
  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return GLOSSARY;
    return GLOSSARY.filter((entry) =>
      `${entry.title} ${entry.category} ${entry.summary} ${entry.desk}`.toLowerCase().includes(needle),
    );
  }, [query]);
  const categories = [...new Set(items.map((entry) => entry.category))];

  return (
    <div className="min-h-full">
      <SiteHeader active="learn" />
      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold">Learn</h1>
          <p className="mt-1 text-sm leading-6 text-muted">
            The desk scores these ideas. Bunty&apos;s rules — retest, fees, the 5% cap, no martingale — override every one of them.
          </p>
        </div>
        <Input value={query} placeholder="Search structure, funding, Wyckoff…" onChange={(event) => setQuery(event.target.value)} />
        {categories.length === 0 ? <p className="text-sm text-muted">Nothing matches that.</p> : null}
        {categories.map((category) => (
          <section key={category}>
            <h2 className="text-[11px] uppercase tracking-[0.16em] text-accent">{category}</h2>
            <div className="mt-2 flex flex-col gap-3">
              {items
                .filter((entry) => entry.category === category)
                .map((entry) => (
                  <article key={entry.id} id={entry.id} className="rounded-lg border border-border bg-card p-4">
                    <h3 className="text-sm font-medium">{entry.title}</h3>
                    <p className="mt-2 text-sm leading-6">{entry.summary}</p>
                    <p className="mt-2 text-sm leading-6 text-muted">{entry.desk}</p>
                  </article>
                ))}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
