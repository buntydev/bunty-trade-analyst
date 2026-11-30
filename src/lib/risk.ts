import { FEE_PER_SIDE, ROUND_TRIP_FEE, type MarketKind, type Side } from "./types";

export function maintenanceMarginRate(maxLeverage: number): number {
  if (!Number.isFinite(maxLeverage) || maxLeverage <= 1) return 0.0125;
  return 1 / (2 * maxLeverage);
}

/** Approximate isolated liquidation on the first margin tier. */
export function liquidationPrice(entry: number, side: Side, leverage: number, maxLeverage: number): number | null {
  if (!(entry > 0) || !(leverage > 0)) return null;
  const maintenance = maintenanceMarginRate(maxLeverage);
  const initial = 1 / leverage;
  if (initial <= maintenance) return null;
  return side === "long" ? entry * (1 - initial + maintenance) : entry * (1 + initial - maintenance);
}

export function rewardDistanceForNetR(entry: number, stop: number, side: Side, netR: number): number | null {
  const risk = Math.abs(entry - stop);
  if (!(entry > 0) || !(risk > 0) || !(netR > 0)) return null;
  const fee = FEE_PER_SIDE;
  const netLoss = side === "long" ? risk * (1 - fee) + 2 * fee * entry : risk * (1 + fee) + 2 * fee * entry;
  const denominator = side === "long" ? 1 - fee : 1 + fee;
  return (netR * netLoss + 2 * fee * entry) / denominator;
}

export function priceForNetR(entry: number, stop: number, side: Side, netR: number): number | null {
  const distance = rewardDistanceForNetR(entry, stop, side, netR);
  if (distance == null) return null;
  return side === "long" ? entry + distance : entry - distance;
}

/** Planned reward divided by the loss at the stop, both after taker fees. */
export function plannedNetR(entry: number, stop: number, target: number, side: Side): number | null {
  if (![entry, stop, target].every((value) => Number.isFinite(value))) return null;
  const reward = side === "long" ? target - entry : entry - target;
  const risk = side === "long" ? entry - stop : stop - entry;
  if (!(risk > 0)) return null;
  const netReward = reward - FEE_PER_SIDE * entry - FEE_PER_SIDE * Math.abs(target);
  const netLoss = risk + FEE_PER_SIDE * entry + FEE_PER_SIDE * Math.abs(stop);
  if (!(netLoss > 0)) return null;
  return netReward / netLoss;
}

export function assessFees(args: {
  entry: number;
  target: number;
  leverage: number;
  kind: MarketKind;
}): { fail: boolean; detail: string; movePct: number; feeShare: number } {
  const movePct = args.entry > 0 ? Math.abs(args.target - args.entry) / args.entry : 0;
  const feeShare = movePct > 0 ? ROUND_TRIP_FEE / movePct : Number.POSITIVE_INFINITY;
  const moveBps = movePct * 100;
  const feeOnMargin = ROUND_TRIP_FEE * args.leverage * 100;
  const rewardOnMargin = movePct * args.leverage * 100;
  const tiny = movePct < ROUND_TRIP_FEE * 2;
  const fxScalp = args.kind === "fx" && args.leverage >= 20 && movePct < 0.003;
  if (tiny || fxScalp) {
    return {
      fail: true,
      movePct,
      feeShare,
      detail: `The target moves ${moveBps.toFixed(3)}% and the round trip is about 0.09%. At ${args.leverage}x that is ${rewardOnMargin.toFixed(2)}% on margin before a ${feeOnMargin.toFixed(2)}% fee. Fees eat this ${args.kind === "fx" ? "FX scalp" : "trade"}.`,
    };
  }
  return {
    fail: false,
    movePct,
    feeShare,
    detail: `Target move is ${moveBps.toFixed(2)}% against a 0.09% round trip (${(feeShare * 100).toFixed(0)}% of the move). Fees are paid, not ignored.`,
  };
}

export type RiskPlan = {
  equity: number;
  riskPct: number;
  riskUsd: number;
  actualRiskUsd: number;
  actualRiskPct: number;
  qty: number;
  notional: number;
  requiredLeverage: number;
  leverage: number;
  capped: boolean;
  liquidation: number | null;
  liquidationDistancePct: number | null;
  stopBeforeLiquidation: boolean;
  feeUsd: number;
  grossTargetUsd: number;
  netTargetUsd: number;
  netLossUsd: number;
  netR: number | null;
  grossR: number | null;
};

export function sizePosition(args: {
  equity: number;
  riskPct: number;
  leverage: number;
  maxLeverage: number;
  entry: number;
  stop: number;
  target: number;
  side: Side;
}): RiskPlan | null {
  const { equity, entry, stop, target, side } = args;
  if (!(equity > 0) || !(entry > 0)) return null;
  const riskDist = side === "long" ? entry - stop : stop - entry;
  if (!(riskDist > 0)) return null;
  const leverage = Math.min(args.leverage, args.maxLeverage);
  const riskUsd = equity * (args.riskPct / 100);
  let qty = riskUsd / riskDist;
  let notional = qty * entry;
  const requiredLeverage = notional / equity;
  let capped = false;
  if (requiredLeverage > leverage) {
    notional = equity * leverage;
    qty = notional / entry;
    capped = true;
  }
  const actualRiskUsd = qty * riskDist;
  const feeUsd = qty * FEE_PER_SIDE * entry + qty * FEE_PER_SIDE * Math.abs(target);
  const grossTargetUsd = qty * (side === "long" ? target - entry : entry - target);
  const netTargetUsd = grossTargetUsd - feeUsd;
  const netLossUsd = actualRiskUsd + qty * FEE_PER_SIDE * entry + qty * FEE_PER_SIDE * Math.abs(stop);
  const liquidation = liquidationPrice(entry, side, leverage, args.maxLeverage);
  const stopBeforeLiquidation =
    liquidation == null ? false : side === "long" ? liquidation < stop : liquidation > stop;
  const liquidationDistancePct =
    liquidation == null || entry === 0 ? null : (Math.abs(entry - liquidation) / entry) * 100;
  const grossR = actualRiskUsd > 0 ? grossTargetUsd / actualRiskUsd : null;
  return {
    equity,
    riskPct: args.riskPct,
    riskUsd,
    actualRiskUsd,
    actualRiskPct: (actualRiskUsd / equity) * 100,
    qty,
    notional,
    requiredLeverage,
    leverage,
    capped,
    liquidation,
    liquidationDistancePct,
    stopBeforeLiquidation,
    feeUsd,
    grossTargetUsd,
    netTargetUsd,
    netLossUsd,
    netR: netLossUsd > 0 ? netTargetUsd / netLossUsd : null,
    grossR,
  };
}
