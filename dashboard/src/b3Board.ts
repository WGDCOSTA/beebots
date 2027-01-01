// The candles of a market and its indicators, asked for every few seconds.
import { useEffect, useState } from "react";
import type { BoardView, Item, Past, Shown, Sides, Stir } from "../../src/b3/indicators/board.js";
import type { Id } from "../../src/b3/indicators/calc.js";
import type { Market } from "./b3Prices";
import { FACTORY, tasteIn, type Taste } from "./b3Taste";

export { FACTORY, MOST, type Taste } from "./b3Taste";

export type { Id, Item, Past, Shown, Sides, Stir };
export type Board = BoardView;
export type Side = -1 | 0 | 1;
const KEY = "b3-indicadores";
const EVERY_MS = 5_000;

/** `ask`: what goes after the address. Until the new answer comes, the one before stays. */
export function useBoard(market: Market, minutes: string, ask = ""): [Board | null, string | null] {
  const [got, setGot] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    setError(null);
    const get = async () => {
      try {
        const r = await fetch(`/b3/indicadores/${market}/${minutes}${ask}`, { cache: "no-store", signal: stop.signal });
        if (r.ok) setGot((await r.json()) as Board);
        // Without a session the page is already asking for the password.
        setError(r.ok || r.status === 401 ? null : "Os preços não chegaram. O programa tenta de novo sozinho.");
      } catch {
        if (!stop.signal.aborted) setError("Os indicadores não carregaram. O programa tenta de novo sozinho.");
      }
    };
    void get();
    const t = setInterval(() => void get(), EVERY_MS);
    return () => {
      clearInterval(t);
      stop.abort();
    };
  }, [market, minutes, ask]);
  return [got?.market === market && String(got.minutes) === minutes ? got : null, error];
}

export function useTaste(): [Taste, (t: Taste) => void] {
  const [taste, setTaste] = useState(() => {
    try {
      return tasteIn(localStorage.getItem(KEY));
    } catch {
      return FACTORY;
    }
  });
  return [
    taste,
    (t) => {
      setTaste(t);
      try {
        localStorage.setItem(KEY, JSON.stringify(t));
      } catch {
        // It lasts until the page closes.
      }
    },
  ];
}
