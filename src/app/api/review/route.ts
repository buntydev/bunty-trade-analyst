import { NextRequest, NextResponse } from "next/server";
import { parseTrades, reviewTrades, type ClosedTrade } from "@/lib/review";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { text?: unknown; trades?: unknown } | null;
  try {
    const trades = Array.isArray(body?.trades)
      ? (body.trades as ClosedTrade[])
      : parseTrades(typeof body?.text === "string" ? body.text : "");
    if (!trades.length) {
      return NextResponse.json({ error: "Paste a CSV or JSON trade list first." }, { status: 400 });
    }
    return NextResponse.json(reviewTrades(trades));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read that trade list.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
