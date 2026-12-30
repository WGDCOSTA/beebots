// #/admin: one panel for the two engines, Brazil (B3) and crypto. Each keeps its own program, password and settings; here
// they are seen together. Neither password is kept: Brazil's becomes a session, crypto's lives only in this page's memory.
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { AdminView } from "../../src/b3/admin.js";
import { useMetrics, usd } from "./AdminConsole";
import { notesOf } from "./adminNotes";
import { CryptoAdmin } from "./AdminPage";
import { B3Admin } from "./B3Admin";
import { money, number } from "./B3Shell";
import "./b3.css";
import { FlexAdmin, FlexCard } from "./FlexAdmin";
import { FxAdmin, FxCard } from "./FxAdmin";
import { IndexAdmin, IndexCard } from "./IndexAdmin";
import { PredioAdmin, PredioCard } from "./PredioAdmin";
import { healthOf } from "./engineHealth";
import { adminCall, ApiError, type AdminState } from "./panelTypes";

const EVERY_MS = 10_000;
export type Brazil = { kind: "loading" | "login" | "absent" } | { kind: "ok"; data: AdminView; late: boolean };
interface Health {
  reachable: boolean;
  setup: boolean;
}

async function jsonOf<T>(url: string): Promise<{ status: number; body: T | null }> {
  const r = await fetch(url, { cache: "no-store" });
  // Where the other engine is not there, its address gives the page itself.
  return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? ((await r.json()) as T) : null };
}

function useBrazil(): [Brazil, () => Promise<void>, (v: AdminView) => void] {
  const [state, setState] = useState<Brazil>({ kind: "loading" });
  const load = useCallback(async () => {
    const got = await jsonOf<AdminView>("/b3/admin").catch(() => null);
    if (got?.body && got.status === 200) setState({ kind: "ok", data: got.body, late: false });
    else if (got?.body && got.status === 401) setState({ kind: "login" });
    else setState((s) => (s.kind === "ok" ? { ...s, late: true } : { kind: "absent" }));
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), EVERY_MS);
    return () => clearInterval(t);
  }, [load]);
  return [state, load, useCallback((data) => setState({ kind: "ok", data, late: false }), [])];
}

/** The crypto engine at this same address, without the B3 engine between them. Null until it is known. */
function useDirect(): Health | null {
  const [got, setGot] = useState<Health | null>(null);
  useEffect(() => {
    const ask = async () => {
      const r = await jsonOf<{ ok?: boolean; setup?: boolean }>("/health").catch(() => null);
      setGot({ reachable: typeof r?.body?.ok === "boolean", setup: r?.body?.setup === true });
    };
    void ask();
    const t = setInterval(() => void ask(), EVERY_MS);
    return () => clearInterval(t);
  }, []);
  return got;
}

const readSection = () => /^#\/?admin\/(brasil|b3-flex|predio|forex|indices|cripto)/.exec(location.hash)?.[1] ?? "geral";

export function Admin() {
  const [brazil, reload, setBrazil] = useBrazil();
  const direct = useDirect();
  const [crypto, setCrypto] = useState<{ pw: string; s: AdminState } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [section, setSection] = useState(readSection);
  useEffect(() => {
    const on = () => setSection(readSection());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const other: Health | null = direct?.reachable ? direct : brazil.kind === "ok" ? brazil.data.crypto : brazil.kind === "absent" ? direct : null;
  const setS = useCallback((s: AdminState) => setCrypto((c) => c && { ...c, s }), []);
  const cryptoOut = useCallback((why?: string) => {
    setCrypto(null);
    setSaid(why ?? null);
  }, []);

  /** The same password is tried on each engine that still asks for one. What went wrong, or null. */
  const enter = async (pw: string): Promise<string | null> => {
    const wrong: string[] = [];
    let [through, entered] = [direct?.reachable ?? false, false];
    if (brazil.kind === "login") {
      const r = await fetch("/b3/login", { method: "POST", headers: { "x-owner-password": encodeURIComponent(pw) } }).catch(() => null);
      if (r?.status === 204) through = entered = true;
      else wrong.push(`Brasil: ${((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "sem resposta."}`);
    } else if (brazil.kind === "ok") through = true;
    if (!crypto && through && !other?.setup && pw.length >= 8) {
      try {
        const s = await adminCall("login", pw);
        setCrypto({ pw, s });
        entered = true;
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 401) wrong.push("Cripto: a senha não é a mesma. Entre com a dela na parte Cripto.");
        else if (status === 429) wrong.push("Cripto: muitas tentativas. Aguarde 15 minutos.");
      }
    }
    if (entered) await reload();
    const text = wrong.join(" ") || (entered ? null : "O programa não respondeu. Confira se ele está aberto.");
    setSaid(entered ? text : null);
    return entered ? null : text;
  };
  const leave = async () => {
    cryptoOut();
    if (brazil.kind === "ok") await fetch("/b3/logout", { method: "POST" }).catch(() => null);
    await reload();
  };

  const inside = brazil.kind === "ok" || crypto !== null;
  const waiting = brazil.kind === "loading" || (brazil.kind === "absent" && !direct);
  return (
    <>
      <div className="b3 adm">
        <header className="b3-head">
          <h1>Painel geral</h1>
          {inside && (
            <nav className="b3-tabs" aria-label="Partes do painel">
              {([["geral", "#/admin", "Visão geral"], ["brasil", "#/admin/brasil", "Brasil (B3)"], ["b3-flex", "#/admin/b3-flex", "B3-flex"], ["predio", "#/admin/predio", "O Prédio"], ["forex", "#/admin/forex", "Forex e ouro"], ["indices", "#/admin/indices", "EUA e índices"], ["cripto", "#/admin/cripto", "Cripto"]] as const).map(([id, href, label]) => (
                <a key={id} href={href} aria-current={section === id ? "page" : undefined}>
                  {label}
                </a>
              ))}
            </nav>
          )}
          <div className="b3-buttons adm-out">
            {brazil.kind !== "absent" && brazil.kind !== "loading" && <a href="#/b3">Telas da B3</a>}
            {direct?.reachable && <a href="#/">Telas de cripto</a>}
            {inside && (
              <button type="button" onClick={() => void leave()}>
                Sair
              </button>
            )}
          </div>
        </header>
        {said && (
          <p className="b3-warning" role="alert">
            ▲ {said}
          </p>
        )}
        {waiting && <p className="b3-muted">Carregando…</p>}
        {!waiting && !inside && (brazil.kind === "absent" && !other?.reachable ? <p className="b3-warning">■ Nenhum dos dois programas respondeu. Abra o Beebots B3 ou o de cripto. Esta página tenta de novo sozinha.</p> : <Enter title="Entrar no painel" note="A mesma senha é tentada nos dois programas. Se elas forem diferentes, você entra em um e depois no outro. Oito erros travam a entrada por 15 minutos." onEnter={enter} />)}
        {inside && section === "geral" && (
          <div className="adm-two">
            <BrazilCard b={brazil} />
            <TradesCard b={brazil} title="B3-flex" at="b3-flex" card={FlexCard} />
            <TradesCard b={brazil} title="O Prédio" at="predio" card={PredioCard} />
            <TradesCard b={brazil} title="Forex e ouro" at="forex" card={FxCard} />
            <TradesCard b={brazil} title="EUA e índices" at="indices" card={IndexCard} />
            <CryptoCard c={crypto} h={other} />
          </div>
        )}
        {inside && section === "brasil" && brazil.kind === "ok" && <B3Admin v={brazil.data} late={brazil.late} onView={setBrazil} />}
        {inside && section !== "geral" && section !== "cripto" && brazil.kind !== "ok" && (brazil.kind === "login" ? <Enter title="Entrar no Beebots B3" onEnter={enter} /> : <NoBrazil />)}
        {inside && section === "cripto" && !crypto && (other?.reachable && !other.setup ? <Enter title="Entrar no motor de cripto" note="É a senha do dono que você escolheu na instalação do motor de cripto." onEnter={enter} /> : <NoCrypto h={other} />)}
      </div>
      {section === "b3-flex" && brazil.kind === "ok" && <FlexAdmin v={brazil.data} onView={setBrazil} onOut={() => void reload()} />}
      {section === "predio" && brazil.kind === "ok" && <PredioAdmin onOut={() => void reload()} />}
      {section === "forex" && brazil.kind === "ok" && <FxAdmin v={brazil.data} onView={setBrazil} onOut={() => void reload()} />}
      {section === "indices" && brazil.kind === "ok" && <IndexAdmin v={brazil.data} onView={setBrazil} onOut={() => void reload()} />}
      {crypto && section === "cripto" && <CryptoAdmin pw={crypto.pw} s={crypto.s} setS={setS} onOut={cryptoOut} />}
    </>
  );
}

function Enter({ title, note, onEnter }: { title: string; note?: string; onEnter: (pw: string) => Promise<string | null> }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(await onEnter(pw));
    setBusy(false);
  };
  return (
    <form className="b3-login adm-login" onSubmit={(e) => void submit(e)}>
      <h2>{title}</h2>
      <label htmlFor="adm-pw">Senha</label>
      <input id="adm-pw" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
      <button type="submit" disabled={busy || !pw}>
        {busy ? "Entrando…" : "Entrar"}
      </button>
      {error && (
        <p className="b3-error" role="alert">
          {error}
        </p>
      )}
      {note && <p className="b3-muted">{note}</p>}
    </form>
  );
}

const NoBrazil = () => <p>○ O Beebots B3 não está neste endereço. Ele só abre no computador onde foi instalado: lá, use o atalho do Beebots e entre em Painel geral.</p>;
const NoCrypto = ({ h }: { h: Health | null }) => (h?.setup ? <p>○ O motor de cripto está aberto, mas ainda não foi configurado. Abra a página dele para terminar a instalação.</p> : <p>○ O motor de cripto não está aberto, ou não está no endereço esperado. Ligue-o e volte aqui: esta página tenta de novo sozinha.</p>);

/** Of a panel that lives in the B3 engine. */
const TradesCard = ({ b, title, at, card: Inside }: { b: Brazil; title: string; at: string; card: () => ReactNode }) => (
  <article className="b3-panel">
    <h2>{title}</h2>
    {b.kind === "ok" ? (
      <Inside />
    ) : b.kind === "login" ? (
      <p>
        ○ Falta entrar. <a href={`#/admin/${at}`}>Digitar a senha</a>
      </p>
    ) : (
      <NoBrazil />
    )}
  </article>
);

function BrazilCard({ b }: { b: Brazil }) {
  if (b.kind !== "ok")
    return (
      <article className="b3-panel">
        <h2>Brasil (B3)</h2>
        {b.kind === "login" ? (
          <p>
            ○ Falta entrar. <a href="#/admin/brasil">Digitar a senha</a>
          </p>
        ) : (
          <NoBrazil />
        )}
      </article>
    );
  const { data: v, late } = b;
  const notes = notesOf(v);
  const bad = late || notes.some((n) => n.tone === "bad");
  // Gold, forex and the indices have their own cards.
  const mine = v.agents.filter((a) => a.team === "minis" || a.team === "fora");
  const working = mine.filter((a) => !a.paused && a.state !== "aposentada").length;
  const paused = mine.filter((a) => a.paused).length;
  const cost = [...v.brains, v.note].reduce((t, x) => t + x.spent.today.usd, 0);
  return (
    <article className="b3-panel">
      <h2>Brasil (B3)</h2>
      <p className={bad ? "b3-error" : notes.length ? "b3-ready" : "b3-good"}>
        <strong>{late ? "■ Parou de responder" : bad ? "■ Precisa de você" : notes.length ? "▲ Funciona, com avisos" : v.health.open ? "● Funcionando" : "● Tudo certo, mercado fechado"}</strong>
      </p>
      <Notes notes={notes} />
      <dl className="b3-facts">
        <div>
          <dt>Abelhas</dt>
          <dd>
            {working} trabalhando{paused > 0 && `, ${paused} ${paused === 1 ? "pausada" : "pausadas"}`}
          </dd>
        </div>
        <div>
          <dt>Operações abertas</dt>
          <dd>{mine.reduce((t, a) => t + a.open, 0)}</dd>
        </div>
        <div>
          <dt>Limite do dia</dt>
          <dd>{money(v.controls.limits.day).replace("+", "").replace(/,00$/, "")}</dd>
        </div>
        <div>
          <dt>IAs hoje</dt>
          <dd>US$ {number(cost, 2)}</dd>
        </div>
      </dl>
      <p>
        Dinheiro fictício. <a href="#/admin/brasil">Abrir o painel do Brasil</a>
      </p>
    </article>
  );
}

export function Notes({ notes }: { notes: ReturnType<typeof notesOf> }) {
  if (!notes.length) return null;
  return (
    <ul className="b3-reasons">
      {notes.map((n) => (
        <li key={n.text}>{n.text}</li>
      ))}
    </ul>
  );
}

function CryptoCard({ c, h }: { c: { pw: string; s: AdminState } | null; h: Health | null }) {
  return (
    <article className="b3-panel">
      <h2>Cripto</h2>
      {c ? (
        <CryptoNow pw={c.pw} mode={c.s.mode} />
      ) : h?.reachable && !h.setup ? (
        <p>
          ○ Falta entrar. <a href="#/admin/cripto">Digitar a senha</a>
        </p>
      ) : (
        <NoCrypto h={h} />
      )}
    </article>
  );
}

const MODE: Record<AdminState["mode"], string> = { dry: "Dinheiro fictício.", demo: "Dinheiro fictício, na conta de demonstração da OKX.", live: "▲ Dinheiro real." };
function CryptoNow({ pw, mode }: { pw: string; mode: AdminState["mode"] }) {
  const { m, error } = useMetrics(pw, "24h", true);
  if (!m) return <p>{error ? `■ Os números não carregaram: ${error}` : "Carregando…"}</p>;
  const well = healthOf(m.live.health, m.recent);
  const { totals: t, recent: r, live } = m;
  return (
    <>
      <p className={well.tone === "bad" ? "b3-error" : "b3-good"}>
        <strong>{error ? "■ Parou de responder" : !live.health.ok ? "■ Preços parados" : well.tone === "bad" ? "■ Decisões falhando" : "● Funcionando"}</strong>
      </p>
      {live.health.ok && well.tone === "bad" && r && (
        <ul className="b3-reasons">
          <li>
            {r.errors} de {r.n} decisões falharam na última hora{r.last && `: ${r.last}`}
          </li>
        </ul>
      )}
      <dl className="b3-facts">
        <div>
          <dt>Patrimônio</dt>
          <dd>{t.equityUsd === null ? "—" : usd(t.equityUsd)}</dd>
        </div>
        <div>
          <dt>Resultado em 24 h</dt>
          <dd>{usd(t.netPnlUsd)}</dd>
        </div>
        <div>
          <dt>Decisões em 24 h</dt>
          <dd>{number(t.decisions)}</dd>
        </div>
        <div>
          <dt>IAs hoje</dt>
          <dd>{usd(t.jevTodayUsd + t.llmTodayCostUsd)}</dd>
        </div>
      </dl>
      <p>
        {MODE[mode]} <a href="#/admin/cripto">Abrir o painel de cripto</a>
      </p>
    </>
  );
}
