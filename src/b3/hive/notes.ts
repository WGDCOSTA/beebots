// What the bees tell each other after a session. Every sentence is filled in with numbers of the diary: no AI writes here.
import { b3Date } from "../calendar.js";
import { beeName } from "../names.js";
import { labelOf } from "../scalp/change.js";
import type { DiaryDay, Entry } from "../scalp/diary-store.js";
import type { Asset } from "../scalp/download.js";
import type { Happened } from "../scalp/learn-store.js";
import { COST, type Why } from "../scalp/sim.js";
import { ENOUGH, factsOf, meetings, SIGHTS, type BeeFact, type Past, type SightId } from "./facts.js";

export interface Note {
  /** The same for the same thing told again. */
  id: string;
  /** A rule, "noticias", "agressores" or "colmeia". */
  from: string;
  /** Another bee, or everyone. */
  to: string | null;
  text: string;
}
const MARKET: Record<Asset, string> = { WIN: "mini índice", WDO: "mini dólar" };
const LEFT: Record<Why, string> = { alvo: "saída no alvo", stop: "saída no stop", "stop móvel": "saída no stop móvel", "zero a zero": "saída no zero a zero", tempo: "saída por tempo", regra: "saída pela regra", fechamento: "saída no fechamento" };
const LIST = new Intl.ListFormat("pt-BR");
/** Answers between bees in one session. */
const TALKS = 6;

const number = (x: number, d = 0) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
const signed = (x: number, text: string) => `${x < 0 ? "−" : x > 0 ? "+" : ""}${text}`;
const points = (x: number) => signed(x, number(Math.abs(x), x % 1 ? 1 : 0));
const reais = (x: number) => signed(x, `R$ ${number(Math.abs(x), 2)}`);
const count = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const percent = (x: number) => signed(x, `${number(Math.abs(100 * x), 2)}%`);

/** "agitado", or "agitado em 2 de 3" when it was not always so. */
const split = (of: boolean[], yes: string, no: string) => {
  const n = of.filter(Boolean).length;
  return n === of.length ? yes : n ? `${yes} em ${n} de ${of.length}` : no;
};

function bee(asset: Asset, entries: Entry[], known: BeeFact): string {
  const total = sum(entries.map((e) => e.trade.points));
  const said = [
    `Fiz ${count(entries.length, "operação", "operações")} no ${MARKET[asset]}, com 1 contrato: ${points(total)} pontos, ${reais(total * COST[asset].point)} brutos e ${reais(sum(entries.map((e) => e.trade.reais)))} com as taxas.`,
    `${entries.map((e) => `${e.trade.side > 0 ? "Compra" : "Venda"}, ${LEFT[e.trade.why]}: ${points(e.trade.points)}`).join(". ")}.`,
  ];
  const seen = (id: SightId) => entries.map(SIGHTS.find((s) => s.id === id)!.is).filter((x) => x !== null);
  const flow = seen("agressores");
  if (flow.length) said.push(`Os agressores estavam a meu favor em ${flow.filter(Boolean).length} de ${flow.length}.`);
  const [busy, going] = [seen("agitado"), seen("tendencia")];
  if (busy.length) said.push(`O mercado estava ${split(busy, "agitado", "calmo")} e ${split(going, "em tendência", "de lado")} quando entrei.`);
  if (known.trades > entries.length) {
    said.push(`Na memória tenho ${count(known.trades, "operação", "operações")}, ${count(known.won, "ganha", "ganhas")}: ${points(known.points)} pontos, ${reais(known.reais)} com as taxas.`);
    for (const [id, one, other] of [["agressores", "Com os agressores a favor", "contra"], ["agitado", "Com o mercado agitado", "calmo"], ["tendencia", "Com o mercado em tendência", "de lado"]] as const) {
      const { yes, no } = known.sights[id];
      // Few trades split in two say even less: the table on the page has them.
      if (yes.trades && no.trades && (id === "agressores" || known.trades >= ENOUGH)) said.push(`${one} ganhei ${yes.won} de ${yes.trades}; ${other}, ${no.won} de ${no.trades}.`);
    }
  }
  if (known.trades < ENOUGH) said.push("Ainda é pouco para concluir.");
  return said.join(" ");
}

function answer({ first, then, same }: ReturnType<typeof meetings>[number]): string {
  const minutes = Math.round((then.signalAt - first.signalAt) / 60_000);
  const when = minutes ? `${count(minutes, "minuto", "minutos")} depois de você` : "junto com você";
  const [mine, yours] = [points(then.trade.points), points(first.trade.points)];
  return same
    ? `Entrei ${when}, do mesmo lado. Contam quase como uma aposta só: eu fiz ${mine} pontos e você, ${yours}.`
    : `Entrei ${when}, do lado contrário. Eu fiz ${mine} pontos e você, ${yours}.`;
}

function idea(e: Happened, what: string): string | null {
  const why = e.reasons[0] ? ` ${e.reasons[0]}` : "";
  if (e.what === "triagem") return `Minha ideia (${what}) ${e.passed ? "passou nos dados antigos e vai para o estágio." : "foi reprovada nos dados antigos."}${why}`;
  if (e.what === "estagio") return `Minha ideia (${what}) ${e.passed ? "passou no estágio, em dias novos." : "não passou no estágio."}${why}`;
  if (e.what === "titular") return `Minha ideia (${what}) entrou no time.`;
  return e.what === "saida" ? `Minha ideia (${what}) saiu de vez.${why}` : null;
}

/** In the order they are read. */
export function notesOf(date: string, p: Past): Note[] {
  const days = p.days.filter((d) => d.date === date);
  const known = factsOf(p, date);
  const factOf = new Map(known.bees.map((b) => [b.method, b]));
  const out: Note[] = [];
  const say = (from: string, to: string | null, what: string, text: string) => out.push({ id: `${date} ${from} ${what}`, from, to, text });

  for (const d of days) {
    if (d.state !== "ok") {
      say("colmeia", null, `sem-dados ${d.asset}`, `O pregão do ${MARKET[d.asset]} ficou sem dados. Nenhuma abelha aprende com ele.`);
      continue;
    }
    const mine = d.entries.filter((e) => factOf.has(e.method));
    for (const method of new Set(mine.map((e) => e.method))) say(method, null, "dia", bee(d.asset, mine.filter((e) => e.method === method), factOf.get(method)!));
    const talks = meetings(mine).sort((a, b) => a.then.signalAt - a.first.signalAt - (b.then.signalAt - b.first.signalAt)).slice(0, TALKS);
    for (const t of talks.sort((a, b) => a.then.signalAt - b.then.signalAt)) say(t.then.method, t.first.method, `resposta ${t.then.signalAt} ${t.first.method}`, answer(t));
    silent(d, mine);
    crowd(d);
  }
  for (const a of p.alerts.filter((x) => b3Date(x.at) === date)) {
    const moved = (["WIN", "WDO"] as const).flatMap((m) => (a.after?.[m] === undefined ? [] : [`${MARKET[m]} ${percent(a.after[m])}`]));
    if (a.markets.some((m) => m !== "XAU")) say("noticias", null, `alerta ${a.at}`, `Avisei: ${a.name}. ${a.why} Ninguém entrou por 15 minutos.${moved.length ? ` Nesse tempo o preço andou: ${LIST.format(moved)}.` : ""}`);
  }
  for (const e of p.events.filter((x) => x.date === date)) {
    const x = p.ideas.find((i) => i.id === e.id);
    const text = x && idea(e, labelOf(x.change));
    if (x && text) say(x.parent, null, `ideia ${x.id} ${e.what}`, text);
  }
  return out;

  function silent(d: DiaryDay, mine: Entry[]): void {
    const quiet = known.bees.filter((b) => b.asset === d.asset && b.phase !== "aposentada" && !mine.some((e) => e.method === b.method));
    const [team, others] = [quiet.filter((b) => b.phase === "time"), quiet.filter((b) => b.phase === "treino").length];
    if (!quiet.length) return;
    const parts = [...(team.length ? [`do time, ${LIST.format(team.map((b) => beeName(b.method)))}`] : []), ...(others ? [`${others} em treino`] : [])];
    say("colmeia", null, `quietas ${d.asset}`, `Sem sinal no ${MARKET[d.asset]}: ${parts.join("; ")}.`);
  }
  function crowd(d: DiaryDay): void {
    const seen = (d.reactions ?? []).filter((r) => r.after[15] !== null);
    if (!seen.length) return;
    const most = known.patterns.filter((f) => f.asset === d.asset).map((f) => ({ f, today: seen.filter((r) => r.kind === f.kind) })).sort((a, b) => b.today.length - a.today.length)[0]!;
    const won = most.today.filter((r) => r.after[15]! > 0).length;
    say("agressores", null, `padrao ${d.asset}`, `O que mais apareceu no ${MARKET[d.asset]} foi ${most.f.name}: ${count(most.today.length, "vez", "vezes")}. Quinze minutos depois, o preço foi para o lado esperado em ${won}.${most.f.n > most.today.length ? ` Na memória, foi em ${number(most.f.won)} de ${number(most.f.n)}.` : ""}`);
  }
}
