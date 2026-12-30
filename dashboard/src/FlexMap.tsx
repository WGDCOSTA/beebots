// The live map of B3-flex: the prices come in on the left, go through the bees and their brakes, and end in the accounts.
import { lazy, Suspense, useMemo, useState } from "react";
import type { FlexView } from "../../src/b3/admin.js";
import { BeeFace } from "./B3Bee";
import { move } from "./B3Markets";
import { number } from "./B3Shell";
import { big, count, gain, priceOf, tone, whole, whoIn, type Tools } from "./Desk";
import type { FlowArrow, FlowBox } from "./FlexFlow";
import { BeeDetail } from "./FlexHive";
import { beesOf, NIGHT, STATE, type BeeNow } from "./flexModel";

const FlexFlow = lazy(() => import("./FlexFlow"));
const COLOR: Record<BeeNow["state"], string> = { operando: "#3987e5", sinal: "#c98500", esperando: "#199e70", parada: "#e66767", fechado: "#77768a" };
const [COL, ROW] = [235, 96];

function mapOf(m: FlexView, bees: BeeNow[], chosen: string | null, motion: boolean): { boxes: FlowBox[]; arrows: FlowArrow[] } {
  const boxes: FlowBox[] = [];
  const arrows: FlowArrow[] = [];
  const wide = bees.length > 16 ? 4 : bees.length > 8 ? 2 : 1;
  const beside = (b: BeeNow) => (b.id === NIGHT ? "sp500" : b.asset);
  let y = 0;
  for (const from of ["WIN", "WDO", "sp500"] as const) {
    const mine = bees.filter((b) => beside(b) === from);
    if (!mine.length) continue;
    const rows = Math.ceil(mine.length / wide);
    const level = m.levels.find((l) => l.asset === from);
    const gray = m.live.signals.assets.find((a) => a.asset === from)?.gray;
    const sp = m.live.night.markets.find((x) => x.id === "sp500");
    const [name, price, change] = from === "sp500" ? ["S&P 500", sp?.price == null ? "–" : number(sp.price, 2), sp?.change ?? null] : [from === "WIN" ? "Mini índice" : "Mini dólar", level?.price == null ? "–" : priceOf(from, level.price), level?.change ?? null];
    boxes.push({
      id: from, x: 0, y: y + ((rows - 1) * ROW) / 2, look: "market", color: "#9085e9", label: name, ends: "start",
      view: (
        <>
          <strong>{name}</strong>
          <span className="num fx-price">{price}</span>
          <span className={`small ${change === null ? "dim" : tone(100 * change)}`}>{change === null ? gray ?? "sem preço" : `${move(change)} desde ontem`}</span>
        </>
      ),
    });
    mine.forEach((b, i) => {
      boxes.push({
        id: b.id, x: COL + (i % wide) * COL, y: y + Math.floor(i / wide) * ROW, look: `bee is-${b.state}`, color: COLOR[b.state], label: `${whoIn(m, b.id)}: ${STATE[b.state]}`, selected: chosen === b.id,
        view: (
          <>
            <BeeFace method={b.id} size={38} />
            <span className="fx-box-text">
              <strong>{whoIn(m, b.id)}</strong>
              <span className="small">{b.state === "operando" && b.position ? (b.position.side > 0 ? "▲ Comprada" : "▼ Vendida") : STATE[b.state]}</span>
              <span className={`small num ${tone(b.today.reais)}`}>{b.today.trades ? `hoje ${big(b.today.reais)}` : "hoje: nada"}</span>
            </span>
          </>
        ),
      });
      const live = b.state === "operando" || b.state === "sinal";
      const line = { color: live ? COLOR[b.state] : undefined, moving: motion && live, faint: !live || (chosen !== null && chosen !== b.id) };
      // The owner's strategies and the bee of the night keep accounts apart from the team's.
      const to = b.team === "minhas" ? "freio-minhas" : b.team === "equipe" ? "freio-equipe" : "treino";
      arrows.push({ from, to: b.id, ...line }, { from: b.id, to, ...line });
    });
    y += rows * ROW + 40;
  }
  const teams = new Set(bees.map((b) => b.team));
  const [brakeX, endX] = [COL * (1 + wide), COL * (2 + wide)];
  const ends = ([["equipe", "Conta da equipe", m.live.team], ["minhas", "Conta das minhas", m.live.mine.team]] as const).filter(([t]) => teams.has(t));
  const training = bees.filter((b) => b.team === "treino" || b.team === "fora");
  const places = ends.length + (training.length ? 1 : 0);
  const step = Math.max(150, y / (places + 1));
  const top = (i: number) => y / 2 - ((places - 1) * step) / 2 + i * step - 40;
  ends.forEach(([t, name, team], i) => {
    const used = Math.max(0, team.limits.day - team.room);
    const balance = m.rehearsal ? team.rehearsal.balance : team.balance;
    boxes.push(
      {
        id: `freio-${t}`, x: brakeX, y: top(i), look: `gate ${team.room <= 0 ? "shut" : ""}`, color: "#c98500", label: `Limites, ${name}`,
        view: (
          <>
            <strong>⚖ Limites</strong>
            <span className="small">{team.room <= 0 ? "■ Limite do dia atingido" : `Ainda pode arriscar ${whole(team.room)} hoje`}</span>
            <span className="fx-bar" aria-hidden><i style={{ width: `${Math.min(100, (100 * used) / team.limits.day)}%` }} /></span>
          </>
        ),
      },
      {
        id: `conta-${t}`, x: endX, y: top(i), look: "account", color: "#d55181", label: name, ends: "end",
        view: (
          <>
            <strong>{name}</strong>
            <span className={`num fx-price ${tone(balance)}`}>{big(balance)}</span>
            <span className="small dim">hoje {gain(team.today)} · fictício</span>
          </>
        ),
      },
    );
    arrows.push({ from: `freio-${t}`, to: `conta-${t}`, moving: motion && bees.some((b) => b.team === t && b.state === "operando") });
  });
  if (training.length) {
    const sum = training.reduce((a, b) => a + b.row.balance, 0);
    boxes.push({
      id: "treino", x: brakeX, y: top(ends.length), look: "account", color: "#d55181", label: "Contas de treino", ends: "end",
      view: (
        <>
          <strong>Contas de treino</strong>
          <span className={`num fx-price ${tone(sum)}`}>{big(sum)}</span>
          <span className="small dim">{count(training.length, "conta separada", "contas separadas")}, somadas só aqui</span>
        </>
      ),
    });
  }
  return { boxes, arrows };
}

export function LiveMap({ m, tools, motion, onEdit }: { m: FlexView; tools: Tools; motion: boolean; onEdit: (id: string) => void }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const bees = useMemo(() => beesOf(m), [m]);
  const { boxes, arrows } = useMemo(() => mapOf(m, bees, chosen, motion), [m, bees, chosen, motion]);
  const one = bees.find((b) => b.id === chosen);
  const n = (s: BeeNow["state"]) => bees.filter((b) => b.state === s).length;
  return (
    <>
      <p className="dim small">
        Toque em uma abelha para conversar com ela, arraste as caixas e use os botões do canto para aproximar. Agora: {n("operando")} operando, {n("sinal")} com sinal, {n("esperando")} esperando, {count(n("parada"), "parada", "paradas")}{n("fechado") ? `, ${n("fechado")} com o pregão fechado` : ""}.
      </p>
      {bees.length ? (
        <Suspense fallback={<div className="cx-empty" style={{ height: 480 }}>Abrindo o mapa…</div>}>
          <FlexFlow key={m.group} boxes={boxes} arrows={arrows} keep={`b3-flex-mapa-${m.group}`} onPick={(id) => setChosen(bees.some((b) => b.id === id) && id !== chosen ? id : null)} label="Mapa vivo das abelhas" />
        </Suspense>
      ) : (
        <div className="cx-empty" style={{ height: 240 }}>Não há abelhas neste grupo.</div>
      )}
      {one && <BeeDetail key={one.id} b={one} m={m} tools={tools} onEdit={onEdit} onClose={() => setChosen(null)} />}
    </>
  );
}
