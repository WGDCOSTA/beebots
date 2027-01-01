// #/b3/colmeia/jev: Jev's second vote on each signal of the bees, and whether what it would refuse did worse.
import { useCallback, useEffect, useState } from "react";
import type { JevView, Verdict, VoteTally } from "../../src/b3/jev/second.js";
import { beeName } from "./B3Bee";
import { HiveNav } from "./B3Hive";
import { Choice, date, digits, Head, Login, money, Num, number, signed, Table, type Asset } from "./B3Shell";
import { BRASILIA, HERE } from "./b3Time";

const EVERY_MS = 30_000;
const STATE: Record<JevView["state"], string> = {
  "sem-chave": "○ Sem chave. Cole a sua na aba Dados.",
  desligado: "○ Desligado. Escolha um teto por dia para ligar.",
  teto: "■ O teto de hoje foi alcançado. Ele volta a votar amanhã.",
  ligado: "● Ligado. Vota em cada sinal, e o voto só é gravado.",
};
const VERDICT: Record<Verdict, string> = {
  separa: "● Os sinais que o Jev recusou perderam dinheiro, mais do que a sorte explica. Vale planejar uma versão que ouça o voto, contada à parte.",
  "nao-separa": "■ O voto do Jev não separou os bons sinais dos ruins. Ele não deve barrar entradas.",
  poucos: "○ Um dos lados teve operações de menos para concluir.",
};
const ASSETS: Array<[Asset, string]> = [["WIN", "Mini índice"], ["WDO", "Mini dólar"]];
const clock = (timeZone: string) => new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" });
const [here, there] = [clock(HERE), clock(BRASILIA)];

export function B3Jev() {
  const [view, setView] = useState<JevView | "login" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ask = useCallback(async (body?: object) => {
    try {
      const r = await fetch("/b3/jev", { cache: "no-store", ...(body && { method: "POST", body: JSON.stringify(body) }) });
      if (r.status === 401) return setView("login");
      if (!r.ok) throw new Error(String(r.status));
      setView((await r.json()) as JevView);
      setError(null);
    } catch {
      setError(body ? "A escolha não foi gravada. Veja se o Beebots B3 está aberto e tente de novo." : "Sem conexão com o Beebots B3. Abra o atalho Beebots B3.");
    }
  }, []);
  useEffect(() => {
    document.title = "Beebots B3 · Voto do Jev";
    void ask();
    const t = setInterval(() => void ask(), EVERY_MS);
    return () => clearInterval(t);
  }, [ask]);

  if (view === "login") {
    return (
      <main className="b3">
        <Login onDone={() => void ask()} />
      </main>
    );
  }
  return (
    <main className="b3 b3-colmeia">
      <Head tab="colmeia" onLeft={view ? () => void ask() : undefined} />
      <HiveNav at="jev" />
      {error && (
        <p className="b3-warning" role="alert">
          ■ {error}
        </p>
      )}
      {view && (
        <>
          <h2>O segundo voto do Jev</h2>
          <p className="b3-lead">Quando uma abelha dos minis dá sinal, o Jev vê os dados daquele momento e diz se entraria ou ficaria de fora. A abelha segue a regra dela do mesmo jeito. Depois, comparamos os dois grupos.</p>
          <div className="b3-colmeia-top">
            <Compare view={view} />
            <section className="b3-panel" aria-label="Jev">
              <h3>O Jev</h3>
              <p role="status">{STATE[view.state]}</p>
              {view.error && <p className="b3-warning">■ {view.error}</p>}
              <p>Teto por dia:</p>
              <Choice label="Teto por dia" options={view.ceilings.map((c): [string, string] => [String(c), c ? `US$ ${number(c, 2)}` : "Desligado"])} value={String(view.ceiling)} onChange={(v) => void ask({ teto: Number(v) })} />
              <p className="b3-lead">
                Hoje: US$ {number(view.today.usd, 4)} em {view.today.n} {view.today.n === 1 ? "voto" : "votos"}. Em 30 dias: US$ {number(view.month.usd, 4)}.
              </p>
              <p className="b3-muted">
                Custo estimado pelo preço de tabela, pago na sua conta da TypeSafe. A chave fica na aba <a href="#/b3/dados">Dados</a>.
              </p>
            </section>
          </div>
          <OldYears />
          <Latest view={view} />
          <p className="b3-muted">Dinheiro fictício. O voto não abre, não barra e não encerra operação, e não muda stop nem número de contratos.</p>
        </>
      )}
    </main>
  );
}

const Line = ({ asset, label, t }: { asset: Asset; label: string; t: VoteTally }) => (
  <tr className="b3-row">
    <th scope="row" className="b3-name">{label}</th>
    <Num label="Operações">{number(t.trades)}</Num>
    <Num label="Ganhas">{t.trades ? `${number(t.won)} de ${number(t.trades)}` : "—"}</Num>
    <Num label="Pontos">{t.trades ? signed(t.points, digits(asset)) : "—"}</Num>
    <Num label="Bruto">{t.trades ? money(t.gross) : "—"}</Num>
    <Num label="Com as taxas">
      {t.trades ? money(t.reais) : "—"}
      {t.trades > 0 && <span className="b3-muted b3-sub">média {money(t.reais / t.trades)}</span>}
    </Num>
  </tr>
);

function Compare({ view }: { view: JevView }) {
  const [asset, setAsset] = useState<Asset>("WIN");
  const { sides, judged, sessions, silent, cut } = view;
  const verdict = view.verdict[asset];
  return (
    <section aria-label="Comparação">
      <p role="status">
        {verdict
          ? VERDICT[verdict]
          : `○ Ainda sem conclusão: ${sessions} de ${judged.sessions} pregões. No fim, precisa de ${judged.each} operações de cada lado; hoje são ${sides.yes[asset].trades} e ${sides.no[asset].trades}.`}
      </p>
      <Choice label="Ativo" options={ASSETS} value={asset} onChange={setAsset} />
      <Table head={["O Jev disse", "Operações", "Ganhas", "Pontos", "Bruto", "Com as taxas"]}>
        <Line asset={asset} label="Entrar" t={sides.yes[asset]} />
        <Line asset={asset} label="Ficar de fora" t={sides.no[asset]} />
      </Table>
      <p className="b3-muted">
        Só sinais a partir de {date(view.from)}, com 1 contrato, já encerrados. “Entrar” é chance de {number(100 * cut[asset])}% ou mais na resposta do Jev, que dá notas baixas a quase tudo. A conclusão sai uma vez para cada ativo. Para o voto servir, os sinais recusados precisam ter perdido dinheiro, com menos de 2,5% de chance de ser sorte.
        {silent > 0 && ` ${silent} ${silent === 1 ? "sinal ficou" : "sinais ficaram"} sem voto.`}
      </p>
    </section>
  );
}

/** Measured on 31/12/2026 with this model and question, on the last 40% of the old sessions, which chose nothing. The cut came from the others. */
const OLD = {
  WIN: { yes: { trades: 375, won: 193, points: 40_110, gross: 8_022, reais: 7_834 }, no: { trades: 352, won: 165, points: 39_960, gross: 7_992, reais: 7_816 } },
  WDO: { yes: { trades: 811, won: 424, points: 5_646, gross: 56_460, reais: 54_514 }, no: { trades: 593, won: 271, points: 1_840, gross: 18_400, reais: 16_977 } },
} as const satisfies Record<Asset, Record<"yes" | "no", VoteTally>>;

function OldYears() {
  return (
    <section aria-label="Prova nos anos antigos">
      <h2>A prova nos anos antigos</h2>
      <p>
        <strong>■ Ainda não serve para barrar entradas.</strong> No mini índice, o Jev não separou nada. No mini dólar, o que ele aprovou rendeu mais por operação, mas o que ele recusou também deu lucro, e a diferença não passou na prova.
      </p>
      <Table head={["O Jev disse", "Operações", "Ganhas", "Pontos", "Bruto", "Com as taxas"]}>
        {ASSETS.flatMap(([asset, name]) => (["yes", "no"] as const).map((side) => <Line key={`${asset}${side}`} asset={asset} label={`${name}: ${side === "yes" ? "entrar" : "ficar de fora"}`} t={OLD[asset][side]} />))}
      </Table>
      <p className="b3-muted">
        Com 1 contrato, em 22 regras: mini índice de 2022 a 2023 e mini dólar de 2019 a 2021. As regras foram escolhidas também por esses anos, então o lucro delas aqui é otimista; o que se compara é um grupo com o outro. Esses anos não têm os agressores. ChatGPT, GLM, Kimi e uma conta sem IA fizeram a mesma prova e também não passaram.
      </p>
    </section>
  );
}

function Latest({ view: { latest } }: { view: JevView }) {
  return (
    <section aria-label="Últimos votos">
      <h2>Últimos votos</h2>
      {latest.length ? (
        <Table head={["Sinal", "Entrada", "O Jev disse", "Chance que ele deu", "Como terminou"]}>
          {latest.map((v) => (
            <tr key={`${v.asset}${v.method}${v.signalAt}`} className="b3-row">
              <th scope="row" className="b3-name">
                {beeName(v.method)}: {v.side > 0 ? "compra" : "venda"} no {v.asset === "WIN" ? "mini índice" : "mini dólar"}
                <span className="b3-muted b3-sub">
                  {date(v.date)}, {here.format(v.signalAt)}
                  {here.format(v.signalAt) !== there.format(v.signalAt) && ` (${there.format(v.signalAt)} em Brasília)`}
                  {v.example && " · ensaio"}
                </span>
              </th>
              <Num label="Entrada">{number(v.entry, digits(v.asset))}</Num>
              <Num label="O Jev disse">{v.yes === null ? "○ Sem voto" : v.yes ? "● Entrar" : "■ Ficar de fora"}</Num>
              <Num label="Chance que ele deu">{v.sure === null ? "—" : `${number(100 * v.sure)}%`}</Num>
              <Num label="Como terminou">
                {v.points === null ? "—" : `${signed(v.points, digits(v.asset))} pontos`}
                {v.reais !== null && <span className="b3-muted b3-sub">{money(v.reais)} com as taxas</span>}
              </Num>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="b3-lead">○ Nenhum voto ainda.</p>
      )}
    </section>
  );
}
