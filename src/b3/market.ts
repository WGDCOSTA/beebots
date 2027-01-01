// Live view of the seven assets and, above all, whether the data can be trusted right now.
import { b3Date, b3Time, calendarWarnings, phaseAt, sessionOn } from "./calendar.js";
import { MAX_SKEW_MS, type Accepted, type ReaderStatus } from "./ingest.js";
import type { B3Store, Latency } from "./store.js";
import { ASSETS, assetOf, inAuction, rootOf, type AssetSpec, type Quote, type Root } from "./types.js";

/** Longer than one blocking attempt to connect to MT5, so a slow start does not look like a stopped reader. */
const READER_SILENCE_MS = 10_000;
/** Smallest skews that say something: a quote cannot come from the future, but it can be a little late. */
const SLOW_CLOCK_MS = 1000;
const FAST_CLOCK_MS = 5000;

const SAY = {
  mt5: { off: "MetaTrader 5 fechado. Abra o MT5.", disconnected: "MT5 sem conexão com a Clear. Confira o login.", contract: "Confira se ele aparece no MT5." },
  profit: {
    off: "Sem login na Nelogica. Veja o motivo na janela do leitor.",
    disconnected: "ProfitDLL sem conexão com a Nelogica. Confira a internet.",
    contract: "Veja a janela do leitor.",
  },
};

export type AssetState = "live" | "auction" | "stale" | "waiting" | "closed" | "no_rule";

export interface AssetView {
  root: Root;
  symbol: string | null;
  state: AssetState;
  last: number | null;
  bid: number | null;
  ask: number | null;
  quoteTs: number | null;
  ageMs: number | null;
  lastBarTs: number | null;
  closesAt: number | null;
}

export interface B3Snapshot {
  now: number;
  reader: { connected: boolean; lastSeenAt: number | null; mt5: ReaderStatus["mt5"] | null; clockSkewMs: number | null; clockOk: boolean };
  assets: AssetView[];
  latency: Latency | null;
  rejectsToday: number;
  /** Reader connected, MT5 ok and clock ok. Later phases must not signal or trade without it. */
  trusted: boolean;
  warnings: string[];
}

export class B3Market {
  private quotes = new Map<string, Quote>();
  private status: ReaderStatus | null = null;
  private lastSeenAt: number | null = null;

  constructor(
    private store: B3Store,
    private now: () => number = Date.now,
  ) {}

  apply(a: Accepted, receivedAt: number): void {
    if (a.duplicate) return;
    // Bars alone do not count: the history download sends them too, without a live reader.
    if (a.status || a.quotes.length) this.lastSeenAt = receivedAt;
    if (a.status) this.status = a.status;
    for (const q of a.quotes) {
      const had = this.quotes.get(q.symbol);
      if (had && q.ts < had.ts) continue;
      this.quotes.set(q.symbol, q);
      const root = rootOf(q.symbol);
      if (had?.ts !== q.ts && root && phaseAt(assetOf(root).kind, q.ts) === "open") {
        // A slow PC clock would make every quote look instant: take its known error out.
        const slow = Math.min(0, this.status?.clockSkewMs ?? 0);
        this.store.addLatency(b3Date(q.ts), receivedAt - q.ts - slow);
      }
    }
  }

  snapshot(): B3Snapshot {
    const now = this.now();
    const today = b3Date(now);
    const active = this.store.active(today);
    const anyOpen = ASSETS.some((a) => phaseAt(a.kind, now) === "open");

    const connected = this.lastSeenAt !== null && now - this.lastSeenAt <= READER_SILENCE_MS;
    const mt5 = this.status?.mt5 ?? null;
    const skew = this.status?.clockSkewMs ?? null;
    const clockOk = skew === null ? !anyOpen : Math.abs(skew) <= MAX_SKEW_MS;

    const warnings: string[] = [];
    if (!connected) warnings.push("Leitor parado. Abra o atalho Beebots B3.");
    else {
      const say = SAY[this.status?.source ?? "mt5"];
      if (mt5 === "not_running") warnings.push(say.off);
      if (mt5 === "not_connected") warnings.push(say.disconnected);
      if (skew !== null && !clockOk) warnings.push("Relógio do computador diferente do relógio da bolsa. Ajuste a hora do Windows.");
      else if (skew !== null && (skew < -SLOW_CLOCK_MS || skew > FAST_CLOCK_MS))
        warnings.push("Relógio do computador alguns segundos diferente do relógio da bolsa. Ative a hora automática do Windows.");
      if (mt5 === "ok")
        for (const a of ASSETS)
          if (a.kind !== "stock" && !active[a.root] && phaseAt(a.kind, now) === "open") warnings.push(`Contrato de ${a.root} ainda não escolhido. ${say.contract}`);
    }
    warnings.push(...calendarWarnings(now));

    return {
      now,
      reader: { connected, lastSeenAt: this.lastSeenAt, mt5, clockSkewMs: skew, clockOk },
      assets: ASSETS.map((a) => this.asset(a, a.kind === "stock" ? a.root : (active[a.root] ?? null), now, today, connected && mt5 === "ok")),
      latency: this.store.latency(today),
      rejectsToday: this.store.rejects(b3Time(today, "00:00")).reduce((s, r) => s + r.n, 0),
      trusted: connected && mt5 === "ok" && clockOk,
      warnings,
    };
  }

  private asset(a: AssetSpec, symbol: string | null, now: number, today: string, feeding: boolean): AssetView {
    const q = symbol ? this.quotes.get(symbol) : undefined;
    const ageMs = q ? Math.max(0, now - q.ts) : null;
    const day = sessionOn(a.kind, today);
    return {
      root: a.root,
      symbol,
      state: this.state(a, q, ageMs, now, today, feeding),
      last: q?.last || null,
      bid: q?.bid ?? null,
      ask: q?.ask ?? null,
      quoteTs: q?.ts ?? null,
      ageMs,
      lastBarTs: symbol ? this.store.lastBarTs(symbol) : null,
      closesAt: day.status === "open" && now < day.closeMs ? day.closeMs : null,
    };
  }

  private state(a: AssetSpec, q: Quote | undefined, ageMs: number | null, now: number, today: string, feeding: boolean): AssetState {
    const phase = phaseAt(a.kind, now);
    if (phase === "unknown") return "no_rule";
    if (phase !== "open") return "closed";
    if (!q || ageMs === null || b3Date(q.ts) !== today) return "waiting";
    // With the source down, even a fresh-looking quote is no longer current.
    if (!feeding) return "stale";
    // An auction can go minutes without a new quote.
    if (inAuction(q)) return "auction";
    return ageMs > a.staleMs ? "stale" : "live";
  }
}
