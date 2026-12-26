import { resolve } from "node:path";

export interface B3Config {
  dir: string;
  port: number;
  bind: "127.0.0.1";
  webDir: string;
  alertWebhookUrl?: string;
}

export function loadB3Config(env: NodeJS.ProcessEnv): B3Config {
  if (env.B3_BIND && env.B3_BIND !== "127.0.0.1") throw new Error("O Beebots B3 só pode escutar em 127.0.0.1 (neste computador). Remova B3_BIND.");
  const port = Number(env.B3_PORT || 8095);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error("B3_PORT precisa ser um número de porta entre 1 e 65535.");
  return {
    dir: resolve(env.B3_DIR || "./data/b3"),
    port,
    bind: "127.0.0.1",
    webDir: resolve(env.B3_WEB_DIR || "./dashboard/dist"),
    ...(env.ALERT_WEBHOOK_URL ? { alertWebhookUrl: env.ALERT_WEBHOOK_URL } : {}),
  };
}
