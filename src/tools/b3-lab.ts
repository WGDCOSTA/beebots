// B3 daily lab command line: downloads official data, tests strategies on it and records every attempt.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { b3Date } from "../b3/calendar.js";
import { loadB3Config } from "../b3/config.js";
import { checklist, linked, parseManual } from "../b3/daily/adjust.js";
import { update } from "../b3/daily/download.js";
import { updateEvents, type SplitEvent } from "../b3/daily/events.js";
import { segments } from "../b3/daily/renames.js";
import { openVault, runLab, type LabDeps, type Report } from "../b3/daily/lab.js";
import { build, loadRules, neighbours } from "../b3/daily/rules.js";
import { FAMILIES } from "../b3/daily/strategies.js";
import { linkedVolumes, universe } from "../b3/daily/universe.js";
import { DailyStore } from "../b3/daily/store.js";

const HELP = `Uso:
  pnpm b3:lab baixar        baixa as cotações diárias da B3 e o CDI (a primeira vez leva cerca de 15 minutos)
  pnpm b3:lab proventos     baixa dividendos, desdobramentos e bonificações (a primeira vez leva cerca de 30 minutos)
  pnpm b3:lab pendencias    lista os eventos sem explicação, para você resolver em data/b3/ajustes.csv
  pnpm b3:lab conferir      grava data/b3/conferencia.csv, para comparar com o gráfico ajustado do Profit
  pnpm b3:lab testar        testa todas as estratégias em 2010–2022 e mostra o ranking
  pnpm b3:lab cofre <nome>  testa uma família aprovada em 2023 até hoje; só pode ser feito uma vez por família`;

const log = (s: string) => console.log(s);
const br = (iso: string) => iso.split("-").reverse().join("/");
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function manual(dir: string): Map<string, SplitEvent[]> {
  const path = join(dir, "ajustes.csv");
  return existsSync(path) ? parseManual(readFileSync(path, "utf8")) : new Map();
}

/** The shares that were ever among the most liquid, under their newest codes. */
function liquidKeys(store: DailyStore): Set<string> {
  const sessions = store.sessions();
  const keys = new Set([...universe(linkedVolumes(store, sessions), sessions).values()].flat());
  if (!keys.size) throw new Error("Ainda não há cotações suficientes. Rode primeiro: pnpm b3:lab baixar");
  return keys;
}

/** Every code, old ones included, of the shares that were ever among the most liquid. */
function everLiquid(store: DailyStore): string[] {
  const parts = segments(store.tickers());
  return [...new Set([...liquidKeys(store)].flatMap((k) => parts.get(k)!.map((p) => p.ticker)))].sort();
}

function labDeps(dir: string): LabDeps {
  const first = Object.values(FAMILIES).flatMap((f) => f.grid.map((p) => f.make(p)));
  return { now: new Date().toISOString(), log, manual: manual(dir), strategies: [...first, ...loadRules(dir)], build, neighbours };
}

function ranking(r: Report): void {
  const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(100 * x).toFixed(1).replace(".", ",")}%`;
  log(`\nDados até ${br(r.dataUntil)} · ${r.attempts} testes feitos · ${r.pending} pendências. Resultados de 2019 a 2022:\n`);
  log(`${"Estratégia".padEnd(30)}${"Família".padEnd(18)}${"Resultado".padStart(11)}${"Por ano".padStart(10)}${"Queda máx.".padStart(12)}  Situação`);
  for (const x of r.rows) {
    log(`${x.label.padEnd(30)}${x.family.padEnd(18)}${pct(x.total).padStart(11)}${pct(x.year).padStart(10)}${pct(-x.drawdown).padStart(12)}  ${x.status}`);
    for (const why of x.reasons) log(`    - ${why}`);
  }
}

async function main(): Promise<number> {
  const { dir } = loadB3Config(process.env);
  const [command, family] = process.argv.slice(2);
  const store = new DailyStore(join(dir, "diario.sqlite"));
  const net = { fetch, sleep, log };
  try {
    switch (command) {
      case "baixar":
        await update(store, { ...net, dir, today: b3Date(Date.now()) });
        return 0;
      case "proventos": {
        const tickers = everLiquid(store);
        const r = await updateEvents(store, tickers, { ...net, today: b3Date(Date.now()) });
        log(`Pronto: ${r.asked} consultas para ${tickers.length} códigos.`);
        return r.left ? 1 : 0;
      }
      case "pendencias": {
        const { series, pending } = linked(store, liquidKeys(store), manual(dir));
        const all = [...series.values()].flat();
        const paid = all.filter((d) => d.cash > 0).length;
        const missing = all.filter((d) => d.missingCash).length;
        for (const p of pending) log(`${p.ticker};${br(p.date)};salto ${p.jump};${p.mark || "sem marca"};${p.why}`);
        log(`\n${pending.length} pendências em ${series.size} ações. Dividendos com valor: ${paid} de ${paid + missing} (${((100 * paid) / Math.max(1, paid + missing)).toFixed(1)}%).`);
        if (pending.length) log(`Para resolver, escreva em ${join(dir, "ajustes.csv")}: codigo;data;fator (fator 1 = não houve desdobramento).`);
        return 0;
      }
      case "conferir": {
        const { series } = linked(store, liquidKeys(store), manual(dir));
        const path = join(dir, "conferencia.csv");
        writeFileSync(path, checklist(series));
        log(`Gravado em ${path}. Compare a coluna "ajustado" com o fechamento do gráfico diário do Profit, com ajuste por proventos ligado.`);
        return 0;
      }
      case "testar":
        ranking(runLab(store, labDeps(dir)));
        return 0;
      case "cofre": {
        if (!family) throw new Error("Diga a família. Exemplo: pnpm b3:lab cofre momento");
        const deps = labDeps(dir);
        log(`O cofre de "${family}" só pode ser aberto UMA vez, e o resultado é definitivo.`);
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        const typed = await rl.question(`Para continuar, digite ${family}: `);
        rl.close();
        if (typed.trim() !== family) {
          log("Nada foi aberto.");
          return 1;
        }
        const v = openVault(store, family, deps);
        log(v.passed ? "● Aprovada no cofre. O próximo passo é acompanhar ao vivo, sem dinheiro." : `○ Reprovada no cofre: ${v.reasons.join("; ")}.`);
        return 0;
      }
      default:
        log(HELP);
        return command ? 1 : 0;
    }
  } finally {
    store.close();
  }
}

main().then(
  (code) => (process.exitCode = code),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  },
);
