// #/b3/placar: the owner against Claude and against the contrary of Claude, per contract and with the costs paid.
import { useEffect, useState, type FormEvent } from "react";
import type { DuelView, Line, Player, Stance } from "../../src/b3/duel.js";
import { Choice, date, digits, Head, Login, money, NAME, Num, number, signed, Table, useAnswer, type Asset } from "./B3Shell";
import { BRASILIA, HERE, shifted } from "./b3Time";

const WHO: Record<Player, string> = { voce: "Você", claude: "Claude", contrario: "O contrário do Claude" };
const STANCE: Record<Stance, string> = { "a favor": "Segui o Claude", contra: "Fiz o contrário", sozinho: "Por conta própria" };
const wall = (ts: number, tz: string) => new Date(shifted(ts, tz)).toISOString();
/** "171.030" and "5.703,5", as Profit writes them. */
export const priceIn = (text: string): number => (/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(text.trim()) ? Number(text.trim().replaceAll(".", "").replace(",", ".")) : NaN);

export function B3Duel() {
  const [state, ask] = useAnswer<DuelView>("/b3/placar");
  const [newer, setNewer] = useState<DuelView | null>(null);
  useEffect(() => {
    document.title = "Beebots B3 · Placar";
  }, []);
  if (state.kind === "login") {
    return (
      <main className="b3">
        <Login onDone={ask} />
      </main>
    );
  }
  const view = newer ?? (state.kind === "ok" ? state.data : null);
  /** Why not, or null. */
  const send = async (body: object): Promise<string | null> => {
    try {
      const r = await fetch("/b3/placar", { method: "POST", body: JSON.stringify(body) });
      if (r.status === 401) {
        setNewer(null);
        ask();
        return null;
      }
      const said = (await r.json()) as DuelView & { error?: string };
      if (!r.ok) return said.error ?? "Não foi gravado.";
      setNewer(said);
      return null;
    } catch {
      return "Não foi gravado: sem conexão com o Beebots B3.";
    }
  };
  return (
    <main className="b3 b3-placar">
      <Head tab="placar" onLeft={view ? () => { setNewer(null); ask(); } : undefined} />
      {!view && state.kind !== "loading" && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      {view && (
        <>
          <h2>Você x Claude x o contrário do Claude</h2>
          <p className="b3-lead">Quem ganha mais por contrato, já com os custos. A conclusão de cada um sai uma vez, com as primeiras {view.needs} operações.</p>
          {view.rehearsal && <p className="b3-lead">▲ Ensaio: estas operações são de antes de {date(view.from)}, quando a contagem começa. A ideia do placar nasceu delas, então não podem prová-la.</p>}
          <Scores view={view} />
          <Form send={send} />
          <Lines view={view} send={send} />
        </>
      )}
    </main>
  );
}

function Scores({ view }: { view: DuelView }) {
  const [mean, share] = [(p: { n: number; net: number }) => (p.n ? money(p.net / p.n) : "—"), (p: { n: number; won: number }) => (p.n ? `${p.won} de ${p.n}` : "—")];
  return (
    <>
      <Table head={["Quem", "Ganhas", "Média por operação", "Total", "Conclusão"]}>
        {view.players.map((p) => (
          <tr key={p.id} className="b3-row">
            <th scope="row" className="b3-name">{WHO[p.id]}</th>
            <Num label="Ganhas">{share(p)}</Num>
            <Num label="Média por operação">{mean(p)}</Num>
            <Num label="Total">{p.n ? money(p.net) : "—"}</Num>
            <Num label="Conclusão">{p.verdict === "paga" ? "● Ganha além da sorte" : p.verdict === "sem-prova" ? "○ Pode ser sorte" : view.rehearsal ? "Ainda não conta" : `Faltam ${view.needs - p.n}`}</Num>
          </tr>
        ))}
      </Table>
      {view.stances.some((s) => s.n > 0) && (
        <>
          <h3>Suas operações, conforme o que você fez com o sinal do Claude</h3>
          <Table head={["O que você fez", "Ganhas", "Média por operação", "Total"]}>
            {view.stances.map((s) => (
              <tr key={s.stance} className="b3-row">
                <th scope="row" className="b3-name">{STANCE[s.stance]}</th>
                <Num label="Ganhas">{share(s)}</Num>
                <Num label="Média por operação">{mean(s)}</Num>
                <Num label="Total">{s.n ? money(s.net) : "—"}</Num>
              </tr>
            ))}
          </Table>
        </>
      )}
      <p className="b3-muted">Valores com 1 contrato. Das suas operações sai só a taxa, porque os seus preços são os que você conseguiu. Nos sinais sai também a diferença comum entre o preço do sinal e o conseguido.</p>
    </>
  );
}

function Form({ send }: { send: (body: object) => Promise<string | null> }) {
  const [who, setWho] = useState<"voce" | "claude">("voce");
  const [asset, setAsset] = useState<Asset>("WIN");
  const [side, setSide] = useState<"1" | "-1">("1");
  const [stance, setStance] = useState<Stance>("sozinho");
  const [f, setF] = useState({ contracts: "1", entry: "", exit: "", at: wall(Date.now(), HERE).slice(0, 16) });
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (id: keyof typeof f, label: string, type = "text") => (
    <label>
      {label}
      <input type={type} inputMode={type === "text" ? "decimal" : undefined} required value={f[id]} onChange={(e) => setF({ ...f, [id]: e.target.value })} />
    </label>
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const no = await send({ who, asset, side: Number(side), stance: who === "voce" ? stance : null, contracts: who === "voce" ? Number(f.contracts) : 1, entry: priceIn(f.entry), exit: priceIn(f.exit), at: new Date(f.at).getTime() });
    setBusy(false);
    setSaid(no ? { ok: false, text: no } : { ok: true, text: "Gravada." });
    if (!no) setF({ ...f, entry: "", exit: "" });
  };
  return (
    <section className="b3-sizer" aria-label="Anotar operação">
      <h3>Anotar uma operação encerrada</h3>
      <p className="b3-lead">Anote todas, também as que perderam. Sem as perdas, o placar engana.</p>
      <div className="b3-choices">
        <Choice label="De quem" options={[["voce", "Minha operação"], ["claude", "Sinal que o Claude deu na conversa"]]} value={who} onChange={setWho} />
        <Choice label="Ativo" options={[["WIN", "Mini índice"], ["WDO", "Mini dólar"]]} value={asset} onChange={setAsset} />
        <Choice label="Lado" options={[["1", "▲ Compra"], ["-1", "▼ Venda"]]} value={side} onChange={setSide} />
        {who === "voce" && <Choice label="Em relação ao Claude" options={(Object.keys(STANCE) as Stance[]).map((s): [Stance, string] => [s, STANCE[s]])} value={stance} onChange={setStance} />}
      </div>
      <form onSubmit={(e) => void submit(e)}>
        {who === "voce" && field("contracts", "Contratos")}
        {field("entry", who === "voce" ? "Preço médio de entrada" : "Preço do toque na região")}
        {field("exit", who === "voce" ? "Preço médio de saída" : "Preço do alvo, do stop ou do prazo")}
        {field("at", "Hora da entrada, no seu relógio", "datetime-local")}
        <button type="submit" disabled={busy}>
          Gravar
        </button>
      </form>
      {said && (
        <p className={said.ok ? undefined : "b3-warning"} role={said.ok ? "status" : "alert"}>
          {said.ok ? "●" : "■"} {said.text}
        </p>
      )}
      <p className="b3-muted">Os sinais do botão Analisar entram sozinhos. Um sinal que não tocou a região não conta. As anotações ficam só neste computador e não vão para nenhuma IA.</p>
    </section>
  );
}

function Lines({ view, send }: { view: DuelView; send: (body: object) => Promise<string | null> }) {
  const [asked, setAsked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const when = (x: Line) => {
    const [here, there] = [wall(x.at, HERE), wall(x.at, BRASILIA)];
    return `${date(there)}, ${here.slice(11, 16)}${here === there ? "" : ` (${there.slice(11, 16)} em Brasília)`}`;
  };
  return (
    <section aria-label="Operações">
      <h3>Operações</h3>
      {error && (
        <p className="b3-warning" role="alert">
          ■ {error}
        </p>
      )}
      <Table head={["Quem", "Entrada e saída", "Pontos", "Bruto", "Líquido, 1 contrato", ""]}>
        {view.lines.map((x, i) => (
          <tr key={x.id ?? `c${i}`} className="b3-row">
            <th scope="row" className="b3-name">
              {WHO[x.who]}
              <span className="b3-muted b3-sub">
                {when(x)}
                {x.rehearsal && " · ensaio"}
              </span>
              {x.stance && <span className="b3-muted b3-sub">{STANCE[x.stance]}</span>}
            </th>
            <Num label="Entrada e saída">
              {x.side > 0 ? "▲ Compra" : "▼ Venda"} {number(x.entry, x.entry % 1 ? 2 : digits(x.asset))} → {number(x.exit, x.exit % 1 ? 2 : digits(x.asset))}
              <span className="b3-muted b3-sub">
                {NAME[x.asset]}, {x.contracts} {x.contracts === 1 ? "contrato" : "contratos"}
              </span>
            </Num>
            <Num label="Pontos">{signed(x.points, x.points % 1 ? 1 : digits(x.asset))}</Num>
            <Num label="Bruto">{money(x.gross)}</Num>
            <Num label="Líquido, 1 contrato">{money(x.net)}</Num>
            <td className="b3-num">
              {x.id !== null && (
                <button
                  type="button"
                  aria-label={asked === x.id ? "Confirmar apagar" : `Apagar a operação de ${when(x)}`}
                  onClick={() => (asked === x.id ? void send({ apagar: x.id }).then((no) => { setError(no); setAsked(null); }) : setAsked(x.id))}
                >
                  {asked === x.id ? "Confirmar" : "Apagar"}
                </button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      {view.gone > 0 && <p className="b3-muted">{view.gone === 1 ? "1 operação foi apagada" : `${view.gone} operações foram apagadas`} depois de anotada{view.gone === 1 ? "" : "s"}.</p>}
      <p className="b3-muted">O placar só compara. Nenhuma abelha o lê, e nenhuma ordem sai daqui.</p>
    </section>
  );
}
