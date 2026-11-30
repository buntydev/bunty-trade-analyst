import type { MarketKind } from "./types";

const IST = "Asia/Kolkata";

export type SessionName = "dead" | "asia" | "london" | "overlap" | "newyork";
export type SessionQuality = "best" | "good" | "thin" | "dead";

export type SessionInfo = {
  name: SessionName;
  label: string;
  quality: SessionQuality;
  clock: string;
  date: string;
};

export function istParts(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const num = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  let hour = num("hour");
  if (hour === 24) hour = 0;
  return { year: num("year"), month: num("month"), day: num("day"), hour, minute: num("minute") };
}

/** 00:00 IST as a UTC millisecond timestamp. */
export function istMidnightMs(now = Date.now()): number {
  const { year, month, day } = istParts(now);
  return Date.UTC(year, month - 1, day, 0, 0, 0) - 5.5 * 60 * 60 * 1000;
}

export function istDateKey(time: number): string {
  const { year, month, day } = istParts(time);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatIst(now = Date.now(), withDate = false): string {
  const { hour, minute, day, month } = istParts(now);
  const clock = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} IST`;
  if (!withDate) return clock;
  const monthName = new Intl.DateTimeFormat("en-US", { timeZone: IST, month: "short" }).format(new Date(now));
  return `${day} ${monthName} ${clock}`.replace(String(month), monthName);
}

/**
 * Crypto trades all day, but liquidity still follows London and New York.
 * EUR perps are dead outside the London day. Times are IST, year round.
 * Asia 05:30–13:30, London 13:30–20:00, overlap 20:00–22:30, New York until 02:30, then dead.
 */
export function sessionAt(now = Date.now(), kind: MarketKind = "crypto"): SessionInfo {
  const { hour, minute, year, month, day } = istParts(now);
  const mins = hour * 60 + minute;
  const clock = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} IST`;
  const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  let name: SessionName;
  let label: string;
  if (mins >= 150 && mins < 330) {
    name = "dead";
    label = "Dead zone";
  } else if (mins >= 330 && mins < 810) {
    name = "asia";
    label = "Asia";
  } else if (mins >= 810 && mins < 1200) {
    name = "london";
    label = "London";
  } else if (mins >= 1200 && mins < 1350) {
    name = "overlap";
    label = "London / New York overlap";
  } else {
    name = "newyork";
    label = "New York";
  }
  let quality: SessionQuality;
  if (kind === "fx") {
    if (name === "overlap") quality = "best";
    else if (name === "london") quality = "good";
    else if (name === "newyork") quality = "thin";
    else quality = "dead";
  } else if (name === "overlap") quality = "best";
  else if (name === "london" || name === "newyork") quality = "good";
  else if (name === "asia") quality = "thin";
  else quality = "dead";
  return { name, label, quality, clock, date };
}
