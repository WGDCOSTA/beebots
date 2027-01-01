import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { overlap, parseTask, problemsOf, run, writeTask } from "../src/tools/agentes.js";

const roots: string[] = [];
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const put = (cwd: string, file: string, text: string) => {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), text);
};
const commit = (cwd: string, file: string, text = "x\n") => {
  put(cwd, file, text);
  git(cwd, "add", file);
  git(cwd, "commit", "-qm", file);
};
const at = (h: number) => new Date(Date.UTC(2027, 0, 4, h));

let root: string, ana: string, bia: string;
function clone(name: string, branch: string): string {
  const dir = join(root, name);
  git(root, "clone", "-q", join(root, "origin.git"), name);
  git(dir, "config", "user.email", "agent@example.com");
  git(dir, "config", "user.name", name);
  git(dir, "config", "commit.gpgsign", "false");
  git(dir, "checkout", "-qb", branch);
  return dir;
}
/** Runs the command as it would be typed, and returns what it printed and the exit code. */
function cli(cwd: string, hour: number, ...args: string[]): { code: number; text: string } {
  const lines: string[] = [];
  const code = run(args, { cwd, now: at(hour), print: (l) => lines.push(l) });
  return { code, text: lines.join("\n") };
}
const task = (cwd: string, id: string) => parseTask(id, readFileSync(join(cwd, `docs/agents/tarefas/${id}.md`), "utf8"));

// Commits are dated before the made-up days, whatever today is.
beforeAll(() => {
  vi.stubEnv("GIT_AUTHOR_DATE", "2027-01-01T00:00:00Z");
  vi.stubEnv("GIT_COMMITTER_DATE", "2027-01-01T00:00:00Z");
});
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "agentes-"));
  roots.push(root);
  git(root, "init", "-q", "--bare", "-b", "main", "origin.git");
  const seed = clone("seed", "main");
  commit(seed, "src/a.ts");
  commit(seed, "docs/guia.md");
  for (const [id, area] of [["painel", "src/a.ts"], ["motor", "src/motor/"], ["tela", "src/"]] as const)
    commit(seed, `docs/agents/tarefas/${id}.md`, writeTask({ id, title: id, state: "aberta", area: [area] }));
  git(seed, "push", "-q", "origin", "main");
  ana = clone("ana", "ana/x");
  bia = clone("bia", "bia/y");
});
afterAll(() => vi.unstubAllEnvs());
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

describe("the board shared by every agent", () => {
  it("lets one agent take a task and refuses it to the next, on another computer", () => {
    expect(cli(ana, 9, "pegar", "painel", "--agente", "Codex").code).toBe(0);
    const no = cli(bia, 10, "pegar", "painel", "--agente", "Claude Code");
    expect(no.code).toBe(1);
    expect(no.text).toContain("Codex");
    expect(no.text).toContain("ana/x");
    expect(task(bia, "painel").state).toBe("aberta");
  });

  it("refuses a different task that touches the same files, unless it was agreed", () => {
    cli(ana, 9, "pegar", "painel", "--agente", "Codex");
    expect(cli(bia, 10, "pegar", "tela", "--agente", "Kimi")).toMatchObject({ code: 1, text: expect.stringContaining("src/a.ts") });
    expect(git(bia, "log", "--oneline", "origin/main..HEAD")).toBe("");
    expect(cli(bia, 10, "pegar", "motor", "--agente", "Kimi").code).toBe(0);
    expect(cli(bia, 11, "pegar", "tela", "--agente", "Kimi", "--combinado", "painel").code).toBe(0);
  });

  it("sees files changed outside the declared area", () => {
    cli(ana, 9, "pegar", "painel", "--agente", "Codex");
    commit(ana, "src/motor/b.ts");
    git(ana, "push", "-q", "--no-verify");
    expect(cli(bia, 10, "pegar", "motor", "--agente", "GLM")).toMatchObject({ code: 1, text: expect.stringContaining("src/motor/b.ts") });
  });

  it("settles two claims made at the same moment the same way for both: the first one keeps it", () => {
    cli(ana, 9, "pegar", "painel", "--agente", "Codex");
    // Bia had not seen it: her claim is written by hand, an hour later.
    commit(bia, "docs/agents/tarefas/painel.md", writeTask({ ...task(bia, "painel"), state: "em andamento", agent: "GLM", branch: "bia/y", taken: at(10).toISOString(), updated: at(10).toISOString() }));
    git(bia, "push", "-q", "origin", "HEAD");
    expect(cli(bia, 11, "conferir").code).toBe(1);
    expect(cli(ana, 11, "conferir").code).toBe(0);
  });

  it("stops a push of work that nobody declared", () => {
    commit(ana, "src/a.ts", "y\n");
    expect(cli(ana, 9, "conferir")).toMatchObject({ code: 1, text: expect.stringContaining("pegar") });
    cli(ana, 9, "pegar", "painel", "--agente", "Codex");
    expect(cli(ana, 9, "conferir").code).toBe(0);
  });

  it("only warns when two branches change the same document", () => {
    cli(ana, 9, "pegar", "painel", "--agente", "Codex");
    commit(ana, "docs/guia.md", "ana\n");
    git(ana, "push", "-q", "--no-verify");
    cli(bia, 10, "pegar", "motor", "--agente", "GLM");
    commit(bia, "docs/guia.md", "bia\n");
    expect(cli(bia, 11, "conferir")).toMatchObject({ code: 0, text: expect.stringContaining("docs/guia.md") });
  });

  it("hands the work over: the next agent reads where it stopped and must bring the code along", () => {
    cli(ana, 9, "pegar", "painel", "--agente", "Codex");
    commit(ana, "src/a.ts", "meio\n");
    expect(cli(ana, 10, "soltar", "painel", "--parou", "metade da tabela", "--proximo", "somar os custos").code).toBe(0);
    expect(cli(bia, 11).text).toContain("somar os custos");
    const no = cli(bia, 11, "pegar", "painel", "--agente", "GLM");
    expect(no).toMatchObject({ code: 1, text: expect.stringContaining("git merge origin/ana/x") });
    git(bia, "merge", "-q", "--no-edit", "origin/ana/x");
    expect(cli(bia, 11, "pegar", "painel", "--agente", "GLM").code).toBe(0);
    expect(readFileSync(join(bia, "src/a.ts"), "utf8")).toBe("meio\n");
    expect(readFileSync(join(bia, "docs/agents/tarefas/painel.md"), "utf8")).toContain("metade da tabela");
    expect(cli(ana, 12, "conferir").code).toBe(0);
    commit(ana, "src/a.ts", "mais\n");
    expect(cli(ana, 13, "conferir").code).toBe(1);
  });

  it("lets a task be taken over only after a day without news, and only on purpose", () => {
    cli(ana, 0, "pegar", "painel", "--agente", "Codex");
    git(bia, "fetch", "-q");
    git(bia, "merge", "-q", "--no-edit", "origin/ana/x");
    expect(cli(bia, 5, "pegar", "painel", "--agente", "GLM", "--assumir").code).toBe(1);
    expect(cli(bia, 30, "pegar", "painel", "--agente", "GLM")).toMatchObject({ code: 1, text: expect.stringContaining("--assumir") });
    expect(cli(bia, 30, "pegar", "painel", "--agente", "GLM", "--assumir").code).toBe(0);
  });

  it("frees the files once the work is in main", () => {
    cli(ana, 9, "pegar", "painel", "--agente", "Codex");
    commit(ana, "src/motor/b.ts");
    cli(ana, 10, "pronta", "painel", "--feito", "tabela pronta");
    expect(cli(bia, 11, "pegar", "motor", "--agente", "GLM").code).toBe(1);
    git(ana, "push", "-q", "--no-verify", "origin", "HEAD:main");
    expect(cli(bia, 12, "pegar", "motor", "--agente", "GLM").code).toBe(0);
    expect(cli(bia, 12, "pegar", "painel", "--agente", "GLM")).toMatchObject({ code: 1, text: expect.stringContaining("pronta") });
  });

  it("commits only its own file, and never works on main", () => {
    put(ana, "src/a.ts", "rascunho\n");
    git(ana, "add", "src/a.ts");
    cli(ana, 9, "pegar", "painel", "--agente", "Codex");
    expect(git(ana, "show", "--name-only", "--format=", "HEAD")).toBe("docs/agents/tarefas/painel.md");
    expect(git(ana, "diff", "--cached", "--name-only")).toBe("src/a.ts");
    git(bia, "checkout", "-q", "main");
    expect(cli(bia, 9, "pegar", "motor", "--agente", "GLM").code).toBe(1);
  });

  it("leaves nothing behind when the reservation does not reach GitHub", () => {
    git(ana, "remote", "set-url", "--push", "origin", join(root, "nada.git"));
    expect(cli(ana, 9, "pegar", "painel", "--agente", "Codex")).toMatchObject({ code: 1, text: expect.stringContaining("não foi reservada") });
    expect(task(ana, "painel").state).toBe("aberta");
    expect(git(ana, "status", "--short")).toBe("");
  });

  it("creates a task that others see before any merge", () => {
    expect(cli(ana, 9, "nova", "alerta", "--titulo", "Alerta novo", "--area", "src/alerta.ts", "--objetivo", "Avisar antes.").code).toBe(0);
    expect(cli(bia, 10).text).toContain("Alerta novo");
    expect(cli(bia, 10, "pegar", "alerta", "--agente", "GLM").code).toBe(0);
    expect(task(bia, "alerta").state).toBe("em andamento");
    expect(cli(ana, 9, "nova", "Nome Ruim", "--titulo", "x", "--area", "src/").code).toBe(1);
  });
});

describe("the files of the tasks", () => {
  it("compares folders and files", () => {
    expect(overlap("src/b3/", "src/b3/a.ts")).toBe(true);
    expect(overlap("src/b3/a.ts", "src/b3/a.tsx")).toBe(false);
    expect(overlap("src/b3", "src/b30/a.ts")).toBe(false);
  });

  it("reads a file marked by another tool and drops the mark when it writes", () => {
    const text = writeTask({ id: "x", title: "T", state: "aberta", area: ["src/"] });
    const marked = `---\nstale-refs:\n  - source: a.md\n---\n\n${text}`;
    expect(writeTask(parseTask("x", marked))).toBe(text);
  });

  it("are all well written in this repository", () => {
    const dir = "docs/agents/tarefas";
    expect(existsSync(dir)).toBe(true);
    for (const f of readdirSync(dir)) expect([f, problemsOf(parseTask(f.slice(0, -3), readFileSync(join(dir, f), "utf8")))]).toEqual([f, []]);
  });
});
