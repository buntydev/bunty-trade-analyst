import { NextRequest, NextResponse } from "next/server";
import { loadRules, saveRules } from "@/lib/rules-store";

export async function GET() {
  const rules = await loadRules();
  return NextResponse.json(rules);
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Send the rule profile as JSON." }, { status: 400 });
  }
  const rules = await saveRules(body);
  return NextResponse.json(rules);
}
