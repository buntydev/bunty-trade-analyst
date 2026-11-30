"use client";

import { useEffect, useRef, useState } from "react";
import { parseHyperliquidCandle, parseHyperliquidMid, parseLighterCandle, type TapeStatus } from "@/lib/tape";
import type { Candle, Venue } from "@/lib/types";

export function useLiveTape(options: {
  venue: Venue;
  coin: string;
  marketId?: number | null;
  interval: string;
  dex?: string | null;
}) {
  const [status, setStatus] = useState<TapeStatus>("connecting");
  const [mid, setMid] = useState<number | null>(null);
  const [candle, setCandle] = useState<Candle | null>(null);
  const [closes, setCloses] = useState(0);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    seen.current = null;
    setCandle(null);
    setStatus("connecting");
    let socket: WebSocket | null = null;
    let stopped = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (stopped) return;
      if (options.venue === "lighter" && (options.marketId == null || !Number.isFinite(options.marketId))) {
        setStatus("offline");
        return;
      }
      const url =
        options.venue === "lighter"
          ? "wss://mainnet.zklighter.elliot.ai/stream?readonly=true"
          : "wss://api.hyperliquid.xyz/ws";
      socket = new WebSocket(url);
      socket.onopen = () => {
        if (stopped || !socket) return;
        retry = 0;
        setStatus("live");
        if (options.venue === "lighter") {
          socket.send(JSON.stringify({ type: "subscribe", channel: `candle/${options.marketId}/${options.interval}` }));
        } else {
          socket.send(
            JSON.stringify({
              method: "subscribe",
              subscription: { type: "candle", coin: options.coin, interval: options.interval },
            }),
          );
          const subscription: Record<string, string> = { type: "allMids" };
          if (options.dex) subscription.dex = options.dex;
          socket.send(JSON.stringify({ method: "subscribe", subscription }));
        }
      };
      socket.onmessage = (event) => {
        let message: unknown;
        try {
          message = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!message || typeof message !== "object") return;
        const body = message as { channel?: string; type?: string; data?: unknown };
        if (options.venue === "hyperliquid" && body.channel === "allMids") {
          const price = parseHyperliquidMid(body.data, options.coin);
          if (price) setMid(price);
        }
        const next =
          options.venue === "lighter"
            ? body.type === "update/candle" || body.type === "subscribed/candle"
              ? parseLighterCandle(message)
              : null
            : body.channel === "candle"
              ? parseHyperliquidCandle(body.data)
              : null;
        if (!next) return;
        setCandle(next);
        setMid((current) => current ?? next.close);
        if (seen.current != null && next.time > seen.current) setCloses((count) => count + 1);
        seen.current = Math.max(seen.current ?? 0, next.time);
        if (options.venue === "hyperliquid") setMid((current) => (body.channel === "candle" ? next.close : current));
        else setMid(next.close);
      };
      socket.onerror = () => setStatus("reconnecting");
      socket.onclose = () => {
        if (stopped) return;
        setStatus("reconnecting");
        const wait = Math.min(10_000, 800 * 2 ** retry);
        retry += 1;
        setTimeout(connect, wait);
      };
    };

    connect();
    ping = setInterval(() => {
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      if (options.venue === "lighter") socket.send(JSON.stringify({ type: "ping" }));
      else socket.send(JSON.stringify({ method: "ping" }));
    }, 20_000);

    return () => {
      stopped = true;
      if (ping) clearInterval(ping);
      socket?.close();
    };
  }, [options.venue, options.coin, options.marketId, options.interval, options.dex]);

  return { status, mid, candle, closes };
}
