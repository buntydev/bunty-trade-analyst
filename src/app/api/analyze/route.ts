import { NextRequest, NextResponse } from "next/server";
import { analyzeSymbol } from "@/lib/analyze";
import type { Side } from "@/lib/types";

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") || "BTC";
  return respond({ symbol });
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.symbol !== "string") {
    return NextResponse.json({ error: "Send a symbol, for example BTC." }, { status: 400 });
  }
  return respond({
    symbol: body.symbol,
    venue: body.venue === "lighter" ? "lighter" : "hyperliquid",
    side: body.side === "long" || body.side === "short" ? (body.side as Side) : null,
    entry: numberOrNull(body.entry),
    stop: numberOrNull(body.stop),
    target: numberOrNull(body.target),
    equity: numberOrNull(body.equity) ?? undefined,
    riskPct: numberOrNull(body.riskPct) ?? undefined,
    leverage: numberOrNull(body.leverage) ?? undefined,
  });
}

async function respond(input: Parameters<typeof analyzeSymbol>[0]) {
  try {
    const analysis = await analyzeSymbol(input);
    return NextResponse.json(analysis);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Analysis failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

function numberOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}
