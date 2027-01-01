// The ideas that the bees are testing alone, on #/b3/evolucao: why each was born, what is missing for it to be judged and
// how it ended. All that were ever tried stay here.
import { BeeFace, beeName } from "./B3Bee";
import { date, money, NAME, number, useAnswer, type Asset } from "./B3Shell";

type Phase = "triagem" | "reprovada" | "estagio" | "fila" | "time" | "comprovada" | "aposentada";
interface Idea {
  id: string;
  name: string;
  label: string;
  asset: Asset;
  why: string;
  week: string;
  phase: Phase;
  reasons: string[];
  sessions: number;
  trades: number;
  reais: number;
  inTeam: number;
  fall: { is: number; limit: number } | null;
}
interface Report {
  week: string | null;
  tried: number;
  reached: number;
  needs: { sessions: number; trades: number; most: number };
  places: { stage: { used: number; of: number }; team: Record<Asset, { used: number; of: number }> };
  ideas: Idea[];
  verdicts: Array<{ id: string; name: string; sessions: number; passed: boolean; reasons: string[] }>;
}

const PHASE: Record<Phase, string> = { triagem: "… Em teste no passado", reprovada: "■ Reprovada", estagio: "○ No estágio", fila: "◐ Passou, espera vaga", time: "★ No time", comprovada: "★ Comprovada", aposentada: "■ Aposentada" };
const OVER: Phase[] = ["reprovada", "aposentada"];
const plain = (x: number) => money(x).replace("+", "");

export function Ideas() {
  const [answer] = useAnswer<Report>("/b3/scalp/aprendizado");
  if (answer.kind !== "ok") return null;
  const r = answer.data;
  const [going, over] = [r.ideas.filter((x) => !OVER.includes(x.phase)), r.ideas.filter((x) => OVER.includes(x.phase))];
  const tiles: Array<[string, string, string]> = [
    ["Ideias testadas", number(r.tried), "todas ficam contadas"],
    ["Lugares no estágio", `${r.places.stage.used} de ${r.places.stage.of}`, "testando em pregões novos"],
    ...(["WIN", "WDO"] as const).map((a): [string, string, string] => [`Time do ${a === "WIN" ? "mini índice" : "mini dólar"}`, `${r.places.team[a].used} de ${r.places.team[a].of}`, r.places.team[a].used < r.places.team[a].of ? "há vaga" : "sem vaga"]),
  ];
  return (
    <section>
      <h2>Ideias em teste</h2>
      <p className="b3-lead">
        Uma vez por semana, as abelhas olham o que já passou e criam até 5 ideias. Cada ideia é uma regra que já existe com <strong>uma peça trocada</strong>: o horário, o tipo de mercado, o stop ou a saída. Até 2 delas podem ser sugestões das IAs na <a href="#/b3/colmeia">Colmeia</a>. O motivo é escrito antes do teste, e só os pregões novos podem provar que ela é boa.
      </p>
      <dl className="b3-tiles">
        {tiles.map(([label, value, under]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <strong>{value}</strong>
              <span className="b3-muted b3-sub">{under}</span>
            </dd>
          </div>
        ))}
      </dl>
      {!r.tried && <p className="b3-lead">Nenhuma ainda. As primeiras nascem quando você rodar pnpm b3:scalp diario à noite. Rode antes, uma vez, pnpm b3:scalp antigos: com mais passado, elas encontram mais motivos.</p>}
      <div className="b3-hive">{going.map((x) => <Card key={x.id} x={x} r={r} />)}</div>
      {r.verdicts.length > 0 && (
        <ul className="b3-lead">
          {r.verdicts.map((v) => (
            <li key={`${v.id}${v.sessions}`}>
              <strong>{v.name}</strong>, {v.sessions} pregões: {v.passed ? "★ comprovado" : `ainda não dá para saber (${v.reasons.join("; ")})`}
            </li>
          ))}
        </ul>
      )}
      {over.length > 0 && (
        <details>
          <summary>Ideias que não deram certo ({over.length})</summary>
          <div className="b3-hive">{over.map((x) => <Card key={x.id} x={x} r={r} />)}</div>
        </details>
      )}
      <details>
        <summary>As regras do aprendizado, que as abelhas não mudam</summary>
        <p className="b3-lead">
          A ideia fica no estágio até ter {r.needs.sessions} pregões novos e {r.needs.trades} operações, e é julgada uma única vez: precisa dar lucro mesmo com o dobro dos custos e ganhar de 95% de entradas sorteadas. Quem opera pouco sai depois de {r.needs.most} pregões. Aprovada, ela só entra no time quando há vaga (são 3 por ativo): ninguém é trocado por estar melhor nos últimos dias.
        </p>
        <p className="b3-lead">O selo “comprovada” só pode sair com 250, 500 ou 750 pregões no time, e fica mais difícil a cada ideia testada, porque quem tenta muito acaba acertando uma por sorte. Os limites de perda e o número de contratos nunca mudam sozinhos.</p>
      </details>
    </section>
  );
}

function Card({ x, r }: { x: Idea; r: Report }) {
  const bars: Array<[string, number, number]> = [["pregões novos", x.sessions, r.needs.sessions], ["operações", x.trades, r.needs.trades]];
  return (
    <article className="b3-bee">
      <header>
        <BeeFace method={x.id} size={56} />
        <div>
          <h3>{beeName(x.id)}</h3>
          <span className="b3-muted">{NAME[x.asset]}</span>
        </div>
      </header>
      <p>
        <strong>{PHASE[x.phase]}</strong>
        <span className="b3-sub">{x.name}</span>
      </p>
      <p className="b3-muted">
        Ideia de {date(x.week)}. {x.why}
      </p>
      {x.phase === "estagio" && (
        <div className="b3-steps">
          {bars.map(([label, n, of]) => (
            <div key={label}>
              <span>
                {number(Math.min(n, of))} de {of} {label}
              </span>
              <i>
                <b style={{ width: `${Math.min(100, (100 * n) / of)}%` }} />
              </i>
            </div>
          ))}
        </div>
      )}
      {x.trades > 0 && (
        <p>
          {money(x.reais)} em {number(x.trades)} {x.trades === 1 ? "operação" : "operações"}
          <span className="b3-muted b3-sub">Com 1 contrato e custos, só em pregões depois que ela nasceu.</span>
        </p>
      )}
      {x.fall && x.phase !== "aposentada" && (
        <p className="b3-muted">
          {number(x.inTeam)} pregões no time. Caiu {plain(x.fall.is)} de {plain(x.fall.limit)} permitidos.
        </p>
      )}
      {OVER.includes(x.phase) && <p className="b3-muted">Motivo: {x.reasons.join("; ")}.</p>}
    </article>
  );
}
