// What happened together with the last move: levels crossed, aggressors, news, the markets abroad. Things that come together
// are not proof that one made the other, and the page says so.
import type { Id } from "./calc.js";

type Side = -1 | 0 | 1;
export interface Seen {
  market: "WIN" | "WDO" | "XAU";
  minutes: number;
  /** `at`: when it closed. */
  candles: Array<{ at: number; c: number }>;
  items: Array<{ id: Id; side: Side; last: Array<number | null>; turns: Array<[at: number, side: 1 | -1]> }>;
}
export interface Around {
  cause: { index: number; expected: number; from: "fora" | "misto" | "daqui" | "calmo" } | null;
  alert: { name: string; markets: readonly string[]; at: number } | null;
  /** On the agenda, right now. */
  event: string | null;
  /** Contracts that hit in the last five minutes. */
  five: { buy: number; sell: number } | null;
}
export interface Reason {
  kind: "nivel" | "agressao" | "noticia" | "agenda" | "fora" | "agitacao";
  side: Side;
  /** It points the way that the price went. */
  fits: boolean;
  text: string;
}
export interface Why {
  /** Of the last candles of this session; null without them. */
  points: number | null;
  candles: number;
  /** The middle one of the moves of as many candles, in those at hand. */
  usual: number;
  side: Side;
  size: "forte" | "comum" | "parado";
  reasons: Reason[];
}

const MINUTE = 60_000;
const BACK = 6;
/** Of the usual move. */
const [STRONG, STILL] = [1.5, 0.5];
/** A gap longer than this is another session. */
const GAP = 60 * MINUTE;
/** One side must have this much more, of all that was hit. */
const LEAN = 0.08;
const LEVELS: Partial<Record<Id, Record<"1" | "-1", string>>> = {
  ontem: { "1": "passou da máxima de ontem", "-1": "perdeu a mínima de ontem" },
  redondos: { "1": "cruzou um número redondo para cima", "-1": "cruzou um número redondo para baixo" },
  abertura: { "1": "saiu da faixa da abertura para cima", "-1": "saiu da faixa da abertura para baixo" },
  donchian: { "1": "passou da maior máxima dos últimos candles", "-1": "perdeu a menor mínima dos últimos candles" },
  perfil: { "1": "saiu por cima da área onde mais se negociou hoje", "-1": "saiu por baixo da área onde mais se negociou hoje" },
};
const percent = (x: number, d = 0) => `${(100 * x).toFixed(d).replace(".", ",").replace("-", "−")}%`;

export function why(s: Seen, around: Around, hour: (ts: number) => string): Why {
  const { candles } = s;
  const n = candles.length;
  const empty: Why = { points: null, candles: 0, usual: 0, side: 0, size: "parado", reasons: [] };
  let back = 0;
  while (back < BACK && back + 1 < n && candles[n - 1 - back]!.at - candles[n - 2 - back]!.at < GAP + s.minutes * MINUTE) back++;
  if (!back) return empty;
  const points = candles[n - 1]!.c - candles[n - 1 - back]!.c;
  const moves: number[] = [];
  for (let i = back; i < n - 1; i++) if (candles[i]!.at - candles[i - back]!.at < GAP + back * s.minutes * MINUTE) moves.push(Math.abs(candles[i]!.c - candles[i - back]!.c));
  moves.sort((a, b) => a - b);
  const usual = moves[Math.floor(moves.length / 2)] ?? 0;
  const size = Math.abs(points) >= STRONG * usual && points ? "forte" : Math.abs(points) <= STILL * usual ? "parado" : "comum";
  const side: Side = size === "parado" ? 0 : points > 0 ? 1 : -1;
  if (!side) return { points, candles: back, usual, side, size, reasons: [] };

  const reasons: Reason[] = [];
  const add = (kind: Reason["kind"], way: Side, text: string) => reasons.push({ kind, side: way, fits: way === side, text });
  const from = candles[n - 1 - back]!.at;
  for (const { id, turns } of s.items) {
    const turn = turns.find(([at]) => at > from);
    const words = LEVELS[id];
    if (turn && words) add("nivel", turn[1], `Às ${hour(turn[0])}, o preço ${words[turn[1]]}.`);
  }
  const { five, alert, event, cause } = around;
  if (five && five.buy + five.sell > 0) {
    const lean = (five.buy - five.sell) / (five.buy + five.sell);
    if (Math.abs(lean) >= LEAN) {
      const way = lean > 0 ? 1 : -1;
      const who = `${percent((1 + Math.abs(lean)) / 2)} da agressão dos últimos 5 minutos foi de ${way > 0 ? "compra" : "venda"}`;
      add("agressao", way, way === side ? `${who}, para o mesmo lado do preço.` : `${who}, e o preço foi ao contrário: alguém absorveu.`);
    }
  }
  if (alert?.markets.includes(s.market)) add("noticia", 0, `Notícia às ${hour(alert.at)}: ${alert.name}.`);
  if (event) add("agenda", 0, `Horário de divulgação: ${event}.`);
  if (s.market === "WIN" && cause && cause.from !== "calmo") {
    const [day, abroad] = [percent(cause.index, 2), percent(cause.expected, 2)];
    const way = cause.index > 0 ? 1 : -1;
    if (cause.from === "daqui") add("fora", way, `No dia, o índice andou ${day}, e lá fora explicaria só ${abroad}: o movimento é daqui.`);
    else add("fora", way, `No dia, o índice andou ${day}, e lá fora explicaria ${abroad}: ${cause.from === "fora" ? "vem de fora" : "parte vem de fora"}.`);
  }
  const range = s.items.find((x) => x.id === "atr");
  if (range?.side === 1) add("agitacao", 0, `O mercado está agitado: candles ${percent(range.last[0]! / range.last[1]! - 1)} maiores que o comum.`);
  // What goes the same way, then what has no side, then what goes against.
  const rank = (r: Reason) => (r.fits ? 0 : r.side ? 2 : 1);
  return { points, candles: back, usual, side, size, reasons: reasons.sort((a, b) => rank(a) - rank(b)) };
}
