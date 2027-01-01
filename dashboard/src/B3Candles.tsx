// Candles that can be dragged and zoomed, drawn by TradingView's Lightweight Charts. Loaded only by the pages that show it.
//
// TradingView Lightweight Charts™
// Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/
import { type AutoscaleInfo, CandlestickSeries, createChart, createSeriesMarkers, HistogramSeries, LineSeries, LineStyle, LineType, type IChartApi, type IPriceLine, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { barAt, fits, type Bar, type Trade } from "./b3Prices";
import { number } from "./B3Shell";
import { HERE, shifted } from "./b3Time";

export interface LineOf {
  name: string;
  tone: string;
  values: Array<number | null>;
}
/** An indicator under the prices. `values`: of the closed candles, which are the first ones. */
export interface Lower {
  id: string;
  lines: LineOf[];
  bands: number[];
  range: [number, number] | null;
  digits: number;
}

/** Drawn over the prices: its main line, then the others, thinner. */
export interface Over {
  id: string;
  tone: string;
  /** Dots, or levels that hold and then jump. */
  shape: "line" | "dots" | "steps";
  values: Array<Array<number | null>>;
}
/** A candle where the indicator looked at entered a reading; 0 when it has no side. */
export type Turn = [at: number, side: -1 | 0 | 1];

const MINUTE = 60_000;
const HEIGHT = 340;
const LOWER = 160;
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit" });
/** The library writes hours in UTC and has no time zones: it gets the time here as if it were UTC. */
const written = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

interface Parts {
  chart: IChartApi;
  price: ISeriesApi<"Candlestick">;
  volume: ISeriesApi<"Histogram">;
  marks: ISeriesMarkersPluginApi<Time>;
  color: (name: string, tone?: string) => string;
}

export default function B3Candles({ bars, minutes, d, lower, over = [], turns = [], trades, chosen, forming }: { bars: Bar[]; minutes: number; d: number; lower?: Lower; over?: Over[]; turns?: Turn[]; trades: Trade[]; chosen: Trade | null; /** How many of the last are not closed. */ forming: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [parts, setParts] = useState<Parts | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const levels = useRef<Array<number | null>>([]);
  const timeOf = (b: Bar) => (shifted(b.at - minutes * MINUTE, HERE) / 1000) as UTCTimestamp;

  useEffect(() => {
    const el = box.current!;
    const color = (name: string, tone = "") => {
      const probe = el.appendChild(document.createElement("i"));
      probe.className = tone;
      const got = getComputedStyle(probe).getPropertyValue(name).trim();
      probe.remove();
      return got;
    };
    const [up, down, line] = [color("--series", "b3-buy"), color("--series", "b3-sell"), color("--axis")];
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: color("--text-2"), fontFamily: getComputedStyle(el).fontFamily, fontSize: 12, panes: { enableResize: false, separatorColor: line } },
      grid: { vertLines: { color: color("--grid") }, horzLines: { color: color("--grid") } },
      localization: { locale: "pt-BR", timeFormatter: (t: Time) => written.format(Number(t) * 1000).replace(",", "") },
      crosshair: { mode: 0 },
      rightPriceScale: { borderColor: line },
      timeScale: { borderColor: line, timeVisible: true, secondsVisible: false, rightOffset: 4 },
      // The wheel moves the page until the chart is clicked; a finger going up or down always does.
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false },
    });
    const price = chart.addSeries(CandlestickSeries, {
      upColor: up,
      borderUpColor: up,
      wickUpColor: up,
      downColor: down,
      borderDownColor: down,
      wickDownColor: down,
      autoscaleInfoProvider: (own: () => AutoscaleInfo | null) => {
        const got = own();
        if (!got?.priceRange) return got;
        const [minValue, maxValue] = fits([got.priceRange.minValue, got.priceRange.maxValue], levels.current);
        return { ...got, priceRange: { minValue, maxValue } };
      },
    });
    price.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.2 } });
    const volume = chart.addSeries(HistogramSeries, { priceScaleId: "vol", color: line, lastValueVisible: false, priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
    chart.subscribeCrosshairMove((m) => setHover(m.logical === undefined ? null : Number(m.logical)));
    setParts({ chart, price, volume, marks: createSeriesMarkers(price), color });
    return () => {
      setParts(null);
      chart.remove();
    };
  }, []);

  // Before the candles: the first view is chosen once there are some.
  const shown = useRef(false);
  useEffect(() => {
    if (!parts) {
      shown.current = false;
      return;
    }
    const { price, volume, marks, chart, color } = parts;
    price.applyOptions({ priceFormat: { type: "custom", minMove: 10 ** -d, formatter: (x: number) => number(x, d) } });
    price.setData(bars.map((b) => ({ time: timeOf(b), open: b.o, high: b.h, low: b.l, close: b.c })));
    volume.setData(bars.some((b) => b.vol) ? bars.map((b) => ({ time: timeOf(b), value: b.vol })) : []);
    marks.setMarkers([
      ...turns.flatMap(([at, side]): Array<SeriesMarker<Time>> => {
        const k = bars.findIndex((b) => b.at === at);
        return k < 0 ? [] : [{ time: timeOf(bars[k]!), position: side < 0 ? "aboveBar" : "belowBar", shape: "circle", size: 0.7, color: side ? color("--series", side > 0 ? "b3-buy" : "b3-sell") : color("--text-2"), text: "" }];
      }),
      ...trades
        .filter((t) => !t.zone && (t.team || t === chosen))
        .flatMap((t): Array<SeriesMarker<Time>> => {
          const [i, j] = [barAt(bars, minutes, t.at), t.end && barAt(bars, minutes, t.end.at)];
          const tone = color("--series", t.side > 0 ? "b3-buy" : "b3-sell");
          return [
            ...(i === null ? [] : [{ time: timeOf(bars[i]!), position: t.side > 0 ? ("belowBar" as const) : ("aboveBar" as const), shape: t.side > 0 ? ("arrowUp" as const) : ("arrowDown" as const), color: tone, text: t.side > 0 ? "Compra" : "Venda" }]),
            ...(j === null ? [] : [{ time: timeOf(bars[j]!), position: t.side > 0 ? ("aboveBar" as const) : ("belowBar" as const), shape: "square" as const, color: color("--text-2"), text: "Saída" }]),
          ];
        }),
    ].sort((a, b) => Number(a.time) - Number(b.time)));
    if (!shown.current && bars.length) {
      shown.current = true;
      const n = box.current!.clientWidth < 600 ? 45 : 90;
      chart.timeScale().setVisibleLogicalRange({ from: bars.length - n, to: bars.length + 3 });
    }
  });

  const { entry, stop, target, key } = chosen ?? {};
  const [low, high] = chosen?.zone ?? [];
  useEffect(() => {
    levels.current = [entry ?? null, stop ?? null, target ?? null, low ?? null, high ?? null];
    if (!parts || entry === undefined) return;
    const { price, color } = parts;
    const line = (at: number, title: string, tone: string, lineStyle: LineStyle): IPriceLine => price.createPriceLine({ price: at, title, color: tone, lineWidth: 2, lineStyle, axisLabelVisible: true });
    const [ink, solid] = [color("--text-2"), LineStyle.Solid];
    const lines = [...(low === undefined ? [line(entry, "Entrada", ink, solid)] : low === high ? [line(low, "Região", ink, solid)] : [line(high!, "Região, até", ink, solid), line(low, "Região, de", ink, solid)]), line(stop!, "Stop", color("--critical"), LineStyle.Dashed), ...(target == null ? [] : [line(target, "Alvo", color("--good"), LineStyle.Dashed)])];
    return () => {
      levels.current = [];
      // The chart may be gone, and its lines with it.
      if (box.current?.firstChild) for (const l of lines) price.removePriceLine(l);
    };
  }, [parts, key, entry, stop, target, low, high]);

  const drawn = useRef<Array<ISeriesApi<"Line">>>([]);
  const id = lower?.id;
  useEffect(() => {
    if (!parts || !lower) return;
    const { chart, color } = parts;
    const range = lower.range;
    const series = lower.lines.map((l) =>
      chart.addSeries(
        LineSeries,
        {
          color: color("--series", l.tone),
          lineWidth: 2,
          priceLineVisible: false,
          priceFormat: { type: "custom", minMove: 10 ** -lower.digits, formatter: (x: number) => number(x, lower.digits) },
          ...(range && { autoscaleInfoProvider: () => ({ priceRange: { minValue: range[0], maxValue: range[1] } }) }),
        },
        1,
      ),
    );
    for (const b of lower.bands) series[0]!.createPriceLine({ price: b, color: color("--muted"), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
    const [top, bottom] = chart.panes();
    top!.setStretchFactor(HEIGHT);
    bottom!.setStretchFactor(LOWER);
    drawn.current = series;
    return () => {
      drawn.current = [];
      if (box.current?.firstChild) for (const s of series) chart.removeSeries(s);
    };
  }, [parts, id]);
  useEffect(() => {
    drawn.current.forEach((s, k) => s.setData(bars.map((b, i) => ({ time: timeOf(b), ...(lower!.lines[k]!.values[i] != null && { value: lower!.lines[k]!.values[i]! }) }))));
  });

  const above = useRef<Array<Array<ISeriesApi<"Line">>>>([]);
  const names = over.map((o) => `${o.id} ${o.tone} ${o.values.length}`).join();
  useEffect(() => {
    if (!parts) return;
    const { chart, color } = parts;
    above.current = over.map((o) =>
      o.values.map((_, k) =>
        chart.addSeries(LineSeries, {
          color: color("--series", o.tone),
          lineWidth: k ? 1 : 2,
          lineStyle: k ? LineStyle.Dashed : LineStyle.Solid,
          lineType: o.shape === "steps" ? LineType.WithSteps : LineType.Simple,
          ...(o.shape === "dots" && { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 }),
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
          // A far line must not flatten the candles.
          autoscaleInfoProvider: () => null,
        }),
      ),
    );
    return () => {
      const all = above.current.flat();
      above.current = [];
      if (box.current?.firstChild) for (const s of all) chart.removeSeries(s);
    };
  }, [parts, names]);
  useEffect(() => {
    above.current.forEach((lines, n) => lines.forEach((s, k) => s.setData(bars.map((b, i) => ({ time: timeOf(b), ...(over[n]!.values[k]![i] != null && { value: over[n]!.values[k]![i]! }) })))));
  });

  const zoom = (by: number) => {
    const scale = parts?.chart.timeScale();
    const r = scale?.getVisibleLogicalRange();
    if (r) scale!.setVisibleLogicalRange({ from: r.to - Math.max(10, Math.min(bars.length + 10, (r.to - r.from) * by)), to: r.to });
  };
  const move = (by: number) => {
    const scale = parts?.chart.timeScale();
    const r = scale?.getVisibleLogicalRange();
    if (r) scale!.setVisibleLogicalRange({ from: r.from + by, to: r.to + by });
  };
  const keys: Record<string, () => void> = { ArrowLeft: () => move(-10), ArrowRight: () => move(10), "+": () => zoom(0.7), "=": () => zoom(0.7), "-": () => zoom(1.4), End: () => parts?.chart.timeScale().scrollToRealTime() };
  const press = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || !keys[e.key]) return;
    e.preventDefault();
    keys[e.key]!();
  };
  const wheel = (on: boolean) => parts?.chart.applyOptions({ handleScroll: { mouseWheel: on }, handleScale: { mouseWheel: on } });
  const i = hover === null ? bars.length - 1 : Math.max(0, Math.min(bars.length - 1, hover));
  const at = bars[i];
  return (
    <>
      <div className="b3-ohlc">
        {at && (
          <p>
            {/* Its opening, as in Profit and TradingView. */}
            <span>
              {day.format(at.at)}, {clock.format(at.at - minutes * MINUTE)}
              {i >= bars.length - forming ? " (em formação)" : ""}
            </span>
            {([["Abriu", at.o], ["Máx.", at.h], ["Mín.", at.l], [i >= bars.length - forming ? "Agora" : "Fechou", at.c]] as const).map(([name, x]) => (
              <span key={name}>
                {name} <strong>{number(x, d)}</strong>
              </span>
            ))}
            {at.vol > 0 && (
              <span>
                Volume <strong>{number(at.vol)}</strong>
              </span>
            )}
            {lower?.lines.map((l) => (
              <span key={l.name}>
                {l.name} <strong>{l.values[i] == null ? "—" : number(l.values[i]!, lower.digits)}</strong>
              </span>
            ))}
          </p>
        )}
        <div role="group" aria-label="Aproximação do gráfico">
          <button type="button" aria-label="Aproximar" onClick={() => zoom(0.7)}>
            +
          </button>
          <button type="button" aria-label="Afastar" onClick={() => zoom(1.4)}>
            −
          </button>
          <button type="button" onClick={() => parts?.chart.timeScale().scrollToRealTime()}>
            Agora
          </button>
        </div>
      </div>
      <div
        ref={box}
        className="b3-candles"
        style={{ height: HEIGHT + (lower ? LOWER : 0) }}
        role="group"
        tabIndex={0}
        aria-label="Gráfico de candles. Setas movem, mais e menos aproximam e afastam."
        onKeyDown={press}
        onPointerDown={(e) => e.currentTarget.focus()}
        onFocus={() => wheel(true)}
        onBlur={() => wheel(false)}
      />
    </>
  );
}
