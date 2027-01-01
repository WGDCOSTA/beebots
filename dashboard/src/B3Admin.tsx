// The Brazilian half of #/admin: is everything running, who works, what the AIs cost, the limits and the signals.
import { useState, type FormEvent, type ReactNode } from "react";
import type { AdminView, AgentRow } from "../../src/b3/admin.js";
import { Notes } from "./Admin";
import { notesOf } from "./adminNotes";
import { BeeFace, beeName } from "./B3Bee";
import { money, Num, number, Table } from "./B3Shell";
import { SignalScores } from "./B3Suggested";
import { HERE } from "./b3Time";

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const at = (ts: number) => when.format(ts).replace(",", " às");
const plain = (x: number) => `R$\u00a0${number(x)}`;
const dollars = (x: number) => `US$\u00a0${number(x, 2)}`;
type Act = (what: "limites" | "pausa" | "voz", body: object) => Promise<string | null>;
type Team = AgentRow["team"];
const HOME: Team[] = ["minis", "fora"];

/** Asks for a change. What went wrong, or null. */
export const actOf =
  (onView: (v: AdminView) => void): Act =>
  async (what, body) => {
    try {
      const r = await fetch(`/b3/admin/${what}`, { method: "POST", body: JSON.stringify(body) });
      const got = (await r.json()) as AdminView & { error?: string };
      if (!r.ok) return r.status === 401 ? "A sua entrada venceu. Recarregue a página." : (got.error ?? "Não foi possível salvar.");
      onView(got);
      return null;
    } catch {
      return "O Beebots B3 não respondeu. Tente de novo.";
    }
  };

export function B3Admin({ v, late, onView }: { v: AdminView; late: boolean; onView: (v: AdminView) => void }) {
  const act = actOf(onView);
  return (
    <>
      {late && (
        <p className="b3-warning" role="alert">
          ■ O Beebots B3 parou de responder. Estes são os últimos números, de {at(v.now)}.
        </p>
      )}
      <Health v={v} />
      <Agents v={v} act={act} teams={HOME} />
      <p className="b3-muted">
        As abelhas do ouro e do forex estão em <a href="#/admin/forex">Forex e ouro</a>, e a dos índices em <a href="#/admin/indices">EUA e índices</a>.
      </p>
      <Limits v={v} act={act} />
      <Brains v={v} />
      <Signals v={v} />
    </>
  );
}

function Tile({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        {children && <span className="b3-muted b3-sub">{children}</span>}
      </dd>
    </div>
  );
}

function Health({ v }: { v: AdminView }) {
  const { reader, latency, copies, phone, journal, rejectsToday, open } = v.health;
  const notes = notesOf(v);
  return (
    <section>
      <h2>Saúde</h2>
      {notes.length ? <Notes notes={notes} /> : <p className="b3-good">● Nada precisa de você agora.</p>}
      <dl className="b3-tiles">
        <Tile label="Leitor de preços" value={reader.connected ? "● Ligado" : open ? "■ Parado" : "○ Desligado"}>
          {reader.lastSeenAt === null ? "Ainda não enviou nada desde que o programa abriu." : `Último sinal em ${at(reader.lastSeenAt)}.`}
        </Tile>
        <Tile label="Atraso dos preços hoje" value={latency?.n ? `${number(latency.p50)} ms` : "—"}>
          {latency?.n ? `Em 95% das cotações, até ${number(latency.p95)} ms.` : "Sem cotações hoje."}
        </Tile>
        <Tile label="Última cópia de segurança" value={copies.last === null ? "○ Nenhuma" : at(copies.last)}>
          {copies.apart ? "Em outro disco ou pasta." : "No mesmo disco dos dados."}
        </Tile>
        <Tile label="Avisos no celular" value={phone.on ? "● Ligados" : "○ Desligados"}>
          {phone.last && `Último em ${at(phone.last.at)}${phone.last.error ? ", falhou" : ""}.`}
        </Tile>
        <Tile label="Problemas registrados hoje" value={number(journal.today)}>
          Desde que o programa abriu, em {at(journal.since)}.
        </Tile>
        <Tile label="Mensagens recusadas hoje" value={number(rejectsToday)}>
          Dados do leitor com defeito ou atrasados.
        </Tile>
      </dl>
      {journal.latest.length > 0 && (
        <details>
          <summary>Ver os problemas de hoje</summary>
          <Table head={["O que houve", "Vezes", "Última vez"]}>
            {journal.latest.map((x) => (
              <tr key={x.text} className="b3-row">
                <th scope="row" className="b3-name adm-said">
                  {x.level === "error" ? "■" : "▲"} {x.text}
                </th>
                <Num label="Vezes">{x.n}</Num>
                <Num label="Última vez">{at(x.at)}</Num>
              </tr>
            ))}
          </Table>
        </details>
      )}
    </section>
  );
}

const STATE: Record<AgentRow["state"], string> = { equipe: "● No time", treino: "○ Em treino", aposentada: "■ Aposentada" };
export function Agents({ v, act, teams: shown }: { v: AdminView; act: Act; teams: Team[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const press = async (a: AgentRow) => {
    setBusy(a.id);
    setError(await act("pausa", { id: a.id, pausada: !a.paused }));
    setBusy(null);
  };
  const speak = async (a: AgentRow, voz: string | null) => {
    setBusy(a.id);
    setError(await act("voz", { id: a.id, voz }));
    setBusy(null);
  };
  const labelOf = (who: string | null) => v.brains.find((b) => b.id === who)?.label ?? "ninguém";
  const teams = shown.map((t) => [t, v.teams[t]] as const);
  return (
    <section>
      <h2>Agentes</h2>
      <p className="b3-lead">Todas operam só com dinheiro fictício. Uma abelha pausada não entra em operação nova. Se tiver uma aberta, ela segue até o stop, o alvo ou o fim do dia.</p>
      {error && (
        <p className="b3-warning" role="alert">
          ■ {error}
        </p>
      )}
      {teams.map(([team, title]) => {
        const rows = v.agents.filter((a) => a.team === team);
        const paused = rows.filter((a) => a.paused).length;
        return (
          <details key={team} open={rows.length < 10 || paused > 0}>
            <summary>
              {title}: {rows.length} {rows.length === 1 ? "abelha" : "abelhas"}
              {paused > 0 && `, ${paused} ${paused === 1 ? "pausada" : "pausadas"}`}
            </summary>
            {team === "minis" && (
              <p className="b3-lead">
                A voz é a IA que fala pela abelha na <a href="#/b3/colmeia">Colmeia</a>, guarda as lições dela e sugere testes para ela. Não muda entrada, stop nem tamanho. No rodízio, as abelhas são divididas entre as IAs que têm chave.
              </p>
            )}
            <Table head={["Abelha", "Situação", ...(team === "minis" ? ["Voz"] : []), "Abertas", "Operações", "Resultado fictício", "Pausar"]}>
              {rows.map((a) => (
                <tr key={a.id} className="b3-row">
                  <th scope="row" className="b3-name">
                    <span className="adm-bee">
                      <BeeFace method={a.id} size={36} />
                      <span>
                        {beeName(a.id)}
                        <span className="b3-muted b3-sub">{a.name}</span>
                      </span>
                    </span>
                  </th>
                  <Num label="Situação">{a.paused ? "■ Pausada" : STATE[a.state]}</Num>
                  {a.voice && (
                    <Num label="Voz">
                      {a.state === "aposentada" ? (
                        "—"
                      ) : (
                        <>
                          <select className="adm-voice" aria-label={`Voz de ${beeName(a.id)}`} disabled={busy !== null} value={a.voice.chosen ?? ""} onChange={(e) => void speak(a, e.target.value || null)}>
                            <option value="">Rodízio</option>
                            {v.brains.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.label}
                              </option>
                            ))}
                          </select>
                          <span className="b3-muted b3-sub">{a.voice.chosen && !a.voice.now ? "sem chave: fica sem voz" : a.voice.chosen ? "escolha sua" : `hoje: ${labelOf(a.voice.now)}`}</span>
                        </>
                      )}
                    </Num>
                  )}
                  <Num label="Abertas">{a.open}</Num>
                  <Num label="Operações">{a.account.trades}</Num>
                  <Num label="Resultado fictício">{a.account.trades ? money(a.account.balance) : "—"}</Num>
                  <Num label="Pausar">
                    {a.state === "aposentada" ? (
                      "—"
                    ) : (
                      <button type="button" aria-label={`${a.paused ? "Voltar" : "Pausar"} ${beeName(a.id)}`} disabled={busy !== null} onClick={() => void press(a)}>
                        {busy === a.id ? "Salvando…" : a.paused ? "Voltar" : "Pausar"}
                      </button>
                    )}
                  </Num>
                </tr>
              ))}
            </Table>
          </details>
        );
      })}
      <p className="b3-muted">Resultado com custos, só dos pregões que contam. Os de ensaio ficam de fora.</p>
    </section>
  );
}

export function Limits({ v, act }: { v: AdminView; act: Act }) {
  const { limits, defaults, range, changes } = v.controls;
  const written = (x: typeof limits) => ({ risk: String(x.risk), day: String(x.day), contracts: String(x.contracts) });
  const [form, setForm] = useState(() => written(limits));
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (body: typeof limits) => {
    setBusy(true);
    const no = await act("limites", body);
    setBusy(false);
    if (!no) setForm(written(body));
    setSaid(no ? { ok: false, text: no } : { ok: true, text: "Salvo. Vale a partir da próxima entrada." });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save({ risk: Number(form.risk), day: Number(form.day), contracts: Number(form.contracts) });
  };
  const field = (id: keyof typeof form, label: string, [min, max]: readonly [number, number], step: number) => (
    <label htmlFor={`adm-${id}`}>
      {label}
      <input id={`adm-${id}`} type="number" inputMode="numeric" required min={min} max={max} step={step} value={form[id]} onChange={(e) => setForm({ ...form, [id]: e.target.value })} />
    </label>
  );
  const factory = (Object.keys(defaults) as Array<keyof typeof defaults>).every((k) => defaults[k] === limits[k]);
  return (
    <section>
      <h2>Limites</h2>
      <p className="b3-lead">
        Só você muda. Aceitam de {plain(range.reais[0])} a {plain(range.reais[1])}. O limite do dia vale separado para os minis, para o ouro, para o forex e para os índices. A abelha do mercado de fora faz uma operação por dia.
      </p>
      <form className="adm-form b3-login" onSubmit={submit}>
        {field("risk", "Perda máxima por operação (R$)", range.reais, 1)}
        {field("day", "Perda máxima por dia (R$)", range.reais, 1)}
        {field("contracts", "Máximo de contratos", range.contracts, 1)}
        <div className="b3-buttons">
          <button type="submit" disabled={busy}>
            {busy ? "Salvando…" : "Salvar limites"}
          </button>
          {!factory && (
            <button type="button" disabled={busy} onClick={() => void save(defaults)}>
              Voltar ao padrão
            </button>
          )}
        </div>
      </form>
      {said && <p role="status" className={said.ok ? "b3-good" : "b3-error"}>{`${said.ok ? "●" : "■"} ${said.text}`}</p>}
      <ul className="b3-reasons">
        <li>
          Os testes foram feitos com {plain(defaults.risk)} por operação, {plain(defaults.day)} por dia e até {defaults.contracts} contratos. Com outros valores, o resultado será outro.
        </li>
        <li>Nos minis entra sempre pelo menos 1 contrato. Se o stop da regra for largo, esse contrato sozinho pode passar do limite por operação.</li>
        <li>Valem para as abelhas e para o tamanho sugerido nos sinais. Não mudam nada na sua conta da Clear ou da XM.</li>
      </ul>
      {changes.length > 0 && (
        <details>
          <summary>Últimas mudanças</summary>
          <ul className="b3-reasons">
            {changes.map((c, i) => (
              <li key={i}>
                {at(c.at)}: {c.what}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Brains({ v }: { v: AdminView }) {
  const rows = [...v.brains.map((b) => ({ ...b, use: "parecer" })), ...v.brains.map((b) => ({ ...b, use: "conversa da Colmeia", spent: b.talk })).filter((b) => b.spent.month.n > 0), { id: "nota", label: "Claude", use: "nota de impacto das notícias", ...v.note }, { id: "jev", label: "Jev", use: "segundo voto nos sinais", ...v.jev }];
  const total = (of: "today" | "month") => rows.reduce((t, r) => ({ n: t.n + r.spent[of].n, usd: t.usd + r.spent[of].usd }), { n: 0, usd: 0 });
  const line = (label: string, key: ReactNode, today: { n: number; usd: number }, month: { n: number; usd: number }, use?: string) => (
    <tr key={`${label}${use}`} className="b3-row">
      <th scope="row" className="b3-name">
        {label}
        {use && <span className="b3-muted b3-sub">{use}</span>}
      </th>
      <Num label="Chave">{key}</Num>
      <Num label="Respostas hoje">{today.n}</Num>
      <Num label="Custo hoje">{dollars(today.usd)}</Num>
      <Num label="Respostas em 30 dias">{month.n}</Num>
      <Num label="Custo em 30 dias">{dollars(month.usd)}</Num>
    </tr>
  );
  return (
    <section>
      <h2>IAs</h2>
      <p className="b3-lead">
        Restam {v.analyses.left} de {v.analyses.daily} análises hoje. As chaves são coladas na aba <a href="#/b3/dados">Dados</a> e nunca aparecem de novo.
      </p>
      <Table head={["IA", "Chave", "Respostas hoje", "Custo hoje", "Respostas em 30 dias", "Custo em 30 dias"]}>
        {rows.map((r) => line(r.label, !r.on ? "○ Sem chave" : r.error ? "■ Com problema" : "● Ligada", r.spent.today, r.spent.month, r.use))}
        {line("Total", "—", total("today"), total("month"))}
      </Table>
      <p className="b3-muted">Custo estimado pelo preço de tabela. A conta certa está no site de cada empresa: respostas que falharam não entram aqui, nem as notas gravadas antes desta versão.</p>
    </section>
  );
}

function Signals({ v }: { v: AdminView }) {
  const { written, accepted, running, score } = v.signals;
  return (
    <section>
      <h2>Sinais das IAs</h2>
      <p className="b3-lead">
        {written ? `${number(written)} gravados, ${number(accepted)} aceitos por você, ${number(running)} em andamento.` : "Nenhum gravado ainda. Eles nascem do botão Analisar, na aba Indicadores."}
      </p>
      {written > 0 && <SignalScores score={score} brains={v.brains} />}
    </section>
  );
}
