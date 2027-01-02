// What the tabs of #/b3 share: the owner's sign-in, the header, the tables and how they ask the engine.
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { SoundButton } from "./B3Alarm";
import { BRASILIA, HERE, hourHere, PLACE } from "./b3Time";

export function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/b3/login", { method: "POST", headers: { "x-owner-password": encodeURIComponent(password) } });
      if (r.status === 204) return onDone();
      setError(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Não foi possível entrar.");
    } catch {
      setError("Sem conexão com o Beebots B3.");
    }
    setBusy(false);
  };

  return (
    <form className="b3-login" onSubmit={submit}>
      <h1>Beebots B3</h1>
      <label htmlFor="b3-pw">Senha desta tela</label>
      <input id="b3-pw" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      <button type="submit" disabled={busy || !password}>
        Entrar
      </button>
      {error && (
        <p className="b3-error" role="alert">
          {error}
        </p>
      )}
      <p className="b3-muted">É a senha criada na instalação, não a da Clear.</p>
    </form>
  );
}

const clockIn = (timeZone: string) => new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" });
const [clockHere, clockThere] = [clockIn(HERE), clockIn(BRASILIA)];
/** The time here, which all the pages use, beside the market's. */
function Now() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const every = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(every);
  }, []);
  const [here, there] = [clockHere.format(now), clockThere.format(now)];
  return (
    <p className="b3-times" title={`Os horários das telas estão no fuso deste computador (${PLACE}).`}>
      <span>
        {PLACE} <strong>{here}</strong>
      </span>
      {here !== there && (
        <span>
          Brasília <strong>{there}</strong>
        </span>
      )}
    </p>
  );
}

export function Head({ tab, onLeft, children }: { tab: "inicio" | "mercados" | "evolucao" | "colmeia" | "placar" | "estatisticas" | "agressores" | "indicadores" | "dados" | "diario" | "scalper" | "assistente"; onLeft?: () => void; children?: ReactNode }) {
  const logout = async () => {
    await fetch("/b3/logout", { method: "POST" }).catch(() => null);
    onLeft?.();
  };
  return (
    <header className="b3-head">
      <h1>Beebots B3</h1>
      <Now />
      <nav className="b3-tabs" aria-label="Telas">
        <a href="#/b3" aria-current={tab === "inicio" ? "page" : undefined}>
          Início
        </a>
        <a href="#/b3/mercados" aria-current={tab === "mercados" ? "page" : undefined}>
          Mercados
        </a>
        <a href="#/b3/evolucao" aria-current={tab === "evolucao" ? "page" : undefined}>
          Evolução
        </a>
        <a href="#/b3/colmeia" aria-current={tab === "colmeia" ? "page" : undefined}>
          Colmeia
        </a>
        <a href="#/b3/placar" aria-current={tab === "placar" ? "page" : undefined}>
          Placar
        </a>
        <a href="#/b3/estatisticas" aria-current={tab === "estatisticas" ? "page" : undefined}>
          Estatísticas
        </a>
        <a href="#/b3/agressores" aria-current={tab === "agressores" ? "page" : undefined}>
          Agressores
        </a>
        <a href="#/b3/indicadores" aria-current={tab === "indicadores" ? "page" : undefined}>
          Indicadores
        </a>
        <a href="#/b3/assistente" aria-current={tab === "assistente" ? "page" : undefined}>
          Assistente
        </a>
        <a href="#/b3/diario" aria-current={tab === "diario" ? "page" : undefined}>
          Diário
        </a>
        <a href="#/b3/scalper" aria-current={tab === "scalper" ? "page" : undefined}>
          Scalper
        </a>
        <a href="#/b3/dados" aria-current={tab === "dados" ? "page" : undefined}>
          Dados
        </a>
        <a href="#/admin">Painel geral</a>
      </nav>
      {children}
      <div className="b3-buttons">
        <SoundButton />
        {onLeft && (
          <button type="button" onClick={() => void logout()}>
            Sair
          </button>
        )}
      </div>
    </header>
  );
}

type State<T> = { kind: "loading" } | { kind: "login" } | { kind: "offline" } | { kind: "missing" } | { kind: "ok"; data: T };

export function useAnswer<T>(url: string): [State<T>, () => void] {
  const [state, setState] = useState<State<T>>({ kind: "loading" });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    setState({ kind: "loading" });
    fetch(url, { cache: "no-store", signal: stop.signal })
      .then(async (r) => {
        if (r.status === 401) setState({ kind: "login" });
        else if (r.status === 404) setState({ kind: "missing" });
        else if (r.ok) setState({ kind: "ok", data: (await r.json()) as T });
        else setState({ kind: "offline" });
      })
      .catch(() => !stop.signal.aborted && setState({ kind: "offline" }));
    return () => stop.abort();
  }, [url, turn]);
  return [state, useCallback(() => setTurn((t) => t + 1), [])];
}

export function Table({ head, caption, children }: { head: string[]; caption?: string; children: ReactNode }) {
  return (
    <table className="b3-table">
      {caption && <caption>{caption}</caption>}
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={h} scope="col" className={i ? "b3-num" : undefined}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

export const Num = ({ label, children }: { label: string; children: ReactNode }) => (
  <td data-label={label} className="b3-num">
    {children}
  </td>
);

export type Asset = "WIN" | "WDO";
export const NAME: Record<Asset, string> = { WIN: "Mini índice (WIN)", WDO: "Mini dólar (WDO)" };

export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: Array<[T, string]>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="b3-choice" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export const signed = (x: number, d: number) => (Number(x.toFixed(d)) === 0 ? number(0, d) : `${x < 0 ? "−" : "+"}${number(Math.abs(x), d)}`);
export const digits = (a: Asset) => (a === "WIN" ? 0 : 1);
export const number = (x: number, d = 0) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
export const pct = (x: number, d = 0) => `${number(100 * x, d)}%`;
/** A share of cases: 100% only when it was all of them. */
export const chance = (x: number) => pct(x < 1 ? Math.min(x, 0.99) : 1);
/** An hour of Brasília, as the clock here shows it today. */
export const hour = (time: string) => hourHere(time).replace(/^0/, "").replace(":", "h").replace(/h00$/, "h");
export const money = (x: number) => `${x < 0 ? "−" : "+"}R$\u00a0${number(Math.abs(x), 2)}`;
export const date = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
