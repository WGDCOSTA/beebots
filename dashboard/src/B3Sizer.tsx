// The size, the cost and the margin of a trade of the owner's, in gold or in a pair: on #/b3/forex and #/b3/ouro.
import { useState } from "react";
import { marginOf, PAIRS, planOf, type AccountKind, type PairId } from "../../src/b3/forex/pairs.js";
import { goldMargin, goldPlan } from "../../src/b3/gold/size.js";
import type { B3Snapshot } from "./B3Feed";
import { money, number } from "./B3Shell";

type Asset = PairId | "XAUUSD";
/** What the form starts with: near the usual stop of the bees in gold, in dollars an ounce, and pips in the pairs. */
const STOP = { gold: "20", pair: "25" };
const plain = (reais: number) => money(reais).replace("+", "");
const named = (id: string) => `${id.slice(0, 3)}/${id.slice(3)}`;
const ACCOUNTS: Array<[AccountKind, string]> = [["comum", "Standard ou Micro"], ["baixa", "Ultra Low"]];
const VERDICT = {
  bom: ["b3-good", "● Custo aceitável"],
  "atenção": ["", "▲ Custo alto: só vale com alvo bem maior que o stop"],
  caro: ["b3-bad", "■ Caro demais: o spread leva mais de um quinto do stop"],
} as const;

/** The owner's, for the margin. */
const LEVERAGE = 888;

/** For the owner's own trades: what fits the risk, and what the spread takes. */
export function Sizer({ start, live }: { start: Asset; live: B3Snapshot }) {
  const { gold, forex: f } = live;
  const [asset, setAsset] = useState<Asset>(start);
  const [account, setAccount] = useState<AccountKind>("comum");
  const [stop, setStop] = useState(STOP[start === "XAUUSD" ? "gold" : "pair"]);
  const [risk, setRisk] = useState(String(f.limits.risk));
  const read = (x: string) => Number(x.replace(/\./g, "").replace(",", "."));
  const dollar = f.rates.USD ?? gold.rate;
  const q = { account, stop: Number(stop.replace(",", ".")), risk: read(risk) };
  const plan = asset === "XAUUSD" ? goldPlan({ ...q, dollar }) : planOf({ ...q, pair: asset, rates: f.rates });
  const margin = plan && (asset === "XAUUSD" ? goldMargin(plan.lots, LEVERAGE, gold.price, dollar) : marginOf(asset, plan.lots, LEVERAGE, f.rates));
  const pick = (to: Asset) => {
    if ((to === "XAUUSD") !== (asset === "XAUUSD")) setStop(STOP[to === "XAUUSD" ? "gold" : "pair"]);
    setAsset(to);
  };
  return (
    <article className="b3-panel b3-sizer">
      <h3>Calcule a sua operação</h3>
      <form onSubmit={(e) => e.preventDefault()}>
        <label>
          Ativo
          <select value={asset} onChange={(e) => pick(e.target.value as Asset)}>
            <option value="XAUUSD">Ouro (XAU/USD)</option>
            {PAIRS.map((p) => (
              <option key={p.id} value={p.id}>
                {named(p.id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Conta na XM
          <select value={account} onChange={(e) => setAccount(e.target.value as AccountKind)}>
            {ACCOUNTS.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {asset === "XAUUSD" ? "Stop, em US$ por onça" : "Stop, em pips"}
          <input inputMode="decimal" value={stop} onChange={(e) => setStop(e.target.value)} />
        </label>
        <label>
          Risco, em reais
          <input inputMode="decimal" value={risk} onChange={(e) => setRisk(e.target.value)} />
        </label>
      </form>
      <div aria-live="polite">
        {plan ? (
          <>
            <dl className="b3-pairs">
              <div>
                <dt>Tamanho</dt>
                <dd>{number(plan.lots, 2)} lote{asset === "XAUUSD" && ` (${number(100 * plan.lots)} oz)`}</dd>
              </div>
              <div>
                <dt>Perda no stop, com custo</dt>
                <dd>{plain(plan.loss)}</dd>
              </div>
              <div>
                <dt>Custo da operação</dt>
                <dd>
                  {plain(plan.cost)}, {number(100 * plan.eaten)}% do stop
                </dd>
              </div>
              {margin !== null && (
                <div>
                  <dt>Margem presa, com 1:{LEVERAGE}</dt>
                  <dd>{plain(margin)}</dd>
                </div>
              )}
            </dl>
            <p className={VERDICT[plan.verdict][0]}>{VERDICT[plan.verdict][1]}</p>
          </>
        ) : (
          <p className="b3-muted">{(asset === "XAUUSD" ? dollar : f.rates.USD) ? "Digite um stop e um risco que caibam no menor lote, de 0,01." : "Sem a cotação do real agora."}</p>
        )}
      </div>
      <p className="b3-muted">A margem fica presa enquanto a operação está aberta e volta no fim. Ela não diz quanto você pode perder: escolha o tamanho pelo risco, nunca pela margem.{asset === "XAUUSD" && " No ouro a XM pode usar uma alavancagem menor, e aí a margem é maior: confira no MetaTrader."}</p>
      <p className="b3-muted">Usa o spread médio da XM, medido entre setembro e dezembro de 2026. Os da conta Ultra Low são em parte estimativas. O da sua conta aparece no MetaTrader e pode ser outro. Um lote aqui são 100 mil unidades, ou 100 onças no ouro; na conta Micro da XM é cem vezes menos, então multiplique por 100.</p>
    </article>
  );
}
