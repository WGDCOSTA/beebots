// Finnhub's news, with the owner's own free key. The key is typed on the owner's page, stays in a private file on this
// computer, goes only to Finnhub, in a header, and is never shown again nor copied with the rest.
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { writePrivateJson } from "../../settings.js";
import { titleOf, type Headline } from "./feeds.js";

export const FINNHUB = "https://finnhub.io/api/v1/news?category=general";
export interface Kind {
  file: string;
  looks: RegExp;
}
const FINNHUB_KEY: Kind = { file: "finnhub.json", looks: /^[\w-]{16,80}$/ };
/** Not one that manages the account: it could do much more than ask. */
export const CLAUDE_KEY: Kind = { file: "claude.json", looks: /^sk-ant-(?!admin)[\w-]{20,200}$/ };

export const JEV_KEY: Kind = { file: "jev.json", looks: /^[\w.~+/=-]{8,300}$/ };

/** A key of the owner. */
export class NewsKey {
  private key: string | null = null;
  private file: string;
  constructor(dir: string, private kind: Kind = FINNHUB_KEY) {
    this.file = join(dir, kind.file);
    try {
      const { key } = JSON.parse(readFileSync(this.file, "utf8")) as { key?: unknown };
      if (typeof key === "string" && kind.looks.test(key)) this.key = key;
    } catch {
      // None yet.
    }
  }
  get = (): string | null => this.key;
  /** False when it does not look like one. */
  set(text: string): boolean {
    const key = text.trim();
    if (!this.kind.looks.test(key)) return false;
    writePrivateJson(this.file, { key });
    this.key = key;
    return true;
  }
  clear(): void {
    rmSync(this.file, { force: true });
    this.key = null;
  }
}

/** Why it did not answer, in the owner's words. */
export const finnhubError = (status: number): string =>
  status === 401 || status === 403 ? "A Finnhub recusou a chave. Confira e cole de novo." : status === 429 ? "A Finnhub recusou: passou do limite de pedidos da chave." : `A Finnhub respondeu com erro ${status}.`;

/** Its headlines name who wrote them, and each of those is an outlet. */
export function parseFinnhub(body: unknown): Headline[] {
  if (!Array.isArray(body)) return [];
  return body.flatMap((x: { headline?: unknown; source?: unknown; url?: unknown; datetime?: unknown } | null) => {
    if (typeof x?.headline !== "string" || typeof x.url !== "string") return [];
    const outlet = (typeof x.source === "string" ? titleOf(x.source).slice(0, 40) : "") || "Finnhub";
    const [title, link] = [titleOf(x.headline).replace(` - ${outlet}`, ""), URL.canParse(x.url) ? new URL(x.url) : null];
    if (!title || link?.protocol !== "https:") return [];
    return [{ outlet, title, link: link.href, at: typeof x.datetime === "number" && x.datetime > 0 ? x.datetime * 1000 : null }];
  });
}
