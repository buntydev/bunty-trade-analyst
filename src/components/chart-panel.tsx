"use client";

import { useEffect, useRef } from "react";
import type { Analysis } from "@/lib/model";
import type { PatternMark } from "@/lib/patterns";
import type { Candle, Timeframe } from "@/lib/types";

export function ChartPanel({
  analysis,
  timeframe,
  patterns = [],
  liveCandle = null,
}: {
  analysis: Analysis;
  timeframe: Timeframe;
  patterns?: PatternMark[];
  liveCandle?: Candle | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const seriesRef = useRef<{ update: (bar: { time: number; open: number; high: number; low: number; close: number }) => void } | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let dead = false;
    let chart: { remove: () => void } | null = null;

    (async () => {
      const lc = await import("lightweight-charts");
      if (dead || !ref.current) return;
      const instance = lc.createChart(ref.current, {
        autoSize: true,
        layout: {
          background: { type: lc.ColorType.Solid, color: "#10151c" },
          textColor: "#8b98a8",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        },
        grid: { vertLines: { color: "#1a2330" }, horzLines: { color: "#1a2330" } },
        rightPriceScale: { borderColor: "#263140" },
        timeScale: { borderColor: "#263140", timeVisible: timeframe !== "1d", secondsVisible: false },
        crosshair: { mode: lc.CrosshairMode.Normal },
        handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
        handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true },
      });
      const candles = instance.addCandlestickSeries({
        upColor: "#3dd68c",
        downColor: "#ff5d73",
        borderUpColor: "#3dd68c",
        borderDownColor: "#ff5d73",
        wickUpColor: "#3dd68c",
        wickDownColor: "#ff5d73",
      });
      const bundle = analysis.charts[timeframe];
      const points = bundle.candles.map((candle) => ({
        time: Math.floor(candle.time / 1000) as import("lightweight-charts").UTCTimestamp,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      }));
      candles.setData(points);
      const addLine = (values: Array<number | null>, color: string) => {
        const series = instance.addLineSeries({
          color,
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        series.setData(
          bundle.candles.flatMap((candle, index) =>
            values[index] == null
              ? []
              : [{ time: Math.floor(candle.time / 1000) as import("lightweight-charts").UTCTimestamp, value: values[index] as number }],
          ),
        );
      };
      addLine(bundle.ema20, "#e0a045");
      addLine(bundle.ema50, "#7aa2f7");
      addLine(bundle.vwap, "#5ec8d8");
      const mark = (price: number | null | undefined, color: string, title: string) => {
        if (price == null || !Number.isFinite(price)) return;
        candles.createPriceLine({
          price,
          color,
          lineWidth: 1,
          lineStyle: lc.LineStyle.Dashed,
          axisLabelVisible: true,
          title,
        });
      };
      const entry = analysis.plan.entry;
      const near = (price: number | null | undefined) =>
        price != null && entry != null && Math.abs(price - entry) / Math.abs(entry) < 0.0015;
      if (!near(analysis.level)) mark(analysis.level, "#d6d3d1", "Level");
      mark(entry, "#e0a045", "Entry");
      mark(analysis.plan.stop, "#ff5d73", "Stop");
      const t1 = analysis.plan.targets[0]?.price;
      const t2 = analysis.plan.targets[1]?.price;
      mark(t1, "#3dd68c", "T1");
      if (t2 != null && t1 != null && Math.abs(t2 - t1) / Math.abs(t1) > 0.002) mark(t2, "#8fd9b0", "T2");
      seriesRef.current = candles as unknown as typeof seriesRef.current;
      instance.timeScale().fitContent();
      chart = instance;
    })().catch(() => {
      /* The panel stays empty if the chart library fails to start. The numbers still render. */
    });

    return () => {
      dead = true;
      seriesRef.current = null;
      chart?.remove();
    };
  }, [analysis, timeframe, patterns]);

  useEffect(() => {
    if (!liveCandle || !seriesRef.current) return;
    try {
      seriesRef.current.update({
        time: Math.floor(liveCandle.time / 1000),
        open: liveCandle.open,
        high: liveCandle.high,
        low: liveCandle.low,
        close: liveCandle.close,
      });
    } catch {
      /* A tick can arrive before the chart is ready, or out of order after a reload. */
    }
  }, [liveCandle]);

  return <div ref={ref} className="h-[300px] w-full sm:h-[460px]" />;
}
