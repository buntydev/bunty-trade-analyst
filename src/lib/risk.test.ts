import { describe, expect, it } from "vitest";
import { assessFees, liquidationPrice, plannedNetR, priceForNetR, sizePosition } from "./risk";

describe("risk", () => {
  it("sizes a position from equity and the stop", () => {
    const plan = sizePosition({
      equity: 1000,
      riskPct: 5,
      leverage: 10,
      maxLeverage: 40,
      entry: 100,
      stop: 95,
      target: 110,
      side: "long",
    });
    expect(plan?.qty).toBeCloseTo(10);
    expect(plan?.notional).toBeCloseTo(1000);
    expect(plan?.requiredLeverage).toBeCloseTo(1);
    expect(plan?.capped).toBe(false);
    expect(plan?.actualRiskUsd).toBeCloseTo(50);
  });

  it("caps size when the stop would need more leverage than allowed", () => {
    const plan = sizePosition({
      equity: 1000,
      riskPct: 5,
      leverage: 10,
      maxLeverage: 40,
      entry: 100,
      stop: 99.8,
      target: 101,
      side: "long",
    });
    expect(plan?.capped).toBe(true);
    expect(plan?.notional).toBeCloseTo(10_000);
    expect(plan?.qty).toBeCloseTo(100);
    expect(plan?.actualRiskUsd).toBeCloseTo(20);
  });

  it("puts isolated liquidation beyond a modest stop and inside a wide one", () => {
    const liq = liquidationPrice(100, "long", 10, 40);
    expect(liq).toBeCloseTo(91.25);
    const safe = sizePosition({
      equity: 1000,
      riskPct: 1,
      leverage: 10,
      maxLeverage: 40,
      entry: 100,
      stop: 95,
      target: 110,
      side: "long",
    });
    expect(safe?.stopBeforeLiquidation).toBe(true);
    const unsafe = sizePosition({
      equity: 1000,
      riskPct: 5,
      leverage: 40,
      maxLeverage: 40,
      entry: 100,
      stop: 90,
      target: 120,
      side: "long",
    });
    expect(unsafe?.liquidation).toBeCloseTo(98.75);
    expect(unsafe?.stopBeforeLiquidation).toBe(false);
  });

  it("solves a target whose net R is exactly 2 after taker fees", () => {
    const target = priceForNetR(100, 99.5, "long", 2);
    expect(target).not.toBeNull();
    expect(plannedNetR(100, 99.5, target as number, "long")).toBeCloseTo(2, 5);
    const shortTarget = priceForNetR(100, 100.5, "short", 2);
    expect(plannedNetR(100, 100.5, shortTarget as number, "short")).toBeCloseTo(2, 5);
  });

  it("rejects a tiny EUR scalp at 50x because fees win", () => {
    const scalp = assessFees({ entry: 1.094, target: 1.0946, leverage: 50, kind: "fx" });
    expect(scalp.fail).toBe(true);
    expect(scalp.detail.toLowerCase()).toContain("fee");
    const real = assessFees({ entry: 100, target: 103, leverage: 10, kind: "crypto" });
    expect(real.fail).toBe(false);
  });
});
