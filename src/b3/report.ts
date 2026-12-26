import type { B3Store } from "./store.js";
import { b3Date } from "./calendar.js";

export const brDate = (day: string) => day.split("-").reverse().join("/");
const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

function table(head: string[], rows: string[][]): string {
  if (!rows.length) return "  (nada registrado)";
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  return [head, ...rows].map((r) => "  " + r.map((c, i) => c.padEnd(width[i]!)).join("  ").trimEnd()).join("\n");
}

/** What the owner needs to accept phase 1, in plain text. */
export function coverageReport(store: B3Store): string {
  const contracts = new Map<string, string[]>();
  for (const a of store.activeHistory()) contracts.set(a.date, [...(contracts.get(a.date) ?? []), `${a.root} ${a.symbol}`]);
  return [
    "HISTÓRICO DISPONÍVEL (candles de 1 minuto)",
    table(["Ativo", "Primeiro", "Último", "Candles", "Pregões"], store.coverage().map((c) => [c.symbol, brDate(b3Date(c.first)), brDate(b3Date(c.last)), String(c.bars), String(c.days)])),
    "",
    "ATRASO DAS COTAÇÕES POR PREGÃO",
    table(
      ["Dia", "Mediana", "95% até", "Cotações"],
      store.latencyDates().map((d) => {
        const l = store.latency(d)!;
        return [brDate(d), seconds(l.p50), seconds(l.p95), String(l.n)];
      }),
    ),
    "",
    "CONTRATO VIGENTE POR DIA",
    table(["Dia", "Contratos"], [...contracts].map(([d, c]) => [brDate(d), c.join(", ")])),
    "",
    "DADOS RECUSADOS NOS ÚLTIMOS 7 DIAS",
    table(["Tipo", "Motivo", "Quantidade"], store.rejects(0).map((r) => [r.kind, r.reason, String(r.n)])),
  ].join("\n");
}
