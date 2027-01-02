// The pages of #/b3, and #/b3/dados: is the Brazilian market data arriving, and can it be trusted? Portuguese only, behind the owner's password, and
// read-only. Prices disappear as soon as the feed stops: an old quote must never look like a current one.
import { B3Aggressors } from "./B3Aggressors";
import { B3Assistente } from "./B3Assistente";
import { useEffect, useState } from "react";
import { B3Care } from "./B3Care";
import { B3Daily } from "./B3Daily";
import { useFeed, type AssetState, type AssetView } from "./B3Feed";
import { B3Evolution } from "./B3Evolution";
import { B3Duel } from "./B3Duel";
import { B3Hive } from "./B3Hive";
import { B3Jev } from "./B3Jev";
import { B3Trail } from "./B3Trail";
import { B3Home } from "./B3Home";
import { B3More } from "./B3More";
import { B3Scalp } from "./B3Scalp";
import { B3Indicators } from "./B3Indicators";
import { B3Markets } from "./B3Markets";
import { Head, Login } from "./B3Shell";
import { B3Stats } from "./B3Stats";
import "./b3.css";
import { HERE } from "./b3Time";

const TZ = HERE;

const STATE: Record<AssetState, { icon: string; label: string }> = {
  live: { icon: "●", label: "Ao vivo" },
  auction: { icon: "▲", label: "Leilão" },
  stale: { icon: "■", label: "Parado" },
  waiting: { icon: "…", label: "Aguardando" },
  closed: { icon: "○", label: "Fechado" },
  no_rule: { icon: "?", label: "Sem calendário" },
};

const NONE = "—";
const decimalsOf = (root: string) => (root === "WIN" ? 0 : root === "WDO" ? 1 : 2);
const fixed = (x: number, d: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
const price = (root: string, x: number | null) => (x === null || x <= 0 ? NONE : fixed(x, decimalsOf(root)));
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayClock = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dayOf = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
const time = (ts: number | null, now: number) => (ts === null ? NONE : dayOf.format(ts) === dayOf.format(now) ? clock.format(ts) : dayClock.format(ts));

function age(ms: number | null): string {
  if (ms === null) return NONE;
  if (ms < 60_000) return `${fixed(ms / 1000, 1)} s`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min`;
  return `${Math.floor(ms / 3_600_000)} h`;
}

function Row({ a, now }: { a: AssetView; now: number }) {
  const s = STATE[a.state];
  const cells: Array<[string, string]> = [
    ["Último", price(a.root, a.last)],
    ["Compra", price(a.root, a.bid)],
    ["Venda", price(a.root, a.ask)],
    ["Atualizado", age(a.ageMs)],
    ["Último candle", time(a.lastBarTs, now)],
  ];
  return (
    <tr className={`b3-row b3-${a.state}`}>
      <th scope="row">{a.root}</th>
      <td data-label="Contrato">{a.symbol ?? NONE}</td>
      <td data-label="Situação" className="b3-state">
        <span aria-hidden>{s.icon}</span> {s.label}
      </td>
      {cells.map(([label, value]) => (
        <td key={label} data-label={label} className="b3-num">
          {value}
        </td>
      ))}
    </tr>
  );
}

const readTab = () => location.hash.replace(/^#\/?b3\/?/, "");

/** #/b3 shows the team; #/b3/noticias, #/b3/exterior, #/b3/ouro and #/b3/forex, all of what it tells in short; #/b3/evolucao, where each bee came from and how it is doing; #/b3/colmeia, what they remember and tell each other, and #/b3/colmeia/mapa, the way of each idea, and #/b3/colmeia/jev, how the second vote is doing; #/b3/placar, the owner against Claude and its contrary; #/b3/estatisticas, what happened in similar days; #/b3/agressores, who hits the market in the two minis and the patterns under way; #/b3/mercados, the indexes of the world; #/b3/indicadores, the classic indicators and how often they were right; #/b3/dados, the live data; #/b3/diario and #/b3/scalper, the labs, each with a page per strategy after another slash. */
export function B3Page() {
  const [tab, setTab] = useState(readTab);
  useEffect(() => {
    const on = () => setTab(readTab());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const [name, item] = tab.split("/");
  const chosen = item ? decode(item) : null;
  if (name === "diario") return <B3Daily family={chosen} />;
  if (name === "scalper") return <B3Scalp id={chosen} />;
  if (name === "indicadores") return <B3Indicators />;
  if (name === "mercados") return <B3Markets />;
  if (name === "evolucao") return <B3Evolution />;
  if (name === "placar") return <B3Duel />;
  if (name === "colmeia") return item === "mapa" ? <B3Trail /> : item === "jev" ? <B3Jev /> : <B3Hive />;
  if (name === "estatisticas") return <B3Stats />;
  if (name === "agressores") return <B3Aggressors />;
  if (name === "assistente") return <B3Assistente />;
  if (name === "noticias" || name === "exterior" || name === "ouro" || name === "forex") return <B3More name={name} />;
  return name === "dados" ? <LiveData /> : <B3Home />;
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function LiveData() {
  const { view, live, offline, ask } = useFeed();
  useEffect(() => {
    document.title = "Beebots B3 · Dados";
  }, []);

  if (view === "login") {
    return (
      <main className="b3">
        <Login onDone={() => void ask()} />
      </main>
    );
  }

  return (
    <main className="b3">
      <Head tab="dados" onLeft={view === "data" ? () => void ask() : undefined}>
        {live && (
          <p>
            {live.reader.connected ? "● Leitor ligado" : "■ Leitor parado"}
            {live.latency && ` · atraso ${fixed(live.latency.p50 / 1000, 1)} s`}
            {live.rejectsToday > 0 && ` · ${fixed(live.rejectsToday, 0)} dados recusados hoje`}
          </p>
        )}
      </Head>
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      {live && live.warnings.length > 0 && (
        <ul className="b3-warnings" role="alert">
          {live.warnings.map((w) => (
            <li key={w} className="b3-warning">
              ■ {w}
            </li>
          ))}
        </ul>
      )}
      {live && (
        <table className="b3-table">
          <thead>
            <tr>
              {["Ativo", "Contrato", "Situação", "Último", "Compra", "Venda", "Atualizado", "Último candle"].map((h, i) => (
                <th key={h} scope="col" className={i > 2 ? "b3-num" : undefined}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {live.assets.map((a) => (
              <Row key={a.root} a={a} now={live.now} />
            ))}
          </tbody>
        </table>
      )}
      {view === "data" && <B3Care />}
      <footer className="b3-muted">Somente consulta. Este programa não envia ordens.</footer>
    </main>
  );
}
