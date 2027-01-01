// What went wrong since the program opened, for the owner's panel. The same lines as the log, without secrets, and only in memory.
import { onLog } from "../log.js";
import { b3Date } from "./calendar.js";

const MOST = 200;
const SHOWN = 20;
const LONG = 300;
export interface JournalView {
  /** When the program opened. */
  since: number;
  /** How many warnings and errors came today. */
  today: number;
  /** Of today, the newest first, with how many times each came. */
  latest: Array<{ at: number; level: "warn" | "error"; text: string; n: number }>;
}

export class Journal {
  private lines = new Map<string, { at: number; level: "warn" | "error"; text: string; n: number }>();
  private date = "";
  private since: number;
  stop: () => void;

  constructor(private now: () => number = Date.now) {
    this.since = now();
    this.stop = onLog((level, msg, fields) => {
      if (level !== "warn" && level !== "error") return;
      this.turn();
      const err = fields?.err ?? fields?.text;
      const text = (typeof err === "string" ? `${msg}: ${err}` : msg).slice(0, LONG);
      const n = (this.lines.get(text)?.n ?? 0) + 1;
      // Out and in again: the newest is the last.
      this.lines.delete(text);
      this.lines.set(text, { at: this.now(), level, text, n });
      if (this.lines.size > MOST) this.lines.delete(this.lines.keys().next().value!);
    });
  }

  private turn(): void {
    const date = b3Date(this.now());
    if (date !== this.date) this.lines.clear();
    this.date = date;
  }

  view(): JournalView {
    this.turn();
    const all = [...this.lines.values()].reverse();
    return { since: this.since, today: all.reduce((a, x) => a + x.n, 0), latest: all.slice(0, SHOWN) };
  }
}
