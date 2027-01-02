import { DatabaseSync } from "node:sqlite";
import { redactString } from "../../redact.js";
import type { AuditEntry } from "./types.js";

const DAY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
const dayOf = (ts: number) => DAY_FMT.format(ts);

export class AssistantStore {
  private db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS assistente_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        request_summary TEXT NOT NULL,
        tool TEXT NOT NULL,
        before_json TEXT,
        after_json TEXT,
        status TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS assistente_usage (
        day TEXT NOT NULL,
        kind TEXT NOT NULL,
        usd REAL NOT NULL DEFAULT 0,
        calls INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (day, kind)
      );
    `);
  }

  recordLog(entry: { ts: number; requestSummary: string; tool: string; before?: unknown; after?: unknown; status: "ok" | "refused" | "error" }): void {
    const summary = redactString(entry.requestSummary).slice(0, 200);
    const beforeJson = entry.before === undefined ? null : redactString(JSON.stringify(entry.before)).slice(0, 2000);
    const afterJson = entry.after === undefined ? null : redactString(JSON.stringify(entry.after)).slice(0, 2000);
    this.db
      .prepare("INSERT INTO assistente_log (ts, request_summary, tool, before_json, after_json, status) VALUES (?, ?, ?, ?, ?, ?)")
      .run(entry.ts, summary, entry.tool, beforeJson, afterJson, entry.status);
  }

  recentLog(limit = 20): AuditEntry[] {
    const rows = this.db
      .prepare("SELECT id, ts, request_summary, tool, before_json, after_json, status FROM assistente_log ORDER BY id DESC LIMIT ?")
      .all(limit) as Array<{
      id: number;
      ts: number;
      request_summary: string;
      tool: string;
      before_json: string | null;
      after_json: string | null;
      status: "ok" | "refused" | "error";
    }>;
    return rows.map((r) => ({
      id: r.id,
      ts: r.ts,
      requestSummary: r.request_summary,
      tool: r.tool,
      beforeJson: r.before_json,
      afterJson: r.after_json,
      status: r.status,
    }));
  }

  addUsage(ts: number, kind: "ai" | "voice", usd: number): void {
    const day = dayOf(ts);
    this.db
      .prepare(
        `INSERT INTO assistente_usage (day, kind, usd, calls) VALUES (?, ?, ?, 1)
         ON CONFLICT(day, kind) DO UPDATE SET usd = usd + excluded.usd, calls = calls + 1`,
      )
      .run(day, kind, Math.max(0, usd));
  }

  usageToday(ts: number, kind: "ai" | "voice"): { usd: number; calls: number } {
    const row = this.db
      .prepare("SELECT usd, calls FROM assistente_usage WHERE day = ? AND kind = ?")
      .get(dayOf(ts), kind) as { usd: number; calls: number } | undefined;
    return row ?? { usd: 0, calls: 0 };
  }

  close(): void {
    this.db.close();
  }
}
