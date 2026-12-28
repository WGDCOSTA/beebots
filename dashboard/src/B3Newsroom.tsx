// Gazeta, the bee that reads the news, on #/b3: the stop that she asked for, the grave headlines and how the past stops went.
// The headlines are text from outside, always beside the name and the link of who wrote them.
import { BeeFace, beeName } from "./B3Bee";
import type { CriticView, RoomView } from "./B3Feed";
import { number } from "./B3Shell";
import { HERE } from "./b3Time";

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const NAME = { WIN: "mini índice", WDO: "mini dólar", XAU: "ouro" } as const;
type Name = keyof typeof NAME;
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} e ${a.at(-1)}`);
const who = (m: readonly Name[]) => list(m.map((x) => NAME[x]));
const move = (x: number) => `${x < 0 ? "−" : "+"}${number(Math.abs(100 * x), 2)}%`;

const News = ({ items }: { items: Array<{ outlet: string; title: string; link: string; at: number | null; topic?: string }> }) => (
  <ul className="b3-headlines">
    {items.map((h) => (
      <li key={h.link}>
        <a href={h.link} target="_blank" rel="noopener noreferrer">
          {h.title}
        </a>
        <span className="b3-muted b3-sub">
          {h.outlet}
          {h.at !== null && `, ${clock.format(h.at)}`}
          {h.topic && ` · ${h.topic}`}
        </span>
      </li>
    ))}
  </ul>
);

const side = (x: number) => (x === 0 ? "= 0" : `${x > 0 ? "▲ +" : "▼ −"}${number(Math.abs(x), Number.isInteger(x) ? 0 : 1)}`);

/** What the AI thought of each grave headline, and whether the price agreed. Only written down. */
function Impact({ c }: { c: CriticView }) {
  if (!c.on && !c.latest.length)
    return (
      <p className="b3-muted">
        ○ Nota de impacto da IA desligada. Para ligar, cole a sua chave na aba <a href="#/b3/dados">Dados</a>.
      </p>
    );
  const verdict = ({ n, verdict }: CriticView["score"][Name]) => (verdict === "acerta" ? "★ acerta mais que o acaso" : verdict === "acaso" ? "■ não provou acertar mais que o acaso" : `… faltam ${c.needs.notes - n} para o veredito`);
  return (
    <>
      <p className="b3-muted">Só anotada: nenhuma abelha usa. De −1 (queda forte) a +1 (alta forte), para os 15 minutos seguintes.</p>
      {c.error && <p className="b3-warning">■ {c.error}</p>}
      <dl className="b3-tiles">
        {(Object.keys(NAME) as Name[]).map((m) => {
          const s = c.score[m];
          return (
            <div key={m}>
              <dt>Acertos no {NAME[m]}</dt>
              <dd>
                <strong>
                  {s.hits} de {Math.min(s.n, c.needs.notes)}
                </strong>
                <span className="b3-muted b3-sub">{verdict(s)}</span>
                {s.n > 0 && <span className="b3-muted b3-sub">média a favor da nota: {move(s.mean)}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
      {c.latest.length ? (
        <ul className="b3-headlines">
          {c.latest.map((x) => (
            <li key={x.at}>
              <a href={x.link} target="_blank" rel="noopener noreferrer">
                {x.title}
              </a>
              <span className="b3-muted b3-sub">
                {x.outlet}, nota de {day.format(x.at).replace(",", " às")}. {x.why}
              </span>
              <span className="b3-sub">
                {(Object.entries(x.notes) as Array<[Name, number]>).map(([m, v]) => `${NAME[m]} ${side(v)}${x.after?.[m] === undefined ? "" : ` (fez ${move(x.after[m])})`}`).join(" · ")}
                {x.after === null ? " · medindo" : !Object.keys(x.after).length && " · sem preço para medir"}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="b3-muted">Nenhuma nota ainda. A primeira sai com a próxima notícia grave.</p>
      )}
      <details>
        <summary>Como a nota é julgada</summary>
        <p className="b3-lead">
          A IA lê só o título, o nome do site, a hora e o assunto. Conta o preço de quando a nota ficou pronta e o de 15 minutos depois. As regras foram escritas antes da primeira nota: em cada mercado, um único veredito com as primeiras {c.needs.notes} notas que têm lado, e ela precisa acertar {c.needs.hits}. Nota 0 não conta.
        </p>
        <p className="b3-lead">Mesmo que passe, ela vira só uma candidata: ainda será preciso ver se o ganho paga os custos.</p>
      </details>
    </>
  );
}

export function Newsroom({ r, c }: { r: RoomView; c: CriticView }) {
  const { alert } = r;
  return (
    <section>
      <h2>Notícias</h2>
      <article className={`b3-panel b3-gazette${alert ? " b3-in" : ""}`}>
        <BeeFace method="noticias" size={64} />
        <div>
          <h3>{beeName("noticias")}</h3>
          {alert ? (
            <p role="alert">
              <strong>
                ‖ {alert.name}. Ninguém entra no {who(alert.markets)} até {clock.format(alert.until)}.
              </strong>{" "}
              {alert.why} Quem está em operação continua com o stop.
            </p>
          ) : (
            <p>
              {r.checkedAt === null ? "■ Ainda não conseguiu ler as notícias." : "○ De olho nas manchetes. Nenhum alerta agora."}
              {r.checkedAt !== null && <span className="b3-muted b3-sub">Última leitura às {clock.format(r.checkedAt)}{r.silent.length > 0 && `. Sem resposta de: ${list(r.silent)}`}.{r.finnhub?.error && ` ${r.finnhub.error}`}</span>}
            </p>
          )}
          {r.today.filter((a) => a !== alert && a.at !== alert?.at).map((a) => (
            <p key={a.at} className="b3-muted">
              Alerta às {clock.format(a.at)}: {a.name}. {a.after && (Object.keys(a.after).length ? `Nos 15 minutos seguintes: ${(Object.entries(a.after) as Array<[Name, number]>).map(([m, x]) => `${NAME[m]} ${move(x)}`).join(", ")}.` : "Sem preço para medir o que veio depois.")}
            </p>
          ))}
        </div>
        <div>
          <h4>Assuntos graves nas últimas 24 horas</h4>
          {r.headlines.length ? <News items={r.headlines} /> : <p className="b3-muted">Nenhum.</p>}
          {r.latest.length > 0 && (
            <details>
              <summary>Outras manchetes recentes</summary>
              <News items={r.latest} />
            </details>
          )}
          <details>
            <summary>Quando ela dispara um alerta</summary>
            <p className="b3-lead">Uma fonte sozinha só aparece aqui. O alerta sai quando duas fontes diferentes dão, em até 30 minutos, a mesma notícia grave, ou quando uma dá e o preço salta em 10 minutos. Vale para guerra, juros, tarifas, crise política, troca na economia, Banco Central no câmbio, petróleo e bolsa parada.</p>
            <p className="b3-lead">As abelhas daquele mercado ficam 15 minutos sem entrar, no máximo 4 vezes por dia. As manchetes chegam alguns minutos depois do preço, por isso é uma proteção, e não um sinal: ela não adivinha o lado nem abre operação. Cada alerta anota o que o preço fez depois, para medir se vale a pena.</p>
          </details>
        </div>
        <div className="b3-impact">
          <h4>Nota de impacto da IA, em observação</h4>
          <Impact c={c} />
        </div>
      </article>
    </section>
  );
}

/** What she says now and the last grave headlines, for the first page. A stop in force is told on top of the page. */
export function NewsBrief({ r }: { r: RoomView }) {
  const items = r.headlines.slice(0, 3);
  return (
    <>
      <ul className="b3-few">
        <li>
          <BeeFace method="noticias" size={36} />
          <span>
            {beeName("noticias")}
            <span className="b3-muted b3-sub">
              {r.alert ? `‖ Alerta até ${clock.format(r.alert.until)}: ${r.alert.name}` : r.checkedAt === null ? "■ Ainda não conseguiu ler as notícias" : `○ Nenhum alerta agora. Última leitura às ${clock.format(r.checkedAt)}`}
            </span>
          </span>
        </li>
      </ul>
      <h4>Assuntos graves nas últimas 24 horas</h4>
      {items.length ? <News items={items} /> : <p className="b3-muted">Nenhum.</p>}
    </>
  );
}

export function NewsStop({ r }: { r: RoomView }) {
  const { alert } = r;
  return (
    alert && (
      <p className="b3-pause" role="alert">
        <strong>
          ‖ {alert.name}. Ninguém entra no {who(alert.markets)} até {clock.format(alert.until)}.
        </strong>{" "}
        {alert.why} Quem está em operação continua com o stop.
      </p>
    )
  );
}
