import { redact, redactString } from "./redact.js";

type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let threshold: number = ORDER[(process.env.LOG_LEVEL as Level) ?? "info"] ?? ORDER.info;

export function setLogLevel(level: Level): void {
  threshold = ORDER[level];
}

type Listener = (level: Level, msg: string, fields?: Record<string, unknown>) => void;
const listeners = new Set<Listener>();
/** Hears each line, already without secrets. Returns how to stop. */
export function onLog(f: Listener): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

function write(level: Level, msg: string, fields?: Record<string, unknown>): void {
  if (ORDER[level] < threshold) return;
  const [said, clean] = [redactString(msg), fields && (redact(fields) as Record<string, unknown>)];
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg: said, ...clean });
  for (const f of listeners) f(level, said, clean);
  (level === "error" || level === "warn" ? process.stderr : process.stdout).write(line + "\n");
}

export const log = {
  debug: (msg: string, fields?: Record<string, unknown>) => write("debug", msg, fields),
  info: (msg: string, fields?: Record<string, unknown>) => write("info", msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) => write("warn", msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) => write("error", msg, fields),
};
