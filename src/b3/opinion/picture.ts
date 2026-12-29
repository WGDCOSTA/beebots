// What the AIs are shown: one market now, in few words, with how often each reading came true. Nothing about the owner.
import { ABOUT, FAMILY } from "../indicators/about.js";
import type { BoardView, Past } from "../indicators/board.js";
import { majority, scoreOf, specOf, votesOf, type Id } from "../indicators/calc.js";
import type { Market } from "../indicators/past.js";
import { B3_TZ } from "../types.js";

export interface Seen {
  now: number;
  /** Null for gold. */
  closesAt: number | null;
  /** The latest price, newer than the last closed candle. */
  quote: number | null;
  five: { buy: number; sell: number } | null;
  /** Known patterns of the aggressors, under way or complete. */
  scenes: string[];
  /** What the book and the tape say. */
  readings: string[];
  /** What came together with the last move. */
  reasons: string[];
  alert: string | null;
  headlines: Array<{ title: string; outlet: string; at: number | null }>;
  /** On the agenda, right now and next. */
  event: string | null;
  next: { name: string; at: number } | null;
  abroad: Array<{ id: string; change: number | null }>;
}

const CANDLES = 40;
const HEADLINES = 6;
const MINUTE = 60_000;
/** Three candles after: the same that the page tells first. */
const MAIN = 1;
const NAME: Record<Market, string> = { WIN: "Mini índice (WIN), em pontos", WDO: "Mini dólar (WDO), em pontos", XAU: "Ouro (XAUUSD), em dólares por onça" };
const DIGITS: Record<Market, number> = { WIN: 0, WDO: 1, XAU: 2 };
const WAY = { "1": "alta", "0": "nada", "-1": "queda" } as const;
const VERDICT: Record<Past["verdict"], string> = { acaso: "igual ao acaso", contra: "pior que o acaso", "nao-paga": "melhor que o acaso, mas não paga o custo", paga: "melhor que o acaso e pagou o custo" };
const percent = (x: number, d = 1) => `${(100 * x).toFixed(d).replace(".", ",")}%`;
const key = (s: number) => String(s) as "1" | "0" | "-1";
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: B3_TZ, hour: "2-digit", minute: "2-digit" });
export const brasilia = (ts: number): string => clock.format(ts);
const told = (p: Past | null | undefined) => (p ? { casos: p.n, acertou: percent(p.share), acaso_daria: percent(p.chance), resultado: VERDICT[p.verdict] } : "não medido");

export function pictureOf(b: BoardView, off: readonly Id[], s: Seen): Record<string, unknown> {
  const items = b.items.filter((i) => i.value !== null && !off.includes(i.id));
  const votes = votesOf(items);
  const side = majority(scoreOf(votes));
  const all = b.items.every((i) => !off.includes(i.id) && !i.own);
  const d = DIGITS[b.market];
  // Gold's candles come without it, and a zero would say that nobody traded.
  const volume = b.candles.some((c) => c.vol > 0);
  return {
    ativo: NAME[b.market],
    hora_de_brasilia: brasilia(s.now),
    ...(s.closesAt !== null && { minutos_ate_fechar: Math.round((s.closesAt - s.now) / MINUTE) }),
    preco: s.quote ?? b.price,
    custo_ida_e_volta_pontos: b.cost,
    minutos_por_candle: b.minutes,
    colunas_dos_candles: ["fechou_as", "abertura", "maxima", "minima", "fechamento", ...(volume ? ["volume"] : [])],
    candles: b.candles.slice(-CANDLES).map((c) => [brasilia(c.at), ...[c.o, c.h, c.l, c.c].map((x) => Number(x.toFixed(d))), ...(volume ? [c.vol] : [])]),
    indicadores: items.map((i) => {
      const { name, says, d: digits, unit } = ABOUT[i.id];
      const size = specOf(i.id).kind === "size";
      const [past, stir] = [i.past && i.side ? (i.side > 0 ? i.past.rise : i.past.fall)[MAIN] : null, i.size && i.side ? (i.side > 0 ? i.size.rise : i.size.fall)[MAIN] : null];
      return {
        nome: name,
        familia: FAMILY[specOf(i.id).family].name,
        valor: `${i.value!.toFixed(digits ?? d)}${unit ?? ""}`,
        leitura: says[key(i.side)],
        ha_candles: i.age,
        ...(size ? { mede: "só a agitação, não o lado" } : { livros_esperam: WAY[key(i.side)] }),
        ...(i.side !== 0 && (size ? stir && { movimento_depois: `${stir.times.toFixed(2).replace(".", ",")} vezes o comum` } : { acerto_medido: told(past) })),
      };
    }),
    placar_das_familias: { familias: votes.map((v) => ({ nome: FAMILY[v.family].name, voto: WAY[key(v.vote)] })), maioria: WAY[key(side)], ...(all && side !== 0 && { acerto_medido: told((side > 0 ? b.score.past.rise : b.score.past.fall)[MAIN]) }) },
    ...(s.five && { agressores_5min: { compra: s.five.buy, venda: s.five.sell } }),
    ...(s.scenes.length && { padroes_dos_agressores: s.scenes, sobre_os_padroes: "Nos pregões contados até hoje, nenhum passou do acaso." }),
    ...(s.readings.length && { book_e_fita: s.readings }),
    ...(s.reasons.length && { junto_com_o_ultimo_movimento: s.reasons }),
    ...(s.alert && { alerta_de_noticia: s.alert }),
    ...(s.headlines.length && { manchetes: s.headlines.slice(0, HEADLINES).map((h) => `${h.at === null ? "" : `${brasilia(h.at)} `}${h.outlet}: ${h.title}`) }),
    ...(s.event && { evento_agora: s.event }),
    ...(s.next && { proximo_evento: { nome: s.next.name, em_minutos: Math.round((s.next.at - s.now) / MINUTE) } }),
    ...(s.abroad.some((m) => m.change !== null) && { la_fora_desde_o_fechamento_de_ontem: Object.fromEntries(s.abroad.flatMap((m) => (m.change === null ? [] : [[m.id, percent(m.change, 2)]]))) }),
  };
}
