// #/admin/b3-flex: the owner's panel of the mini index and the mini dollar, laid out like the crypto one (Desk.tsx), with the
// bees to talk to, a live map, a workshop of strategies and what the owner chose to see. Made-up money: nothing here, or
// behind it, sends an order.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AdminView, FlexView } from "../../src/b3/admin.js";
import { useFeed } from "./B3Feed";
import { move } from "./B3Markets";
import { LiveChart, useChoice } from "./B3TradeChart";
import { DataTable } from "./consoleCharts";
import { at, big, Card, count, DeskAdmin, DeskCard, halfOf, HalfKpi, Kpi, nameOf, priceOf, tone, whole, whoIn, type Desk } from "./Desk";
import "./flex.css";
import { flexCards } from "./FlexCharts";
import { Hive } from "./FlexHive";
import { FlexLab } from "./FlexLab";
import { LiveMap } from "./FlexMap";
import { beesOf, moved, PREFS, readPrefs, type Prefs } from "./flexModel";
import { Studio } from "./FlexStudio";

const KEEP = "b3-flex";
const GROUPS: Array<[Prefs["group"], string]> = [["equipe", "Equipe"], ["treino", "Em treino"], ["minhas", "Minhas versões"], ["todas", "Todas"]];
const SOURCES: Array<[Prefs["source"], string]> = [["vivo", "Ao vivo"], ["diario", "Diário"]];
const CARDS: Array<[string, string]> = [["saldo", "Saldo"], ["cada", "Saldo de cada abelha"], ["periodo", "Resultado por período"], ["sinais", "Sinais por período"], ["abelhas", "Tabela das abelhas"], ["ultimas", "Últimas operações"], ["calendario", "Calendário dos pregões"], ["horas", "Resultado por hora"], ["mapa-horas", "Cada abelha em cada hora"], ["risco", "Ganho contra risco"], ["tamanhos", "Tamanho dos resultados"], ["quedas", "Distância do topo"], ["acerto", "Acerto das últimas 20"], ["semana", "Resultado por dia da semana"], ["lados", "Compra e venda, e cada mercado"]];
/** How they come before the owner touches anything. */
const ORDER = ["saldo", "cada", "calendario", "horas", "periodo", "sinais", "mapa-horas", "risco", "tamanhos", "quedas", "acerto", "semana", "lados", "abelhas", "ultimas"];
const orderOf = (p: Prefs) => [...p.order.filter((id) => ORDER.includes(id)), ...ORDER.filter((id) => !p.order.includes(id))];

function usePrefs(): [Prefs, (x: Partial<Prefs>) => void] {
  const [p, setP] = useState(() => readPrefs(localStorage.getItem(KEEP)));
  useEffect(() => localStorage.setItem(KEEP, JSON.stringify(p)), [p]);
  return [p, useCallback((x) => setP((old) => ({ ...old, ...x })), [])];
}

function Choose<T extends string | number>({ label, options, value, onChange }: { label: string; options: Array<[T, string]>; value: T; onChange: (x: T) => void }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} className={`chip ${id === value ? "on" : ""}`} aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  );
}

const halvesOf = (m: FlexView) => m.live.signals.assets.map((a) => halfOf(nameOf(a.asset), { error: m.live.signals.error ?? a.note, gray: a.gray }));

const topOf = (m: FlexView) => {
  const { team } = m.live;
  return (
    <>
      {m.source === "diario" ? (
        <p className="b3-warning">▲ Diário: o que as regras teriam feito nos pregões guardados, com 1 contrato, calculado à noite. {m.from.slice(0, 7) > m.today.slice(0, 7) ? "As regras foram escolhidas olhando para esses dias, então isto não prova nada." : `Os dias antes de ${m.from.split("-").reverse().join("/")} foram usados para escolher as regras e não provam nada.`}</p>
      ) : (
        m.rehearsal && <p className="b3-warning">▲ Ensaio: o resultado só passa a contar no pregão de {m.from.split("-").reverse().join("/")}.</p>
      )}
      {m.source === "vivo" && m.group === "equipe" && (
        <section className="pcard fx-goal" aria-label="Meta do dia">
          <div>
            <div className="eyebrow">Meta da equipe hoje</div>
            <strong className={`num ${tone(team.today)}`}>{big(team.today)}</strong> <span className="dim">de {whole(team.goal)}</span>
          </div>
          <span className="fx-bar" aria-hidden><i className={team.today < 0 ? "bad" : ""} style={{ width: `${Math.min(100, (100 * Math.abs(team.today)) / (team.today < 0 ? team.limits.day : team.goal))}%` }} /></span>
          <span className="small dim">{team.sessions ? `Bateu a meta em ${team.reached} de ${count(team.sessions, "pregão que conta", "pregões que contam")}.` : "Nenhum pregão que conta ainda."}</span>
        </section>
      )}
    </>
  );
};

const ABROAD: Record<FlexView["live"]["night"]["markets"][number]["id"], string> = { sp500: "S&P 500", ouro: "Ouro", petroleo: "Petróleo", cobre: "Cobre", coreia: "Coreia do Sul", taiwan: "Taiwan" };
function Now({ m }: { m: FlexView }) {
  const { live: snap } = useFeed();
  const choice = useChoice();
  const rules = [...m.live.signals.rules, ...m.live.mine.signals.rules].filter((r) => r.signal);
  return (
    <>
      <div className="ptiles cx-kpis">
        {m.levels.map((l) => (
          <Kpi key={l.asset} label={nameOf(l.asset)} value={l.price === null ? "–" : priceOf(l.asset, l.price)}>
            {l.change === null ? m.live.signals.assets.find((a) => a.asset === l.asset)?.gray ?? "Sem preço" : <span className={tone(100 * l.change)}>{move(l.change)} desde ontem</span>}
          </Kpi>
        ))}
        {m.live.night.markets.map((x) => (
          <Kpi key={x.id} label={ABROAD[x.id]} value={x.change === null ? "–" : move(x.change)} mood={x.change === null ? "" : tone(100 * x.change)}>Desde o fechamento do mini dólar</Kpi>
        ))}
      </div>
      {snap && <div className="b3 adm-in"><LiveChart live={snap} choice={choice} /></div>}
      <Card title="Sinais do pregão" sub="O último de cada regra, de todas as equipes.">
        <DataTable
          name="sinais-b3-flex-hoje"
          rows={rules}
          empty="Nenhum sinal hoje."
          cols={[
            { key: "bee", label: "Abelha", value: (r) => whoIn(m, r.method), render: (r) => (r.method.startsWith("minha-") ? r.name : whoIn(m, r.method)) },
            { key: "asset", label: "Ativo", value: (r) => nameOf(r.asset) },
            { key: "at", label: "Sinal", value: (r) => r.signal!.signalAt, render: (r) => at(r.signal!.signalAt) },
            { key: "side", label: "Lado", value: (r) => (r.signal!.side > 0 ? "▲ Compra" : "▼ Venda") },
            { key: "entry", label: "Entrada", num: true, value: (r) => r.signal!.entry, render: (r) => (r.signal!.entry === null ? "–" : priceOf(r.asset, r.signal!.entry)) },
            { key: "stop", label: "Stop", num: true, value: (r) => r.signal!.stop, render: (r) => priceOf(r.asset, r.signal!.stop) },
            { key: "why", label: "Motivo", value: (r) => r.signal!.why },
          ]}
        />
      </Card>
    </>
  );
}

const systemOf = (m: FlexView) => {
  const { signals, mine, night } = m.live;
  return (
    <>
      <div className="ptiles cx-kpis">
        {halvesOf(m).map((h) => <HalfKpi key={h.label} h={h} />)}
        <Kpi label="Mercado de fora" value={night.error ? "■ Sem preço" : "● Ao vivo"} mood={night.error ? "bad" : ""}>{night.error ?? "Para a abelha da noite"}</Kpi>
        <Kpi label="Conta desde" value={m.from.split("-").reverse().join("/")}>Antes disso é ensaio</Kpi>
      </div>
      <Card title="O que está sendo lido">
        <DataTable
          name="fontes-b3-flex"
          rows={signals.assets}
          cols={[
            { key: "asset", label: "Mercado", value: (a) => nameOf(a.asset) },
            { key: "symbol", label: "Contrato", value: (a) => a.symbol ?? "–" },
            { key: "gray", label: "Agora", value: (a) => a.gray ?? "Preços chegando" },
            { key: "note", label: "Pregões anteriores", value: (a) => a.note ?? "Lidos" },
            { key: "rules", label: "Regras da casa", num: true, value: (a) => signals.rules.filter((r) => r.asset === a.asset).length },
            { key: "mine", label: "Minhas hoje", num: true, value: (a) => mine.signals.rules.filter((r) => r.asset === a.asset).length },
          ]}
        />
      </Card>
    </>
  );
};

function Settings({ p, set }: { p: Prefs; set: (x: Partial<Prefs>) => void }) {
  const ids = orderOf(p);
  return (
    <>
      <Card title="Como o painel abre" sub="Fica guardado neste navegador.">
        <div className="fx-settings">
          <div><span>Grupo</span><Choose label="Grupo" options={GROUPS} value={p.group} onChange={(group) => set({ group })} /></div>
          <div><span>Números</span><Choose label="Números" options={SOURCES} value={p.source} onChange={(source) => set({ source })} /></div>
          <div><span>Período ao abrir</span><Choose label="Período ao abrir" options={[["24h", "24 horas"], ["7d", "7 dias"], ["30d", "30 dias"], ["90d", "90 dias"]]} value={p.period} onChange={(period) => set({ period })} /></div>
          <div><span>Atualizar a cada</span><Choose label="Atualizar a cada" options={[[5, "5 s"], [15, "15 s"], [60, "1 min"]]} value={p.every} onChange={(every) => set({ every })} /></div>
          <div><span>Gráficos lado a lado</span><Choose label="Gráficos lado a lado" options={[[1, "1"], [2, "2"], [3, "3"]]} value={p.columns} onChange={(columns) => set({ columns })} /></div>
          <label><input type="checkbox" checked={p.motion} onChange={(e) => set({ motion: e.target.checked })} /> Animar o Mapa vivo quando uma abelha opera</label>
          <label><input type="checkbox" checked={p.ring} onChange={(e) => set({ ring: e.target.checked })} /> Tocar um som quando uma abelha do grupo entra em uma operação</label>
        </div>
      </Card>
      <Card title="Quais gráficos, e em que ordem" sub="Os da parte Painel.">
        <ol className="fx-order">
          {ids.map((id, i) => {
            const label = CARDS.find(([x]) => x === id)![1];
            const on = !p.hidden.includes(id);
            return (
              <li key={id} className={on ? "" : "off"}>
                <label><input type="checkbox" checked={on} onChange={() => set({ hidden: on ? [...p.hidden, id] : p.hidden.filter((x) => x !== id) })} /> {label}</label>
                <button className="pbtn ghost small" aria-label={`Subir ${label}`} disabled={!i} onClick={() => set({ order: moved(ids, id, -1) })}>↑</button>
                <button className="pbtn ghost small" aria-label={`Descer ${label}`} disabled={i === ids.length - 1} onClick={() => set({ order: moved(ids, id, 1) })}>↓</button>
              </li>
            );
          })}
        </ol>
        <button className="pbtn ghost small" onClick={() => set(PREFS)}>Voltar ao começo</button>
      </Card>
    </>
  );
}

/** A short sound for each bee that goes in while the page is open. */
function ring() {
  const ctx = new AudioContext();
  const [osc, vol] = [ctx.createOscillator(), ctx.createGain()];
  osc.frequency.value = 880;
  vol.gain.setValueAtTime(0.12, ctx.currentTime);
  vol.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
  osc.connect(vol).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.5);
  osc.onended = () => void ctx.close();
}
function Ring({ m, on }: { m: FlexView; on: boolean }) {
  const open = m.open.map((d) => `${d.bee} ${d.signalAt}`).join("|");
  const [seen, setSeen] = useState({ open, group: m.group });
  useEffect(() => {
    if (seen.open === open && seen.group === m.group) return;
    if (on && seen.group === m.group && open.split("|").some((k) => k && !seen.open.split("|").includes(k))) ring();
    setSeen({ open, group: m.group });
  }, [open, seen, on, m.group]);
  return null;
}

export function FlexAdmin(props: { v: AdminView; onView: (v: AdminView) => void; onOut: () => void }) {
  const [p, set] = usePrefs();
  const [edit, setEdit] = useState<string | null>(null);
  const done = useCallback(() => setEdit(null), []);
  const desk = useMemo((): Desk<FlexView> => {
    const editing = (open: (part: string) => void) => (id: string) => {
      setEdit(id);
      open("oficina");
    };
    return {
      ...BASE,
      query: `&grupo=${p.group}&fonte=${p.source}`, every: p.every, start: p.period,
      layout: { order: orderOf(p), hidden: p.hidden, columns: p.columns },
      bar: (
        <>
          <Choose label="Grupo de abelhas" options={GROUPS} value={p.group} onChange={(group) => set({ group })} />
          <Choose label="De onde vêm os números" options={SOURCES} value={p.source} onChange={(source) => set({ source })} />
        </>
      ),
      top: (m) => <><Ring m={m} on={p.ring} />{topOf(m)}</>,
      extra: [
        { id: "colmeia", icon: "⬡", label: "Colmeia", group: "Acompanhar", bar: true, view: (m, t) => <Hive m={m} tools={t} onEdit={editing(t.open)} /> },
        { id: "mapa", icon: "⌬", label: "Mapa vivo", group: "Acompanhar", bar: true, view: (m, t) => <LiveMap m={m} tools={t} motion={p.motion} onEdit={editing(t.open)} /> },
        { id: "lab", icon: "⚗", label: "Laboratório", group: "Acompanhar", view: (_, t) => <FlexLab onEdit={editing(t.open)} onOut={props.onOut} /> },
        { id: "oficina", icon: "✎", label: "Oficina", group: "Criar", view: () => <Studio first={edit} onDone={done} /> },
        { id: "ajustes", icon: "◐", label: "Aparência", group: "Ajustar", view: () => <Settings p={p} set={set} /> },
      ],
    };
  }, [p, set, edit, done]);
  return <DeskAdmin desk={desk} {...props} />;
}

const BASE: Desk<FlexView> = {
  path: "b3-flex",
  title: "B3-flex",
  halves: halvesOf,
  accounts: (m) => [{ label: "Equipe", ...m.live.team }, ...(m.live.mine.team.bees.length ? [{ label: "Minhas versões", ...m.live.mine.team }] : [])],
  balanceTitle: "Saldo do grupo",
  balanceSub: "As abelhas escolhidas somadas, em reais, só com o que já fechou.",
  lot: "Contratos",
  costs: "Emolumentos e corretagem, já descontados",
  exits: "Em reais, pelo motivo da saída.",
  teams: ["minis", "fora"],
  waits: (m) => beesOf(m).map((b) => <li key={b.id}><strong>{whoIn(m, b.id)}:</strong> {b.text}</li>),
  market: (m) => <Now m={m} />,
  system: systemOf,
  cards: flexCards,
  note: "Tudo aqui é dinheiro fictício. O programa não envia ordens para a corretora.",
};

/** Its card on the first page of the general panel. */
export const FlexCard = () => (
  <DeskCard desk={BASE}>
    <a href="#/admin/b3-flex">Abrir o B3-flex</a>
  </DeskCard>
);
