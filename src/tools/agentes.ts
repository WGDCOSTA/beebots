// The board that lets any agent, of any model, work on this project with others: who holds which task, which files each
// one touches and where the last one stopped. There is no server: each task is a file in docs/agents/tarefas, and a task
// is held by the branch that says so on GitHub. Guide: docs/agents/README.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const DIR = "docs/agents/tarefas";
const MAIN = "origin/main";
const STALE_H = 24;
const STATES = ["aberta", "em andamento", "pronta"] as const;
type State = (typeof STATES)[number];

const HELP = `Uso:
  pnpm agentes                       quem está em quê, o que está aberto e onde parou
  pnpm agentes nova ID --titulo "..." --area src/x/,test/x.test.ts [--objetivo "..."] [--espera "..."]
  pnpm agentes pegar ID --agente NOME [--combinado OUTRA] [--assumir]
  pnpm agentes salvar ID --parou "..." --proximo "..." [--feito "..."] [--area ...] [--espera "..."]
  pnpm agentes soltar ID --parou "..." --proximo "..."    devolve a tarefa para outro agente continuar
  pnpm agentes pronta ID --feito "..."                    terminou; os arquivos ficam livres quando entrar no main
  pnpm agentes conferir                                   procura trabalho cruzado, antes de cada envio`;

export interface Task {
  id: string;
  title: string;
  state: State;
  /** Folders end in "/". */
  area: string[];
  agent?: string;
  branch?: string;
  /** When this agent took it: between two claims, the first one keeps it. */
  taken?: string;
  updated?: string;
  /** Other tasks allowed to touch the same files. */
  agreed?: string[];
  /** The branch this task was taken over from. */
  from?: string;
  /** What only someone else can do, usually the owner. */
  waits?: string;
  /** The sections, from the first "## " on. */
  body?: string;
}

const FIELDS = { state: "Situação", agent: "Agente", branch: "Ramo", taken: "Pega em", updated: "Atualizada em", area: "Área", agreed: "Combinado com", from: "Assumida de", waits: "Espera" } as const;
const SECTIONS = ["Objetivo", "Feito", "Onde parou", "Próximo passo"] as const;
const NEW_BODY = SECTIONS.map((s) => `## ${s}\n\n—\n`).join("\n");
const list = (s: string | undefined) => (s ?? "").split(",").map((x) => x.trim().replaceAll("`", "")).filter(Boolean);

export function parseTask(id: string, text: string): Task {
  // md-linker may put its marks at the top of any document.
  const clean = text.replaceAll("\r\n", "\n").replace(/^---\n[\s\S]*?\n---\n/, "");
  const cut = clean.search(/^## /m);
  const head = cut < 0 ? clean : clean.slice(0, cut);
  const get = (label: string) => new RegExp(`^- ${label}:[ \\t]*(.+)$`, "m").exec(head)?.[1]?.trim();
  return {
    id,
    title: /^# (.+)$/m.exec(head)?.[1]?.trim() ?? "",
    state: get(FIELDS.state) as State,
    area: list(get(FIELDS.area)),
    agent: get(FIELDS.agent),
    branch: get(FIELDS.branch),
    taken: get(FIELDS.taken),
    updated: get(FIELDS.updated),
    agreed: list(get(FIELDS.agreed)),
    from: get(FIELDS.from),
    waits: get(FIELDS.waits),
    body: cut < 0 ? undefined : `${clean.slice(cut).trimEnd()}\n`,
  };
}

export function writeTask(t: Task): string {
  const value = (k: keyof typeof FIELDS) => (k === "area" ? t.area.map((a) => `\`${a}\``).join(", ") : k === "agreed" ? t.agreed?.join(", ") : t[k]);
  const lines = (Object.keys(FIELDS) as (keyof typeof FIELDS)[]).flatMap((k) => (value(k) ? [`- ${FIELDS[k]}: ${value(k)}`] : []));
  return `# ${t.title}\n\n${lines.join("\n")}\n\n${(t.body ?? NEW_BODY).trimEnd()}\n`;
}

export function problemsOf(t: Task): string[] {
  const out: string[] = [];
  if (!t.title) out.push("falta o título");
  if (!STATES.includes(t.state)) out.push(`situação desconhecida: ${t.state}`);
  if (!t.area.length) out.push("falta a área");
  if (t.state !== "aberta") for (const k of ["agent", "branch", "taken", "updated"] as const) if (!t[k]) out.push(`falta "${FIELDS[k]}"`);
  for (const k of ["taken", "updated"] as const) if (t[k] && Number.isNaN(Date.parse(t[k]))) out.push(`data ilegível em "${FIELDS[k]}"`);
  for (const s of SECTIONS) if (!section(t, s)) out.push(`falta a parte "${s}"`);
  return out;
}

const sectionRe = (name: string) => new RegExp(`(^## ${name}\\n)([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m");
const section = (t: Task, name: string) => sectionRe(name).exec(t.body ?? "")?.[2]?.trim() ?? "";
function withSection(t: Task, name: string, text: string): Task {
  const body = t.body ?? NEW_BODY;
  const block = `## ${name}\n\n${text.trim()}\n`;
  return { ...t, body: sectionRe(name).test(body) ? body.replace(sectionRe(name), () => `${block}\n`) : `${body.trimEnd()}\n\n${block}` };
}

/** Whether one path is the other, or holds it. */
export function overlap(a: string, b: string): boolean {
  const [x, y] = [a.replace(/\/$/, ""), b.replace(/\/$/, "")];
  return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
}
const ignored = (f: string) => f.startsWith("docs/agents/") || f.startsWith(".md-linker/");
/** Git joins texts well enough: two agents on one document get a warning, not a stop. */
const isDoc = (f: string) => f.startsWith("docs/") || f.endsWith(".md");
/** The paths both touch, each one by its most exact name. */
function shared(a: string[], b: string[]): string[] {
  const out = new Set<string>();
  for (const x of a) for (const y of b) if (!ignored(x) && !ignored(y) && overlap(x, y)) out.add(x.length >= y.length ? x : y);
  return [...out].sort();
}

interface Claim { task: Task; files: string[]; stale: boolean }
interface Board {
  mine: string;
  /** Changed in this branch since it left main. */
  changed: string[];
  /** The newest version of each task, wherever it is. */
  tasks: Map<string, Task>;
  /** Tasks being done, or done and not yet in main. First come, first served. */
  claims: Claim[];
  /** Branches with work that main does not have. */
  live: Set<string>;
  /** Branches that already carry everything done here: this agent handed its work over. */
  heirs: Set<string>;
}
interface Ctx { cwd: string; now: Date; print: (line: string) => void }
class Stop extends Error {}

const git = (c: Ctx, ...args: string[]) => execFileSync("git", args, { cwd: c.cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26 }).trim();
const tryGit = (c: Ctx, ...args: string[]) => {
  try {
    return git(c, ...args);
  } catch {
    return null;
  }
};
const lines = (s: string | null) => (s ? s.split("\n").filter(Boolean) : []);
const pathOf = (id: string) => `${DIR}/${id}.md`;
const idOf = (file: string) => (file.startsWith(`${DIR}/`) && file.endsWith(".md") ? file.slice(DIR.length + 1, -3) : null);
const local = (c: Ctx, id: string) => (existsSync(join(c.cwd, pathOf(id))) ? parseTask(id, readFileSync(join(c.cwd, pathOf(id)), "utf8")) : undefined);

function fetch(c: Ctx): boolean {
  return tryGit(c, "fetch", "-q", "--prune", "origin", "+refs/heads/*:refs/remotes/origin/*") !== null;
}

function readBoard(c: Ctx): Board {
  if (tryGit(c, "rev-parse", "-q", "--verify", MAIN) === null) throw new Stop("Não achei o main do GitHub. Confira a internet e o endereço com: git remote -v");
  const mine = git(c, "branch", "--show-current");
  const live = new Set<string>();
  const files = new Map<string, string[]>();
  const heirs = new Set<string>();
  const tips = new Map<string, number>();
  const all: Task[] = [];
  const at = (ref: string, names: string[]) => names.flatMap((f) => {
    const id = idOf(f);
    const text = id && tryGit(c, "show", `${ref}:${f}`);
    return id && text ? [parseTask(id, text)] : [];
  });
  const since = (ref: string) => lines(tryGit(c, "diff", "--name-only", `${MAIN}...${ref}`) ?? tryGit(c, "diff", "--name-only", MAIN, ref));

  const pending = lines(tryGit(c, "diff", "--name-only", "HEAD")).filter((f) => !isDoc(f));
  const sent = !pending.length && tryGit(c, "merge-base", "--is-ancestor", "HEAD", MAIN) === null;
  const inMain = at(MAIN, lines(tryGit(c, "ls-tree", "-r", "--name-only", MAIN, `${DIR}/`)));
  all.push(...inMain);
  for (const row of lines(git(c, "for-each-ref", "--format=%(refname:lstrip=3) %(committerdate:unix)", "refs/remotes/origin"))) {
    const [branch, unix] = row.split(" ") as [string, string];
    tips.set(branch, Number(unix) * 1000);
    if (branch === "HEAD" || branch === "main" || tryGit(c, "merge-base", "--is-ancestor", `origin/${branch}`, MAIN) !== null) continue;
    live.add(branch);
    if (branch === mine) continue;
    if (sent && tryGit(c, "merge-base", "--is-ancestor", "HEAD", `origin/${branch}`) !== null) heirs.add(branch);
    const names = since(`origin/${branch}`);
    files.set(branch, names);
    // A branch speaks for its own tasks and for those nobody took yet; the others in it are copies.
    all.push(...at(`origin/${branch}`, names).filter((t) => !t.branch || t.branch === branch));
  }
  const changed = mine === "main" ? pending : [...new Set([...since("HEAD"), ...pending])];
  files.set(mine, changed);
  const here = existsSync(join(c.cwd, DIR)) ? readdirSync(join(c.cwd, DIR)).filter((f) => f.endsWith(".md")).map((f) => local(c, f.slice(0, -3))!) : [];
  all.push(...here.filter((t) => t.branch === mine || !all.some((x) => x.id === t.id)));

  const time = (t: Task) => Date.parse(t.updated ?? "") || 0;
  const tasks = new Map<string, Task>();
  for (const t of all) if (!tasks.has(t.id) || time(t) >= time(tasks.get(t.id)!)) tasks.set(t.id, t);
  const claims = new Map<string, Claim>();
  for (const t of all) {
    const finished = inMain.find((x) => x.id === t.id && x.state === "pronta");
    const key = `${t.id} ${t.branch}`;
    if (!t.branch || !t.taken || (finished && time(finished) >= time(t))) continue;
    if (claims.has(key) && time(claims.get(key)!.task) > time(t)) continue;
    const quiet = c.now.getTime() - Math.max(time(t), tips.get(t.branch) ?? 0);
    claims.set(key, { task: t, files: files.get(t.branch) ?? [], stale: t.state === "em andamento" && quiet > STALE_H * 3_600_000 });
  }
  const kept = [...claims.values()].filter((x) => x.task.state !== "aberta");
  return {
    mine, changed, tasks, live, heirs,
    claims: kept
      .filter((x) => !kept.some((y) => y.task.id === x.task.id && y.task.from === x.task.branch))
      .sort((a, b) => (a.task.taken! < b.task.taken! ? -1 : a.task.taken! > b.task.taken! ? 1 : a.task.branch! < b.task.branch! ? -1 : 1)),
  };
}

const who = (t: Task) => `${t.agent}, no ramo ${t.branch}`;
function ago(c: Ctx, iso: string | undefined): string {
  const h = Math.round((c.now.getTime() - Date.parse(iso ?? "")) / 3_600_000);
  return Number.isNaN(h) ? "sem data" : h < 1 ? "agora há pouco" : h < 48 ? `há ${h} h` : `há ${Math.round(h / 24)} dias`;
}

/** What this branch crosses with the others. Errors stop the work; warnings only tell. */
function crossings(b: Board): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const own = b.claims.filter((x) => x.task.branch === b.mine);
  const others = b.claims.filter((x) => x.task.branch !== b.mine);
  const declared = [...b.tasks.values()].some((t) => t.branch === b.mine || b.heirs.has(t.branch!));
  if (!declared && b.changed.some((f) => !ignored(f)))
    errors.push(`Este ramo muda arquivos e não tem tarefa. Use: pnpm agentes pegar ID --agente NOME (ou crie uma com "nova").`);
  for (const [id, t] of b.tasks) if (t.from === b.mine && t.branch !== b.mine) errors.push(`A tarefa "${id}" foi assumida por ${who(t)}. Pare e combine com o dono.`);
  for (const me of own) {
    for (const o of others.filter((x) => x.task.id === me.task.id)) {
      const first = b.claims.indexOf(me) < b.claims.indexOf(o);
      (first ? warnings : errors).push(`A tarefa "${o.task.id}" também foi pega por ${who(o.task)}. ${first ? "Você pegou primeiro: ele deve soltar." : "Ele pegou primeiro: solte a sua."}`);
    }
  }
  const mineFirst = own[0] ? b.claims.indexOf(own[0]) : Infinity;
  const footprint = [...own.flatMap((x) => x.task.area), ...b.changed];
  for (const o of others) {
    if (own.some((x) => x.task.id === o.task.id) || b.heirs.has(o.task.branch!)) continue;
    const both = shared(footprint, [...o.task.area, ...o.files]);
    const code = both.filter((f) => !isDoc(f));
    const agreed = own.some((x) => x.task.agreed?.includes(o.task.id) || o.task.agreed?.includes(x.task.id));
    const say = (f: string[]) => `"${o.task.id}" (${who(o.task)}) também mexe em: ${f.slice(0, 8).join(", ")}${f.length > 8 ? ` e mais ${f.length - 8}` : ""}`;
    if (code.length && !agreed && !o.stale && b.claims.indexOf(o) < mineFirst) errors.push(say(code));
    else if (both.length) warnings.push(say(both));
  }
  return { errors, warnings };
}

/** Saves one task file in a commit of its own, without touching what else is ready to be committed, and sends the branch. */
function save(c: Ctx, t: Task, message: string): boolean {
  const file = join(c.cwd, pathOf(t.id));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, writeTask(t));
  git(c, "add", "--", pathOf(t.id));
  if (tryGit(c, "diff", "--quiet", "HEAD", "--", pathOf(t.id)) === null) git(c, "commit", "-q", "--no-verify", "-m", message, "--only", "--", pathOf(t.id));
  return tryGit(c, "push", "-q", "--no-verify", "-u", "origin", `HEAD:refs/heads/${git(c, "branch", "--show-current")}`) !== null;
}

function needBranch(c: Ctx): string {
  const branch = git(c, "branch", "--show-current");
  if (!branch || branch === "main") throw new Stop("Ninguém trabalha direto no main. Crie um ramo antes: git switch -c NOME");
  return branch;
}
function needFetch(c: Ctx): void {
  if (!fetch(c)) throw new Stop("Não consegui ler o GitHub, então não sei o que os outros estão fazendo. Nada foi mudado.");
}
function needId(id: string | undefined): string {
  if (!id || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Stop("O ID usa só letras minúsculas sem acento, números e hífens, como: alerta-de-noticia");
  return id;
}

/** Git runs this before every push, so a forgotten check is still made. */
function installHook(c: Ctx): void {
  const hook = join(c.cwd, git(c, "rev-parse", "--git-path", "hooks/pre-push"));
  if (existsSync(hook)) return;
  mkdirSync(dirname(hook), { recursive: true });
  writeFileSync(hook, "#!/bin/sh\n# Escrito por: pnpm agentes pegar\n[ -d node_modules ] || exit 0\nexec pnpm -s agentes conferir\n", { mode: 0o755 });
}

function take(c: Ctx, id: string, o: Options): number {
  const mine = needBranch(c);
  if (!o.agente) throw new Stop("Diga quem é você: --agente \"Codex\"");
  needFetch(c);
  const b = readBoard(c);
  const t = b.tasks.get(id);
  if (!t) throw new Stop(`Não existe a tarefa "${id}". Veja a lista com: pnpm agentes`);
  if (t.state === "pronta") throw new Stop(`A tarefa "${id}" já está pronta (${who(t)}). Para mais trabalho, crie outra com "nova".`);
  const holder = b.claims.find((x) => x.task.id === id && (x.task.branch !== mine || x.task.agent !== o.agente));
  if (holder && !(holder.stale && o.assumir))
    throw new Stop(`A tarefa "${id}" está com ${who(holder.task)}, atualizada ${ago(c, holder.task.updated)}.${holder.stale ? " Parou de dar notícia. Se o dono concordar, repita com --assumir." : " Escolha outra."}`);
  const source = t.branch && t.branch !== mine && b.live.has(t.branch) ? t.branch : null;
  if (source && tryGit(c, "merge-base", "--is-ancestor", `origin/${source}`, "HEAD") === null)
    throw new Stop(`O trabalho já feito está no ramo ${source}. Traga antes de continuar: git merge origin/${source}`);
  const iso = c.now.toISOString();
  const again = t.branch === mine && t.state === "em andamento";
  const next: Task = {
    ...t, state: "em andamento", agent: o.agente, branch: mine, updated: iso,
    taken: again ? t.taken : iso,
    from: holder && holder.task.branch !== mine ? holder.task.branch : again ? t.from : undefined,
    agreed: [...new Set([...(t.agreed ?? []), ...list(o.combinado)])],
  };
  // Asked as if it were already mine, so that a crossing shows before anything is written.
  const wouldBe = { ...b, tasks: new Map(b.tasks).set(id, next), claims: [...b.claims.filter((x) => x.task.id !== id), { task: next, files: b.changed, stale: false }] };
  const before = crossings(wouldBe).errors;
  if (before.length) throw new Stop(`${before.join("\n")}\nEscolha outra tarefa. Se os dois agentes combinaram quem mexe em quê, repita com --combinado OUTRA.`);

  const old = local(c, id);
  const head = git(c, "rev-parse", "HEAD");
  if (!save(c, next, `agentes: ${o.agente} pegou ${id}`)) {
    if (git(c, "rev-parse", "HEAD") !== head) git(c, "reset", "-q", "--soft", "HEAD~1");
    git(c, "reset", "-q", "--", pathOf(id));
    if (old) git(c, "checkout", "-q", "--", pathOf(id));
    else rmSync(join(c.cwd, pathOf(id)));
    throw new Stop(`Não consegui enviar ao GitHub: a tarefa "${id}" não foi reservada, e nada foi mudado.`);
  }
  // Another agent may have taken it in these seconds: both look again, and the first one keeps it.
  needFetch(c);
  const after = crossings(readBoard(c));
  if (after.errors.length) {
    save(c, { ...next, state: "aberta", branch: t.branch, agent: t.agent, taken: t.taken, from: t.from }, `agentes: ${o.agente} soltou ${id}`);
    throw new Stop(`${after.errors.join("\n")}\nOutro agente chegou primeiro: soltei a tarefa.`);
  }
  installHook(c);
  c.print(`Tarefa "${id}" reservada para ${o.agente} no ramo ${mine}.`);
  after.warnings.forEach((w) => c.print(`Atenção: ${w}`));
  for (const s of ["Objetivo", "Onde parou", "Próximo passo"]) c.print(`${s}: ${section(next, s)}`);
  return 0;
}

function update(c: Ctx, id: string, o: Options, state: State): number {
  const mine = needBranch(c);
  const t = local(c, id);
  if (!t || t.branch !== mine) throw new Stop(`A tarefa "${id}" não está com este ramo. Use antes: pnpm agentes pegar ${id} --agente NOME`);
  if (state === "pronta" ? !o.feito : !o.parou || !o.proximo) throw new Stop(state === "pronta" ? 'Diga o que ficou pronto: --feito "..."' : 'Diga onde parou e o que vem depois: --parou "..." --proximo "..."');
  let next: Task = { ...t, state, updated: c.now.toISOString(), area: [...new Set([...t.area, ...list(o.area)])], waits: o.espera ?? t.waits };
  if (o.feito) {
    const was = section(t, "Feito");
    next = withSection(next, "Feito", `${was === "—" ? "" : `${was}\n`}- ${c.now.toISOString().slice(0, 10)}, ${t.agent}: ${o.feito}`);
  }
  if (state === "pronta") next = withSection(withSection(next, "Onde parou", o.parou ?? "Terminada."), "Próximo passo", o.proximo ?? "Nenhum.");
  else next = withSection(withSection(next, "Onde parou", o.parou!), "Próximo passo", o.proximo!);
  const verb = { aberta: "soltou", pronta: "terminou", "em andamento": "salvou" }[state];
  if (!save(c, next, `agentes: ${t.agent} ${verb} ${id}`)) throw new Stop("Ficou salvo só neste computador: o GitHub não respondeu. Repita o comando antes de sair.");
  c.print(`Tarefa "${id}": ${state}. Os outros agentes já veem.`);
  const loose = lines(tryGit(c, "status", "--porcelain")).filter((l) => !isDoc(l.slice(3)) && !ignored(l.slice(3)));
  if (loose.length) c.print(`Atenção: ${loose.length} arquivo(s) mudado(s) sem commit não foram enviados.`);
  return 0;
}

function create(c: Ctx, id: string, o: Options): number {
  needBranch(c);
  if (!o.titulo || !o.area) throw new Stop('Faltou: --titulo "..." e --area pasta/,arquivo');
  needFetch(c);
  if (readBoard(c).tasks.has(id)) throw new Stop(`A tarefa "${id}" já existe.`);
  let t: Task = { id, title: o.titulo, state: "aberta", area: list(o.area), updated: c.now.toISOString(), waits: o.espera };
  t = withSection(t, "Objetivo", o.objetivo ?? o.titulo);
  if (!save(c, t, `agentes: nova tarefa ${id}`)) throw new Stop("A tarefa ficou só neste computador: o GitHub não respondeu. Envie com: git push");
  c.print(`Tarefa "${id}" criada. Os outros agentes já veem.`);
  return 0;
}

function check(c: Ctx): number {
  if (!fetch(c)) c.print("Atenção: sem acesso ao GitHub. Conferi só com o que já estava neste computador.");
  const { errors, warnings } = crossings(readBoard(c));
  warnings.forEach((w) => c.print(`Atenção: ${w}`));
  errors.forEach((e) => c.print(`PARE: ${e}`));
  if (!errors.length) c.print("Nenhum trabalho cruzado.");
  return errors.length ? 1 : 0;
}

function show(c: Ctx): number {
  if (!fetch(c)) c.print("Atenção: sem acesso ao GitHub. Esta lista pode estar velha.\n");
  const b = readBoard(c);
  const busy = new Set(b.claims.map((x) => x.task.id));
  const block = (title: string, rows: string[]) => c.print(`${title}\n${rows.length ? rows.join("\n") : "  nenhuma"}\n`);
  const row = (t: Task, extra: string) => `  ${t.id}: ${t.title}${extra}`;
  const step = (t: Task) => `\n      próximo passo: ${section(t, "Próximo passo").split("\n")[0] || "—"}`;
  const waits = (t: Task) => (t.waits ? `\n      espera: ${t.waits}` : "");
  block("EM ANDAMENTO", b.claims.filter((x) => x.task.state === "em andamento").map(({ task: t, stale }) => row(t, `\n      ${who(t)}${t.branch === b.mine ? " (este)" : ""}, ${ago(c, t.updated)}${stale ? ", PARADA" : ""}\n      mexe em: ${t.area.join(", ")}${step(t)}${waits(t)}`)));
  block("PRONTAS, ESPERANDO ENTRAR NO MAIN", b.claims.filter((x) => x.task.state === "pronta").map(({ task: t }) => row(t, ` (${who(t)})`)));
  block("ABERTAS", [...b.tasks.values()].filter((t) => t.state === "aberta" && !busy.has(t.id)).sort((x, y) => (x.id < y.id ? -1 : 1))
    .map((t) => row(t, `${t.branch && b.live.has(t.branch) ? `\n      o que já foi feito está no ramo ${t.branch}` : ""}${step(t)}${waits(t)}`)));
  c.print("O estado do projeto está em docs/agents/ESTADO.md. Ajuda: pnpm agentes ajuda");
  return 0;
}

const OPTIONS = { agente: "string", titulo: "string", area: "string", objetivo: "string", espera: "string", parou: "string", proximo: "string", feito: "string", combinado: "string", assumir: "boolean" } as const;
type Options = { [K in keyof typeof OPTIONS]?: (typeof OPTIONS)[K] extends "boolean" ? boolean : string };

/** Runs one command and returns its exit code. */
export function run(args: string[], c: Ctx): number {
  try {
    const { values, positionals: [command, id] } = parseArgs({ args, allowPositionals: true, options: Object.fromEntries(Object.entries(OPTIONS).map(([k, type]) => [k, { type }])) });
    const o = values as Options;
    switch (command) {
      case undefined: return show(c);
      case "nova": return create(c, needId(id), o);
      case "pegar": return take(c, needId(id), o);
      case "salvar": return update(c, needId(id), o, "em andamento");
      case "soltar": return update(c, needId(id), o, "aberta");
      case "pronta": return update(c, needId(id), o, "pronta");
      case "conferir": return check(c);
      default: c.print(HELP); return command === "ajuda" ? 0 : 1;
    }
  } catch (e) {
    c.print(e instanceof Stop || (e as { code?: string }).code?.startsWith("ERR_PARSE_ARGS") ? (e as Error).message : `Erro: ${(e as Error).message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = run(process.argv.slice(2), { cwd: git({ cwd: process.cwd() } as Ctx, "rev-parse", "--show-toplevel"), now: new Date(), print: (l) => console.log(l) });
