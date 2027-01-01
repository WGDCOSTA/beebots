// The candle chart with the simulated trades on it: in the indicators' page, and among the live signals.
import { lazy, Suspense, useState } from "react";
import { useBoard, type Board } from "./b3Board";
import { joined, tradesOf, type Trade } from "./b3Prices";
import type { Lower, Over, Turn } from "./B3Candles";
import type { B3Snapshot } from "./B3Feed";
import { Choice, digits, NAME, number, type Asset } from "./B3Shell";
import { Waiting } from "./B3Tape";
import { HERE } from "./b3Time";

const B3Candles = lazy(() => import("./B3Candles"));
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
const full = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const nameOf = (t: Trade) => `${t.side > 0 ? "▲" : "▼"} ${full.format(t.at)} · ${t.name}${t.team ? "" : " (em observação)"}${t.zone ? " · esperando a região" : t.open ? " · aberta" : ""}`;

/** The quote of this second, while there is one. */
export function quoteOf(live: B3Snapshot | null, market: string) {
  const a = live?.assets.find((x) => x.root === market);
  return a?.state === "live" && a.last !== null && a.quoteTs !== null ? { price: a.last, at: a.quoteTs } : null;
}

export function TradeChart({ b, live, d, lower, over, turns }: { b: Board; live: B3Snapshot | null; d: number; lower?: Lower; over?: Over[]; turns?: Turn[] }) {
  const [picked, setPicked] = useState("");
  const trades = live ? tradesOf(live, b.market) : [];
  const chosen = trades.find((t) => t.key === picked) ?? trades.find((t) => t.team && t.open) ?? null;
  const bars = joined(b, quoteOf(live, b.market));
  return (
    <>
      {trades.length > 0 && (
        <label className="b3-pick">
          Operação simulada no gráfico
          <select value={chosen?.key ?? ""} onChange={(e) => setPicked(e.target.value)}>
            {!chosen && <option value="">Escolha para ver entrada, stop e alvo</option>}
            {trades.map((t) => (
              <option key={t.key} value={t.key}>
                {nameOf(t)}
              </option>
            ))}
          </select>
        </label>
      )}
      <Suspense fallback={<Waiting>Carregando o gráfico</Waiting>}>
        <B3Candles key={`${b.market}${b.minutes}`} bars={bars} minutes={b.minutes} d={d} trades={trades} chosen={chosen} forming={bars.length - b.candles.length} {...(lower && { lower })} {...(over && { over })} {...(turns && { turns })} />
      </Suspense>
      {chosen && (
        <p className="b3-levels">
          <strong>{chosen.side > 0 ? "▲ Compra" : "▼ Venda"} {chosen.zone ? "esperando" : "simulada"}</strong>
          <span>às {clock.format(chosen.at)}</span>
          <span>{chosen.zone ? `Região ${number(chosen.zone[0], d)} a ${number(chosen.zone[1], d)}` : `Entrada ${number(chosen.entry, d)}`}</span>
          <span>Stop {number(chosen.stop, d)}</span>
          <span>{chosen.target === null ? "Sem alvo" : `Alvo ${number(chosen.target, d)}`}</span>
          {chosen.end && (
            <span>
              Saída {number(chosen.end.price, d)} às {clock.format(chosen.end.at)}
            </span>
          )}
          {Math.abs(chosen.entry - chosen.stop) > chosen.entry / 100 && <span className="b3-muted">Este stop é longe demais para caber no desenho.</span>}
        </p>
      )}
      <p className="b3-muted">
        Arraste para ver o passado. Clique no gráfico para aproximar com a roda do mouse. Gráfico: TradingView Lightweight Charts™, © 2025{" "}
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
          TradingView, Inc.
        </a>
      </p>
    </>
  );
}

const SIZES = ["1", "5", "15"] as const;

/** Kept above the board, which goes away while there is no connection. */
export const useChoice = () => useState<{ asset: Asset; size: (typeof SIZES)[number] }>({ asset: "WIN", size: "5" });

/** Among the live signals: prices only. */
export function LiveChart({ live, choice: [{ asset, size }, choose] }: { live: B3Snapshot; choice: ReturnType<typeof useChoice> }) {
  const [b, error] = useBoard(asset, size, "?linhas=");
  return (
    <section className="b3-panel b3-live-chart">
      <h3>Gráfico de candles</h3>
      <div className="b3-bar">
        <Choice label="Ativo" options={(["WIN", "WDO"] as const).map((a) => [a, NAME[a]])} value={asset} onChange={(a) => choose({ asset: a, size })} />
        <Choice label="Tempo de cada candle" options={SIZES.map((s) => [s, `${s} min`])} value={size} onChange={(s) => choose({ asset, size: s })} />
      </div>
      {error && (
        <p className="b3-warning" role="alert">
          ■ {error}
        </p>
      )}
      {!b && !error && <Waiting>Carregando</Waiting>}
      {b?.at != null && b.stale && <p className="b3-warning">■ Mercado fechado ou sem dados novos. O último candle fechou em {full.format(b.at)}.</p>}
      {b && (b.candles.length ? <TradeChart b={b} live={live} d={digits(asset)} /> : <Waiting>Sem candles para desenhar. Abra o MetaTrader 5 e o atalho Beebots B3</Waiting>)}
    </section>
  );
}
