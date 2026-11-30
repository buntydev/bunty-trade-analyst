import { NextResponse } from "next/server";
import { loadCoinbaseView } from "@/lib/coinbase-read";

export async function GET() {
  try {
    const view = await loadCoinbaseView();
    return NextResponse.json(view);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Coinbase view failed.";
    return NextResponse.json({
      connected: false,
      reason: message,
      balances: [],
      positions: [],
      fills: [],
    });
  }
}
