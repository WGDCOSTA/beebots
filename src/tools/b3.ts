// B3 command line: the page's password, the comparison with Profit, the data report and the safety copies.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { writeAuth } from "../b3/auth.js";
import { makeCopy, restoreCopy } from "../b3/backup.js";
import { fetchCopy, sendCopy, setCloud } from "../b3/cloud.js";
import { sendTables, tablesSql } from "../b3/cloud-tables.js";
import { b3Date } from "../b3/calendar.js";
import { compareBars, onlySession, parseProfitCsv } from "../b3/compare.js";
import { loadB3Config } from "../b3/config.js";
import { brDate, coverageReport } from "../b3/report.js";
import { B3Store } from "../b3/store.js";
import { assetOf, B3_TZ, rootOf } from "../b3/types.js";

const HELP = `Uso:
  pnpm b3:cli senha                                      cria ou troca a senha da tela
  pnpm b3:cli comparar --arquivo x.csv --ativo WING27    compara com um arquivo de 1 minuto exportado do Profit
  pnpm b3:cli relatorio                                  histórico, atraso, contratos e dados recusados
  pnpm b3:cli copia                                      faz agora a cópia de segurança
  pnpm b3:cli restaurar [--dia 2026-12-28]               traz de volta a última cópia, ou a do dia pedido
  pnpm b3:cli nuvem                                      envia agora a cópia para o seu Supabase
  pnpm b3:cli nuvem-tabelas                              mostra o comando que cria as tabelas no Supabase
  pnpm b3:cli nuvem-chave                                salva o endereço e a chave do Supabase, em um computador novo
  pnpm b3:cli nuvem-baixar                               baixa as cópias do Supabase; depois, use restaurar`;
const PASS_PCT = 99;

/** Reads a line from the terminal without showing it. */
function askHidden(prompt: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error("Abra este comando em uma janela de terminal para digitar a senha.");
  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve) => {
    let line = "";
    const done = (finish: () => void) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      finish();
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return done(() => resolve(line));
        if (ch === "\u0003") return done(() => process.exit(130));
        if (ch === "\u007f" || ch === "\b") line = [...line].slice(0, -1).join("");
        else if (ch >= " ") line += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function setPassword(dir: string): Promise<void> {
  console.log("Senha da tela do Beebots B3. Não use a senha da Clear.");
  const first = await askHidden("Nova senha (mínimo de 8 caracteres): ");
  if (first !== (await askHidden("Repita a senha: "))) throw new Error("As senhas não são iguais. Nada foi alterado.");
  writeAuth(dir, first);
  console.log("Senha gravada. Se o Beebots B3 estiver aberto, feche e abra de novo.");
}

function openStore(dir: string): B3Store {
  const path = join(dir, "b3.sqlite");
  if (!existsSync(path)) throw new Error("Ainda não há dados gravados. Abra o Beebots B3 com o leitor ligado primeiro.");
  return new B3Store(path);
}

/** True when every session in the file matches. */
function compare(dir: string, file: string, symbol: string): boolean {
  const root = rootOf(symbol);
  if (!root) throw new Error(`Não conheço o ativo ${symbol}. Use o código do contrato, como WING27, ou da ação, como PETR4.`);
  const spec = assetOf(root);
  if (!existsSync(file)) throw new Error(`Não encontrei o arquivo ${file}.`);
  const profit = onlySession(spec.kind, parseProfitCsv(readFileSync(file)));
  if (!profit.length) throw new Error("O arquivo não tem candles dentro de um pregão com calendário cadastrado.");
  const store = openStore(dir);
  // Only the stretch the file covers: an export may start in the middle of a session.
  const mt5 = onlySession(spec.kind, store.bars(symbol, profit[0]!.ts, profit.at(-1)!.ts + 1));
  store.close();
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: B3_TZ, hour: "2-digit", minute: "2-digit" });
  let ok = true;
  for (const day of new Set(profit.map((b) => b3Date(b.ts)))) {
    const at = (b: { ts: number }) => b3Date(b.ts) === day;
    const r = compareBars(profit.filter(at), mt5.filter(at), spec.tickSize);
    const pass = r.pct >= PASS_PCT;
    ok &&= pass;
    // Rounded down, so 98.96% never reads as an approved 99.0%.
    const pct = (Math.floor(r.pct * 10) / 10).toFixed(1).replace(".", ",");
    console.log(`${pass ? "APROVADO " : "REPROVADO"} ${brDate(day)} ${symbol}: ${pct}% de ${r.minutes} minutos iguais (só no Profit: ${r.onlyProfit}; só no Beebots: ${r.onlyMt5})`);
    if (r.shiftMin) console.log(`  Horário do Profit ajustado em ${r.shiftMin} min para comparar.`);
    for (const e of r.examples) console.log(`  ${time.format(e.ts)} ${{ o: "abertura", h: "máximo", l: "mínimo", c: "fechamento" }[e.field]}: Profit ${e.profit}, Beebots ${e.mt5}`);
  }
  return ok;
}

/** Nothing is put back under a program that is writing. */
async function closed({ bind, port }: { bind: string; port: number }): Promise<void> {
  if (await fetch(`http://${bind}:${port}/b3/health`).then(() => true, () => false)) throw new Error("O Beebots B3 está aberto. Feche a janela do motor e tente de novo.");
}

async function main(): Promise<number> {
  const cfg = loadB3Config(process.env);
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { arquivo: { type: "string" }, ativo: { type: "string" }, dia: { type: "string" } } });
  switch (positionals[0]) {
    case "senha":
      await setPassword(cfg.dir);
      return 0;
    case "comparar":
      if (!values.arquivo || !values.ativo) throw new Error(HELP);
      return compare(cfg.dir, values.arquivo, values.ativo.toUpperCase()) ? 0 : 1;
    case "relatorio": {
      const store = openStore(cfg.dir);
      console.log(coverageReport(store));
      store.close();
      return 0;
    }
    case "copia":
      makeCopy({ crypto: cfg.cryptoDbs, dir: cfg.dir, dest: cfg.copies.dest, now: Date.now() });
      console.log(`Cópia pronta em ${cfg.copies.dest}.`);
      return 0;
    case "restaurar": {
      await closed(cfg);
      const { date, aside } = restoreCopy({ crypto: cfg.cryptoDbs, dir: cfg.dir, dest: cfg.copies.dest, now: Date.now(), ...(values.dia ? { date: values.dia } : {}) });
      console.log(`Cópia de ${brDate(date)} de volta. O que havia antes ficou em ${aside}.`);
      if (!existsSync(join(cfg.dir, "auth.json"))) console.log("Falta criar a senha da tela: pnpm b3:cli senha");
      return 0;
    }
    case "nuvem": {
      const { sent, bytes } = await sendCopy({ dir: cfg.dir, dest: cfg.copies.dest, now: Date.now() });
      console.log(`Cópia enviada: ${sent} arquivos novos. A nuvem usa ${(bytes / 1024 ** 2).toFixed(1).replace(".", ",")} MB.`);
      const { state, rows } = await sendTables({ dir: cfg.dir, dest: cfg.copies.dest });
      console.log(state === "ok" ? `Tabelas em dia: ${rows} linhas novas ou mudadas.` : `As tabelas ${state === "faltam" ? "ainda não existem" : "são de uma versão anterior"}. Rode no Supabase o comando que está na aba Dados.`);
      return 0;
    }
    case "nuvem-tabelas":
      process.stdout.write(tablesSql());
      return 0;
    case "nuvem-chave": {
      const url = await askHidden("Endereço do projeto (https://….supabase.co): ");
      if (!setCloud(cfg.dir, { url, key: await askHidden("Chave secreta (sb_secret_…): ") })) throw new Error("O endereço ou a chave não parecem certos. Nada foi salvo.");
      console.log("Salvo neste computador.");
      return 0;
    }
    case "nuvem-baixar": {
      await closed(cfg);
      const { files, days } = await fetchCopy({ dir: cfg.dir, dest: cfg.copies.dest });
      console.log(`${files} arquivos baixados para ${cfg.copies.dest}. Dias: ${days.map(brDate).join(", ")}. Agora rode: pnpm b3:cli restaurar --dia ${days[0]}`);
      return 0;
    }
    default:
      console.log(HELP);
      return 1;
  }
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  },
);
