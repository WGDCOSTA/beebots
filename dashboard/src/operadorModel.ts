// What the page O Prédio says about the pretend operator, apart from the drawing.
import type { OperatorView } from "../../src/b3/operator.js";

type State = NonNullable<OperatorView["state"]>;
export type Row = State["orders"][number];
const positions = (n: number) => (n === 1 ? "1 posição aberta" : `${n} posições abertas`);

/** Its state in one line, and which buttons make sense. `stoppable` also when it is off: the stop waits for it. */
export function statusOf(v: OperatorView): { text: string; more: string; tone: "good" | "bad" | ""; stoppable: boolean; again: boolean; month: boolean } {
  const s = v.state;
  const kinds = new Set(s?.stops.map((x) => x.kind));
  const open = s?.open.length ?? 0;
  const buttons = { stoppable: !v.pressed && !kinds.has("botao"), again: v.pressed || kinds.has("botao") || kinds.has("travado"), month: kinds.has("mes") };
  if (!v.on) {
    const left = open ? `Ficou com ${positions(open)}. Ligue de novo para ele cuidar delas.` : "";
    if (v.pressed) return { ...buttons, tone: open ? "bad" : "", text: "○ Desligado, com parada pedida", more: left || "Quando ligar, ele já começa parado." };
    return { ...buttons, tone: open ? "bad" : "", text: open ? "■ Desligado com posição aberta" : "○ Desligado", more: left || (s ? "Nenhuma posição aberta." : "Ele abre junto com o atalho Beebots B3.") };
  }
  if (v.pressed && !kinds.has("botao")) return { ...buttons, tone: "bad", text: "■ Parando", more: "Pedido enviado ao operador." };
  if (kinds.has("botao") && open) return { ...buttons, tone: "bad", text: "■ Parando", more: `Fechando ${positions(open)}.` };
  if (s!.stops.length) return { ...buttons, tone: "bad", text: "■ Parado", more: s!.stops.map((x) => x.text[0]!.toUpperCase() + x.text.slice(1)).join(". ") + "." };
  if (s!.blocked) return { ...buttons, tone: "bad", text: "▲ Esperando", more: s!.blocked[0]!.toUpperCase() + s!.blocked.slice(1) + "." };
  return { ...buttons, tone: "good", text: "● Ligado", more: open ? positions(open)[0]!.toUpperCase() + positions(open).slice(1) + "." : "Esperando o pedido de uma abelha." };
}

const STATE: Record<string, string> = { enviando: "Enviando", duvida: "Sem resposta", aberta: "Aberta", fechada: "Encerrada", recusada: "Recusada" };
export const stateOf = (o: Row): string => STATE[o.state] ?? o.state;

/** Closed trades that both have, the oldest first, and what each one made, summed. */
export function beside(orders: Row[]): { at: number[]; operator: number[]; sim: number[] } {
  const both = orders.filter((o) => o.state === "fechada" && o.closed !== null && o.reais !== null && o.volume && o.bySim?.reais != null).sort((a, b) => a.closed! - b.closed!);
  let [a, b] = [0, 0];
  const cents = (x: number) => Math.round(100 * x) / 100;
  return { at: both.map((o) => o.closed!), operator: both.map((o) => cents((a += o.reais! / o.volume!))), sim: both.map((o) => cents((b += o.bySim!.reais!))) };
}
