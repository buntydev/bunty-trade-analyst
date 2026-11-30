import { isWalletAddress } from "./tape";

const INFO_URL = "https://api.hyperliquid.xyz/info";

/** Public account reads. These are not orders. */
const ACCOUNT_READS = new Set([
  "clearinghouseState",
  "spotClearinghouseState",
  "openOrders",
  "userFills",
]);

export const DEFAULT_HL_ADDRESS = "0x43DaB3F5bE0cf1707b03d2c8a0eAA964b8A488E0";

export function assertHyperliquidAccountRead(body: { type?: string }) {
  if (!body.type || !ACCOUNT_READS.has(body.type)) {
    throw new Error("Refusing that Hyperliquid request. Account view is read-only.");
  }
}

export type HlPosition = {
  coin: string;
  side: "long" | "short";
  size: number;
  entry: number;
  pnl: number;
  liquidation: number | null;
  leverage: number | null;
};

export type HlOrder = {
  coin: string;
  side: string;
  price: number;
  size: number;
  id: string;
};

export type HlFill = {
  coin: string;
  side: string;
  price: number;
  size: number;
  pnl: number;
  fee: number;
  time: number;
  direction: string;
};

export type HlAccount = {
  address: string;
  equity: number;
  withdrawable: number;
  marginUsed: number;
  positions: HlPosition[];
  orders: HlOrder[];
  fills: HlFill[];
  spot: Array<{ coin: string; total: number; hold: number }>;
};

export async function loadHyperliquidAccount(addressInput: string): Promise<HlAccount> {
  const address = addressInput.trim();
  if (!isWalletAddress(address)) throw new Error("Enter a public 0x wallet address.");
  const [state, spot, orders, fills] = await Promise.all([
    read({ type: "clearinghouseState", user: address }),
    read({ type: "spotClearinghouseState", user: address }).catch(() => ({ balances: [] })),
    read({ type: "openOrders", user: address }).catch(() => []),
    read({ type: "userFills", user: address }).catch(() => []),
  ]);
  const margin = (state.marginSummary ?? {}) as Record<string, string>;
  return {
    address,
    equity: num(margin.accountValue),
    withdrawable: num(state.withdrawable),
    marginUsed: num(margin.totalMarginUsed),
    positions: positionsOf(state.assetPositions),
    orders: ordersOf(orders),
    fills: fillsOf(fills),
    spot: spotOf(spot),
  };
}

async function read(body: Record<string, unknown>): Promise<Record<string, any>> {
  assertHyperliquidAccountRead(body as { type?: string });
  const response = await fetch(INFO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Hyperliquid account read failed (${response.status}).`);
  return (await response.json()) as Record<string, any>;
}

function positionsOf(raw: unknown): HlPosition[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row) => (row?.position ?? row) as Record<string, unknown>)
    .map((position) => {
      const size = num(position.szi);
      return {
        coin: String(position.coin ?? ""),
        side: size >= 0 ? ("long" as const) : ("short" as const),
        size: Math.abs(size),
        entry: num(position.entryPx),
        pnl: num(position.unrealizedPnl),
        liquidation: position.liquidationPx == null ? null : num(position.liquidationPx),
        leverage: position.leverage && typeof position.leverage === "object" ? num((position.leverage as { value?: string }).value) : null,
      };
    })
    .filter((position) => position.coin && position.size > 0);
}

function ordersOf(raw: unknown): HlOrder[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).map((row) => ({
    coin: String(row.coin ?? ""),
    side: String(row.side ?? ""),
    price: num(row.limitPx),
    size: num(row.sz),
    id: String(row.oid ?? ""),
  }));
}

function fillsOf(raw: unknown): HlFill[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row) => ({
      coin: String(row.coin ?? ""),
      side: String(row.side ?? ""),
      price: num(row.px),
      size: num(row.sz),
      pnl: num(row.closedPnl),
      fee: num(row.fee),
      time: num(row.time),
      direction: String(row.dir ?? ""),
    }))
    .sort((a, b) => b.time - a.time)
    .slice(0, 12);
}

function spotOf(raw: unknown): Array<{ coin: string; total: number; hold: number }> {
  const balances = (raw as { balances?: unknown[] })?.balances;
  if (!Array.isArray(balances)) return [];
  return balances
    .map((row) => {
      const balance = row as { coin?: string; total?: string; hold?: string };
      return { coin: String(balance.coin ?? ""), total: num(balance.total), hold: num(balance.hold) };
    })
    .filter((row) => row.total > 0);
}

function num(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
