// The candles of a market and its indicators, asked for every few seconds.
import { useEffect, useState } from "react";
import type { Bar, Market } from "./b3Prices";

export type Id = "ifr" | "macd" | "estocastico" | "adx" | "roc" | "cci" | "mfi" | "placar";
export type Side = -1 | 0 | 1;
export interface Past {
  n: number;
  share: number;
  chance: number;
  luck: number;
  shares: [number, number];
  points: [number, number];
  verdict: "acaso" | "contra" | "nao-paga" | "paga";
}
export type After = [Past | null, Past | null, Past | null];
export interface Item {
  id: Id;
  value: number | null;
  lines: Array<Array<number | null>>;
  side: Side;
  age: number;
  past: { rise: After; fall: After };
}
export interface Board {
  market: Market;
  minutes: number;
  at: number | null;
  price: number | null;
  stale: boolean;
  have: number;
  need: number;
  candles: Bar[];
  /** Not closed yet: only for the chart. */
  open: Bar[];
  items: Item[];
  cost: number;
  periods: [string, string];
}
const EVERY_MS = 5_000;

export function useBoard(market: Market, minutes: string): [Board | null, string | null] {
  const [got, setGot] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    setError(null);
    const ask = async () => {
      try {
        const r = await fetch(`/b3/indicadores/${market}/${minutes}`, { cache: "no-store", signal: stop.signal });
        if (r.ok) setGot((await r.json()) as Board);
        // Without a session the page is already asking for the password.
        setError(r.ok || r.status === 401 ? null : "Os preços não chegaram. O programa tenta de novo sozinho.");
      } catch {
        if (!stop.signal.aborted) setError("Os indicadores não carregaram. O programa tenta de novo sozinho.");
      }
    };
    void ask();
    const t = setInterval(() => void ask(), EVERY_MS);
    return () => {
      clearInterval(t);
      stop.abort();
    };
  }, [market, minutes]);
  return [got?.market === market && String(got.minutes) === minutes ? got : null, error];
}
