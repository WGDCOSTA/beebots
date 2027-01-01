// The owner's tables in Supabase: what the program keeps in its databases, in rows that can be read and searched there.
// They are a mirror for reading. What brings everything back is the copy of the files (cloud.ts). Rows are only added or
// changed, never deleted. The owner creates the tables by running supabase/tabelas-b3.sql, because the secret key cannot.
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { listCopies } from "./backup.js";
import { askCloud, placeOf, readTables, REFUSED, saveTables, wait, type Filled } from "./cloud.js";
import { STUDIES } from "./studies.js";

const TYPES = { t: "text", i: "bigint", r: "double precision", j: "jsonb" } as const;
interface Column {
  name: string;
  type: (typeof TYPES)[keyof typeof TYPES];
}
interface Table {
  /** In Supabase. */
  name: string;
  /** The database and the table here. */
  file: string;
  table: string;
  key: string[];
  columns: Column[];
}

/** The key first, then "|". */
const LIVE = "version:i asset:t date:t method:t signal_at:i";
const LEARNED = {
  days: "version:i asset:t date:t | written:t body:j",
  corrections: "version:i asset:t date:t noted:t | was:j now:j",
  draws: "version:i asset:t date:t | body:j",
  live_signals: `${LIVE} | body:j`,
  live_results: `${LIVE} | body:j`,
  live_closes: "version:i asset:t date:t end_at:i | delay_ms:i",
  agent_decisions: `${LIVE} | body:j`,
  agent_retired: "version:i method:t | date:t fall:r",
};
const GRAPH = {
  g_nodes: "id:t | type:t label:t props:j created_at:i updated_at:i",
  g_edges: "src:t rel:t dst:t | weight:r props:j count:i updated_at:i",
};
const KEPT: Record<string, Record<string, string>> = {
  b3: {
    instruments: "symbol:t | root:t kind:t point_value:r tick_size:r lot:r expires_at:i limit_low:r limit_high:r updated_ts:i",
    active_contracts: "session_date:t root:t | symbol:t",
    bars_m1: "symbol:t ts:i | o:r h:r l:r c:r vol:r trades:i",
    readings: "asset:t rules:i at:i id:t side:i | date:t symbol:t price:r text:t after1:r after5:r after15:r after30:r",
  },
  sinais: {
    ...LEARNED,
    learn_ideas: "version:i id:t | written:t body:j",
    learn_events: "version:i id:t what:t | written:t body:j",
    learn_days: "version:i id:t date:t | written:t body:j",
    learn_weeks: "version:i week:t | written:t",
  },
  oficina: {
    live_signals: LEARNED.live_signals,
    live_results: LEARNED.live_results,
    live_closes: LEARNED.live_closes,
    agent_decisions: LEARNED.agent_decisions,
    agent_retired: LEARNED.agent_retired,
    strategies: "n:i | root:i version:i recipe:j created_at:i archived_at:i follow_from:t follow_until:t",
    trials: "n:i | root:i recipe:j at:i body:j",
  },
  ouro: {
    bars: "ts:i | o:r h:r l:r c:r",
    decisions: "rule:t signal_at:i | body:j result:j",
    started: "id:i | at:i",
  },
  forex: {
    bars: "pair:t ts:i | o:r h:r l:r c:r",
    decisions: "rule:t pair:t signal_at:i | body:j result:j",
    started: "id:i | at:i",
  },
  indices: { decisions: "market:t signal:t | body:j result:j", started: "id:i | at:i" },
  fora: { points: "instrument:t at:i | price:r", decisions: "date:t | body:j result:j" },
  alertas: {
    notes: "id:i | at:i version:i topic:t body:j prices:j after:j",
    alerts: "id:i | at:i body:j prices:j after:j",
    headlines: "link:t | seen:i at:i topic:t outlet:t title:t",
  },
  pareceres: {
    asks: "id:i | at:i version:i market:t minutes:i price:r cost:r picture:j",
    opinions: "ask:i brain:t | at:i side:i price:r usd:r body:j measured:i after:r",
    signals: "id:i | version:i ask:i brain:t market:t at:i side:i low:r high:r stop:r target:r why:t cost:r until:i closes:i contracts:i accepted:i touchedAt:i touchedPrice:r endAt:i endPrice:r endWhy:t gap:i",
  },
  colmeia: { ...GRAPH, talks: "date:t round:i brain:t | at:i usd:r held:r failed:i body:j", choices: "name:t | value:r" },
  placar: { trades: "id:i | written:i who:t asset:t side:i contracts:i entry:r exit:r at:i stance:t gone:i" },
  jev: {
    votes: "version:i asset:t date:t method:t signalAt:i | at:i side:i entry:r yes:i usd:r held:r state:j body:j",
    choices: "name:t | value:r",
  },
  scalp: {
    attempts: "id:t | created:t",
    period: "id:i | first:t last:t",
    vault: "method:t asset:t | combination:t opened:t verdict:j",
    reports: "source:t | json:j",
    details: "id:t | source:t json:j",
  },
  diario: {
    attempts: "rule_id:t | family:t params:j label:t candidate:i created:t",
    vault: "family:t | rule_id:t opened:t verdict:j",
    report: "id:i | json:j",
    details: "family:t | json:j",
  },
  // One set for the three accounts of the crypto bees: "mode" says which.
  cripto: {
    orders: "mode:t id:i | decision_id:i bee:t ts:i cl_ord_id:t ord_id:t inst_id:t side:t contracts:r reduce_only:i purpose:t state:t error:t",
    fills: "mode:t id:i | order_id:i bee:t ts:i inst_id:t side:t contracts:r px:r notional_usd:r fee_usd:r realised_usd:r",
    funding: "mode:t id:i | bee:t ts:i inst_id:t amount_usd:r bill_id:t",
    caps: "mode:t id:i | ts:i bee:t cap:t detail:t",
    bee_state: "mode:t bee:t | json:j updated_ts:i",
    experiments: "mode:t id:t | bee:t kind:t status:t hypothesis:t primary_metric:t champion_policy_id:t challenger_policy_id:t created_ts:i updated_ts:i started_ts:i ended_ts:i config_json:j result_json:j",
    experiment_events: "mode:t id:i | experiment_id:t ts:i type:t actor:t data_json:j",
    policy_versions: "mode:t id:t | bee:t created_ts:i method:t question_schema_version:t requested_model:t descriptor_json:j",
  },
  colmeia_cripto: GRAPH,
};
/** Too heavy for a free project (each second, each question), public, only of use inside, or never used in that file. They go in the copy of the files. */
export const LEFT_OUT = [
  "b3.hits", "b3.latency_hist", "b3.reader_seq", "b3.rejects", "colmeia.lost",
  "diario.asked", "diario.cash", "diario.cdi", "diario.daily", "diario.splits", "diario.years",
  "oficina.corrections", "oficina.days", "oficina.draws", "oficina.learn_days", "oficina.learn_events", "oficina.learn_ideas", "oficina.learn_weeks",
  "cripto.decision_evaluations", "cripto.decision_outcome_targets", "cripto.decisions", "cripto.equity_snapshots", "cripto.events", "cripto.experiment_outcomes", "cripto.meta", "cripto.reconciliations",
];

const columnsOf = (text: string): Column[] => text.trim().split(/\s+/).filter(Boolean).map((c) => {
  const [name, type] = c.split(":") as [string, keyof typeof TYPES];
  return { name, type: TYPES[type] };
});
function tableOf(name: string, file: string, table: string, text: string): Table {
  const [key, rest] = text.split("|").map(columnsOf) as [Column[], Column[]];
  return { name, file, table, key: key.map((c) => c.name), columns: [...key, ...rest] };
}
const PROGRAM = "programa";
export const TABLES: Table[] = [
  ...Object.entries(KEPT).flatMap(([file, tables]) => Object.entries(tables).map(([table, text]) => tableOf(`${file}_${table}`, file, table, text))),
  tableOf("estudos", PROGRAM, "estudos", "id:t | date:t test:t market:t who:t period:t trades:i won:i net:r currency:t luck:r passed:i"),
];

const MARK = "beebots_tabelas";
/** What the owner reads there without knowing what is inside each row. In Brasília's time. */
const TIME = (x: string) => `to_timestamp(${x} / 1000.0) at time zone 'America/Sao_Paulo'`;
const SIDE = (x: string) => `case ${x} when 1 then 'compra' when -1 then 'venda' end`;
const VIEWS: Record<string, string> = {
  ver_placar: `select ${TIME('"at"')} as quando, who as quem, asset as ativo, ${SIDE("side")} as lado, contracts as contratos, entry as entrada, exit as saida,
  (exit - entry) * side as pontos, (exit - entry) * side * contracts * case asset when 'WIN' then 0.2 else 10 end as reais_bruto
from public.placar_trades where gone is null`,
  ver_votos_do_jev: `select ${TIME('"signalAt"')} as sinal, asset as ativo, method as abelha, ${SIDE("side")} as lado, entry as entrada,
  case yes when 1 then 'entraria' when 0 then 'ficaria de fora' end as voto, usd as custo_usd, version as versao
from public.jev_votes`,
  ver_resultados_das_abelhas: `select ${TIME("signal_at")} as sinal, asset as ativo, method as abelha, (body ->> 'reais')::double precision as reais_1_contrato, body ->> 'why' as motivo
from public.sinais_live_results`,
};

const q = (x: string) => `"${x}"`;
function made(): string {
  const tables = TABLES.map((t) => [
    `create table if not exists public.${q(t.name)} (${t.columns.map((c) => `${q(c.name)} ${c.type}${t.key.includes(c.name) ? " not null" : ""}`).join(", ")}, primary key (${t.key.map(q).join(", ")}));`,
    ...t.columns.filter((c) => !t.key.includes(c.name)).map((c) => `alter table public.${q(t.name)} add column if not exists ${q(c.name)} ${c.type};`),
  ].join("\n"));
  const views = Object.entries(VIEWS).map(([name, sql]) => `create or replace view public.${q(name)} with (security_invoker = true) as\n${sql};`);
  const closed = [...TABLES.map((t) => t.name), MARK].map((n) => `alter table public.${q(n)} enable row level security;\nrevoke all on public.${q(n)} from public, anon, authenticated;\ngrant select, insert, update on public.${q(n)} to service_role;`);
  const hidden = Object.keys(VIEWS).map((n) => `revoke all on public.${q(n)} from public, anon, authenticated;\ngrant select on public.${q(n)} to service_role;`);
  return [`create table if not exists public.${MARK} (one boolean primary key default true check (one), id uuid not null default gen_random_uuid(), version text not null);`, ...tables, ...views, ...closed, ...hidden].join("\n\n");
}
const BODY = made();
export const TABLES_VERSION = createHash("sha256").update(BODY).digest("hex").slice(0, 12);
/** Locks over Supabase's own defaults. Out of BODY: tables made before them go on working, and need no new run. */
const LOCKS = `-- O programa nunca apaga: nem a chave secreta pode.
revoke delete, truncate, trigger on ${[...TABLES.map((t) => t.name), MARK].map((n) => `public.${q(n)}`).join(", ")} from service_role;
-- O que for criado depois também nasce fechado para as chaves públicas.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;`;
/** May be run again at any time: it adds what is missing and takes nothing out. */
export const tablesSql = (): string => `-- Tabelas do Beebots B3 no Supabase. Cole tudo no SQL Editor do projeto e aperte Run.
-- Pode rodar de novo quando o programa pedir: só acrescenta o que falta, não apaga nada.
-- Feito por src/b3/cloud-tables.ts (pnpm b3:cli nuvem-tabelas). Não mude à mão.
begin;

${BODY}

${LOCKS}

insert into public.${MARK} (version) values ('${TABLES_VERSION}') on conflict (one) do update set version = excluded.version;
notify pgrst, 'reload schema';
commit;
`;

type Value = string | number | null | object;
type Row = Record<string, Value>;
const MOST_ROWS = 500;
const MOST_CHARS = 1_000_000;

/** Postgres does not take the character zero, neither in a text nor inside a JSON. */
const clean = (x: string) => x.replaceAll("\u0000", "");
function valueOf(x: unknown, type: Column["type"]): Value {
  if (x === null || x === undefined) return null;
  if (type === "bigint") return Math.round(Number(x));
  if (type === "double precision") return Number(x);
  const text = clean(String(x));
  if (type === "text") return text;
  try {
    return JSON.parse(text.replaceAll(/(?<!\\)((?:\\\\)*)\\u0000/g, "$1")) as Value;
  } catch {
    return text;
  }
}

/** The rows of a table of the copy, in the order of the key, so that the pieces come out the same each time. */
function* rowsOf(path: string, t: Table, mode: string | null): Generator<Row> {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const there = new Set(db.prepare(`PRAGMA table_info(${q(t.table)})`).all().map((c) => String(c.name)));
    if (!there.size) return;
    const own = t.columns.filter((c) => there.has(c.name));
    const order = t.key.filter((k) => there.has(k)).map(q).join(", ");
    for (const r of db.prepare(`SELECT ${own.map((c) => q(c.name)).join(", ")} FROM ${q(t.table)} ORDER BY ${order}`).iterate() as Iterable<Record<string, unknown>>)
      yield Object.fromEntries(t.columns.map((c) => [c.name, c.name === "mode" && mode ? mode : valueOf(r[c.name], c.type)]));
  } finally {
    db.close();
  }
}
function* piecesOf(rows: Iterable<Row>): Generator<Row[]> {
  let [piece, size]: [Row[], number] = [[], 0];
  for (const r of rows) {
    const n = JSON.stringify(r).length;
    if (piece.length && (piece.length === MOST_ROWS || size + n > MOST_CHARS)) {
      yield piece;
      [piece, size] = [[], 0];
    }
    piece.push(r);
    size += n;
  }
  if (piece.length) yield piece;
}

interface Source {
  id: string;
  table: Table;
  rows: () => Iterable<Row>;
}
function sourcesOf(dest: string, date: string): Source[] {
  const files = join(dest, "arquivos");
  const crypto = existsSync(join(files, "cripto")) ? readdirSync(join(files, "cripto")).filter((f) => f.endsWith(".sqlite")).sort() : [];
  const from = (t: Table): Array<{ path: string; mode: string | null }> => {
    if (t.file === "cripto") return crypto.filter((f) => f !== "hive-mind.sqlite").map((f) => ({ path: join(files, "cripto", f), mode: basename(f, ".sqlite").replace(/^bees-/, "") }));
    if (t.file === "colmeia_cripto") return crypto.filter((f) => f === "hive-mind.sqlite").map((f) => ({ path: join(files, "cripto", f), mode: null }));
    return [join(dest, "dias", date, `${t.file}.sqlite`), join(files, `${t.file}.sqlite`)].filter((f) => existsSync(f)).slice(0, 1).map((path) => ({ path, mode: null }));
  };
  return TABLES.flatMap((table): Source[] =>
    table.file === PROGRAM
      ? [{ id: table.name, table, rows: () => STUDIES.map((s) => ({ ...s, passed: Number(s.passed) })) }]
      : from(table).map(({ path, mode }) => ({ id: mode ? `${table.name} ${mode}` : table.name, table, rows: () => rowsOf(path, table, mode) })),
  );
}

interface Tools {
  dir: string;
  dest: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}
async function refuse(r: Response, what: string): Promise<never> {
  if (r.status === 401) throw new Error(REFUSED);
  const said = (await r.json().catch(() => null)) as { code?: unknown } | null;
  throw new Error(`O Supabase recusou ${what} (${typeof said?.code === "string" ? said.code.slice(0, 20) : r.status}). A cópia dos arquivos não depende disto.`);
}

/** Fills the tables from the newest copy with what is not there yet. `rows`: how many went. */
export async function sendTables({ dir, dest, fetch: f = fetch, sleep = wait, now = Date.now }: Tools): Promise<{ state: Filled["state"]; rows: number }> {
  const [place, copy] = [placeOf(dir), listCopies(dest)[0]];
  if (!copy) throw new Error("Ainda não há cópia para enviar.");
  const tools = { fetch: f, sleep };
  const before = readTables(dir);
  const keep = (state: Filled["state"], id: string, sent: Filled["sent"], upTo: number) => saveTables(dir, { url: place.url, made: id, state, at: now(), copy: upTo, sent });

  const r = await askCloud(place, tools, "GET", `rest/v1/${MARK}?select=id,version`);
  if (!r.ok && r.status !== 404) return refuse(r, "a leitura das tabelas");
  const mark = r.ok ? ((await r.json()) as Array<{ id: string; version: string }>)[0] : undefined;
  if (mark?.version !== TABLES_VERSION) {
    const state = mark ? "antigas" : "faltam";
    keep(state, mark?.id ?? "", mark && before?.made === mark.id ? before.sent : {}, copy.at);
    return { state, rows: 0 };
  }

  // Tables made again are empty: what was known of them does not count.
  const sent: Filled["sent"] = before?.made === mark.id ? { ...before.sent } : {};
  let rows = 0;
  for (const s of sourcesOf(dest, copy.date)) {
    const known = new Set(sent[s.id]);
    const hashes: string[] = [];
    let changed = 0;
    for (const piece of piecesOf(s.rows())) {
      const hash = createHash("sha256").update(JSON.stringify(piece)).digest("hex").slice(0, 16);
      if (!known.has(hash)) {
        const put = await askCloud(place, tools, "POST", `rest/v1/${s.table.name}?on_conflict=${s.table.key.map(encodeURIComponent).join(",")}`, piece, { prefer: "resolution=merge-duplicates,return=minimal" });
        if (!put.ok) return refuse(put, `as linhas de ${s.table.name}`);
        await put.arrayBuffer();
        changed += piece.length;
      }
      hashes.push(hash);
    }
    rows += changed;
    sent[s.id] = hashes;
    // What went is not sent again if the next table fails.
    if (changed) keep("ok", mark.id, sent, before?.copy ?? 0);
  }
  keep("ok", mark.id, sent, copy.at);
  return { state: "ok", rows };
}
