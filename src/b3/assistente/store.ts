import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { redactString } from "../../redact.js";
import type { AuditEntry, SavedPanel, Widget } from "./types.js";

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
      CREATE TABLE IF NOT EXISTS assistente_paineis (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        widgets_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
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

  listPanels(): SavedPanel[] {
    const rows = this.db
      .prepare("SELECT id, name, widgets_json, updated_at FROM assistente_paineis ORDER BY updated_at DESC")
      .all() as Array<{ id: string; name: string; widgets_json: string; updated_at: number }>;
    return rows.map((r) => ({ id: r.id, name: r.name, widgets: JSON.parse(r.widgets_json) as Widget[], updatedAt: r.updated_at }));
  }

  getPanel(id: string): SavedPanel | null {
    const row = this.db
      .prepare("SELECT id, name, widgets_json, updated_at FROM assistente_paineis WHERE id = ?")
      .get(id) as { id: string; name: string; widgets_json: string; updated_at: number } | undefined;
    return row ? { id: row.id, name: row.name, widgets: JSON.parse(row.widgets_json) as Widget[], updatedAt: row.updated_at } : null;
  }

  findPanelByName(name: string): SavedPanel | null {
    const row = this.db
      .prepare("SELECT id, name, widgets_json, updated_at FROM assistente_paineis WHERE name = ? COLLATE NOCASE")
      .get(name.trim()) as { id: string; name: string; widgets_json: string; updated_at: number } | undefined;
    return row ? { id: row.id, name: row.name, widgets: JSON.parse(row.widgets_json) as Widget[], updatedAt: row.updated_at } : null;
  }

  savePanel(ts: number, name: string, widgets: Widget[], id?: string): SavedPanel {
    const clean = name.trim();
    const existing = id ? this.getPanel(id) : this.findPanelByName(clean);
    const panelId = existing?.id ?? id ?? randomUUID();
    const json = JSON.stringify(widgets);
    this.db
      .prepare(
        `INSERT INTO assistente_paineis (id, name, widgets_json, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, widgets_json = excluded.widgets_json, updated_at = excluded.updated_at`,
      )
      .run(panelId, clean, json, ts);
    return { id: panelId, name: clean, widgets, updatedAt: ts };
  }

  renamePanel(ts: number, id: string, newName: string): SavedPanel | null {
    const cur = this.getPanel(id);
    if (!cur) return null;
    this.db.prepare("UPDATE assistente_paineis SET name = ?, updated_at = ? WHERE id = ?").run(newName.trim(), ts, id);
    return { ...cur, name: newName.trim(), updatedAt: ts };
  }

  duplicatePanel(ts: number, id: string, newName: string): SavedPanel | null {
    const cur = this.getPanel(id);
    if (!cur) return null;
    return this.savePanel(ts, newName.trim(), cur.widgets);
  }

  deletePanel(id: string): boolean {
    const res = this.db.prepare("DELETE FROM assistente_paineis WHERE id = ?").run(id);
    return Number(res.changes) > 0;
  }

  close(): void {
    this.db.close();
  }
}
