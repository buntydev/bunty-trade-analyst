import { describe, expect, it } from "vitest";
import { decideVerdict, scoreChecks } from "./playbook";
import { CHECK_IDS, type Check, type Score } from "./types";

function score(raw: number): Score {
  return { pass: 0, fail: 0, warn: 0, percent: Math.round(raw), raw };
}

function decide(overrides: Partial<Parameters<typeof decideVerdict>[0]> = {}) {
  return decideVerdict({
    checks: [],
    score: score(82),
    side: "long",
    retestHeld: true,
    onBreakoutCandle: false,
    marketExtensionAtr: 0.3,
    entryExtensionAtr: 0.1,
    entryIsMarket: false,
    failedBreak: false,
    stopOk: true,
    netR: 2.3,
    feeFail: false,
    liqFail: false,
    htfOpposes: false,
    ...overrides,
  });
}

describe("playbook scoring and verdict", () => {
  it("gives a full pass 100 and counts warnings as half", () => {
    const checks: Check[] = [
      ...Array.from({ length: 16 }, (_, i) => ({
        id: `p${i}`,
        name: "pass",
        status: "pass" as const,
        critical: false,
        detail: "",
      })),
      { id: "w", name: "warn", status: "warn", critical: false, detail: "" },
      { id: "f", name: "fail", status: "fail", critical: false, detail: "" },
    ];
    const result = scoreChecks(checks);
    expect(result.pass).toBe(16);
    expect(result.warn).toBe(1);
    expect(result.fail).toBe(1);
    expect(result.raw).toBeCloseTo((16.5 / 18) * 100);
    expect(result.percent).toBe(92);
  });

  it("keeps the live checklist ids stable", () => {
    expect(CHECK_IDS).toHaveLength(18);
    expect(CHECK_IDS).toContain("breakout_candle");
    expect(CHECK_IDS).toContain("retest");
    expect(CHECK_IDS).toContain("fees");
    expect(CHECK_IDS).toContain("extension");
  });

  it("takes a held retest and refuses the breakout candle", () => {
    expect(decide().verdict).toBe("TAKE");
    expect(decide().path).toBe("retest");
    const waiting = decide({
      retestHeld: false,
      onBreakoutCandle: true,
      entryIsMarket: true,
      marketExtensionAtr: 0.4,
      score: score(60),
    });
    expect(waiting.verdict).toBe("WAIT");
    expect(waiting.headline.toLowerCase()).toContain("breakout candle");
  });

  it("allows the fallback only at 75% and inside 1 ATR", () => {
    const allowed = decide({
      retestHeld: false,
      onBreakoutCandle: true,
      entryIsMarket: true,
      marketExtensionAtr: 0.6,
      score: score(80),
    });
    expect(allowed.verdict).toBe("TAKE");
    expect(allowed.path).toBe("fallback");
    const chased = decide({
      retestHeld: false,
      entryIsMarket: true,
      marketExtensionAtr: 1.4,
      score: score(90),
    });
    expect(chased.verdict).toBe("AVOID");
  });

  it("waits when there is no level to trade", () => {
    const waiting = decide({ marketExtensionAtr: null, retestHeld: false, stopOk: false, entryExtensionAtr: null });
    expect(waiting.verdict).toBe("WAIT");
    expect(waiting.headline.toLowerCase()).toContain("level");
  });

  it("avoids a fee-killed trade and a liquidation inside the stop", () => {
    expect(decide({ feeFail: true }).verdict).toBe("AVOID");
    expect(decide({ liqFail: true }).verdict).toBe("AVOID");
    expect(decide({ htfOpposes: true }).verdict).toBe("AVOID");
    expect(decide({ netR: 0.4 }).verdict).toBe("AVOID");
  });
});
