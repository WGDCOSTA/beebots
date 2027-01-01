// #/b3/mercados: the stock indexes of the world, how much each moved, and when it opens, in the time of who looks. To look at
// only: no bee goes by the prices of this page, which come up to 20 minutes late.
import { useEffect, useState } from "react";
import { Choice, Head, Login, number, useAnswer } from "./B3Shell";
import { Waiting } from "./B3Tape";
import { WorldMap } from "./B3WorldMap";
import { HERE, PLACE } from "./b3Time";

type Region = "americas" | "europa" | "asia" | "oriente" | "outros";
export type State = "aberta" | "almoco" | "fechada" | "feriado" | "parada";
interface DayOff {
  date: string;
  sure: boolean;
  hours: [number, number] | null;
}
export interface Market {
  id: string;
  name: string;
  country: string;
  code: string;
  region: Region;
  digits: number;
  price: number | null;
  at: number | null;
  high: number | null;
  low: number | null;
  day: number | null;
  before: number | null;
  week: number | null;
  month: number | null;
  year: number | null;
  line: number[];
  hours: Array<[number, number]>;
  phase: { state: State; until: number | null } | null;
  /** The one under way, or the next. */
  session: [number, number] | null;
  /** Days off and shorter ones, of the next 30 days. */
  off: DayOff[];
}
export interface World {
  now: number;
  day: number;
  end: number;
  markets: Market[];
}
type Shown = "todos" | "abertas" | Region;
type Order = "regiao" | "day" | "week" | "month";

const REGIONS: Array<[Region, string]> = [["americas", "Américas"], ["europa", "Europa"], ["asia", "Ásia e Oceania"], ["oriente", "Oriente Médio e África"], ["outros", "Dólar, petróleo, metais e medo"]];
export const STATES: Record<State, string> = { aberta: "● Aberta", almoco: "◐ Almoço", fechada: "○ Fechada", feriado: "✕ Feriado", parada: "■ Sem negócios" };
const EVERY_MS = 60_000;
const DAY_MS = 86_400_000;
const zone = { timeZone: HERE } as const;
export const clock = new Intl.DateTimeFormat("pt-BR", { ...zone, hour: "2-digit", minute: "2-digit" });
const dayOf = new Intl.DateTimeFormat("pt-BR", { ...zone, day: "2-digit", month: "2-digit" });
const weekday = new Intl.DateTimeFormat("pt-BR", { ...zone, weekday: "long" });
export const tone = (x: number | null) => (x === null || Math.abs(x) < 0.00005 ? undefined : x > 0 ? "b3-good" : "b3-bad");
export const move = (x: number | null) => (x === null ? "—" : `${Math.abs(x) < 0.00005 ? "=" : x > 0 ? "▲" : "▼"} ${number(Math.abs(100 * x), 2)}%`);

export function B3Markets() {
  const [answer, again] = useAnswer<World>(`/b3/mercados?fuso=${encodeURIComponent(HERE)}`);
  // The last ones stay on the screen while the next come.
  const [kept, setKept] = useState<World | null>(null);
  useEffect(() => {
    document.title = "Beebots B3 · Mercados";
    const every = setInterval(() => !document.hidden && again(), EVERY_MS);
    return () => clearInterval(every);
  }, [again]);
  useEffect(() => {
    if (answer.kind === "ok") setKept(answer.data);
  }, [answer]);
  if (answer.kind === "login")
    return (
      <main className="b3">
        <Login onDone={again} />
      </main>
    );
  return (
    <main className="b3 b3-wide">
      <Head tab="mercados" onLeft={again} />
      {answer.kind === "offline" && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      <h2>Mercados do mundo</h2>
      {kept ? <Body w={kept} again={again} /> : answer.kind === "loading" && <Waiting>Buscando os preços</Waiting>}
      <footer className="b3-muted">Preços públicos do Yahoo, com até 20 minutos de atraso. Só para consulta. A abelha que segue o S&amp;P 500, o Nasdaq e o Nikkei está em <a href="#/admin/indices">EUA e índices</a>.</footer>
    </main>
  );
}

function Body({ w, again }: { w: World; again: () => void }) {
  const [shown, setShown] = useState<Shown>("todos");
  const [order, setOrder] = useState<Order>("regiao");
  const exchanges = w.markets.filter((m) => m.phase);
  const open = exchanges.filter((m) => m.phase!.state === "aberta");
  const next = exchanges.filter((m) => m.phase!.state !== "aberta" && m.phase!.until !== null).sort((a, b) => a.phase!.until! - b.phase!.until!);
  const count = (f: (x: number) => boolean) => exchanges.filter((m) => m.day !== null && f(m.day)).length;
  const here = w.markets.filter((m) => shown === "todos" || (shown === "abertas" ? m.phase?.state === "aberta" : m.region === shown));
  const cards = (list: Market[]) => (
    <div className="b3-world">
      {list.map((m) => (
        <Card key={m.id} m={m} w={w} />
      ))}
    </div>
  );
  return (
    <>
      {w.markets.every((m) => m.price === null) && (
        <p className="b3-warning" role="alert">
          ■ Os preços não chegaram. O programa tenta de novo sozinho.
        </p>
      )}
      <p className="b3-lead">
        <strong>
          {open.length} de {exchanges.length} abertas agora.
        </strong>{" "}
        Na última sessão de cada uma, {count((x) => x > 0)} subiram e {count((x) => x < 0)} caíram.
        {next[0] && ` Próxima a abrir: ${next.filter((m) => m.phase!.until === next[0]!.phase!.until).slice(0, 3).map((m) => m.name).join(", ")}, ${whenOf(next[0].phase!.until!, w.now)}.`}
      </p>
      <WorldMap w={w} onChange={again} />
      <Holidays markets={exchanges} />
      <div className="b3-choices">
        <Choice label="Quais mercados" options={[["todos", "Todos"], ["abertas", "Abertas agora"], ...REGIONS.map(([id, name]): [Shown, string] => [id, id === "outros" ? "Dólar e matérias-primas" : name])]} value={shown} onChange={setShown} />
        <Choice label="Ordem" options={[["regiao", "Por região"], ["day", "Alta no dia"], ["week", "Na semana"], ["month", "No mês"]]} value={order} onChange={setOrder} />
      </div>
      {!here.length && <p className="b3-lead">Nenhuma bolsa aberta agora.</p>}
      {order === "regiao"
        ? REGIONS.map(([id, name]) => {
            const mine = here.filter((m) => m.region === id);
            return (
              mine.length > 0 && (
                <section key={id}>
                  <h3>{name}</h3>
                  {cards(mine)}
                </section>
              )
            );
          })
        : cards([...here].sort((a, b) => (b[order] ?? -Infinity) - (a[order] ?? -Infinity)))}
      <details>
        <summary>Como ler</summary>
        <p className="b3-lead">Todos os horários estão no fuso deste computador ({PLACE}). Os feriados e os dias mais curtos de cada bolsa estão cadastrados até o fim de 2027. “Previsto” quer dizer que a bolsa ainda não confirmou a data. “Sem negócios” quer dizer que ela deveria estar aberta, mas os preços pararam.</p>
        <p className="b3-lead">Dia anterior é a sessão antes da última. Semana, mês e ano contam desde o último fechamento da semana, do mês e do ano anteriores, na moeda de cada país. Um traço quer dizer que a fonte não traz os dias antigos daquele índice.</p>
        <p className="b3-lead">A barra de 12 meses mostra onde o preço está entre o menor e o maior valor do último ano.</p>
      </details>
    </>
  );
}

export function whenOf(ts: number, now: number): string {
  const time = clock.format(ts);
  const day = dayOf.format(ts);
  return day === dayOf.format(now) ? `às ${time}` : `${day === dayOf.format(now + DAY_MS) ? "amanhã" : weekday.format(ts)} às ${time}`;
}

function Card({ m, w }: { m: Market; w: World }) {
  const { phase } = m;
  const facts: Array<[string, number | null]> = [["Dia anterior", m.before], ["Semana", m.week], ["Mês", m.month], ["Ano", m.year]];
  const place = m.price !== null && m.high !== null && m.low !== null && m.high > m.low ? Math.min(1, Math.max(0, (m.price - m.low) / (m.high - m.low))) : null;
  const stale = m.at !== null && dayOf.format(m.at) !== dayOf.format(w.now);
  return (
    <article className={`b3-panel${phase?.state === "aberta" ? " b3-open" : ""}`}>
      <header>
        <b aria-hidden>{m.code}</b>
        <div>
          <h4>{m.name}</h4>
          <span className="b3-muted">{m.country}</span>
        </div>
        {phase && <span className="b3-phase">{STATES[phase.state]}</span>}
      </header>
      <div className="b3-now">
        <div>
          <strong>{m.price === null ? "—" : number(m.price, m.digits)}</strong>
          <span className={tone(m.day)}>{move(m.day)}</span>
          <span className="b3-muted">{m.at === null ? "sem preço agora" : `${stale ? `sessão de ${dayOf.format(m.at)}` : `hoje, ${clock.format(m.at)}`}`}</span>
        </div>
        <Line values={m.line} />
      </div>
      <dl>
        {facts.map(([label, x]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={tone(x)}>{move(x)}</dd>
          </div>
        ))}
      </dl>
      {phase && <Hours m={m} w={w} state={phase.state} until={phase.until} />}
      {place !== null && (
        <div className="b3-year" role="img" aria-label={`Em 12 meses: de ${number(m.low!, m.digits)} a ${number(m.high!, m.digits)}`}>
          <span>12 meses</span>
          <span>{number(m.low!, m.digits)}</span>
          <i>
            <b style={{ left: `${100 * place}%` }} />
          </i>
          <span>{number(m.high!, m.digits)}</span>
        </div>
      )}
    </article>
  );
}

const dateOf = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" });
const dayText = (date: string) => dateOf.format(Date.parse(date)).replace(".,", "");
const offText = (d: DayOff) => (d.hours ? `${clock.format(d.hours[0])} a ${clock.format(d.hours[1])}` : d.sure ? "não abre" : "não abre (previsto)");

/** Which countries stop, day by day. */
function Holidays({ markets }: { markets: Market[] }) {
  const days = new Map<string, { closed: string[]; short: string[] }>();
  for (const m of markets)
    for (const d of m.off) {
      const x = days.get(d.date) ?? { closed: [], short: [] };
      const name = `${m.country}${d.hours ? ` (${offText(d)})` : d.sure ? "" : " (previsto)"}`;
      const list = d.hours ? x.short : x.closed;
      if (!list.includes(name)) list.push(name);
      days.set(d.date, x);
    }
  if (!days.size) return null;
  return (
    <details className="b3-off">
      <summary>Feriados e dias mais curtos nos próximos 30 dias</summary>
      <dl>
        {[...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, x]) => (
          <div key={date}>
            <dt>{dayText(date)}</dt>
            <dd>
              {x.closed.length > 0 && <p>✕ Não abrem: {x.closed.join(", ")}.</p>}
              {x.short.length > 0 && <p>Horário menor: {x.short.join(", ")}.</p>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="b3-muted">A data é a de cada país; os horários estão no seu fuso ({PLACE}).</p>
    </details>
  );
}

/** The day here, with the part of it when the exchange is open. */
function Hours({ m, w, state, until }: { m: Market; w: World; state: State; until: number | null }) {
  const at = (ts: number) => `${(100 * (ts - w.day)) / (w.end - w.day)}%`;
  // The holiday of today is already told.
  const next = m.off[state === "feriado" ? 1 : 0];
  const spans = m.hours.map(([a, b]) => `${clock.format(a)} a ${b === w.end ? "24:00" : clock.format(b)}`);
  return (
    <div className="b3-hours-of">
      <div className="b3-clock" aria-hidden>
        {m.hours.map(([a, b]) => (
          <i key={a} style={{ left: at(a), width: `${(100 * (b - a)) / (w.end - w.day)}%` }} />
        ))}
        <b style={{ left: at(w.now) }} />
      </div>
      <p>
        {spans.length ? `Hoje: ${spans.join(" · ")}` : state === "feriado" ? "Feriado: não abre hoje" : "Não abre hoje"}
        <span className="b3-muted b3-sub">{until === null ? "" : `${state === "aberta" ? "Fecha" : "Abre"} ${whenOf(until, w.now)}`}</span>
        {next && (
          <span className="b3-muted b3-sub">
            {dayText(next.date)}: {offText(next)}
          </span>
        )}
      </p>
    </div>
  );
}

const [WIDE, TALL] = [120, 40];
function Line({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const [x, y] = [(i: number) => 3 + (i * (WIDE - 6)) / (values.length - 1), (v: number) => TALL - 4 - ((v - low) / (high - low || 1)) * (TALL - 8)];
  return (
    <svg viewBox={`0 0 ${WIDE} ${TALL}`} width={WIDE} height={TALL} role="img" aria-label={`Últimas ${values.length} sessões`}>
      <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
      <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r="3" />
    </svg>
  );
}
