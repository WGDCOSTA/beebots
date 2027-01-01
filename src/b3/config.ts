import { resolve } from "node:path";

export interface B3Config {
  dir: string;
  port: number;
  bind: "127.0.0.1";
  webDir: string;
  /** Where the safety copies go, and whether the owner chose it. */
  copies: { dest: string; apart: boolean };
  /** The databases of the crypto bees, which go in the copies. */
  cryptoDbs?: string[];
  /** The crypto engine that the panel also shows. */
  cryptoUrl: string;
  alertWebhookUrl?: string;
}

/** The owner's password goes there: outside this computer, only encrypted. */
function cryptoUrl(raw: string): string {
  const bad = "B3_CRIPTO_URL precisa ser um endereço https, ou http neste computador (127.0.0.1).";
  if (!URL.canParse(raw)) throw new Error(bad);
  const u = new URL(raw);
  const here = u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
  if ((!here && u.protocol !== "https:") || u.username || u.password) throw new Error(bad);
  return u.origin;
}

export function loadB3Config(env: NodeJS.ProcessEnv): B3Config {
  if (env.B3_BIND && env.B3_BIND !== "127.0.0.1") throw new Error("O Beebots B3 só pode escutar em 127.0.0.1 (neste computador). Remova B3_BIND.");
  const port = Number(env.B3_PORT || 8095);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error("B3_PORT precisa ser um número de porta entre 1 e 65535.");
  const dir = resolve(env.B3_DIR || "./data/b3");
  return {
    dir,
    copies: { dest: resolve(env.B3_COPIA_DIR || `${dir}-copias`), apart: Boolean(env.B3_COPIA_DIR) },
    cryptoDbs: [...["dry", "demo", "live"].map((mode) => (env.DB_PATH || "./data/bees-{mode}.sqlite").replaceAll("{mode}", mode)), env.GRAPH_PATH || "./data/lab/hive-mind.sqlite"].map((f) => resolve(f)).filter((f, i, all) => all.indexOf(f) === i),
    cryptoUrl: cryptoUrl(env.B3_CRIPTO_URL || "http://127.0.0.1:8080"),
    port,
    bind: "127.0.0.1",
    webDir: resolve(env.B3_WEB_DIR || "./dashboard/dist"),
    ...(env.ALERT_WEBHOOK_URL ? { alertWebhookUrl: env.ALERT_WEBHOOK_URL } : {}),
  };
}
