// #/b3/colmeia: what the bees of the mini index and the mini dollar tell each other after each session, the AIs' comments
// under the owner's ceiling, and what the hive remembers. Measured things and opinions never look alike.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { HiveView, Lesson, Message } from "../../src/b3/hive/hive.js";
import type { BeeFact, Tally } from "../../src/b3/hive/facts.js";
import { BeeFace, beeName } from "./B3Bee";
import { Choice, date, digits, Head, Login, money, Num, number, signed, Table, type Asset } from "./B3Shell";

const [QUICK_MS, SLOW_MS] = [2_000, 30_000];
const SPEAKER: Record<string, string> = { colmeia: "Colmeia", agressores: "Mesa dos agressores", claude: "Claude", openai: "ChatGPT", kimi: "Kimi", zai: "GLM" };
const nameOf = (id: string) => SPEAKER[id] ?? beeName(id);
const PHASE: Record<BeeFact["phase"], string> = { time: "★ No time", treino: "○ Em treino", aposentada: "■ Aposentada" };
const dollars = (x: number) => (x === 0 ? "Desligada" : `US$ ${number(x, 2)}`);
const STATE: Record<HiveView["ai"]["state"], string> = {
  "sem-pregao": "○ Ainda não há pregão no diário para comentar.",
  "sem-chave": "○ Nenhuma IA tem chave. Só as abelhas conversam.",
  desligada: "○ Desligada. Escolha um teto por dia para ligar.",
  antigo: "○ O último pregão tem mais de 5 dias. As IAs esperam o próximo.",
  esperando: "○ Esperando o outro ativo entrar no diário, por até 30 minutos.",
  falando: "● Conversando agora…",
  teto: "■ O teto de hoje não cobre a próxima pergunta. A conversa continua amanhã, ou com um teto maior.",
  pronta: "● A conversa do último pregão terminou.",
};

const IDEA: Record<NonNullable<Message["idea"]>["state"], string> = {
  espera: "○ Espera a próxima busca da semana.",
  "virou ideia": "● Está no mapa das ideias.",
  recusada: "■ Não será testada: o motivo tem número que não está nos dados.",
  contestada: "■ Não será testada: as outras IAs contestaram.",
  venceu: "■ Passou de 14 dias sem lugar na busca.",
};

const LESSON: Record<Lesson["state"], string> = {
  confirmada: "● Confirmada, entra na memória.",
  contestada: "■ Contestada, fica fora da memória.",
  espera: "○ Nenhuma outra IA conferiu, fica fora da memória.",
};

export const HiveNav = ({ at }: { at: "conversa" | "mapa" | "jev" }) => (
  <nav className="b3-colmeia-nav" aria-label="Colmeia">
    <a href="#/b3/colmeia" aria-current={at === "conversa" ? "page" : undefined}>
      Conversa e memória
    </a>
    <a href="#/b3/colmeia/mapa" aria-current={at === "mapa" ? "page" : undefined}>
      Mapa ao vivo
    </a>
    <a href="#/b3/colmeia/jev" aria-current={at === "jev" ? "page" : undefined}>
      Voto do Jev
    </a>
  </nav>
);

export function B3Hive() {
  const [view, setView] = useState<HiveView | "login" | null>(null);
  const [offline, setOffline] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const ask = useCallback(async (body?: object) => {
    try {
      const r = await fetch("/b3/colmeia", { cache: "no-store", ...(body && { method: "POST", body: JSON.stringify(body) }) });
      if (r.status === 401) return setView("login");
      if (!r.ok) throw new Error(String(r.status));
      setView((await r.json()) as HiveView);
      setOffline(false);
      setSaid(null);
    } catch {
      if (body) setSaid("A escolha não foi gravada. Veja se o Beebots B3 está aberto e tente de novo.");
      else setOffline(true);
    }
  }, []);
  const busy = view !== null && view !== "login" && view.ai.speaking !== null;
  useEffect(() => {
    document.title = "Beebots B3 · Colmeia";
    void ask();
    const t = setInterval(() => void ask(), busy ? QUICK_MS : SLOW_MS);
    return () => clearInterval(t);
  }, [ask, busy]);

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
      <HiveNav at="conversa" />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      {view && (
        <>
          <h2>A conversa da colmeia</h2>
          <p className="b3-lead">Depois de cada pregão do diário, as abelhas do mini índice e do mini dólar contam o que fizeram e respondem umas às outras. Depois, cada IA com chave fala pelas suas abelhas e comenta. Quem fala por quem você escolhe em <a href="#/admin">Painel geral</a>, Agentes.</p>
          {view.facts.rehearsal && <p className="b3-lead">▲ Ensaio: estes pregões são de antes de 04/01/2027, quando a contagem começa. Eles saem da memória quando o primeiro que conta chegar.</p>}
          <div className="b3-colmeia-top">
            <Talk view={view} />
            <Brains view={view} said={said} send={(b) => void ask(b)} />
          </div>
          <IdeaScores view={view} />
          <Memory view={view} />
          <p className="b3-muted">Dinheiro fictício. A colmeia não abre operação, não muda limite nem altera regra. As IAs podem sugerir testes, e cada um passa pelas mesmas provas das outras ideias.</p>
        </>
      )}
    </main>
  );
}

function Talk({ view }: { view: HiveView }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const talk = view.talks.find((t) => t.date === chosen) ?? view.talks[0];
  if (!talk) return <p>○ Nenhuma conversa ainda. Ela nasce do diário: rode pnpm b3:scalp diario depois do pregão.</p>;
  return (
    <section aria-label="Conversa">
      <label className="b3-colmeia-day">
        Pregão{" "}
        <select value={talk.date} onChange={(e) => setChosen(e.target.value)}>
          {view.talks.map((t) => (
            <option key={t.date} value={t.date}>
              {date(t.date)}
            </option>
          ))}
        </select>
      </label>
      <ol className="b3-colmeia-talk">
        {talk.messages.map((m) => (
          <Said key={m.id} m={m} />
        ))}
        {view.ai.speaking && talk === view.talks[0] && (
          <li className="b3-colmeia-ai" role="status">
            <Mark id={view.ai.speaking} />
            <p>{nameOf(view.ai.speaking)} está escrevendo…</p>
          </li>
        )}
      </ol>
    </section>
  );
}

function Said({ m }: { m: Message }) {
  const opinion = m.kind === "opiniao";
  return (
    <li className={opinion ? "b3-colmeia-ai" : m.to ? "b3-colmeia-answer" : undefined}>
      <Mark id={m.from} />
      <div>
        <h3>
          {nameOf(m.from)}
          {m.to && <span className="b3-muted"> para {nameOf(m.to)}</span>}
          <span className="b3-colmeia-kind">{!opinion ? "Medido" : m.by ? `Opinião, na voz de ${nameOf(m.by)}` : "Opinião da IA"}</span>
        </h3>
        <p>{m.text.replaceAll("R$ ", "R$\u00a0")}</p>
        {m.strange.length > 0 && <p className="b3-colmeia-odd">▲ Número que não está nos dados: {m.strange.join("; ")}. Desconfie.</p>}
        {m.idea && (
          <p>
            <strong>Sugeriu testar: {m.idea.label}.</strong> {m.idea.why} <span className="b3-muted">{IDEA[m.idea.state]}</span>
            <Checks checks={m.idea.checks} />
          </p>
        )}
      </div>
    </li>
  );
}

/** What the other AIs said of it, with their reasons. */
const Checks = ({ checks }: { checks: Lesson["checks"] }) => (
  <>
    {checks.map((c) => (
      <span key={c.brain} className="b3-muted b3-sub">
        {nameOf(c.brain)} {c.agree ? "concordou" : "contestou"}: {c.why}
      </span>
    ))}
  </>
);

const Mark = ({ id }: { id: string }) => (id in SPEAKER ? <span className="b3-colmeia-mark" aria-hidden>{nameOf(id).slice(0, 2)}</span> : <BeeFace method={id} size={40} />);

function Brains({ view, said, send }: { view: HiveView; said: string | null; send: (body: object) => void }) {
  const { ai } = view;
  const failed = ai.brains.filter((b) => b.error);
  return (
    <section className="b3-panel" aria-label="IAs na conversa">
      <h3>As IAs na conversa</h3>
      <p role="status">{STATE[ai.state]}</p>
      <p>Teto por dia, para todas juntas:</p>
      <Choice label="Teto por dia" options={ai.ceilings.map((c): [string, string] => [String(c), dollars(c)])} value={String(ai.ceiling)} onChange={(v) => send({ teto: Number(v) })} />
      {said && (
        <p className="b3-warning" role="alert">
          ■ {said}
        </p>
      )}
      <p className="b3-lead">
        Hoje: US$ {number(ai.today.usd, 2)} em {ai.today.n} {ai.today.n === 1 ? "resposta" : "respostas"}. Em 30 dias: US$ {number(ai.month.usd, 2)}. {ai.brains.map((b) => `${b.label} ${b.on ? "● com chave" : "○ sem chave"}`).join(" · ")}
      </p>
      {failed.length > 0 && (
        <p>
          ■ {failed.map((b) => b.error).join(" ")}{" "}
          <button type="button" disabled={ai.speaking !== null} onClick={() => send({ tentar: true })}>
            Tentar de novo
          </button>
        </p>
      )}
      <p className="b3-muted">
        Custo estimado pelo preço de tabela, pago nas suas contas. Uma pergunta só começa se o pior custo dela couber no teto. O botão Analisar tem limite próprio. Vão para as IAs só os resultados das abelhas, nada da sua conta. As chaves ficam na aba <a href="#/b3/dados">Dados</a>.
      </p>
    </section>
  );
}

/** Which AI's suggestions passed the proofs. */
function IdeaScores({ view: { ideas } }: { view: HiveView }) {
  return (
    <section aria-label="Sugestões de cada IA">
      <h2>Qual IA sugere melhor</h2>
      <p className="b3-lead">Quantas sugestões de cada uma foram testadas e até onde chegaram. Recusada é a que citou número que não está nos dados. Com poucas ideias, a diferença pode ser só sorte.</p>
      {ideas.length ? (
        <Table head={["IA", "Sugeriu", "Testadas", "Passaram no passado", "Passaram no estágio", "Entraram no time"]}>
          {ideas.map((x) => (
            <tr key={x.brain} className="b3-row">
              <th scope="row" className="b3-name">{nameOf(x.brain)}</th>
              <Num label="Sugeriu">
                {x.suggested}
                {x.refused > 0 && <span className="b3-muted b3-sub">e {x.refused} {x.refused === 1 ? "recusada" : "recusadas"}</span>}
              </Num>
              <Num label="Testadas">{x.tested}</Num>
              <Num label="Passaram no passado">{x.past}</Num>
              <Num label="Passaram no estágio">{x.stage}</Num>
              <Num label="Entraram no time">{x.team}</Num>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="b3-lead">○ Nenhuma sugestão ainda.</p>
      )}
    </section>
  );
}

const won = (t: Tally) => (t.trades ? `${t.won} de ${t.trades}` : "—");

function Memory({ view }: { view: HiveView }) {
  const { facts, lessons, enough } = view;
  const [asset, setAsset] = useState<Asset>("WIN");
  const bees = facts.bees.filter((b) => b.asset === asset && b.trades).sort((a, b) => b.trades - a.trades);
  const climates = bees.filter((b) => b.sights.agitado.yes.trades + b.sights.agitado.no.trades);
  const patterns = facts.patterns.filter((p) => p.asset === asset);
  const pairs = facts.pairs.filter((p) => p.asset === asset).slice(0, 6);
  const part = (title: string, empty: boolean, body: ReactNode) => (
    <>
      <h3>{title}</h3>
      {empty ? <p className="b3-lead">○ Nada ainda.</p> : body}
    </>
  );
  return (
    <section className="b3-colmeia-memory" aria-label="Memória">
      <h2>O que a colmeia lembra</h2>
      <p className="b3-lead">
        {facts.until ? `${facts.sessions.WIN} pregões do mini índice e ${facts.sessions.WDO} do mini dólar, até ${date(facts.until)}.` : "Nenhum pregão ainda."} Com 1 contrato e com as taxas. Abaixo de {enough} operações, ainda não diz nada.
      </p>
      <Choice label="Ativo" options={[["WIN", "Mini índice"], ["WDO", "Mini dólar"]]} value={asset} onChange={setAsset} />
      {part("Cada abelha", !bees.length, (
        <Table head={["Abelha", "Operações", "Ganhas", "Pontos", "Com as taxas", "Agressores a favor", "Agressores contra"]}>
          {bees.map((b) => (
            <tr key={b.method} className="b3-row">
              <th scope="row" className="b3-name">
                {beeName(b.method)}
                <span className="b3-muted b3-sub">{PHASE[b.phase]}</span>
              </th>
              <Num label="Operações">
                {b.trades}
                {b.trades < enough && <span className="b3-muted b3-sub">pouco</span>}
              </Num>
              <Num label="Ganhas">{b.won}</Num>
              <Num label="Pontos">{signed(b.points, digits(asset))}</Num>
              <Num label="Com as taxas">{money(b.reais)}</Num>
              <Num label="Agressores a favor">{won(b.sights.agressores.yes)}</Num>
              <Num label="Agressores contra">{won(b.sights.agressores.no)}</Num>
            </tr>
          ))}
        </Table>
      ))}
      {part("Em que tipo de mercado", !climates.length, (
        <Table head={["Abelha", "Agitado", "Calmo", "Em tendência", "De lado"]}>
          {climates.map((b) => (
            <tr key={b.method} className="b3-row">
              <th scope="row" className="b3-name">{beeName(b.method)}</th>
              {([["Agitado", b.sights.agitado.yes], ["Calmo", b.sights.agitado.no], ["Em tendência", b.sights.tendencia.yes], ["De lado", b.sights.tendencia.no]] as const).map(([label, t]) => (
                <Num key={label} label={label}>
                  {won(t)}
                  {t.trades > 0 && <span className="b3-muted b3-sub">{signed(t.points, digits(asset))} pontos</span>}
                </Num>
              ))}
            </tr>
          ))}
        </Table>
      ))}
      {climates.length > 0 && <p className="b3-muted">Operações ganhas em cada tipo de mercado, visto na hora do sinal. Agitado: os últimos 14 candles variam tanto ou mais que a média dos últimos 100. Em tendência: o preço andou para um lado, em vez de ir e voltar.</p>}
      {part("Quem entra junto", !pairs.length, (
        <ul className="b3-reasons">
          {pairs.map((p) => (
            <li key={p.bees.join()}>
              {beeName(p.bees[0])} e {beeName(p.bees[1])}: {p.same} do mesmo lado e {p.opposite} do lado contrário, com até 30 minutos de diferença.
            </li>
          ))}
        </ul>
      ))}
      {part("Padrões dos agressores, 15 minutos depois", !patterns.length, (
        <Table head={["Padrão", "Vezes", "Foi para o lado esperado", "Média, em pontos"]}>
          {patterns.map((p) => (
            <tr key={p.kind} className="b3-row">
              <th scope="row" className="b3-name">{p.name}</th>
              <Num label="Vezes">{number(p.n)}</Num>
              <Num label="Foi para o lado esperado">{number((100 * p.won) / p.n)}%</Num>
              <Num label="Média, em pontos">{signed(p.points / p.n, 1)}</Num>
            </tr>
          ))}
        </Table>
      ))}
      {part("Lições das IAs, ainda sem prova", !lessons.length, (
        <>
          <p className="b3-lead">Cada lição é conferida pelas outras IAs. Só a confirmada pela maioria delas é lembrada nos próximos pregões.</p>
          <ul className="b3-reasons">
            {lessons.map((l) => (
              <li key={`${l.date}${l.brain}${l.bee}${l.text}`}>
                {l.text} <span className="b3-muted">{l.bee ? `${beeName(l.bee)}, na voz de ${nameOf(l.brain)}` : nameOf(l.brain)}, {date(l.date)}. {LESSON[l.state]}</span>
                <Checks checks={l.checks} />
              </li>
            ))}
          </ul>
        </>
      ))}
    </section>
  );
}
