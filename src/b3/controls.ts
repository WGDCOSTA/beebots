// What the owner decides on the panel: how much each trade and each day may lose, how many contracts, who rests,
// and which AI speaks for each bee.
// Only the owner changes it: no agent and no AI writes here. The defaults are the ones that the rules were tested with.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { writePrivateJson } from "../settings.js";
import { BRAIN, WHO, type Who } from "./opinion/brains.js";

/** In reais, but for the contracts. `risk`: of one trade. */
export interface Limits {
  risk: number;
  day: number;
  contracts: number;
}
export const DEFAULTS: Limits = { risk: 500, day: 2000, contracts: 5 };
/** The owner accepts to lose from 500 to 2,000, with up to five contracts. */
export const RANGE = { reais: [500, 2000], contracts: [1, 5] } as const;
export const PAUSED = "pausada por você";
const KEEP = 20;

const reais = z.number().int().min(RANGE.reais[0]).max(RANGE.reais[1]);
const LIMITS = z.object({ risk: reais, day: reais, contracts: z.number().int().min(RANGE.contracts[0]).max(RANGE.contracts[1]) }).refine((x) => x.day >= x.risk);
const SAVED = z.object({ limits: LIMITS, paused: z.array(z.string()), voices: z.record(z.string(), z.enum(WHO)).default({}), changes: z.array(z.object({ at: z.number(), what: z.string() })) });
type Saved = z.infer<typeof SAVED>;

export interface ControlsView {
  limits: Limits;
  defaults: Limits;
  range: typeof RANGE;
  /** The newest first. */
  changes: Array<{ at: number; what: string }>;
  error: string | null;
}
const number = (x: number) => new Intl.NumberFormat("pt-BR").format(x);

export class Controls {
  private file: string;
  private saved: Saved = { limits: DEFAULTS, paused: [], voices: {}, changes: [] };
  /** It cannot be known who was paused: nobody goes in. */
  private broken = false;

  constructor(
    dir: string,
    private now: () => number = Date.now,
  ) {
    this.file = join(dir, "controles.json");
    if (!existsSync(this.file)) return;
    try {
      this.saved = SAVED.parse(JSON.parse(readFileSync(this.file, "utf8")));
    } catch {
      this.broken = true;
    }
  }

  limits = (): Limits => this.saved.limits;
  paused = (id: string): boolean => this.broken || this.saved.paused.includes(id);

  /** Why not, or null. */
  setLimits(x: unknown): string | null {
    const got = LIMITS.safeParse(x);
    if (!got.success) return `Use de R$ ${number(RANGE.reais[0])} a R$ ${number(RANGE.reais[1])}, com o limite do dia igual ou maior que o da operação, e de ${RANGE.contracts[0]} a ${RANGE.contracts[1]} contratos.`;
    const { risk, day, contracts } = got.data;
    this.save({ ...this.saved, limits: got.data }, `Limites: R$ ${number(risk)} por operação, R$ ${number(day)} por dia, até ${contracts} ${contracts === 1 ? "contrato" : "contratos"}`);
    return null;
  }

  /** False while the file is broken: one alone cannot come back. */
  pause(id: string, on: boolean, name: string): boolean {
    if (this.broken) return false;
    if (on === this.saved.paused.includes(id)) return true;
    this.save({ ...this.saved, paused: [...this.saved.paused.filter((x) => x !== id), ...(on ? [id] : [])] }, `${name} ${on ? "pausada" : "de volta"}`);
    return true;
  }

  /** Which AI the owner chose to speak for a bee. Null: they take turns. */
  voice = (id: string): Who | null => this.saved.voices[id] ?? null;
  /** False while the file is broken: saving it would let the paused ones back in. */
  setVoice(id: string, who: Who | null, name: string): boolean {
    if (this.broken) return false;
    if (who === this.voice(id)) return true;
    const others = Object.entries(this.saved.voices).filter(([x]) => x !== id);
    this.save({ ...this.saved, voices: Object.fromEntries([...others, ...(who ? [[id, who] as const] : [])]) }, `${name}: ${who ? `a voz agora é ${BRAIN[who].label}` : "a voz voltou ao rodízio das IAs"}`);
    return true;
  }

  /** Written first: what could not be kept does not count. */
  private save(next: Saved, what: string): void {
    const saved = { ...next, changes: [{ at: this.now(), what }, ...next.changes].slice(0, KEEP) };
    writePrivateJson(this.file, saved);
    [this.saved, this.broken] = [saved, false];
  }

  view(): ControlsView {
    return { limits: this.saved.limits, defaults: DEFAULTS, range: RANGE, changes: this.saved.changes, error: this.broken ? "O arquivo controles.json está com defeito. Todas as abelhas ficam paradas até você salvar os limites de novo." : null };
  }
}
