import { NextRequest, NextResponse } from "next/server";
import { loadLighterAccount } from "@/lib/lighter";

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("address") ?? "";
  const index = request.nextUrl.searchParams.get("index") ?? "";
  if (!address && !index) {
    return NextResponse.json({
      found: false,
      index: null,
      address: null,
      collateral: 0,
      available: 0,
      positions: [],
      openOrderCount: 0,
      note: "Enter a public L1 address or an account index. Nothing is sent except that public id.",
    });
  }
  try {
    const account = await loadLighterAccount({ address, index });
    return NextResponse.json(account);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lighter account read failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
