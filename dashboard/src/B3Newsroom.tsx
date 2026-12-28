// Gazeta, the bee that reads the news, on #/b3: the stop that she asked for, the grave headlines and how the past stops went.
// The headlines are text from outside, always beside the name and the link of who wrote them.
import { BeeFace, beeName } from "./B3Bee";
import type { RoomView } from "./B3Feed";
import { number } from "./B3Shell";

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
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

export function Newsroom({ r }: { r: RoomView }) {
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
      </article>
    </section>
  );
}
