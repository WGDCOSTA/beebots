// #/b3: is the Brazilian market data arriving, and can it be trusted? Portuguese only, behind the owner's password, and
// read-only. Prices disappear as soon as the feed stops: an old quote must never look like a current one.
import { useCallback, useEffect, useRef, useState } from "react";
import { B3Daily } from "./B3Daily";
import { B3Scalp } from "./B3Scalp";
import { Head, Login } from "./B3Shell";
import "./b3.css";

type AssetState = "live" | "auction" | "stale" | "waiting" | "closed" | "no_rule";

interface AssetView {
  root: string;
  symbol: string | null;
  state: AssetState;
  last: number | null;
  bid: number | null;
  ask: number | null;
  quoteTs: number | null;
  ageMs: number | null;
  lastBarTs: number | null;
  closesAt: number | null;
}

interface B3Snapshot {
  now: number;
  reader: { connected: boolean; lastSeenAt: number | null; mt5: "ok" | "not_running" | "not_connected" | null; clockSkewMs: number | null; clockOk: boolean };
  assets: AssetView[];
  latency: { n: number; p50: number; p95: number } | null;
  rejectsToday: number;
  trusted: boolean;
  warnings: string[];
}

const SILENCE_MS = 5000;
const TZ = "America/Sao_Paulo";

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

/** #/b3 shows the live data; #/b3/diario and #/b3/scalper, the labs, each with a page per strategy after another slash. */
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
  return <LiveData />;
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function LiveData() {
  const [view, setView] = useState<"starting" | "login" | "data">("starting");
  const [snap, setSnap] = useState<B3Snapshot | null>(null);
  const [offline, setOffline] = useState(false);
  const lastAt = useRef(0);

  const show = useCallback((s: B3Snapshot) => {
    lastAt.current = performance.now();
    setSnap(s);
    setOffline(false);
    setView("data");
  }, []);

  /** Asks once. A 401 means the session ended (12 h, or the engine restarted). */
  const ask = useCallback(async () => {
    try {
      const r = await fetch("/b3/snapshot", { cache: "no-store" });
      if (r.status === 401) {
        setSnap(null);
        setOffline(false);
        setView("login");
      } else if (r.ok) show((await r.json()) as B3Snapshot);
      else setOffline(true);
    } catch {
      setOffline(true);
    }
  }, [show]);

  useEffect(() => {
    document.title = "Beebots B3 · Dados";
    void ask();
  }, [ask]);

  useEffect(() => {
    if (view === "login") return;
    let feed: EventSource | null = null;
    const open = () => {
      feed?.close();
      feed = new EventSource("/b3/events");
      feed.onmessage = (e) => show(JSON.parse(e.data as string) as B3Snapshot);
    };
    if (view === "data") open();
    const t = setInterval(() => {
      if (performance.now() - lastAt.current <= SILENCE_MS) return;
      setOffline(true);
      void ask();
      // After an HTTP error the browser gives up on the stream; start a new one.
      if (view === "data" && feed?.readyState === EventSource.CLOSED) open();
    }, 2000);
    return () => {
      clearInterval(t);
      feed?.close();
    };
  }, [view, ask, show]);

  if (view === "login") {
    return (
      <main className="b3">
        <Login onDone={() => void ask()} />
      </main>
    );
  }

  const live = snap && !offline ? snap : null;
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
      <footer className="b3-muted">Somente consulta. Este programa não envia ordens.</footer>
    </main>
  );
}
