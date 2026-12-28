// The diary of the signals, over the lab's results in #/b3/scalper: what the frozen rules did in days that nobody had
// seen, and how the market answered to those who hit it.
import { useState, type ReactNode } from "react";
import { Choice, date, hour, money, NAME, Num, number, pct, Table, useAnswer, type Asset } from "./B3Shell";
import { HERE } from "./b3Time";

type Minutes = 1 | 5 | 15 | 30;
interface Report {
  from: string;
  until: string;
  sessions: { new: number; example: number; empty: number };
  nextVerdict: number | null;
  rules: Array<{
    method: string;
    name: string;
    asset: Asset;
    watch: boolean;
    trades: number;
    hit: number;
    perTrade: number;
    total: number;
    fall: number;
    limit: number;
    over: boolean;
    example: { trades: number; total: number };
    old: { trades: number; total: number } | null;
  }>;
  last: Array<{ name: string; asset: Asset; signalAt: number; example: boolean; trade: { side: 1 | -1; entry: number; exit: number; reais: number; why: string } }>;
  markers: Array<{ asset: Asset; id: string; name: string; family: string; won: number | null; lost: number | null; n: number; example: boolean }>;
  reactions: Array<{ asset: Asset; kind: string; name: string; bet: string; n: number; perDay: number; after: Record<Minutes, { points: number; days: number } | null>; cost: number; example: boolean }>;
  corrections: number;
  restarts: string[];
}

type View = "sinais" | "reacoes" | "marcadores";
const VIEWS: Array<[View, string]> = [["sinais", "Últimos sinais"], ["reacoes", "Reações do mercado"], ["marcadores", "Marcadores"]];
const AFTER: Minutes[] = [1, 5, 15, 30];
/** Sessions before a reaction or a marker may become an idea to test. */
const ENOUGH = 60;
const VERDICT: Record<number, string> = { 250: "primeiro", 500: "segundo", 750: "último" };

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const signed = (x: number, d: number) => `${x < 0 ? "−" : "+"}${number(Math.abs(x), d)}`;
const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

export function B3Diary() {
  const [answer, again] = useAnswer<Report | { empty: true }>("/b3/scalp/diario");
  if (answer.kind === "offline" || answer.kind === "missing")
    return (
      <p className="b3-warning" role="alert">
        ■ Não foi possível carregar o diário dos sinais. <button onClick={again}>Tentar de novo</button>
      </p>
    );
  if (answer.kind !== "ok") return null;
  return (
    <section>
      <h2>Diário dos sinais</h2>
      {"empty" in answer.data ? (
        <>
          <p className="b3-lead">Ainda vazio. Rode este comando toda noite, depois das {hour("21:00")}, na pasta do projeto:</p>
          <pre>pnpm b3:scalp diario</pre>
        </>
      ) : (
        <Diary r={answer.data} />
      )}
    </section>
  );
}

function Diary({ r }: { r: Report }) {
  const [view, setView] = useState<View>("sinais");
  const [asset, setAsset] = useState<Asset>("WIN");
  const { sessions } = r;
  const old = r.rules.some((x) => x.old);
  return (
    <>
      <p className="b3-lead">
        <strong>{r.nextVerdict === null ? "Os três vereditos já podem ser lidos." : `Ainda não dá para saber se funcionam: faltam ${plural(r.nextVerdict - sessions.new, "pregão", "pregões")} para o ${VERDICT[r.nextVerdict]} veredito.`}</strong>{" "}
        {sessions.new ? `${plural(sessions.new, "pregão novo", "pregões novos")}, até ${date(r.until)}.` : `A contagem começa em ${date(r.from)}.`} {sessions.example > 0 && `Outros ${plural(sessions.example, "pregão aparece", "pregões aparecem")} como exemplo e não contam, porque já tinham sido vistos.`}
        {sessions.empty > 0 && ` ${plural(sessions.empty, "pregão ficou", "pregões ficaram")} sem dados.`}
      </p>
      <Rules rows={r.rules.filter((x) => !x.watch)} caption={`1 contrato, já com custos e antes do imposto. “Maior queda” é a partir do ponto mais alto; passando do limite, a regra deve sair.${old ? " As regras foram criadas a partir dos anos antigos: ganhar neles não prova nada." : ""}`} />
      <h3>Em observação</h3>
      <Rules rows={r.rules.filter((x) => x.watch)} caption="Regras de outras buscas, com médias e indicadores em muitas configurações, e a leitura do estocástico da página Indicadores. São anotadas do mesmo jeito, mas não disputam vaga de sinal." />
      {r.restarts.length > 0 && <p className="b3-muted">Não foi possível emendar os contratos em {r.restarts.map((x) => `${x.slice(0, 3)} ${date(x.slice(4))}`).join(", ")}. As regras recomeçaram nesses dias e ficaram 5 pregões sem sinal.</p>}
      {r.corrections > 0 && <p className="b3-muted">{plural(r.corrections, "dia deu", "dias deram")} outro resultado ao ser refeito. O primeiro continua valendo, e a diferença está guardada.</p>}

      <div className="b3-choices">
        <Choice label="Ver" options={VIEWS} value={view} onChange={setView} />
        {view !== "sinais" && <Choice label="Ativo do diário" options={[["WIN", NAME.WIN], ["WDO", NAME.WDO]]} value={asset} onChange={setAsset} />}
      </div>
      {view === "sinais" && <Last rows={r.last} />}
      {view === "reacoes" && (
        <Groups about={<>O que o preço fez depois que alguém agrediu forte, em pontos a favor da aposta. {asset === "WIN" ? "O custo de cada operação é 17,5 pontos" : "O custo de cada operação é 1,74 ponto"}: abaixo disso, não há ganho. São 8 padrões em 4 tempos; alguns parecem bons só por sorte.</>} rows={r.reactions.filter((x) => x.asset === asset)} sessions={sessions}>
          {(rows) => <Reactions rows={rows} />}
        </Groups>
      )}
      {view === "marcadores" && (
        <Groups about={<>O valor de cada marcador no momento do sinal: o do meio, nos que ganharam e nos que perderam. Nos que indicam lado, positivo é a favor da operação. Uma diferença grande com poucos sinais não quer dizer nada.</>} rows={r.markers.filter((x) => x.asset === asset)} sessions={sessions}>
          {(rows) => <Markers rows={rows} />}
        </Groups>
      )}
    </>
  );
}

function Rules({ rows, caption }: { rows: Report["rules"]; caption: string }) {
  const old = rows.some((x) => x.old);
  return (
    <Table head={["Regra", "Operações", "Acerto", "Por operação", "Total", "Maior queda", "Exemplo", ...(old ? ["Anos antigos"] : [])]} caption={caption}>
      {rows.map((x) => (
        <tr key={x.method} className="b3-row">
          <th scope="row" className="b3-name">
            {x.name}
            <span className="b3-muted b3-sub">{NAME[x.asset]}</span>
          </th>
          <Num label="Operações">{number(x.trades)}</Num>
          <Num label="Acerto">{x.trades ? pct(x.hit) : "—"}</Num>
          <Num label="Por operação">{x.trades ? money(x.perTrade) : "—"}</Num>
          <Num label="Total">{x.trades ? money(x.total) : "—"}</Num>
          <Num label="Maior queda">
            R$ {number(x.fall)} de {number(x.limit)}
            {x.over && <strong className="b3-sub">■ passou do limite</strong>}
          </Num>
          <Num label="Exemplo">
            {x.example.trades ? money(x.example.total) : "—"}
            <span className="b3-muted b3-sub">{number(x.example.trades)} oper.</span>
          </Num>
          {old && (
            <Num label="Anos antigos">
              {x.old ? money(x.old.total) : "—"}
              {x.old && <span className="b3-muted b3-sub">{number(x.old.trades)} oper.</span>}
            </Num>
          )}
        </tr>
      ))}
    </Table>
  );
}

/** Days that count and examples never share a table. */
function Groups<T extends { example: boolean }>({ about, rows, sessions, children }: { about: ReactNode; rows: T[]; sessions: Report["sessions"]; children: (rows: T[]) => ReactNode }) {
  const [counted, seen] = [rows.filter((x) => !x.example), rows.filter((x) => x.example)];
  return (
    <>
      <p className="b3-lead">{about}</p>
      {!rows.length && <p className="b3-muted">Nada anotado ainda neste ativo.</p>}
      {counted.length > 0 && (
        <>
          <h3>
            Pregões novos: {number(sessions.new)}
            {sessions.new < ENOUGH && ` · só observação até ${ENOUGH}`}
          </h3>
          {children(counted)}
        </>
      )}
      {seen.length > 0 && (
        <>
          <h3>Exemplo: {plural(sessions.example, "pregão já visto", "pregões já vistos")}, não conta</h3>
          {children(seen)}
        </>
      )}
    </>
  );
}

function Last({ rows }: { rows: Report["last"] }) {
  if (!rows.length) return <p className="b3-muted">Nenhum sinal ainda. As 25 regras devem dar cerca de 16 por dia, somadas.</p>;
  return (
    <Table head={["Sinal", "Lado", "Entrada", "Saída", "Motivo", "Resultado"]} caption="Os 20 últimos, refeitos à noite com os negócios da B3. São simulação: nada foi enviado à corretora.">
      {rows.map((x) => (
        <tr key={`${x.name}${x.signalAt}`} className="b3-row">
          <th scope="row" className="b3-name">
            {when.format(x.signalAt)}
            <span className="b3-muted b3-sub">
              {x.asset} · {x.name}
              {x.example && " · exemplo"}
            </span>
          </th>
          <Num label="Lado">{x.trade.side > 0 ? "▲ Compra" : "▼ Venda"}</Num>
          <Num label="Entrada">{number(x.trade.entry, x.asset === "WIN" ? 0 : 1)}</Num>
          <Num label="Saída">{number(x.trade.exit, x.asset === "WIN" ? 0 : 1)}</Num>
          <Num label="Motivo">{x.trade.why}</Num>
          <Num label="Resultado">{money(x.trade.reais)}</Num>
        </tr>
      ))}
    </Table>
  );
}

function Reactions({ rows }: { rows: Report["reactions"] }) {
  const digits = rows[0]!.asset === "WIN" ? 0 : 2;
  return (
    <Table head={["Reação", "Vezes", ...AFTER.map((m) => `${m} min`)]} caption="Média de todas as vezes. Embaixo, em quantos por cento dos pregões a média foi a favor.">
      {rows.map((x) => (
        <tr key={x.kind} className="b3-row">
          <th scope="row">
            {x.name}
            <span className="b3-muted b3-sub">aposta {x.bet}</span>
          </th>
          <Num label="Vezes">
            {number(x.n)}
            <span className="b3-muted b3-sub">{number(x.perDay, 1)} por dia</span>
          </Num>
          {AFTER.map((m) => {
            const a = x.after[m];
            return (
              <Num key={m} label={`${m} min`}>
                {a ? signed(a.points, digits) : "—"}
                {a && <span className="b3-muted b3-sub">{pct(a.days)} dos dias</span>}
              </Num>
            );
          })}
        </tr>
      ))}
    </Table>
  );
}

const Markers = ({ rows }: { rows: Report["markers"] }) => (
  <Table head={["Marcador", "Nos que ganharam", "Nos que perderam", "Sinais"]}>
    {rows.map((x) => (
      <tr key={x.id} className="b3-row">
        <th scope="row">
          {x.name}
          <span className="b3-muted b3-sub">{x.family}</span>
        </th>
        <Num label="Nos que ganharam">{x.won === null ? "—" : signed(x.won, 2)}</Num>
        <Num label="Nos que perderam">{x.lost === null ? "—" : signed(x.lost, 2)}</Num>
        <Num label="Sinais">{number(x.n)}</Num>
      </tr>
    ))}
  </Table>
);
