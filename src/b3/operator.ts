// The bees of the team and the pretend operator (collector/b3-operador). They talk only by files in one folder: here go the
// prices, who may go in and each request; back comes the state that the panel shows. The operator checks everything again on
// its own. It fills orders at the live prices with made-up money: nothing here reaches a broker, or counts for the demo stage.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { reaisAt } from "./scalp/follow.js";
import type { LiveSignal, Result } from "./scalp/live-store.js";
import { COST, onTick } from "./scalp/sim.js";

/** A trade of a bee of the team. */
export interface Trade {
  signal: LiveSignal;
  result: Result | null;
}
/** The operator writes each second. Older than this, it is not running. */
const ALIVE_MS = 10_000;
/** Later than this after the signal, its price is gone. */
const VALID_MS = 10_000;

const num = z.number().finite();
const maybe = num.nullable();
const side = z.union([z.literal(1), z.literal(-1)]);
const Order = z.object({
  id: z.string(), at: num, state: z.string(), why: z.string().nullable(), bee: z.string().nullable(), asset: z.enum(["WIN", "WDO"]).nullable(), side: side.nullable(), contracts: maybe,
  supposed: maybe, stop: maybe, target: maybe, volume: maybe, price: maybe, filled: maybe, out: maybe, closed: maybe, reais: maybe,
});
const State = z.object({
  at: num, blocked: z.string().nullable(), stops: z.array(z.object({ kind: z.string(), text: z.string(), at: num })), day: num, month: num,
  limits: z.object({ day: num, month: num, contracts: num }),
  stage: z.object({ pregoes: num, ordens: num, variacoes: maybe, incidentes: num, botao: z.boolean() }),
  open: z.array(z.object({ id: z.string(), stop: num, side })), orders: z.array(Order), refusals: z.array(z.object({ why: z.string(), times: num })),
  events: z.array(z.object({ at: num, kind: z.string(), text: z.string() })),
});
type State = z.infer<typeof State>;

export const PRESS = ["parar", "religar", "reabrir"] as const;
export type Press = (typeof PRESS)[number];

interface Deps {
  dir: string;
  trades(): Trade[];
  /** The bees that may go in. */
  bees(): string[];
  /** Of today's contracts, only when they can be trusted. */
  quotes(): Record<string, { bid: number; ask: number }>;
  /** Where the stop of a trade is now, or null when it is not being followed. */
  stopNow(s: LiveSignal): number | null;
  now?: () => number;
  log(s: string): void;
}

/** The same for the same trade, after a restart too: the operator never uses a number twice. */
const idOf = (...parts: unknown[]) => createHash("sha256").update(parts.join(" ")).digest("hex").slice(0, 24);
const numbers = new WeakMap<LiveSignal, string>();
const numberOf = (s: LiveSignal) => {
  const id = numbers.get(s) ?? idOf(s.date, s.method, s.signalAt);
  numbers.set(s, id);
  return id;
};

export class OperatorLink {
  private folder: string;
  private now: () => number;
  private sent = new Set<string>();
  private floors = "";
  private problem = "";

  constructor(private d: Deps) {
    this.folder = join(d.dir, "operador-ensaio");
    this.now = d.now ?? Date.now;
  }

  private state(): State | null {
    try {
      return State.parse(JSON.parse(readFileSync(join(this.folder, "estado.json"), "utf8")));
    } catch {
      return null;
    }
  }
  private alive = (s: State | null): s is State => s !== null && Math.abs(this.now() - s.at) <= ALIVE_MS;

  /** Whole or not at all: the operator may be reading. */
  private write(name: string, x: object): void {
    const path = join(this.folder, name);
    writeFileSync(`${path}.tmp`, JSON.stringify(x));
    renameSync(`${path}.tmp`, path);
  }
  private ask(x: { id: string } & Record<string, unknown>): void {
    if (this.sent.has(x.id)) return;
    mkdirSync(join(this.folder, "pedidos"), { recursive: true });
    this.write(join("pedidos", `${x.id}.json`), x);
    this.sent.add(x.id);
  }

  /** After the bees decided. Never throws. */
  tick(): void {
    const state = this.state();
    if (!this.alive(state)) return;
    const now = this.now();
    let problem = "";
    const attempt = (f: () => void) => {
      try {
        f();
      } catch (err) {
        problem = err instanceof Error ? err.message : String(err);
      }
    };
    const quotes = Object.entries(this.d.quotes()).map(([symbol, q]) => [symbol, [q.bid, q.ask]]);
    if (quotes.length) attempt(() => this.write("cotacoes.json", { em: now, cotacoes: Object.fromEntries(quotes) as object }));
    const floors = { abelhas: Object.fromEntries(this.d.bees().map((b) => [b, "ensaio"])) };
    if (JSON.stringify(floors) !== this.floors || !existsSync(join(this.folder, "andares.json"))) attempt(() => (this.write("andares.json", floors), (this.floors = JSON.stringify(floors))));
    const open = new Map(state.open.map((o) => [o.id, o]));
    for (const { signal: s, result } of this.d.trades()) {
      const id = numberOf(s);
      const held = open.get(id);
      if (held && result) attempt(() => this.ask({ tipo: "sair", id: idOf(id, "sair"), entrada: id }));
      else if (held) {
        const stop = this.d.stopNow(s);
        if (stop !== null && (stop - held.stop) * held.side > 0) attempt(() => this.ask({ tipo: "stop", id: idOf(id, "stop", stop), entrada: id, stop }));
      } else if (!result && now < s.shownAt + VALID_MS)
        attempt(() => this.ask({
          tipo: "entrar", id, abelha: s.method, ativo: s.asset, contrato: s.symbol, lado: s.side, contratos: 1, preco: s.entry, stop: s.stop,
          alvo: s.far === null ? null : onTick(s.entry! + s.side * s.far, COST[s.asset].tick), feito: now, validade: s.shownAt + VALID_MS,
        }));
    }
    if (problem && !this.problem) this.d.log(`operador: ${problem}`);
    this.problem = problem;
  }

  /** The owner's buttons. Throws when it could not be written: a stop button must not fail in silence. */
  press(what: Press): void {
    const file = (name: string) => join(this.folder, name);
    mkdirSync(this.folder, { recursive: true });
    if (what === "parar") {
      writeFileSync(file("PARAR"), "");
      rmSync(file("RELIGAR"), { force: true });
    } else if (what === "religar") {
      rmSync(file("PARAR"), { force: true });
      writeFileSync(file("RELIGAR"), "");
    } else writeFileSync(file("REABRIR"), "");
  }

  view() {
    const state = this.state();
    const trades = new Map(this.d.trades().map((t) => [numberOf(t.signal), t]));
    return {
      now: this.now(), on: this.alive(state), at: state?.at ?? null, pressed: existsSync(join(this.folder, "PARAR")),
      state: state && {
        ...state,
        orders: state.orders.map((o) => {
          const t = trades.get(o.id);
          const [asset, way] = [o.asset ?? t?.signal.asset ?? null, o.side ?? t?.signal.side ?? null];
          return {
            ...o, asset, side: way, bee: o.bee ?? t?.signal.method ?? null,
            /** Ticks worse than the simulator supposed, on the way in. */
            slip: o.price === null || o.supposed === null || !asset || !way ? null : ((o.price - o.supposed) * way) / COST[asset].tick,
            /** What the simulator did with one contract. */
            bySim: t?.signal.entry != null ? { entry: t.signal.entry, ...(t.result && t.result.why !== "sem dados" ? { out: t.result.price, reais: reaisAt(t.signal.asset, t.signal.side, t.signal.entry, t.result.price), why: t.result.why } : { out: null, reais: null, why: null }) } : null,
          };
        }),
      },
    };
  }
}
export type OperatorView = ReturnType<OperatorLink["view"]>;
