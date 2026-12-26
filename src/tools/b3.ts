// B3 command line: `pnpm b3:cli senha` sets the page's password.
import { writeAuth } from "../b3/auth.js";
import { loadB3Config } from "../b3/config.js";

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

async function main(): Promise<number> {
  const cfg = loadB3Config(process.env);
  const [command] = process.argv.slice(2);
  switch (command) {
    case "senha":
      await setPassword(cfg.dir);
      return 0;
    default:
      console.log("Uso: pnpm b3:cli senha");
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
