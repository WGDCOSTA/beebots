// Bought less sold by the aggressors in each quarter of an hour of the day. One axis, with zero in the middle.
import { useState, type KeyboardEvent } from "react";
import { number, Num, Table } from "./B3Shell";
import { HERE } from "./b3Time";

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
const QUARTER = 15 * 60_000;
const span = (at: number) => `${clock.format(at)} às ${clock.format(at + QUARTER)}`;
export const net = (x: number) => (x === 0 ? "igual" : `${number(Math.abs(x))} a mais de ${x > 0 ? "compra" : "venda"}`);

export function Bars({ blocks }: { blocks: Array<{ at: number; net: number }> }) {
  const [hover, setHover] = useState<number | null>(null);
  const most = Math.max(1, ...blocks.map((b) => Math.abs(b.net)));
  const key = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(blocks.length - 1, (h ?? (step > 0 ? -1 : blocks.length)) + step)));
  };
  const shown = hover === null ? undefined : blocks[hover];
  return (
    <figure className="b3-chart">
      <figcaption>
        <h3>Saldo dos agressores a cada 15 minutos</h3>
        <ul className="b3-legend">
          <li>
            <i className="b3-key b3-buy" aria-hidden /> Para cima: mais compra
          </li>
          <li>
            <i className="b3-key b3-sell" aria-hidden /> Para baixo: mais venda
          </li>
          <li>Maior saldo: {number(most)} contratos</li>
        </ul>
      </figcaption>
      <div className="b3-bars" role="img" tabIndex={0} aria-label="Saldo dos agressores a cada 15 minutos. A tabela abaixo traz os mesmos números." onKeyDown={key} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}>
        {blocks.map((b, i) => (
          <div key={b.at} className={i === hover ? "b3-on" : undefined} onPointerEnter={() => setHover(i)}>
            {b.net !== 0 && <i className={b.net > 0 ? "b3-buy" : "b3-sell"} style={{ height: `${(50 * Math.abs(b.net)) / most}%` }} />}
          </div>
        ))}
        {shown && (
          <div className="b3-tip" style={hover! < blocks.length / 2 ? { right: 0 } : { left: 0 }}>
            <span className="b3-muted">{span(shown.at)}</span>
            <strong>{net(shown.net)}</strong>
          </div>
        )}
      </div>
      <p className="b3-muted">
        {clock.format(blocks[0]!.at)} a {clock.format(blocks.at(-1)!.at + QUARTER)}
      </p>
      <details>
        <summary>Ver em tabela</summary>
        <Table head={["Horário", "Saldo em contratos"]}>
          {[...blocks].reverse().map((b) => (
            <tr key={b.at} className="b3-row">
              <th scope="row">{span(b.at)}</th>
              <Num label="Saldo em contratos">{net(b.net)}</Num>
            </tr>
          ))}
        </Table>
      </details>
    </figure>
  );
}
