import type { MarketKind } from "./types";

export type WatchSymbol = {
  symbol: string;
  label: string;
  dex: string | null;
  kind: MarketKind;
};

export const WATCHLIST: WatchSymbol[] = [
  { symbol: "BTC", label: "BTC", dex: null, kind: "crypto" },
  { symbol: "ETH", label: "ETH", dex: null, kind: "crypto" },
  { symbol: "SOL", label: "SOL", dex: null, kind: "crypto" },
  { symbol: "XRP", label: "XRP", dex: null, kind: "crypto" },
  { symbol: "HYPE", label: "HYPE", dex: null, kind: "crypto" },
  { symbol: "BNB", label: "BNB", dex: null, kind: "crypto" },
  { symbol: "xyz:EUR", label: "EUR", dex: "xyz", kind: "fx" },
];

export function resolveSymbol(input: string): WatchSymbol {
  const raw = input.trim();
  const hit = WATCHLIST.find(
    (item) => item.symbol.toLowerCase() === raw.toLowerCase() || item.label.toLowerCase() === raw.toLowerCase(),
  );
  if (hit) return hit;
  if (raw.includes(":")) {
    const [dex, name] = raw.split(":");
    const upper = name.toUpperCase();
    const fx = dex.toLowerCase() === "xyz" && (upper === "EUR" || upper === "GBP" || upper === "JPY");
    return { symbol: `${dex.toLowerCase()}:${upper}`, label: upper, dex: dex.toLowerCase(), kind: fx ? "fx" : "crypto" };
  }
  return { symbol: raw.toUpperCase(), label: raw.toUpperCase(), dex: null, kind: "crypto" };
}
