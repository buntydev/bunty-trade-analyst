import { NextResponse } from "next/server";
import { listLighterMarkets } from "@/lib/lighter";

export async function GET() {
  try {
    const markets = await listLighterMarkets();
    return NextResponse.json({ markets });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lighter markets failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
