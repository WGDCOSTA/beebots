// Scalper's lab command line: collects B3's trades, tests short-term methods on them and records every attempt.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { makeCopy } from "../b3/backup.js";
import { Phone } from "../b3/phone.js";
import { loadB3Config } from "../b3/config.js";
import { suggestionsOf } from "../b3/hive/ideas.js";
import { DiaryStore } from "../b3/scalp/diary-store.js";
import { diaryReport, diarySummary, updateDiary } from "../b3/scalp/diary.js";
import { collect, type Asset } from "../b3/scalp/download.js";
import { approveAll, checklist, fromStore, historyCheck, openVault, screenAll, targetName, type ScalpReport } from "../b3/scalp/lab.js";
import { LearnStore } from "../b3/scalp/learn-store.js";
import { learn } from "../b3/scalp/learn.js";
import { LiveStore } from "../b3/scalp/live-store.js";
import { collectOld } from "../b3/scalp/old.js";
import { refreshNews } from "../b3/scalp/news.js";
import { ScalpStore } from "../b3/scalp/store.js";
import { B3Store } from "../b3/store.js";

const HELP = `Uso:
  pnpm b3:scalp baixar                   guarda os negócios do mini índice e do mini dólar que a B3 ainda tem no ar
                                         (a B3 só mantém cerca de um mês)
  pnpm b3:scalp diario                   o mesmo que baixar, e depois anota o que as regras teriam feito nos dias novos
                                         (rode este toda noite, depois das 21h)
  pnpm b3:scalp antigos                  guarda candles de 2017 a 2023, para reprovar o que perdeu nesses anos (uma vez só)
  pnpm b3:scalp testar                   testa os métodos com esses negócios; só reprova ou marca como promissor
  pnpm b3:scalp sortear                  grava 5 operações em data/b3/scalp-conferencia.csv, para conferir no Profit
  pnpm b3:scalp historico                confere se os 12 meses de candles do leitor estão completos
  pnpm b3:scalp aprovar                  testa com 12 meses de candles do leitor; o cofre fica de fora
  pnpm b3:scalp cofre <método> <ativo>   prova final; só pode ser feita uma vez por método e ativo`;

const log = (s: string) => console.log(s);
const br = (iso: string) => iso.split("-").reverse().join("/");
const reais = (x: number) => `${x < 0 ? "−" : "+"}R$ ${Math.abs(x).toFixed(2).replace(".", ",")}`;
const pct = (x: number) => `${Math.round(100 * x)}%`;

function table(r: ScalpReport): void {
  log(`\n${r.source === "negocios" ? "Negócios" : "Candles"} de ${br(r.from)} a ${br(r.until)} · ${r.sessions} pregões · ${r.attempts} testes feitos. 1 contrato, já com custos e antes do imposto.\nO melhor teste de cada método em cada ativo. Todos os ${r.rows.length} estão na aba Scalper.\n`);
  log(`${"Ativo".padEnd(6)}${"Método".padEnd(47)}${"Tempo".padEnd(7)}${"Saída".padEnd(16)}${"Oper.".padStart(6)}${"Acerto".padStart(8)}${"Empata em".padStart(11)}${"Por oper.".padStart(13)}${"Total".padStart(15)}${"Anos antigos".padStart(15)}  Situação`);
  // The best come first: a method's first row is its best.
  for (const x of r.rows.filter((x, i) => r.rows.findIndex((y) => y.method === x.method && y.asset === x.asset) === i)) {
    const s = x.stats;
    log(`${x.asset.padEnd(6)}${x.name.padEnd(47)}${`${x.minutes}m`.padEnd(7)}${targetName(x.target).padEnd(16)}${String(s.trades).padStart(6)}${pct(s.hit).padStart(8)}${pct(s.breakEven).padStart(11)}${reais(s.perTrade).padStart(13)}${reais(s.total).padStart(15)}${(x.old?.trades ? reais(x.old.perTrade) : "-").padStart(15)}  ${x.status}`);
  }
}

async function main(): Promise<number> {
  const { dir, copies, cryptoDbs } = loadB3Config(process.env);
  const [command, method, typedAsset] = process.argv.slice(2);
  const store = new ScalpStore(join(dir, "scalp.sqlite"));
  const now = new Date().toISOString();
  const live = join(dir, "b3.sqlite");
  const candles = () => {
    if (!existsSync(live)) throw new Error("Ainda não há candles guardados. Ligue o programa e o leitor primeiro: pnpm b3");
    return fromStore(new B3Store(live));
  };
  const bring = async () => {
    const r = await collect({ fetch, log, sleep: (ms) => new Promise((ok) => setTimeout(ok, ms)), dir, now: Date.now() });
    log(`Pronto: ${r.saved} arquivos novos.${r.pending.length ? ` Faltam: ${r.pending.join(", ")}. Rode de novo amanhã.` : ""}`);
  };
  /** The bees' own learning. It changes nothing that was written, and without it the team stays as it is. */
  const study = async (file: string, diary: DiaryStore, minutes: ReturnType<typeof candles> | null) => {
    const team = new LiveStore(file);
    const book = new LearnStore(file);
    try {
      log("\nO que as abelhas aprenderam:");
      let suggested: ReturnType<typeof suggestionsOf> = [];
      try {
        suggested = suggestionsOf(join(dir, "colmeia.sqlite"));
      } catch (err) {
        log(`As sugestões da conversa não foram lidas: ${err instanceof Error ? err.message : String(err)}`);
      }
      const said = learn({ suggested, dir, diary: diary.days(), store: book, candles: minutes, retired: team.retired().map((r) => r.method), hidden: store.vaultPeriod()?.to ?? null, now: Date.now(), log });
      for (const line of said.length ? said : ["Nada mudou hoje."]) log(`- ${line}`);
      if (said.length) await new Phone({ dir, fetch }).send({ title: "Beebots B3: o que as abelhas aprenderam", message: said.join("\n").slice(0, 1500) });
    } finally {
      book.close();
      team.stop();
    }
  };
  try {
    switch (command) {
      case "baixar":
        await bring();
        return 0;
      case "diario": {
        let refused = false;
        try {
          await bring();
        } catch (err) {
          // What is already here can be written down all the same.
          refused = true;
          log(err instanceof Error ? err.message : String(err));
        }
        try {
          await refreshNews({ dir, fetch, now: Date.now() });
        } catch (err) {
          log(`As datas de notícias do IBGE não foram atualizadas: ${err instanceof Error ? err.message : String(err)}`);
        }
        const file = join(dir, "sinais.sqlite");
        const diary = new DiaryStore(file);
        try {
          const minutes = existsSync(live) ? candles() : null;
          const { waiting } = updateDiary({ dir, store: diary, candles: minutes, now: Date.now(), log });
          for (const line of diarySummary(diaryReport(diary, store.report("negocios")), waiting)) log(line);
          try {
            await study(file, diary, minutes);
          } catch (err) {
            log(`O aprendizado falhou, e o time segue com as mesmas regras: ${err instanceof Error ? err.message : String(err)}`);
          }
        } finally {
          diary.close();
        }
        try {
          makeCopy({ crypto: cryptoDbs, dir, dest: copies.dest, now: Date.now() });
          log(`Cópia de segurança pronta em ${copies.dest}.`);
        } catch (err) {
          log(`A cópia de segurança falhou: ${err instanceof Error ? err.message : String(err)}`);
          return 1;
        }
        return refused ? 1 : 0;
      }
      case "antigos": {
        const r = await collectOld({ fetch, log, sleep: (ms) => new Promise((ok) => setTimeout(ok, ms)), dir });
        log(`Pronto: ${r.saved} arquivos novos.${r.missing.length ? ` Faltam ${r.missing.length}; rode de novo mais tarde.` : " Agora rode: pnpm b3:scalp testar"}`);
        return r.missing.length ? 1 : 0;
      }
      case "testar":
        table(screenAll({ dir, store, log, now }));
        return 0;
      case "sortear": {
        const path = join(dir, "scalp-conferencia.csv");
        writeFileSync(path, checklist(store, 5));
        log(`Gravado em ${path}. Procure cada horário no gráfico do Profit. O preço de entrada já inclui 2 variações contra, e o de saída, 1 (menos no alvo).`);
        return 0;
      }
      case "historico": {
        const { ok, lines } = historyCheck({ store, candles: candles() });
        for (const line of lines) log(line);
        log(ok ? "Tudo pronto. Agora rode: pnpm b3:scalp aprovar" : "Ainda não dá para aprovar. Veja docs/B3_HISTORICO.md.");
        return ok ? 0 : 1;
      }
      case "aprovar":
        table(approveAll({ store, log, now, candles: candles() }));
        return 0;
      case "cofre": {
        const asset = typedAsset?.toUpperCase();
        if (!method || (asset !== "WIN" && asset !== "WDO")) throw new Error("Diga o método e o ativo. Exemplo: pnpm b3:scalp cofre 9.1 WIN");
        log(`O cofre de "${method}" em ${asset} só pode ser aberto UMA vez, e o resultado é definitivo.`);
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        const typed = await rl.question(`Para continuar, digite ${method}: `);
        rl.close();
        if (typed.trim() !== method) {
          log("Nada foi aberto.");
          return 1;
        }
        const v = openVault(method, asset satisfies Asset, { store, log, now, candles: candles() });
        log(v.passed ? "● Aprovado no cofre. O próximo passo é acompanhar ao vivo, sem dinheiro." : `○ Reprovado no cofre: ${v.reasons.join("; ")}.`);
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
