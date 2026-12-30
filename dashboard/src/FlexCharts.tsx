// The charts that only B3-flex has: the calendar, the hours, each bee by hour, the sizes, the falls, risk against gain.
import { useState } from "react";
import type { FlexView } from "../../src/b3/admin.js";
import { number } from "./B3Shell";
import { HBars, LineChart, SERIES } from "./consoleCharts";
import { axis, count, gain, plain, rate, tone, whoIn, type CardOf } from "./Desk";

type Stats = FlexView["stats"];
interface Sum {
  net: number;
  trades: number;
  wins: number;
}
const Empty = () => <div className="cx-empty" style={{ height: 160 }}>Nenhuma operação encerrada neste período.</div>;
const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${number(Math.abs(Math.round(x)))}`;
/** For narrow columns: the whole number is in the title. */
const short = (x: number) => (Math.abs(x) < 1000 ? signed(x) : `${x > 0 ? "+" : "−"}${number(Math.abs(x) / 1000, 1)}k`);
/** Stronger with the size of the gain or loss. The number is always written too. */
const tint = (x: number, most: number) => (x ? `color-mix(in srgb, ${x > 0 ? "var(--good)" : "var(--critical)"} ${Math.round(18 + 47 * Math.min(1, Math.abs(x) / (most || 1)))}%, var(--card-2))` : "var(--card-2)");
const told = (label: string, s: Sum) => `${label}: ${s.trades ? `${gain(s.net)} em ${count(s.trades, "operação", "operações")}, ${rate(s)} com lucro` : "nenhuma operação"}`;

const WEEK = ["seg", "ter", "qua", "qui", "sex"];
const isoDay = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function Calendar({ days, today }: { days: Stats["days"]; today: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  if (!days.length) return <Empty />;
  const by = new Map(days.map((d) => [d.date, d]));
  const most = Math.max(...days.map((d) => Math.abs(d.net)));
  const monday = addDays(days[0]!.date, 1 - (isoDay(days[0]!.date) || 7));
  const weeks: string[] = [];
  for (let d = monday; d <= today; d = addDays(d, 7)) weeks.push(d);
  const chosen = picked ? by.get(picked) : undefined;
  return (
    <>
      <div className="fx-cal" role="table" aria-label="Resultado de cada pregão">
        <div role="row" className="fx-cal-row dim small">
          <span role="columnheader" />
          {WEEK.map((w) => (
            <span key={w} role="columnheader">{w}</span>
          ))}
        </div>
        {weeks.map((w) => (
          <div role="row" key={w} className="fx-cal-row">
            <span role="rowheader" className="dim small num">{w.slice(8)}/{w.slice(5, 7)}</span>
            {WEEK.map((_, i) => {
              const date = addDays(w, i);
              const d = by.get(date);
              return (
                <button key={date} type="button" role="cell" disabled={!d} className={`fx-day num ${picked === date ? "on" : ""}`} style={d && { background: tint(d.net, most) }} title={d && told(date.split("-").reverse().join("/"), d)} onClick={() => setPicked(picked === date ? null : date)}>
                  <small>{date.slice(8)}</small>
                  {d ? signed(d.net) : date <= today ? "·" : ""}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="small dim" aria-live="polite">{chosen ? told(chosen.date.split("-").reverse().join("/"), chosen) : "Em reais. Toque em um dia para ver os detalhes."}</p>
    </>
  );
}

/** Columns from zero, one for each group, with the value written on each. */
function Columns({ rows, label }: { rows: Array<Sum & { key: string }>; label: string }) {
  if (!rows.some((r) => r.trades)) return <Empty />;
  const show = rows.length > 5 ? short : signed;
  const most = Math.max(...rows.map((r) => Math.abs(r.net))) || 1;
  const [up, down] = [Math.max(0, ...rows.map((r) => r.net)) / most, Math.max(0, ...rows.map((r) => -r.net)) / most];
  return (
    <div className="fx-cols" role="img" aria-label={`${label}. ${rows.map((r) => told(r.key, r)).join(". ")}`} style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>
      {rows.map((r) => (
        <div key={r.key} className="fx-col" title={told(r.key, r)}>
          <div className="fx-half up" style={{ flexGrow: up || 0.001 }}>
            {r.net >= 0 && <span className="num">{r.trades ? show(r.net) : ""}</span>}
            {r.net > 0 && <i style={{ height: `${(100 * r.net) / most / up}%`, background: "var(--good)" }} />}
          </div>
          <div className="fx-half" style={{ flexGrow: down || 0.001 }}>
            {r.net < 0 && <i style={{ height: `${(-100 * r.net) / most / down}%`, background: "var(--critical)" }} />}
            {r.net < 0 && <span className="num">{show(r.net)}</span>}
          </div>
          <small className="dim">{r.key}</small>
        </div>
      ))}
    </div>
  );
}

function Heat({ m }: { m: FlexView }) {
  const { heat, hours } = m.stats;
  if (!heat.length) return <Empty />;
  const most = Math.max(...heat.flatMap((b) => b.hours.map((h) => Math.abs(h.net))));
  return (
    <div className="fx-scroll">
      <table className="fx-heat num">
        <thead>
          <tr>
            <th scope="col">Abelha</th>
            {hours.map((h) => (
              <th key={h.hour} scope="col">{h.hour}h</th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {heat.map((b) => (
            <tr key={b.bee}>
              <th scope="row">{whoIn(m, b.bee)}</th>
              {b.hours.map((h, i) => (
                <td key={hours[i]!.hour} style={{ background: h.trades ? tint(h.net, most) : undefined }} title={told(`${whoIn(m, b.bee)}, ${hours[i]!.hour}h`, h)}>
                  {h.trades ? signed(h.net) : ""}
                </td>
              ))}
              <td className={tone(b.net)}>{signed(b.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Sizes({ sizes }: { sizes: Stats["sizes"] }) {
  if (!sizes.length) return <Empty />;
  const most = Math.max(...sizes.map((s) => s.n));
  return (
    <div className="fx-sizes">
      {sizes.map((s) => (
        <div key={s.from} title={`De ${gain(s.from)} a ${gain(s.to)}: ${count(s.n, "operação", "operações")}`}>
          <span className="num">{s.n || ""}</span>
          <i style={{ height: `${(100 * s.n) / most}%`, background: s.from >= 0 ? "var(--good)" : "var(--critical)" }} />
          <small className="dim num">{short(s.from)}</small>
        </div>
      ))}
    </div>
  );
}

/** Each bee: how much it fell, against what it made. */
export function Risk({ bees }: { bees: Array<{ id: string; label: string; balance: number; fall: number }> }) {
  const rows = bees.filter((b) => b.fall || b.balance);
  const [on, setOn] = useState<string | null>(null);
  if (!rows.length) return <Empty />;
  const [W, H, L, B] = [440, 240, 58, 34];
  const right = Math.max(...rows.map((b) => b.fall)) * 1.12 || 1;
  const [lo, hi] = [Math.min(0, ...rows.map((b) => b.balance)), Math.max(0, ...rows.map((b) => b.balance))].map((x) => x * 1.15) as [number, number];
  const X = (v: number) => L + (v / right) * (W - L - 16);
  const Y = (v: number) => 12 + ((hi - v) / (hi - lo || 1)) * (H - B - 12);
  const chosen = rows.find((b) => b.id === on);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="fx-risk" role="img" aria-label={`Saldo contra maior queda. ${rows.map((b) => `${b.label}: saldo ${gain(b.balance)}, queda ${plain(b.fall)}`).join(". ")}`}>
        {[lo, 0, hi].filter((v, i) => v !== 0 || i === 1).map((v) => (
          <g key={v}>
            <line x1={L} x2={W - 16} y1={Y(v)} y2={Y(v)} stroke={v ? "var(--grid)" : "var(--axis)"} />
            <text x={L - 6} y={Y(v) + 4} textAnchor="end" className="cx-axis">{axis(v)}</text>
          </g>
        ))}
        <text x={W - 16} y={H - 6} textAnchor="end" className="cx-axis">Maior queda: até {plain(right / 1.12)} →</text>
        <text x={L} y={H - 6} className="cx-axis">↑ Saldo em reais</text>
        {rows.map((b) => (
          <g key={b.id} onPointerEnter={() => setOn(b.id)} onPointerLeave={() => setOn(null)}>
            <circle cx={X(b.fall)} cy={Y(b.balance)} r={16} fill="transparent" />
            <circle cx={X(b.fall)} cy={Y(b.balance)} r={on === b.id ? 8 : 6} fill={SERIES[0]} stroke="var(--card)" strokeWidth={2} />
            {rows.length <= 8 && <text x={X(b.fall)} y={Y(b.balance) + (Y(b.balance) < 28 ? 20 : -11)} textAnchor={X(b.fall) > W - 70 ? "end" : "middle"} className="cx-axis fx-ink">{b.label}</text>}
          </g>
        ))}
      </svg>
      <p className="small dim">{chosen ? `${chosen.label}: saldo ${gain(chosen.balance)}, maior queda ${plain(chosen.fall)}` : "Quanto mais no alto e à esquerda, melhor: ganhou mais e caiu menos."}</p>
    </>
  );
}

const DAY = 86_400_000;
export function flexCards(m: FlexView): CardOf[] {
  const s = m.stats;
  const last = s.falls;
  return [
    { id: "calendario", title: "Calendário dos pregões", sub: "Verde ganhou, vermelho perdeu.", node: <Calendar days={s.days} today={m.today} /> },
    { id: "horas", title: "Resultado por hora", sub: "Pela hora do sinal, no horário de Brasília. Em reais.", node: <Columns label="Resultado por hora de Brasília" rows={s.hours.map((h) => ({ key: `${h.hour}h`, ...h }))} /> },
    { id: "mapa-horas", title: "Cada abelha em cada hora", sub: "Horário de Brasília. Em reais.", wide: true, node: <Heat m={m} /> },
    { id: "risco", title: "Ganho contra risco", sub: "Cada ponto é uma abelha, desde o começo.", node: <Risk bees={m.bees.map((b) => ({ ...b, label: whoIn(m, b.id) }))} /> },
    { id: "tamanhos", title: "Tamanho dos resultados", sub: `Quantas operações em cada faixa de reais.${s.streaks.losses ? ` Maior sequência: ${count(s.streaks.wins, "ganho", "ganhos")} e ${count(s.streaks.losses, "perda", "perdas")}.` : ""}`, node: <Sizes sizes={s.sizes} /> },
    { id: "quedas", title: "Distância do topo", sub: "Quanto o saldo do período está abaixo do seu maior valor, a cada operação.", node: last.length > 1 ? <LineChart x={last.map((x) => x.at)} bucketMs={DAY} series={[{ id: "queda", label: "Abaixo do topo", color: SERIES[7]!, values: last.map((x) => x.fall) }]} format={gain} axis={axis} area zero height={200} /> : <Empty /> },
    { id: "acerto", title: "Acerto das últimas 20", sub: "Porcentagem com lucro, a cada operação. Sozinho não diz se ganha: depende do tamanho de cada ganho.", node: s.hit.length > 1 ? <LineChart x={s.hit.map((x) => x.at)} bucketMs={DAY} series={[{ id: "acerto", label: "Acerto", color: SERIES[2]!, values: s.hit.map((x) => 100 * x.share) }]} format={(x) => `${number(x)}%`} zero height={200} /> : <div className="cx-empty" style={{ height: 200 }}>Aparece depois de 21 operações encerradas.</div> },
    { id: "semana", title: "Resultado por dia da semana", sub: "Em reais.", node: <Columns label="Resultado por dia da semana" rows={s.weekdays.map((d) => ({ key: WEEK[d.day - 1]!, ...d }))} /> },
    { id: "lados", title: "Compra e venda, e cada mercado", sub: "Em reais.", node: s.sides.some((x) => x.trades) ? <HBars format={gain} rows={[...s.sides.map((x) => ({ label: x.side > 0 ? "▲ Compra" : "▼ Venda", ...x })), ...m.markets.map((x) => ({ label: x.key === "WIN" ? "Mini índice" : "Mini dólar", ...x }))].map((x) => ({ label: x.label, value: x.net, sub: `${count(x.trades, "operação", "operações")}, ${rate(x)} com lucro`, color: x.net >= 0 ? "var(--good)" : "var(--critical)" }))} /> : <Empty /> },
  ];
}
