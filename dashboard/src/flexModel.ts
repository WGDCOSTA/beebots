// What B3-flex says and draws, worked out apart from the drawing: each bee's present, its answers, and a strategy as boxes
// and arrows.
import type { FlexView } from "../../src/b3/admin.js";
import type { Block, Knob } from "../../src/b3/flex/blocks.js";
import type { Catalog, Recipe } from "../../src/b3/flex/recipe.js";
import type { SignalView } from "../../src/b3/scalp/live.js";
import { BEES } from "./b3Lineage.js";

export const NIGHT = "noite-sp500";
export type State = "operando" | "sinal" | "esperando" | "parada" | "fechado";
export const STATE: Record<State, string> = { operando: "● Operando", sinal: "◆ Com sinal", esperando: "○ Esperando", parada: "■ Parada", fechado: "○ Pregão fechado" };

export interface BeeNow {
  id: string;
  name: string;
  team: FlexView["bees"][number]["team"];
  asset: "WIN" | "WDO";
  minutes: number | null;
  state: State;
  /** Why it is in that state. */
  text: string;
  position: { side: 1 | -1; entry: number; stop: number; contracts: number; signalAt: number } | null;
  signal: SignalView | null;
  today: { reais: number; trades: number };
  row: FlexView["bees"][number];
}

/** The bees that are shown, each with what it is doing now. */
export function beesOf(m: FlexView): BeeNow[] {
  const { signals, team, night, mine } = m.live;
  return m.bees.flatMap((row): BeeNow[] => {
    if (row.id === NIGHT) {
      const { position: p, waiting, retired } = night.bee;
      const day = m.closed.filter((d) => d.bee === NIGHT && dayOf(d.result.at) === m.today);
      const state: State = p ? "operando" : retired ? "parada" : "esperando";
      return [{ id: row.id, name: row.name, team: row.team, asset: "WDO", minutes: null, state, text: retired ? "aposentada" : p ? "em operação" : waiting ?? "a próxima abertura do mini dólar", position: p && { side: p.side, entry: p.entry!, stop: p.stop!, contracts: p.contracts, signalAt: p.signalAt }, signal: null, today: { reais: day.reduce((a, d) => a + d.result.reais, 0), trades: day.length }, row }];
    }
    const [rules, bees] = row.team === "minhas" ? [mine.signals.rules, mine.team.bees] : [signals.rules, team.bees];
    const [rule, bee] = [rules.find((r) => r.method === row.id), bees.find((b) => b.method === row.id)];
    // A strategy that starts another day, or that has stopped, is not among those of today.
    if (!rule || !bee) return row.team === "minhas" ? [{ id: row.id, name: row.name, team: row.team, asset: "WIN", minutes: null, state: "parada", text: "não está sendo acompanhada hoje", position: null, signal: null, today: { reais: 0, trades: 0 }, row }] : [];
    const gray = signals.assets.find((a) => a.asset === rule.asset)?.gray;
    const stopped = bee.retired ? (bee.retired.fall === null ? "aposentada por decisão sua" : "aposentada pela maior queda") : bee.stopped;
    const shut = rule.waiting === "pregão fechado" || /fechado/i.test(gray ?? "");
    const state: State = bee.position ? "operando" : stopped ? "parada" : rule.signal?.invite ? "sinal" : shut ? "fechado" : "esperando";
    const text = bee.position ? "em operação" : stopped ?? (shut ? "o pregão abrir" : state === "sinal" ? `sinal de ${rule.signal!.side > 0 ? "compra" : "venda"} agora` : gray ? gray.toLowerCase() : rule.waiting);
    return [{ id: row.id, name: row.name, team: row.team, asset: rule.asset, minutes: rule.minutes, state, text, position: bee.position, signal: rule.signal, today: bee.today, row }];
  });
}
const BRASILIA_MS = 3 * 3_600_000;
/** No daylight saving in Brazil since 2019. */
const dayOf = (ts: number) => new Date(ts - BRASILIA_MS).toISOString().slice(0, 10);

export const QUESTIONS = [["espera", "O que você espera?"], ["ultima", "Por que entrou da última vez?"], ["vai", "Como você vai?"], ["prova", "O que já foi provado?"], ["risco", "Quanto pode perder?"]] as const;
export type Question = (typeof QUESTIONS)[number][0];
export interface Say {
  money(x: number): string;
  time(ts: number): string;
  price(asset: string, x: number): string;
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a bee answers, from its own numbers. No AI writes this. */
export function answer(b: BeeNow, q: Question, m: FlexView, say: Say): string {
  const { row } = b;
  if (q === "espera") {
    if (b.id === NIGHT) return `Olho quanto o S&P 500 andou desde o fechamento do mini dólar e decido na abertura. Agora: ${b.text}.`;
    const x = m.says[b.id];
    const now = b.state === "operando" ? "Já estou em operação." : b.state === "parada" ? `Agora estou parada: ${b.text}.` : `Agora: ${b.text}.`;
    return x ? `Para comprar: ${x.buy} Para vender: ${x.sell} ${now}` : now;
  }
  if (q === "ultima") {
    const d = m.decisions.find((x) => x.bee === b.id);
    if (!d) return "Não dei nenhum sinal neste período.";
    const side = d.side > 0 ? "compra" : "venda";
    const why = b.signal && b.signal.signalAt === d.signalAt ? ` O motivo: ${b.signal.why}` : m.says[b.id] ? ` A regra pedia: ${d.side > 0 ? m.says[b.id]!.buy : m.says[b.id]!.sell}` : "";
    const end = d.skipped ? ` Não entrei: ${d.skipped}.` : !d.result ? " Ainda está aberta." : !d.result.counts ? " O programa parou antes do fim, então ela não conta." : ` Terminou com ${say.money(d.result.reais)}.`;
    return `Foi um sinal de ${side} em ${say.time(d.signalAt)}${d.entry === null ? "" : `, perto de ${say.price(d.market, d.entry)}`}.${why}${end}`;
  }
  if (q === "vai") {
    if (!row.trades) return row.balance ? `Neste período não fechei nada. Desde o começo tenho ${say.money(row.balance)}.` : "Ainda não fechei nenhuma operação que conte.";
    const few = row.trades < 30 ? " São poucas operações: ainda pode ser só sorte ou azar." : "";
    return `Neste período fechei ${plural(row.trades, "operação", "operações")}, ${row.wins} com lucro, e fiz ${say.money(row.net)}. Minha maior queda foi de ${say.money(-row.fall)}.${few}`;
  }
  if (q === "prova") {
    if (row.team === "minhas") return "Nada ainda. Você me fez olhando para o passado, então só os dias novos, a partir de quando passou a me acompanhar, dizem se eu funciono.";
    const from = BEES.find((x) => x.id === b.id);
    const old = from?.old;
    if (!from) return "Nasci de outra abelha e ainda não tenho anos antigos medidos.";
    if (!old) return from.note ?? "Não tenho anos antigos medidos.";
    return `Nos anos antigos: ${old.trades} operações, ${Math.round(100 * old.hit)}% com lucro e ${say.money(old.total)} com 1 contrato. ${from.note ?? "Fui escolhida olhando para esses mesmos anos, então isso não prova que vou ganhar."} O que conta são os pregões a partir de ${m.from.split("-").reverse().join("/")}.`;
  }
  const { limits } = m.live.team;
  if (b.position) {
    const open = m.open.find((d) => d.bee === b.id);
    return `Nesta operação, ${open ? `se bater no stop são ${say.money(open.atStop)}` : "ainda não sei quanto"}. Uso ${plural(b.position.contracts, "contrato", "contratos")}.`;
  }
  return `Por operação, até ${say.money(-limits.risk)}, com no máximo ${plural(limits.contracts, "contrato", "contratos")}. No dia, a equipe para em ${say.money(-limits.day)}. Tudo em dinheiro fictício.`;
}

// ── A strategy as boxes and arrows ──

export type BoxId = "mercado" | "gatilho" | "horario" | "stop" | "saida" | "conta" | `filtro:${string}`;
export interface Box {
  id: BoxId;
  title: string;
  /** What it says for buying, and for selling when it is another thing. */
  text: string;
  other?: string;
  x: number;
  y: number;
}
export const num = (x: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(x);
/** The words of a piece with its number in them, as the engine writes them (blocks.ts). */
export const fill = (words: string, n: number | null) => words.replace("#", num(n ?? 0)).replace("@", num(100 - (n ?? 0)));
export const blockIn = (c: Catalog, id: string) => c.blocks.find((b) => b.id === id);
export const ruleIn = (c: Catalog, trigger: string) => (trigger.startsWith("regra:") ? c.rules.find((r) => r.method === trigger.slice(6)) : undefined);

export const stopText = ({ stop: s }: Recipe) => (s.kind === "regra" ? (s.n === 1 ? "O da própria regra" : `O da própria regra, vezes ${num(s.n)}`) : s.kind === "dia" ? `${num(100 * s.n)}% do tamanho de um dia comum` : s.kind === "candles" ? (s.n === 1 ? "Atrás do último candle" : `Atrás dos últimos ${s.n} candles`) : `R$ ${num(s.n)} por contrato`);
export const exitText = ({ exit: e }: Recipe) => (e.kind === "regra" ? "A da própria regra" : e.kind === "vezes" ? `Alvo de ${num(e.n)} vezes o risco` : e.kind === "lucro" ? `Lucro curto de R$ ${e.n} por contrato` : "Surf: o stop vai seguindo o preço");
const SIDE = { ambos: "Compra e venda", compra: "Só compra", venda: "Só venda" } as const;

const [W, H] = [245, 138];
/** Top to bottom: the market, what starts it, what must also be true, when, and how it leaves. */
export function boxesOf(r: Recipe, c: Catalog, nameOf: (method: string) => string): { boxes: Box[]; arrows: Array<[BoxId, BoxId]> } {
  const rule = ruleIn(c, r.trigger.id);
  const t = blockIn(c, r.trigger.id);
  const box = (id: BoxId, x: number, y: number, title: string, text: string, other?: string): Box => ({ id, title, text, ...(other && other !== text && { other }), x: x * W, y: y * H });
  const filters = r.filters.map((f, i): Box => {
    const b = blockIn(c, f.id);
    // Two in a row, the odd one in the middle.
    const alone = i === r.filters.length - 1 && i % 2 === 0;
    return box(`filtro:${f.id}`, alone ? 0 : (i % 2) - 0.5, 2 + Math.floor(i / 2), b?.name ?? f.id, fill(b?.buy ?? "", f.n), fill(b?.sell ?? "", f.n));
  });
  const after = (filters.length ? 2 : 2.15) + Math.ceil(filters.length / 2);
  const boxes = [
    box("mercado", 0, 0.25, r.asset === "WIN" ? "Mini índice" : "Mini dólar", `Candles de ${r.minutes} min`),
    rule ? box("gatilho", 0, 1, `Regra da ${nameOf(rule.method)}`, rule.says.buy, rule.says.sell) : box("gatilho", 0, 1, t?.name ?? "Gatilho", fill(t?.buy ?? "", r.trigger.n), fill(t?.sell ?? "", r.trigger.n)),
    ...filters,
    box("horario", 0, after, "Quando pode", `${SIDE[r.side]}, das ${r.from}h às ${r.until}h de Brasília, até ${r.most} por pregão`),
    box("stop", -0.5, after + 0.85, "Stop", stopText(r)),
    box("saida", 0.5, after + 0.85, "Saída", `${exitText(r)}${r.hold === null ? "" : `, ou depois de ${r.hold} candles`}`),
    box("conta", 0, after + 1.6, "Conta fictícia", `Sai de cena se cair R$ ${num(r.fall)} por contrato`),
  ];
  const ids = filters.map((f) => f.id);
  const arrows: Array<[BoxId, BoxId]> = [["mercado", "gatilho"], ...(ids.length ? ids.flatMap((id): Array<[BoxId, BoxId]> => [["gatilho", id], [id, "horario"]]) : [["gatilho", "horario"] as [BoxId, BoxId]]), ["horario", "stop"], ["horario", "saida"], ["stop", "conta"], ["saida", "conta"]];
  return { boxes, arrows };
}

/** A piece put on the canvas: a trigger takes the place of the one there was, a filter joins the others. Or why not. */
export function put(r: Recipe, piece: Pick<Block, "id" | "kind"> & { knob: Knob | null }, c: Catalog): Recipe | string {
  const p = { id: piece.id, n: piece.knob?.start ?? null };
  if (piece.kind === "gatilho") return { ...r, trigger: p, stop: r.stop.kind === "regra" ? c.blank.stop : r.stop, exit: r.exit.kind === "regra" ? c.blank.exit : r.exit };
  if (r.filters.some((f) => f.id === piece.id)) return "Esse filtro já está na estratégia.";
  if (r.filters.length >= c.mostFilters) return `Cabem até ${c.mostFilters} filtros.`;
  return { ...r, filters: [...r.filters, p] };
}
export const without = (r: Recipe, filter: string): Recipe => ({ ...r, filters: r.filters.filter((f) => f.id !== filter) });
export const same = (a: Recipe, b: Recipe) => JSON.stringify({ ...a, name: "" }) === JSON.stringify({ ...b, name: "" });

// ── The owner's choices, kept in this browser ──

export interface Prefs {
  group: FlexView["group"];
  source: FlexView["source"];
  period: "24h" | "7d" | "30d" | "90d";
  every: 5 | 15 | 60;
  columns: 1 | 2 | 3;
  hidden: string[];
  order: string[];
  motion: boolean;
  ring: boolean;
}
export const PREFS: Prefs = { group: "equipe", source: "vivo", period: "30d", every: 15, columns: 2, hidden: [], order: [], motion: true, ring: false };
const ONE_OF: { [K in keyof Prefs]?: ReadonlyArray<Prefs[K]> } = { group: ["equipe", "treino", "minhas", "todas"], source: ["vivo", "diario"], period: ["24h", "7d", "30d", "90d"], every: [5, 15, 60], columns: [1, 2, 3], motion: [true, false], ring: [true, false] };
/** What was kept, without anything that an older or a broken page left there. */
export function readPrefs(text: string | null): Prefs {
  let got: Record<string, unknown> = {};
  try {
    const x: unknown = JSON.parse(text ?? "{}");
    if (x && typeof x === "object") got = x as Record<string, unknown>;
  } catch {
    // Starts again.
  }
  const words = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : []);
  const out = { ...PREFS, hidden: words(got.hidden), order: words(got.order) };
  for (const [k, allowed] of Object.entries(ONE_OF)) if ((allowed as unknown[]).includes(got[k])) Object.assign(out, { [k]: got[k] });
  return out;
}
/** One card a place up or down, among those shown. */
export function moved(ids: string[], id: string, by: 1 | -1): string[] {
  const [i, out] = [ids.indexOf(id), [...ids]];
  const j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
