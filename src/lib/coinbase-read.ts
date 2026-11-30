import { createHmac, createPrivateKey, createSign, randomBytes } from "node:crypto";

const HOST = "api.coinbase.com";

/** View endpoints only. Nothing here can place, cancel, transfer, or withdraw. */
const ALLOWED_GETS = new Set([
  "/api/v3/brokerage/accounts",
  "/api/v3/brokerage/orders/historical/fills",
  "/api/v3/brokerage/intx/positions",
]);

export type CoinbaseView = {
  connected: boolean;
  reason?: string;
  balances: Array<{ currency: string; available: number; hold: number }>;
  positions: Array<{ product: string; side: string; size: number; entry: number; pnl: number }>;
  fills: Array<{ product: string; side: string; price: number; size: number; fee: number; time: string }>;
};

export function coinbaseConfigured(): boolean {
  return Boolean(process.env.COINBASE_API_KEY && process.env.COINBASE_API_SECRET);
}

export function assertCoinbaseRead(method: string, path: string) {
  if (method !== "GET") throw new Error("Coinbase access is view-only. This desk never sends orders.");
  const bare = path.split("?")[0];
  if (!ALLOWED_GETS.has(bare)) throw new Error("That Coinbase path is not a view endpoint.");
}

export async function loadCoinbaseView(): Promise<CoinbaseView> {
  if (!coinbaseConfigured()) {
    return {
      connected: false,
      reason: "Set COINBASE_API_KEY and COINBASE_API_SECRET on the server. Use a view-only key. Trade and transfer permissions are not needed and should stay off.",
      balances: [],
      positions: [],
      fills: [],
    };
  }
  const [accounts, fills, positions] = await Promise.all([
    coinbaseGet("/api/v3/brokerage/accounts?limit=50"),
    coinbaseGet("/api/v3/brokerage/orders/historical/fills?limit=15"),
    coinbaseGet("/api/v3/brokerage/intx/positions").catch(() => ({ positions: [] })),
  ]);
  return {
    connected: true,
    balances: balancesOf(accounts),
    positions: positionsOf(positions),
    fills: fillsOf(fills),
  };
}

async function coinbaseGet(path: string): Promise<Record<string, unknown>> {
  assertCoinbaseRead("GET", path);
  const key = process.env.COINBASE_API_KEY ?? "";
  const secret = (process.env.COINBASE_API_SECRET ?? "").replace(/\\n/g, "\n");
  const token = secret.includes("PRIVATE KEY") ? signJwt(key, secret, path.split("?")[0]) : "";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  else Object.assign(headers, hmacHeaders(key, secret, path.split("?")[0]));
  const response = await fetch(`https://${HOST}${path}`, { headers, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof body.message === "string" ? body.message : `Coinbase responded ${response.status}`;
    throw new Error(message);
  }
  return body;
}

export function signJwt(keyName: string, pem: string, path: string): string {
  const header = { alg: "ES256", kid: keyName, nonce: randomBytes(16).toString("hex"), typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const payload = { sub: keyName, iss: "cdp", nbf: now, exp: now + 120, uri: `GET ${HOST}${path}` };
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signer = createSign("SHA256");
  signer.update(input);
  signer.end();
  const der = signer.sign(createPrivateKey(pem));
  return `${input}.${b64url(derToP1363(der))}`;
}

function hmacHeaders(key: string, secret: string, path: string): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const sign = createHmac("sha256", secret).update(`${timestamp}GET${path}`).digest("base64");
  const headers: Record<string, string> = {
    "CB-ACCESS-KEY": key,
    "CB-ACCESS-SIGN": sign,
    "CB-ACCESS-TIMESTAMP": timestamp,
  };
  if (process.env.COINBASE_API_PASSPHRASE) headers["CB-ACCESS-PASSPHRASE"] = process.env.COINBASE_API_PASSPHRASE;
  return headers;
}

function balancesOf(body: Record<string, unknown>) {
  const accounts = Array.isArray(body.accounts) ? body.accounts : [];
  return accounts
    .map((row) => {
      const available = row.available_balance ?? {};
      const hold = row.hold ?? {};
      return {
        currency: String(available.currency ?? row.currency ?? ""),
        available: Number(available.value ?? 0) || 0,
        hold: Number(hold.value ?? 0) || 0,
      };
    })
    .filter((row) => row.currency && (row.available > 0 || row.hold > 0))
    .slice(0, 30);
}

function positionsOf(body: Record<string, unknown>) {
  const rows = Array.isArray(body.positions) ? body.positions : [];
  return rows.slice(0, 20).map((row) => ({
    product: String(row.symbol ?? row.product_id ?? ""),
    side: String(row.side ?? row.position_side ?? ""),
    size: Number(row.net_size ?? row.size ?? 0) || 0,
    entry: Number(row.entry_vwap ?? row.avg_entry_price ?? 0) || 0,
    pnl: Number(row.unrealized_pnl ?? row.pnl ?? 0) || 0,
  }));
}

function fillsOf(body: Record<string, unknown>) {
  const rows = Array.isArray(body.fills) ? body.fills : [];
  return rows.slice(0, 15).map((row) => ({
    product: String(row.product_id ?? ""),
    side: String(row.side ?? ""),
    price: Number(row.price ?? 0) || 0,
    size: Number(row.size ?? 0) || 0,
    fee: Number(row.commission ?? row.fee ?? 0) || 0,
    time: String(row.trade_time ?? row.sequence_timestamp ?? ""),
  }));
}

function b64url(value: string | Buffer): string {
  const buffer = typeof value === "string" ? Buffer.from(value) : value;
  return buffer.toString("base64url");
}

function derToP1363(der: Buffer): Buffer {
  let offset = 2;
  if (der[1] & 0x80) offset = 2 + (der[1] & 0x7f);
  if (der[offset] !== 0x02) throw new Error("Coinbase key signature was not an ECDSA signature.");
  const rLen = der[offset + 1];
  let r = der.subarray(offset + 2, offset + 2 + rLen);
  offset = offset + 2 + rLen;
  const sLen = der[offset + 1];
  let s = der.subarray(offset + 2, offset + 2 + sLen);
  if (r[0] === 0) r = r.subarray(1);
  if (s[0] === 0) s = s.subarray(1);
  const out = Buffer.alloc(64);
  r.copy(out, 32 - r.length);
  s.copy(out, 64 - s.length);
  return out;
}
