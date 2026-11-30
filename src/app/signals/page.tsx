import { SignalsBoard } from "@/components/signals-board";
import { SiteHeader } from "@/components/site-header";

export default function SignalsPage() {
  return (
    <div className="min-h-full">
      <SiteHeader active="signals" />
      <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold">Signals</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            LONG or SHORT only when confluence is at least 75%, three timeframes agree with the higher timeframe, and the retest rule clears. Otherwise the cell says NO-TRADE.
          </p>
        </div>
        <SignalsBoard />
      </main>
    </div>
  );
}
