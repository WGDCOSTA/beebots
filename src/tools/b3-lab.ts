// B3 daily lab command line: downloads official data, tests strategies on it and records every attempt.
import { join } from "node:path";
import { b3Date } from "../b3/calendar.js";
import { loadB3Config } from "../b3/config.js";
import { update } from "../b3/daily/download.js";
import { updateEvents } from "../b3/daily/events.js";
import { segments } from "../b3/daily/renames.js";
import { linkedVolumes, universe } from "../b3/daily/universe.js";
import { DailyStore } from "../b3/daily/store.js";

const HELP = `Uso:
  pnpm b3:lab baixar        baixa as cotações diárias da B3 e o CDI (a primeira vez leva cerca de 15 minutos)
  pnpm b3:lab proventos     baixa dividendos, desdobramentos e bonificações (a primeira vez leva cerca de 20 minutos)`;

const log = (s: string) => console.log(s);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Every code, old ones included, of the shares that were ever among the most liquid. */
function everLiquid(store: DailyStore): string[] {
  const sessions = store.sessions();
  const keys = new Set([...universe(linkedVolumes(store, sessions), sessions).values()].flat());
  const parts = segments(store.tickers());
  return [...new Set([...keys].flatMap((k) => parts.get(k)!.map((p) => p.ticker)))].sort();
}

async function main(): Promise<number> {
  const { dir } = loadB3Config(process.env);
  const [command] = process.argv.slice(2);
  const store = new DailyStore(join(dir, "diario.sqlite"));
  const net = { fetch, sleep, log };
  try {
    switch (command) {
      case "baixar":
        await update(store, { ...net, dir, today: b3Date(Date.now()) });
        return 0;
      case "proventos": {
        const tickers = everLiquid(store);
        if (!tickers.length) throw new Error("Ainda não há cotações. Rode primeiro: pnpm b3:lab baixar");
        const r = await updateEvents(store, tickers, { ...net, today: b3Date(Date.now()) });
        log(`Pronto: ${r.asked} consultas para ${tickers.length} códigos.`);
        return r.left ? 1 : 0;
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
