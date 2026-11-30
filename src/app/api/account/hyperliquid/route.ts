import { NextRequest, NextResponse } from "next/server";
import { DEFAULT_HL_ADDRESS, loadHyperliquidAccount } from "@/lib/hl-account";

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("address") || DEFAULT_HL_ADDRESS;
  try {
    const account = await loadHyperliquidAccount(address);
    return NextResponse.json(account);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Account read failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
