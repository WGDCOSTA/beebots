// The owner's own strategies: made and changed on the panel, tested in another process, and followed live like the bees',
// with made-up money and an account apart. They never enter the bees' team, its account or what the bees learn. There is no
// order code here.
import { b3Date, sessionOn } from "../calendar.js";
import type { Deal } from "../fx-metrics.js";
import type { Asset } from "../scalp/download.js";
import { nextSession } from "../scalp/download.js";
import type { Rule } from "../scalp/frozen.js";
import type { LiveSignals } from "../scalp/live.js";
import type { Team } from "../scalp/team.js";
import { learnIt, piecesNow, RECIPE, targetOf, type PieceNow, type Recipe } from "./recipe.js";
import type { C } from "../scalp/candles.js";
import type { Trial } from "./trial.js";
import type { Strategy, WorkshopStore } from "./workshop-store.js";

export const MOST_FOLLOWED = 8;
const MOST_KEPT = 200;

interface Deps {
  store: WorkshopStore;
  /** The test, away from the engine's own process. */
  run(recipe: Recipe): Promise<Trial>;
  /** Made with the rules of this workshop. */
  live(rules: (date: string) => Rule[], stopped: (id: string) => boolean): { signals: LiveSignals; team: Team };
  now?: () => number;
  log(s: string): void;
}
export interface WorkshopView {
  strategies: Array<Strategy & { state: "guardada" | "acompanhada" | "começa" | "parada"; verdict: Trial["verdict"]["kind"] | null }>;
  /** Tested so far, all different. */
  attempts: number;
  running: { name: string; since: number } | null;
  /** The last test that was asked for. */
  last: { recipe: Recipe; at: number; trial: Trial | null; error: string | null } | null;
  most: number;
}

export class Workshop {
  readonly signals: LiveSignals;
  readonly team: Team;
  private now: () => number;
  private running: WorkshopView["running"] = null;
  private last: WorkshopView["last"] = null;

  constructor(private d: Deps) {
    this.now = d.now ?? Date.now;
    for (const s of d.store.all()) learnIt(s.id, s.recipe);
    ({ signals: this.signals, team: this.team } = d.live(this.rules, this.stopped));
  }

  /** The strategies followed in a session. One that was stopped stays until that day's end, for what it has open. */
  rules = (date: string): Rule[] => this.d.store.all().filter((s) => s.from !== null && s.from <= date && (s.until === null || date <= s.until)).map(({ id, recipe: r }): Rule => ({ method: id, asset: r.asset, minutes: r.minutes, target: targetOf(r), fall: r.fall, watch: false }));
  private stopped = (id: string): boolean => this.d.store.get(id)?.until !== null;

  /** Every second, as the bees. True when something was found or decided. */
  tick(): boolean {
    return [this.signals.tick(), this.team.tick()].some(Boolean);
  }

  deals = (price: (asset: Asset, side: 1 | -1) => number | null): Deal[] => this.team.deals(price);

  /** Why not, or null. The answer comes later, in the view. */
  test(x: unknown): string | null {
    const got = this.valid(x);
    if (typeof got === "string") return got;
    if (this.running) return "Já há um teste rodando. Espere ele terminar.";
    const known = this.d.store.trial(got);
    this.running = { name: got.name, since: this.now() };
    const root = this.rootOf(x);
    void this.d.run(got).then(
      (trial) => {
        this.d.store.keep(got, root, trial, this.now());
        this.last = { recipe: got, at: this.now(), trial, error: null };
      },
      (err: unknown) => {
        this.last = { recipe: got, at: this.now(), trial: known?.trial ?? null, error: err instanceof Error ? err.message : String(err) };
      },
    ).catch((err: unknown) => this.d.log(`oficina: ${err instanceof Error ? err.message : String(err)}`)).finally(() => (this.running = null));
    return null;
  }
  private rootOf = (x: unknown) => this.d.store.get(String((x as { de?: unknown }).de ?? ""))?.root ?? null;

  /** The new version, or why not. */
  save(x: unknown): Strategy | string {
    const got = this.valid(x);
    if (typeof got === "string") return got;
    if (this.d.store.all().length >= MOST_KEPT) return `A oficina guarda até ${MOST_KEPT} versões.`;
    const saved = this.d.store.add(got, this.rootOf(x), this.now());
    learnIt(saved.id, got);
    return saved;
  }

  /** From the next session on; from today's, before it opens. */
  follow(id: string, on: boolean): string | null {
    const s = this.d.store.get(id);
    if (!s) return "Essa estratégia não existe.";
    const today = b3Date(this.now());
    const following = s.from !== null && s.until === null;
    if (on === following) return null;
    if (!on) {
      // One that had not started leaves nothing behind.
      const began = s.from! <= today;
      this.d.store.follow(id, began ? s.from : null, began ? today : null);
    }
    else {
      if (s.from !== null) return "Uma versão que já parou não volta, para a conta dela não ter buracos. Salve uma versão nova.";
      if (s.archived) return "Tire a estratégia do arquivo primeiro.";
      if (this.d.store.all().filter((o) => o.from !== null && o.until === null).length >= MOST_FOLLOWED) return `São até ${MOST_FOLLOWED} estratégias acompanhadas ao mesmo tempo.`;
      const session = sessionOn(s.recipe.asset === "WIN" ? "win" : "wdo", today);
      this.d.store.follow(id, session.status === "open" && this.now() < session.openMs ? today : nextSession(today), null);
    }
    this.signals.reload();
    this.team.reload();
    return null;
  }

  archive(id: string, on: boolean): string | null {
    const s = this.d.store.get(id);
    if (!s) return "Essa estratégia não existe.";
    if (on && s.from !== null && s.until === null) return "Pare de acompanhar antes de arquivar.";
    this.d.store.archive(id, on ? this.now() : null);
    return null;
  }

  /** Every version that was ever followed. */
  followed = (): Strategy[] => this.d.store.all().filter((s) => s.from !== null);
  trial = (id: string): { at: number; trial: Trial } | null => {
    const s = this.d.store.get(id);
    return s && this.d.store.trial(s.recipe);
  };

  /** What each piece says on the candles closed so far, or why it cannot be told. */
  pieces(x: unknown, candles: (r: Recipe) => { past: C[]; today: C[] } | null): PieceNow[] | string {
    const got = this.valid(x);
    if (typeof got === "string") return got;
    const c = candles(got);
    return c ? piecesNow(got, c.past, c.today) : [];
  }

  private valid(x: unknown): Recipe | string {
    const got = RECIPE.safeParse((x as { receita?: unknown } | null)?.receita);
    return got.success ? got.data : (got.error.issues.find((i) => i.code === "custom")?.message ?? `A estratégia tem um valor fora da faixa${got.error.issues[0]?.path.length ? ` (${got.error.issues[0].path.join(", ")})` : ""}.`);
  }

  view(): WorkshopView {
    const today = b3Date(this.now());
    return {
      strategies: this.d.store.all().map((s) => ({ ...s, state: s.from === null ? "guardada" : s.until !== null ? "parada" : s.from > today ? "começa" : "acompanhada", verdict: this.d.store.trial(s.recipe)?.trial.verdict.kind ?? null })),
      attempts: this.d.store.attempts(), running: this.running, last: this.last, most: MOST_FOLLOWED,
    };
  }

  stop(): void {
    this.d.store.close();
  }
}
