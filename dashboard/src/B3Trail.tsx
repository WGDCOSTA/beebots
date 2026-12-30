// #/b3/colmeia/mapa: where each idea of the bees is on its way from being born to the team, and what happened to it. The
// page asks again by itself; the ideas only move at night, when the diary runs.
import { useCallback, useEffect, useState } from "react";
import type { HiveView } from "../../src/b3/hive/hive.js";
import type { LearnReport, Phase } from "../../src/b3/scalp/learn.js";
import { BeeFace, beeName } from "./B3Bee";
import { HiveNav } from "./B3Hive";
import { Choice, date, Head, Login, money, NAME, number, type Asset } from "./B3Shell";

type Idea = LearnReport["ideas"][number];
type Step = Idea["path"][number];
const EVERY_MS = 30_000;
/** Of those that ended, how many come open. */
const SHOWN = 6;
const STOPS = ["Nasceu", "Passado", "Estágio", "Vaga", "Time", "Prova"] as const;
const [PAST, STAGE, WAIT, TEAM, PROOF] = [1, 2, 3, 4, 5] as const;
const SIDES = ["WIN", "WDO"] as const;

const LIST = new Intl.ListFormat("pt-BR");
const plain = (x: number) => money(x).replace("+", "");
const count = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
const sessions = (n: number) => count(n, "pregão", "pregões");
const trades = (n: number) => count(n, "operação", "operações");
const ended = (x: Idea) => x.phase === "reprovada" || x.phase === "aposentada";
const did = (x: Idea, what: Step["what"]) => x.path.find((e) => e.what === what);

/** The stop where it is, or where it ended. */
function stopOf(x: Idea): number {
  const AT: Record<Exclude<Phase, "reprovada" | "aposentada">, number> = { triagem: PAST, estagio: STAGE, fila: WAIT, time: TEAM, comprovada: PROOF };
  if (x.phase === "reprovada") return did(x, "triagem")?.passed ? STAGE : PAST;
  if (x.phase === "aposentada") return did(x, "titular") ? TEAM : WAIT;
  return AT[x.phase];
}

function standing(x: Idea, needs: LearnReport["needs"]): string {
  switch (x.phase) {
    case "triagem": return "● Em teste no passado";
    case "estagio": return `● No estágio: ${number(Math.min(x.sessions, needs.sessions))} de ${needs.sessions} pregões e ${number(Math.min(x.trades, needs.trades))} de ${needs.trades} operações`;
    case "fila": return "● Passou no estágio e espera uma vaga";
    case "time": return `★ No time, há ${sessions(x.inTeam)}`;
    case "comprovada": return "★ Comprovada";
    case "reprovada": return stopOf(x) === PAST ? "■ Reprovada no passado" : "■ Reprovada no estágio";
    case "aposentada": return stopOf(x) === TEAM ? "■ Aposentada, saiu do time" : "■ Saiu enquanto esperava vaga";
  }
}

export function B3Trail() {
  const [seen, setSeen] = useState<{ report: LearnReport; hive: HiveView; at: number } | "login" | null>(null);
  const [offline, setOffline] = useState(false);
  const ask = useCallback(async () => {
    try {
      const all = await Promise.all(["/b3/scalp/aprendizado", "/b3/colmeia"].map((url) => fetch(url, { cache: "no-store" })));
      if (all.some((r) => r.status === 401)) return setSeen("login");
      if (all.some((r) => !r.ok)) throw new Error("answer");
      const [report, hive] = (await Promise.all(all.map((r) => r.json()))) as [LearnReport, HiveView];
      setSeen({ report, hive, at: Date.now() });
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);
  useEffect(() => {
    document.title = "Beebots B3 · Mapa das ideias";
    void ask();
    const t = setInterval(() => void ask(), EVERY_MS);
    return () => clearInterval(t);
  }, [ask]);

  if (seen === "login")
    return (
      <main className="b3">
        <Login onDone={() => void ask()} />
      </main>
    );
  return (
    <main className="b3 b3-colmeia">
      <Head tab="colmeia" onLeft={seen ? () => void ask() : undefined} />
      <HiveNav at="mapa" />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      {seen && (
        <>
          <h2>O caminho de cada ideia</h2>
          <p className="b3-lead">
            Uma ideia é uma regra com uma peça trocada. Ela só chega ao time se passar por todas as paradas. As ideias andam à noite, quando o diário roda.
          </p>
          <Sources {...seen} />
          <Trails {...seen} />
          <Team {...seen} />
          <p className="b3-muted">
            Esta página se atualiza sozinha. Conferida às {new Date(seen.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}, no seu horário. Dinheiro fictício.
          </p>
        </>
      )}
    </main>
  );
}

function Sources({ report, hive }: { report: LearnReport; hive: HiveView }) {
  const talk = hive.talks[0];
  const opinions = talk?.messages.filter((m) => m.kind === "opiniao").length ?? 0;
  const waiting = new Set(hive.talks.flatMap((t) => t.messages.flatMap((m) => (m.idea?.state === "espera" ? [m.idea.label] : []))));
  const born = report.ideas.filter((x) => x.from).length;
  const silent = hive.ai.state === "sem-chave" || hive.ai.ceiling === 0;
  return (
    <div className="b3-trilha-from">
      <section className={silent ? "b3-trilha-off" : undefined}>
        <h3>A conversa</h3>
        <p>
          {talk ? `Pregão de ${date(talk.date)}: ${count(talk.messages.length - opinions, "recado", "recados")} das abelhas e ${count(opinions, "opinião", "opiniões")} das IAs.` : "Nenhuma conversa ainda."}
          {hive.ai.speaking && " ● Conversando agora."}
        </p>
        <p>
          <strong>{silent ? "○ As IAs estão desligadas." : "● As IAs podem sugerir testes."}</strong> {silent && "Sem elas, a conversa não sugere nada. Ponha uma chave e escolha um teto. "}Entram até {report.places.talk} sugestões por semana. {count(waiting.size, "espera", "esperam")} a próxima busca e {count(born, "já virou ideia", "já viraram ideias")}. <a href="#/b3/colmeia">Ver a conversa</a>
        </p>
      </section>
      <section>
        <h3>A busca da semana</h3>
        <p>{report.week ? `Última: semana de ${date(report.week)}. ${count(report.tried, "ideia criada", "ideias criadas")} até hoje.` : "Ainda não rodou."}</p>
        <p>
          <strong>● Cria até 5 ideias por semana,</strong> contando as da conversa. As outras vêm dos resultados que já passaram, e têm a vez primeiro.
        </p>
      </section>
    </div>
  );
}

function Trails({ report: r, hive }: { report: LearnReport; hive: HiveView }) {
  const [shown, setShown] = useState<Asset | "todos">("todos");
  const [open, setOpen] = useState<string | null>(null);
  const mine = r.ideas.filter((x) => shown === "todos" || x.asset === shown);
  const going = mine.filter((x) => !ended(x)).sort((a, b) => stopOf(b) - stopOf(a));
  const over = mine.filter(ended);
  const at = (stop: number) => number(going.filter((x) => stopOf(x) === stop).length);
  const under = [number(mine.length), at(PAST), at(STAGE), at(WAIT), at(TEAM), at(PROOF)];
  const list = (ideas: Idea[]) => (
    <ul className="b3-trilha">
      {ideas.map((x) => (
        <Trail key={x.id} x={x} r={r} fresh={x.path.at(-1)?.date === hive.facts.until} open={open === x.id} onOpen={() => setOpen((o) => (o === x.id ? null : x.id))} />
      ))}
    </ul>
  );
  return (
    <section aria-label="Ideias">
      <Choice label="Mercado" options={[["todos", "Todos"], ["WIN", "Mini índice"], ["WDO", "Mini dólar"]]} value={shown} onChange={setShown} />
      <ol className="b3-trilha-stops" aria-label="Quantas ideias há em cada parada">
        {STOPS.map((name, i) => (
          <li key={name}>
            <strong>{under[i]}</strong>
            {name}
          </li>
        ))}
      </ol>
      {list(going)}
      {!mine.length && (
        <p className="b3-lead">
          ○ Nenhuma ideia ainda{shown === "todos" ? "" : " neste mercado"}. As primeiras nascem quando você rodar pnpm b3:scalp diario à noite. Rode antes, uma vez, pnpm b3:scalp antigos: com mais passado, elas encontram mais motivos.
        </p>
      )}
      {mine.length > 0 && !going.length && <p className="b3-lead">○ Nenhuma ideia a caminho agora. A próxima busca é no primeiro diário da semana.</p>}
      {over.length > 0 && (
        <>
          <h3 className="b3-trilha-over">Ficaram pelo caminho ({number(over.length)})</h3>
          {list(over.slice(0, SHOWN))}
          {over.length > SHOWN && (
            <details>
              <summary>Ver as outras {number(over.length - SHOWN)}</summary>
              {list(over.slice(SHOWN))}
            </details>
          )}
        </>
      )}
      <details>
        <summary>O que cada parada pede</summary>
        <ul className="b3-reasons">
          <li>Nasceu: o motivo é escrito antes do teste e não muda.</li>
          <li>Passado: os últimos 60 pregões e os anos antigos. Aqui ela só pode ser reprovada, porque nasceu olhando para esse passado.</li>
          <li>
            Estágio: são {r.places.stage.of} lugares, contando quem espera vaga. Pede {r.needs.sessions} pregões novos e {r.needs.trades} operações. É julgada uma única vez: lucro com o dobro dos custos e melhor que 95% das entradas sorteadas.
          </li>
          <li>Vaga: são {r.places.team.WIN.of} lugares por mercado, e ninguém é trocado por ter ido melhor nos últimos dias.</li>
          <li>Time: o resultado passa a contar. Ela sai se cair mais que o limite dela.</li>
          <li>Prova: só com 250, 500 ou 750 pregões no time.</li>
        </ul>
      </details>
    </section>
  );
}

function Trail({ x, r, fresh, open, onOpen }: { x: Idea; r: LearnReport; fresh: boolean; open: boolean; onOpen: () => void }) {
  const here = stopOf(x);
  const over = ended(x);
  const done = x.phase === "estagio" ? Math.min(1, x.sessions / r.needs.sessions, x.trades / r.needs.trades) : 0;
  const classOf = (i: number) => (i < here ? "b3-done" : i > here ? undefined : over ? "b3-end" : x.phase === "comprovada" ? "b3-done" : "b3-here");
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={onOpen}>
        <span className="b3-trilha-who">
          <BeeFace method={x.id} size={40} />
          <span>
            <strong>{beeName(x.id)}</strong> <span className="b3-muted">{NAME[x.asset]}</span>
            <span className="b3-sub">
              {x.label}
              {x.from && ` · da conversa: ${LIST.format(x.from.by)}`}
            </span>
          </span>
        </span>
        <span className="b3-trilha-road">
          <span className="b3-trilha-line" aria-hidden>
            {STOPS.map((name, i) => (
              <i key={name} className={classOf(i)}>
                {i < PROOF && <u style={{ width: `${100 * (i < here ? 1 : i === here ? done : 0)}%` }} />}
                <b>{i === here && over ? "×" : i < here || (i === here && x.phase === "comprovada") ? "✓" : ""}</b>
              </i>
            ))}
          </span>
          <span className="b3-trilha-now">
            {standing(x, r.needs)}
            {fresh && <em> ▲ Mudou no último pregão</em>}
          </span>
        </span>
      </button>
      {open && <Story x={x} r={r} />}
    </li>
  );
}

const pct = (x: number) => `${number(100 * x)}%`;
/** What was said of it at a stop, with its numbers. */
function toldOf(e: Step, x: Idea): { title: string; text: string } {
  const n = e.numbers ?? {};
  const why = e.reasons.length ? ` Motivo: ${e.reasons.join("; ")}.` : "";
  const end = e.passed ? "" : why;
  if (e.what === "triagem") {
    const old = n["oldTrades"] ? ` Nos anos antigos: ${trades(n["oldTrades"])}, ${money(n["oldReais"]!)}.` : "";
    return { title: e.passed ? "Passou pelo passado" : "Reprovada no passado", text: `Últimos pregões: ${trades(n["trades"] ?? 0)}, ${money(n["reais"] ?? 0)}.${old}${end}` };
  }
  if (e.what === "estagio") return { title: e.passed ? "Passou no estágio" : "Reprovada no estágio", text: `${sessions(n["sessions"] ?? 0)} e ${trades(n["trades"] ?? 0)}: ${money(n["reais"] ?? 0)}, e ${money(n["reais2x"] ?? 0)} com o dobro dos custos. Foi melhor que ${pct(n["beats"] ?? 0)} das entradas sorteadas.${end}` };
  if (e.what === "titular") return { title: "Entrou no time", text: x.fall ? `Sai se cair mais de ${plain(x.fall.limit)} por contrato.` : "" };
  if (e.what === "saida") return { title: did(x, "titular") ? "Aposentada" : "Saiu da fila", text: why.trim() };
  return { title: `Prova de ${number(n["sessions"] ?? 0)} pregões`, text: e.passed ? "Comprovada: o resultado não parece sorte." : `Ainda não dá para saber.${end}` };
}

function Story({ x, r }: { x: Idea; r: LearnReport }) {
  return (
    <ol className="b3-trilha-story">
      <li>
        <strong>Nasceu na semana de {date(x.week)}, da abelha {beeName(x.parent)}</strong>
        <p>
          Peça trocada: {x.label}. {x.why}
        </p>
      </li>
      {x.path.map((e) => {
        const { title, text } = toldOf(e, x);
        return (
          <li key={e.what}>
            <strong>
              {title}, com os pregões até {date(e.date)}
            </strong>
            {text && <p>{text}</p>}
          </li>
        );
      })}
      {x.phase === "estagio" && (
        <li>
          <strong>Agora, no estágio</strong>
          <p>
            {sessions(x.sessions)} de {r.needs.sessions} e {trades(x.trades)} de {r.needs.trades}. Até aqui: {money(x.reais)}, e {money(x.reais2x)} com o dobro dos custos, com 1 contrato. Ainda não é resultado: o julgamento é um só, no fim.
          </p>
        </li>
      )}
      {(x.phase === "time" || x.phase === "comprovada") && x.fall && (
        <li>
          <strong>Agora, no time</strong>
          <p>
            {sessions(x.inTeam)}. Caiu {plain(x.fall.is)} de {plain(x.fall.limit)} permitidos.
          </p>
        </li>
      )}
    </ol>
  );
}

function Team({ report, hive }: { report: LearnReport; hive: HiveView }) {
  return (
    <section aria-label="Lugares no time">
      <h2>Os lugares no time</h2>
      <div className="b3-trilha-team">
        {SIDES.map((a) => {
          const { used, of } = report.places.team[a];
          const bees = hive.facts.bees.filter((b) => b.asset === a && b.phase === "time");
          return (
            <section key={a}>
              <h3>{a === "WIN" ? "Mini índice" : "Mini dólar"}</h3>
              <p className="b3-muted">
                {used} de {of} ocupados{used < of ? `. Há ${count(of - used, "vaga", "vagas")}` : ""}.
              </p>
              <ul>
                {bees.map((b) => (
                  <li key={b.method}>
                    <BeeFace method={b.method} size={48} />
                    {beeName(b.method)}
                  </li>
                ))}
                {Array.from({ length: Math.max(0, of - used) }, (_, i) => (
                  <li key={i}>
                    <span className="b3-trilha-free" aria-hidden />
                    Vaga
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
