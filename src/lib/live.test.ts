import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assertCoinbaseRead, coinbaseConfigured, signJwt } from "./coinbase-read";
import { assertHyperliquidAccountRead } from "./hl-account";
import { mergeCandle, parseHyperliquidCandle, parseHyperliquidMid, parseLighterCandle } from "./tape";

describe("live tape", () => {
  it("updates the open candle and flags the next one as a close", () => {
    const first = { time: 60_000, open: 1, high: 2, low: 1, close: 1.5, volume: 3 };
    const same = mergeCandle([first], { ...first, close: 1.8, high: 2.2 });
    expect(same.closed).toBe(false);
    expect(same.candles[0].close).toBe(1.8);
    const next = mergeCandle(same.candles, { time: 120_000, open: 1.8, high: 1.9, low: 1.7, close: 1.85, volume: 1 });
    expect(next.closed).toBe(true);
    expect(next.candles).toHaveLength(2);
  });

  it("reads Hyperliquid and Lighter candle frames", () => {
    expect(parseHyperliquidCandle({ t: 1, o: "10", h: "12", l: "9", c: "11", v: "4" })?.close).toBe(11);
    expect(parseHyperliquidMid({ mids: { BTC: "60000" } }, "BTC")).toBe(60000);
    expect(parseLighterCandle({ candles: [{ t: 5, o: 1, h: 2, l: 0.5, c: 1.5, v: 8 }] })?.volume).toBe(8);
  });
});

describe("read-only gates", () => {
  it("refuses Hyperliquid order types and Coinbase writes", () => {
    expect(() => assertHyperliquidAccountRead({ type: "order" })).toThrow(/read-only/i);
    expect(() => assertHyperliquidAccountRead({ type: "clearinghouseState" })).not.toThrow();
    expect(() => assertCoinbaseRead("POST", "/api/v3/brokerage/orders")).toThrow(/view-only/i);
    expect(() => assertCoinbaseRead("GET", "/api/v3/brokerage/orders")).toThrow(/view endpoint/i);
    expect(() => assertCoinbaseRead("GET", "/api/v3/brokerage/accounts")).not.toThrow();
  });

  it("stays disconnected when no Coinbase key is set", () => {
    const previousKey = process.env.COINBASE_API_KEY;
    const previousSecret = process.env.COINBASE_API_SECRET;
    delete process.env.COINBASE_API_KEY;
    delete process.env.COINBASE_API_SECRET;
    expect(coinbaseConfigured()).toBe(false);
    if (previousKey) process.env.COINBASE_API_KEY = previousKey;
    if (previousSecret) process.env.COINBASE_API_SECRET = previousSecret;
  });

  it("signs a view JWT without putting the path of an order in it", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const token = signJwt("organizations/test/apiKeys/view", pem, "/api/v3/brokerage/accounts");
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    expect(payload.uri).toBe("GET api.coinbase.com/api/v3/brokerage/accounts");
    expect(payload.uri).not.toContain("POST");
  });
});
