import { ROUND_TRIP_FEE, type Side } from "./types";

export type ClosedTrade = {
  symbol: string;
  side: Side;
  entry: number;
  exit: number;
  stop: number | null;
  target: number | null;
  qty: number | null;
  fee: number | null;
  leverage: number | null;
  time: string | null;
  notes: string | null;
};

export type Mistake = { id: string; label: string };

export type TaggedTrade = ClosedTrade & {
  movePct: number;
  grossUsd: number | null;
  feeUsd: number | null;
  netUsd: number | null;
  rMultiple: number | null;
  result: "win" | "loss" | "scratch";
  mistakes: Mistake[];
};

export type ReviewReport = {
  trades: number;
  wins: number;
  losses: number;
  scratches: number;
  winRate: number | null;
  avgR: number | null;
  expectancyR: number | null;
  expectancyUsd: number | null;
  profitFactor: number | null;
  mistakes: Array<Mistake & { count: number }>;
  rows: TaggedTrade[];
};

const MISTAKE_LABELS: Record<string, string> = {
  no_stop: "No stop",
  no_target: "No target before entry",
  poor_rr: "Planned reward under 2R",
  fee_eaten: "Fees ate the move",
  fx_scalp: "Tiny FX scalp at high leverage",
  stop_violated: "Loss bigger than 1R",
  revenge: "Third loss in a row on the same market",
};

export function reviewTrades(trades: ClosedTrade[]): ReviewReport {
  const ordered = [...trades].sort((a, b) => (stamp(a.time) ?? 0) - (stamp(b.time) ?? 0));
  const streaks = new Map<string, { count: number; last: number | null }>();
  const rows: TaggedTrade[] = ordered.map((trade) => {
    const tagged = tagTrade(trade);
    const key = trade.symbol.toUpperCase();
    const streak = streaks.get(key) ?? { count: 0, last: null };
    const time = stamp(trade.time);
    if (tagged.result === "loss") {
      const close = streak.last == null || time == null || time - streak.last <= 3 * 60 * 60 * 1000;
      streak.count = close ? streak.count + 1 : 1;
      streak.last = time ?? streak.last;
      if (streak.count >= 3) tagged.mistakes.push({ id: "revenge", label: MISTAKE_LABELS.revenge });
    } else {
      streak.count = 0;
      streak.last = time ?? streak.last;
    }
    streaks.set(key, streak);
    return tagged;
  });

  const wins = rows.filter((row) => row.result === "win");
  const losses = rows.filter((row) => row.result === "loss");
  const scratches = rows.filter((row) => row.result === "scratch");
  const rs = rows.map((row) => row.rMultiple).filter((value): value is number => value != null);
  const winRs = wins.map((row) => row.rMultiple).filter((value): value is number => value != null);
  const lossRs = losses.map((row) => row.rMultiple).filter((value): value is number => value != null);
  const n = rows.length;
  const avg = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
  const avgWinR = avg(winRs);
  const avgLossR = avg(lossRs.map((value) => Math.abs(value)));
  const expectancyR =
    n > 0 && avgWinR != null && avgLossR != null ? (wins.length / n) * avgWinR - (losses.length / n) * avgLossR : avg(rs);
  const nets = rows.map((row) => row.netUsd).filter((value): value is number => value != null);
  const useUsd = rows.length > 0 && rows.every((row) => row.netUsd != null);
  const signed = (row: TaggedTrade) => (useUsd ? (row.netUsd ?? 0) : (row.rMultiple ?? 0));
  const grossWin = rows.reduce((sum, row) => sum + Math.max(0, signed(row)), 0);
  const grossLoss = rows.reduce((sum, row) => sum + Math.abs(Math.min(0, signed(row))), 0);
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const mistake of row.mistakes) counts.set(mistake.id, (counts.get(mistake.id) ?? 0) + 1);
  }
  return {
    trades: n,
    wins: wins.length,
    losses: losses.length,
    scratches: scratches.length,
    winRate: n ? wins.length / n : null,
    avgR: avg(rs),
    expectancyR,
    expectancyUsd: avg(nets),
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : null,
    mistakes: [...counts.entries()]
      .map(([id, count]) => ({ id, label: MISTAKE_LABELS[id] ?? id, count }))
      .sort((a, b) => b.count - a.count),
    rows,
  };
}

function tagTrade(trade: ClosedTrade): TaggedTrade {
  const signed = trade.side === "long" ? trade.exit - trade.entry : trade.entry - trade.exit;
  const movePct = trade.entry !== 0 ? Math.abs(signed) / Math.abs(trade.entry) : 0;
  const grossUsd = trade.qty != null ? trade.qty * signed : null;
  const feeUsd =
    trade.fee != null ? trade.fee : trade.qty != null ? trade.qty * Math.abs(trade.entry) * ROUND_TRIP_FEE : null;
  const netUsd = grossUsd != null && feeUsd != null ? grossUsd - feeUsd : grossUsd;
  const risk = trade.stop != null ? Math.abs(trade.entry - trade.stop) : null;
  const rMultiple = risk && risk > 0 ? signed / risk : null;
  let result: TaggedTrade["result"];
  if (netUsd != null) result = netUsd > 0 ? "win" : netUsd < 0 ? "loss" : "scratch";
  else if (signed > 0 && movePct <= ROUND_TRIP_FEE) result = "scratch";
  else result = signed > 0 ? "win" : signed < 0 ? "loss" : "scratch";

  const mistakes: Mistake[] = [];
  if (trade.stop == null) mistakes.push({ id: "no_stop", label: MISTAKE_LABELS.no_stop });
  if (trade.target == null) mistakes.push({ id: "no_target", label: MISTAKE_LABELS.no_target });
  if (trade.stop != null && trade.target != null) {
    const planned = trade.side === "long" ? trade.target - trade.entry : trade.entry - trade.target;
    const plannedR = risk && risk > 0 ? planned / risk : null;
    if (plannedR != null && plannedR < 2) mistakes.push({ id: "poor_rr", label: MISTAKE_LABELS.poor_rr });
  }
  if ((signed > 0 && movePct <= ROUND_TRIP_FEE) || (grossUsd != null && grossUsd > 0 && netUsd != null && netUsd <= 0)) {
    mistakes.push({ id: "fee_eaten", label: MISTAKE_LABELS.fee_eaten });
  }
  const fx = /eur|gbp|jpy/i.test(trade.symbol);
  const leverage = trade.leverage ?? (fx ? 50 : null);
  if (fx && (leverage ?? 0) >= 20 && movePct < 0.003) {
    mistakes.push({ id: "fx_scalp", label: MISTAKE_LABELS.fx_scalp });
  }
  if (rMultiple != null && rMultiple < -1.15) mistakes.push({ id: "stop_violated", label: MISTAKE_LABELS.stop_violated });
  return { ...trade, movePct, grossUsd, feeUsd, netUsd, rMultiple, result, mistakes };
}

export function parseTrades(text: string): ClosedTrade[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const data = JSON.parse(trimmed) as unknown;
    const rows = Array.isArray(data)
      ? data
      : data && typeof data === "object" && Array.isArray((data as { trades?: unknown }).trades)
        ? (data as { trades: unknown[] }).trades
        : null;
    if (!rows) throw new Error("JSON should be a list of trades, or an object with a trades list.");
    return rows.map((row, index) => normalize(asRecord(row), index + 1));
  }
  const table = parseCsv(trimmed);
  if (table.length < 2) throw new Error("The CSV needs a header row and at least one trade.");
  const headers = table[0].map((cell) => cell.trim().toLowerCase());
  return table.slice(1).filter((line) => line.some((cell) => cell.trim())).map((line, index) => {
    const record: Record<string, string> = {};
    headers.forEach((header, i) => {
      record[header] = line[i] ?? "";
    });
    return normalize(record, index + 2);
  });
}

function normalize(row: Record<string, unknown>, line: number): ClosedTrade {
  const symbol = text(row, ["symbol", "coin", "market", "pair"]);
  const sideRaw = text(row, ["side", "direction", "dir"]).toLowerCase();
  const entry = number(row, ["entry", "entry_price", "avg_entry", "open"]);
  const exit = number(row, ["exit", "exit_price", "close", "close_price"]);
  if (!symbol || entry == null || exit == null || !sideRaw) {
    throw new Error(`Row ${line} needs a symbol, side, entry, and exit.`);
  }
  const side: Side = sideRaw === "short" || sideRaw === "sell" || sideRaw === "s" ? "short" : "long";
  if (sideRaw !== "long" && sideRaw !== "buy" && sideRaw !== "b" && side !== "short") {
    throw new Error(`Row ${line} has a side I can't read (${sideRaw}). Use long or short.`);
  }
  return {
    symbol,
    side,
    entry,
    exit,
    stop: number(row, ["stop", "stop_loss", "sl"]),
    target: number(row, ["target", "tp", "take_profit"]),
    qty: number(row, ["qty", "size", "quantity", "amount"]),
    fee: number(row, ["fee", "fees"]),
    leverage: number(row, ["leverage", "lev"]),
    time: text(row, ["time", "closed_at", "date", "timestamp"]) || null,
    notes: text(row, ["notes", "note", "comment"]) || null,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") return {};
  return value as Record<string, unknown>;
}

function text(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const found = Object.keys(row).find((item) => item.toLowerCase() === key);
    if (!found) continue;
    const value = row[found];
    if (value == null) continue;
    const string = String(value).trim();
    if (string) return string;
  }
  return "";
}

function number(row: Record<string, unknown>, keys: string[]): number | null {
  const raw = text(row, keys).replace(/[$,]/g, "");
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function stamp(value: string | null): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
