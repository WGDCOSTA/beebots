// The size, the cost and the margin of a trade of the owner's, in gold, silver, oil or a pair: on #/b3/forex and #/b3/ouro.
import { useState } from "react";
import { marginOf, PAIRS, planOf, type AccountKind, type PairId } from "../../src/b3/forex/pairs.js";
import { goodMargin, goodOf, goodPlan, type GoodId } from "../../src/b3/goods.js";
import type { B3Snapshot } from "./B3Feed";
import { money, number } from "./B3Shell";

type Asset = PairId | GoodId;
/** Its name, its unit, and a stop to start from. */
const GOODS: Record<GoodId, { name: string; unit: string; short: string; stop: string }> = {
  XAUUSD: { name: "Ouro (GOLD)", unit: "onça", short: "oz", stop: "20" },
  XAGUSD: { name: "Prata (SILVER)", unit: "onça", short: "oz", stop: "0,50" },
  WTI: { name: "Petróleo (OILCash)", unit: "barril", short: "barris", stop: "1" },
};
const isGood = (x: Asset): x is GoodId => x in GOODS;
const stopOf = (x: Asset) => (isGood(x) ? GOODS[x].stop : "25");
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
export function Sizer({ start, live }: { start: Asset; live: Pick<B3Snapshot, "gold" | "forex" | "night"> }) {
  const { gold, night, forex: f } = live;
  const [asset, setAsset] = useState<Asset>(start);
  const [account, setAccount] = useState<AccountKind>("comum");
  const [stop, setStop] = useState(stopOf(start));
  const [risk, setRisk] = useState(String(f.limits.risk));
  const read = (x: string) => Number(x.replace(/\./g, "").replace(",", "."));
  const dollar = f.rates.USD ?? gold.rate;
  const prices: Record<GoodId, number | null> = { XAUUSD: gold.price, XAGUSD: gold.silver, WTI: night.markets.find((m) => m.id === "petroleo")?.price ?? null };
  const q = { account, stop: Number(stop.replace(",", ".")), risk: read(risk) };
  const good = isGood(asset) ? asset : null;
  const plan = isGood(asset) ? goodPlan({ ...q, good: asset, dollar }) : planOf({ ...q, pair: asset, rates: f.rates });
  const margin = plan && (isGood(asset) ? goodMargin(asset, plan.lots, LEVERAGE, prices[asset], dollar) : marginOf(asset, plan.lots, LEVERAGE, f.rates));
  const pick = (to: Asset) => {
    if (isGood(to) || isGood(asset)) setStop(stopOf(to));
    setAsset(to);
  };
  return (
    <article className="b3-panel b3-sizer">
      <h3>Calcule a sua operação</h3>
      <form onSubmit={(e) => e.preventDefault()}>
        <label>
          Ativo
          <select value={asset} onChange={(e) => pick(e.target.value as Asset)}>
            {(Object.keys(GOODS) as GoodId[]).map((id) => (
              <option key={id} value={id}>
                {GOODS[id].name}
              </option>
            ))}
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
          {good ? `Stop, em US$ por ${GOODS[good].unit}` : "Stop, em pips"}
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
                <dd>{number(plan.lots, 2)} lote{good && ` (${number(goodOf(good).units * plan.lots)} ${GOODS[good].short})`}</dd>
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
              {margin && (
                <div>
                  <dt>Margem presa, com 1:{margin.leverage}</dt>
                  <dd>{plain(margin.reais)}</dd>
                </div>
              )}
            </dl>
            <p className={VERDICT[plan.verdict][0]}>{VERDICT[plan.verdict][1]}</p>
          </>
        ) : (
          <p className="b3-muted">{(good ? dollar : f.rates.USD) ? "Digite um stop e um risco que caibam no menor lote, de 0,01." : "Sem a cotação do real agora."}</p>
        )}
      </div>
      <p className="b3-muted">A margem fica presa enquanto a operação está aberta e volta no fim. Ela não diz quanto você pode perder: escolha o tamanho pelo risco, nunca pela margem. A XM limita a alavancagem em alguns ativos: 1:400 na prata e no franco suíço, 1:200 no petróleo.</p>
      <p className="b3-muted">Usa o spread médio da XM, medido entre setembro e dezembro de 2026. Nos pares, os da conta Ultra Low são em parte estimativas. O da sua conta aparece no MetaTrader e pode ser outro. Um lote são 100 mil unidades nas moedas, 100 onças no ouro, 5.000 onças na prata e 100 barris no petróleo. Na conta Micro o lote das moedas e dos metais é cem vezes menor.</p>
    </article>
  );
}
