// The crypto engine is another program, with its own password. The panel shows both: what it asks of the crypto engine goes
// through here, only for who is signed in to this one, and only the few paths that the panel uses.
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import https from "node:https";
import { send } from "../gate.js";

const MAX_BODY = 64 * 1024;
const HEALTH_MS = 2_000;
/** Designing a bunny can take minutes. */
const TIMEOUT_MS = 5 * 60_000;
const NAME = "[A-Za-z0-9_-]+";
const PATHS: Record<string, RegExp> = {
  POST: new RegExp(`^/admin/${NAME}(?:/${NAME})*$`),
  GET: new RegExp(`^/bee-image/${NAME}(?:\\?v=${NAME})?$`),
};
export interface CryptoHealth {
  reachable: boolean;
  ok: boolean;
  mode: string | null;
  /** Not set up yet. */
  setup: boolean;
}

export class CryptoBridge {
  constructor(private url: string) {}

  async health(): Promise<CryptoHealth> {
    const none = { reachable: false, ok: false, mode: null, setup: false };
    try {
      const r = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(HEALTH_MS), redirect: "error" });
      const h = (await r.json()) as { ok?: unknown; mode?: unknown; setup?: unknown };
      return typeof h.ok === "boolean" ? { reachable: true, ok: h.ok, mode: typeof h.mode === "string" ? h.mode : null, setup: h.setup === true } : none;
    } catch {
      return none;
    }
  }

  async pass(path: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!PATHS[req.method ?? ""]?.test(path)) return send(res, 404, { error: "not found" });
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size <= MAX_BODY) chunks.push(c as Buffer);
    }
    if (size > MAX_BODY) return send(res, 413, { error: "Pedido grande demais." });
    const body = Buffer.concat(chunks);
    const password = req.headers["x-owner-password"];
    const headers = { ...(body.length && { "content-type": "application/json", "content-length": body.length }), ...(typeof password === "string" && { "x-owner-password": password }) };
    await new Promise<void>((done) => {
      const closed = () => {
        if (!res.headersSent) send(res, 502, { error: "O programa de cripto não respondeu. Ele está aberto?" });
        else res.destroy();
        done();
      };
      const out = (this.url.startsWith("https:") ? https : http).request(this.url + path, { method: req.method, headers, timeout: TIMEOUT_MS }, (r) => {
        res.writeHead(r.statusCode ?? 502, { "content-type": r.headers["content-type"] ?? "application/octet-stream", "cache-control": "no-store" });
        r.on("error", closed);
        r.pipe(res);
        res.on("close", done);
      });
      out.on("timeout", () => out.destroy(new Error("timeout")));
      out.on("error", closed);
      res.on("close", () => out.destroy());
      out.end(body);
    });
  }
}
