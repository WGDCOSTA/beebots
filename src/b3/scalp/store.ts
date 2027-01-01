// What the scalper's lab remembers: every attempt, the vaults already opened, and the last results for the page.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Asset } from "./download.js";
import type { Verdict } from "./judge.js";
import type { ScalpDetail, ScalpReport, Source } from "./lab.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS period (id INTEGER PRIMARY KEY CHECK (id = 1), first TEXT NOT NULL, last TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS vault (method TEXT NOT NULL, asset TEXT NOT NULL, combination TEXT NOT NULL, opened TEXT NOT NULL, verdict TEXT, PRIMARY KEY (method, asset));
CREATE TABLE IF NOT EXISTS reports (source TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS details (id TEXT PRIMARY KEY, source TEXT NOT NULL, json TEXT NOT NULL);
`;

export interface Period {
  from: string;
  /** Inclusive. */
  to: string;
}
export interface VaultEntry {
  combination: string;
  opened: string;
  /** Null: the test began and did not end. The chance is spent all the same. */
  verdict: Verdict | null;
}

export class ScalpStore {
  private db: DatabaseSync;

  constructor(path: string, readOnly = false) {
    if (path !== ":memory:" && !readOnly) mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path, { readOnly });
    this.db.exec("PRAGMA busy_timeout = 5000;");
    if (!readOnly) this.db.exec(`PRAGMA journal_mode = WAL; ${SCHEMA}`);
  }

  putAttempts(ids: string[], now: string): void {
    const put = this.db.prepare("INSERT OR IGNORE INTO attempts VALUES (?, ?)");
    for (const id of ids) put.run(id, now);
  }

  attempts(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM attempts").get() as { n: number }).n;
  }

  /** The first period written stays: a vault that moved forward would show, little by little, what it hides. */
  setVaultPeriod(p: Period): void {
    this.db.prepare("INSERT OR IGNORE INTO period VALUES (1, ?, ?)").run(p.from, p.to);
  }

  vaultPeriod(): Period | null {
    const r = this.db.prepare('SELECT first AS "from", last AS "to" FROM period').get() as unknown as Period | undefined;
    return r ? { ...r } : null;
  }

  vault(method: string, asset: Asset): VaultEntry | null {
    const r = this.db.prepare("SELECT combination, opened, verdict FROM vault WHERE method = ? AND asset = ?").get(method, asset) as { combination: string; opened: string; verdict: string | null } | undefined;
    return r ? { ...r, verdict: r.verdict === null ? null : (JSON.parse(r.verdict) as Verdict) } : null;
  }

  /** There is no way back: nothing in the program deletes this row. */
  openVault(method: string, asset: Asset, combination: string, now: string): void {
    this.db.prepare("INSERT INTO vault (method, asset, combination, opened) VALUES (?, ?, ?, ?)").run(method, asset, combination, now);
  }

  closeVault(method: string, asset: Asset, verdict: Verdict): void {
    this.db.prepare("UPDATE vault SET verdict = ? WHERE method = ? AND asset = ?").run(JSON.stringify(verdict), method, asset);
  }

  putReport(report: ScalpReport, details?: Map<string, ScalpDetail>): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT OR REPLACE INTO reports VALUES (?, ?)").run(report.source, JSON.stringify(report));
      if (details) {
        this.db.prepare("DELETE FROM details WHERE source = ?").run(report.source);
        const put = this.db.prepare("INSERT INTO details VALUES (?, ?, ?)");
        for (const [id, d] of details) put.run(id, report.source, JSON.stringify(d));
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  report(source: Source): ScalpReport | null {
    const r = this.db.prepare("SELECT json FROM reports WHERE source = ?").get(source) as { json: string } | undefined;
    return r ? (JSON.parse(r.json) as ScalpReport) : null;
  }

  detail(id: string): ScalpDetail | null {
    const r = this.db.prepare("SELECT json FROM details WHERE id = ?").get(id) as { json: string } | undefined;
    return r ? (JSON.parse(r.json) as ScalpDetail) : null;
  }

  close(): void {
    this.db.close();
  }
}
