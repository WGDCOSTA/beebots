// The book and the tape, live from MetaTrader 5 or ProfitDLL. The owner can stop the tape to read it.
import { useState, type ReactNode } from "react";
import type { Level, OrderView, TapeView } from "./B3Feed";
import { Choice, digits, number, type Asset } from "./B3Shell";
import { HERE } from "./b3Time";

const second = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit", second: "2-digit" });
const minute = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });

export function Ladder({ t, asset, last }: { t: TapeView; asset: Asset; last: number | null }) {
  const d = digits(asset);
  const b = t.book;
  const most = b ? Math.max(1, ...[...b.bids, ...b.asks].map((l) => l[1])) : 1;
  const row = (l: Level, side: "buy" | "sell") => {
    const amount = (
      <td>
        <span className={`b3-lot b3-${side}`}>
          <i style={{ width: `${(100 * l[1]) / most}%` }} />
          <b>{number(l[1])}</b>
        </span>
      </td>
    );
    return (
      <tr key={`${side}${l[0]}`}>
        {side === "buy" ? amount : <td />}
        <th scope="row">{number(l[0], d)}</th>
        {side === "sell" ? amount : <td />}
      </tr>
    );
  };
  return (
    <section className="b3-panel">
      <h3>Book de ofertas</h3>
      {!b && (
        <Waiting>
          {t.gray ?? (t.auction ? "Leilão: o book volta com o pregão normal" : "Sem book agora: pode ser leilão, ou a corretora não libera o book")}
        </Waiting>
      )}
      {b && (
        <table className="b3-dom">
          <thead>
            <tr>
              <th scope="col">Querem comprar</th>
              <th scope="col">Preço</th>
              <th scope="col">Querem vender</th>
            </tr>
          </thead>
          <tbody>{[...b.asks].reverse().map((l) => row(l, "sell"))}</tbody>
          <tbody className="b3-mid">
            <tr>
              <td colSpan={3}>
                {last !== null && <strong>{number(last, d)}</strong>} diferença de {number(b.spread, d)} pontos
              </td>
            </tr>
          </tbody>
          <tbody>{b.bids.map((l) => row(l, "buy"))}</tbody>
        </table>
      )}
    </section>
  );
}

const SIDE = { "1": "▲ Compra", "-1": "▼ Venda", "0": "○ Não diz" } as const;
type Lots = "todas" | "grandes";

export function Times({ t, asset }: { t: TapeView; asset: Asset }) {
  const [lots, setLots] = useState<Lots>("todas");
  const [held, setHeld] = useState<{ asset: Asset; at: number; orders: OrderView[]; big: OrderView[] } | null>(null);
  const stopped = held?.asset === asset ? held : null;
  const d = digits(asset);
  const from = stopped ?? t;
  const orders = lots === "todas" ? from.orders : from.big;
  const named = orders.some((o) => o.broker);
  return (
    <section className="b3-panel">
      <div className="b3-live-head">
        <h3>Fita: quem está agredindo</h3>
        <button type="button" aria-pressed={!!stopped} disabled={!stopped && !t.orders.length} onClick={() => setHeld(stopped ? null : { asset, at: Date.now(), orders: t.orders, big: t.big })}>
          {stopped ? "Continuar" : "Pausar"}
        </button>
      </div>
      <Choice label="Tamanho das ordens" options={[["todas", "Todas"], ["grandes", `Lotes de ${t.bigFrom} ou mais`]]} value={lots} onChange={setLots} />
      {t.gray && <Waiting>{t.gray}</Waiting>}
      {t.note && <p className="b3-badge">■ {t.note}. A coluna “Agrediu” fica sem lado.</p>}
      {stopped && <p className="b3-badge">Fita pausada. O mercado continua andando.</p>}
      {!t.gray && !orders.length && <Waiting>{lots === "grandes" ? "Nenhuma ordem grande ainda" : "Nenhuma ordem ainda"}</Waiting>}
      {orders.length > 0 && (
        <div className="b3-scroll" tabIndex={0} role="region" aria-label="Últimas ordens, a mais nova em cima">
          <table className="b3-tape">
            <thead>
              <tr>
                <th scope="col">Hora</th>
                <th scope="col">Agrediu</th>
                <th scope="col">Lote</th>
                <th scope="col">Preço</th>
                {named && <th scope="col">Corretora</th>}
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className={`${o.side > 0 ? "b3-buy" : o.side < 0 ? "b3-sell" : ""}${o.quantity >= t.bigFrom ? " b3-big" : ""}`}>
                  <td>{second.format(o.ts)}</td>
                  <td>{SIDE[o.side]}</td>
                  <td>{number(o.quantity)}</td>
                  <td>{o.from === o.to ? number(o.to, d) : `${number(o.from, d)} → ${number(o.to, d)}`}</td>
                  {named && <td>{o.broker ?? "—"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Who leads now: only with a source that names the broker of each trade. */
export function LiveBrokers({ t }: { t: TapeView }) {
  const b = t.brokers;
  const most = Math.max(1, ...(b?.rows ?? []).map((r) => Math.abs(r.buy - r.sell)));
  return (
    <section className="b3-panel">
      <h3>Corretoras agredindo, ao vivo</h3>
      {!b && <Waiting>Só aparece com a ProfitDLL. O MetaTrader 5 não informa a corretora de cada negócio</Waiting>}
      {b && (
        <>
          <ul className="b3-rank">
            {b.rows.map((r) => {
              const net = r.buy - r.sell;
              return (
                <li key={r.code} title={`${number(r.buy)} comprados, ${number(r.sell)} vendidos`}>
                  <span>{r.name}</span>
                  <span className="b3-track b3-split">
                    <i className={net < 0 ? "b3-sell" : "b3-buy"} style={{ width: `${(50 * Math.abs(net)) / most}%` }} />
                  </span>
                  <span>
                    {net > 0 ? "▲" : net < 0 ? "▼" : "○"} {number(Math.abs(net))}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="b3-muted">Compras menos vendas desde {minute.format(b.since)}. A corretora reúne milhares de clientes: não é uma pessoa.</p>
        </>
      )}
    </section>
  );
}

export const Waiting = ({ children }: { children: ReactNode }) => <p className="b3-wait">○ {children}.</p>;
