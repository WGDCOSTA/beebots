// Are our minute bars the same as the ones the owner sees in Profit? Reads a Profit CSV export and compares.
import { b3Date, b3Time, sessionOn } from "./calendar.js";
import type { Bar, Kind } from "./types.js";

const MINUTE = 60_000;
const MAX_EXAMPLES = 10;

function decode(buf: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("latin1").decode(buf);
  }
}

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === sep && !quoted) {
      out.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const COLUMNS = [
  { key: "o", label: "Abertura", names: ["abertura"] },
  { key: "h", label: "Máximo", names: ["maximo", "maxima"] },
  { key: "l", label: "Mínimo", names: ["minimo", "minima"] },
  { key: "c", label: "Fechamento", names: ["fechamento"] },
] as const;

/** UTC bars, oldest first. Volume is not used, because programs count it differently. */
export function parseProfitCsv(buf: Buffer): Bar[] {
  const lines = decode(buf).split(/\r?\n/);
  const header = lines[0] ?? "";
  const sep = [";", "\t", ","].find((s) => header.includes(s)) ?? ";";
  const names = splitLine(header, sep).map(plain);
  const need = (label: string, i: number) => {
    if (i < 0) throw new Error(`Não encontrei a coluna ${label} no arquivo do Profit.`);
    return i;
  };
  const dateCol = need("Data", names.findIndex((n) => n.startsWith("data")));
  const timeCol = names.indexOf("hora");
  const cols = COLUMNS.map((c) => need(c.label, names.findIndex((n) => (c.names as readonly string[]).includes(n))));

  const rows = lines.map((l, i) => ({ n: i + 1, cells: splitLine(l, sep) })).slice(1).filter((r) => r.cells.some(Boolean));
  // "160.010" is a hundred and sixty thousand in Brazil. A decimal comma anywhere in the file, or dots that always
  // stand before exactly three digits, mean that dots separate thousands.
  const comma = sep !== "," && rows.some((r) => r.cells.some((c) => /^-?[\d.]+,\d+$/.test(c)));
  const prices = rows.flatMap((r) => cols.map((c) => r.cells[c] ?? ""));
  const dotted = prices.filter((p) => p.includes("."));
  const thousands = comma || dotted.every((p) => /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(p));
  const number = (s: string) => {
    const t = (thousands ? s.replaceAll(".", "") : s).replace(",", ".");
    return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  };

  const bars = rows.map(({ n, cells }) => {
    const when = `${cells[dateCol] ?? ""} ${timeCol >= 0 ? (cells[timeCol] ?? "") : ""}`;
    const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}:\d{2}))?/.exec(when);
    if (m && !m[4]) throw new Error("O arquivo não tem a hora de cada candle. Exporte o gráfico de 1 minuto.");
    const [o, h, l, c] = cols.map((i) => number(cells[i] ?? "")) as [number, number, number, number];
    if (!m || [o, h, l, c].some(Number.isNaN)) throw new Error(`Não entendi a linha ${n} do arquivo do Profit.`);
    return { ts: b3Time(`${m[3]}-${m[2]}-${m[1]}`, m[4]!), o, h, l, c, vol: 0, trades: 0 };
  });
  return bars.sort((a, b) => a.ts - b.ts);
}

export function onlySession(kind: Kind, bars: Bar[]): Bar[] {
  return bars.filter((b) => {
    const s = sessionOn(kind, b3Date(b.ts));
    return s.status === "open" && b.ts >= s.openMs && b.ts < s.closeMs;
  });
}

export interface Comparison {
  minutes: number;
  equal: number;
  pct: number;
  /** Minutes added to Profit's times to match ours: -1 when its export stamps the end of each candle. */
  shiftMin: -1 | 0 | 1;
  onlyProfit: number;
  onlyMt5: number;
  examples: Array<{ ts: number; field: "o" | "h" | "l" | "c"; profit: number; mt5: number }>;
}

function compareAt(profit: Bar[], mt5: Bar[], tick: number, shiftMin: -1 | 0 | 1): Comparison {
  const ours = new Map(mt5.map((b) => [b.ts, b]));
  const seen = new Set<number>();
  const examples: Comparison["examples"] = [];
  let equal = 0;
  let onlyProfit = 0;
  for (const p of profit) {
    const ts = p.ts + shiftMin * MINUTE;
    if (seen.has(ts)) continue;
    seen.add(ts);
    const m = ours.get(ts);
    if (!m) {
      onlyProfit++;
      continue;
    }
    const field = (["o", "h", "l", "c"] as const).find((f) => Math.abs(p[f] - m[f]) > tick * 1.001);
    if (!field) equal++;
    else if (examples.length < MAX_EXAMPLES) examples.push({ ts, field, profit: p[field], mt5: m[field] });
  }
  const onlyMt5 = [...ours.keys()].filter((ts) => !seen.has(ts)).length;
  const minutes = seen.size + onlyMt5;
  return { minutes, equal, pct: minutes ? (equal / minutes) * 100 : 0, shiftMin, onlyProfit, onlyMt5, examples };
}

export function compareBars(profit: Bar[], mt5: Bar[], tick: number): Comparison {
  return ([0, -1, 1] as const).map((s) => compareAt(profit, mt5, tick, s)).reduce((best, r) => (r.equal > best.equal ? r : best));
}
