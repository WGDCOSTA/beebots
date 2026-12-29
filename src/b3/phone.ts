// Notices on the owner's phone, through the free ntfy app: a channel with a random name, which works as its password.
// Only the text of a notice leaves this computer. A signal is told once, while it still invites.
import { randomInt } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { writePrivateJson } from "../settings.js";
import { DEFAULTS, PAUSED } from "./controls.js";
import type { Asset } from "./scalp/download.js";
import type { LiveView } from "./scalp/live.js";
import type { TeamView } from "./scalp/team.js";
import { bothClocks, clockHere } from "./here.js";

const SERVER = "https://ntfy.sh/";
/** Typed by hand on a phone: no letters or digits that look alike. */
const LETTERS = "23456789abcdefghjkmnpqrstuvwxyz";
const TOPIC = /^beebots(-[2-9a-hjkmnp-z]{4}){5}$/;
const TIMEOUT_MS = 5000;
const AGAIN_MS = 2000;

export interface Notice {
  title: string;
  message: string;
  urgent?: boolean;
}
export interface PhoneView {
  topic: string | null;
  last: { at: number; error: string | null } | null;
}

export class Phone {
  private topic: string | null;
  private last: PhoneView["last"] = null;
  private file: string;

  constructor(private d: { dir: string; fetch: typeof fetch; now?: () => number; wait?: (ms: number) => Promise<void> }) {
    this.file = join(d.dir, "celular.json");
    this.topic = this.read();
  }

  private read(): string | null {
    try {
      const { topic } = JSON.parse(readFileSync(this.file, "utf8")) as { topic?: unknown };
      return typeof topic === "string" && TOPIC.test(topic) ? topic : null;
    } catch {
      return null;
    }
  }

  /** Turning it on again draws another channel: who knew the old one stops receiving. */
  turn(on: boolean): void {
    if (on === (this.topic !== null)) return;
    if (on) {
      const topic = `beebots${Array.from({ length: 5 }, () => `-${Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("")}`).join("")}`;
      writePrivateJson(this.file, { topic });
      this.topic = topic;
    } else {
      rmSync(this.file, { force: true });
      this.topic = null;
    }
    this.last = null;
  }

  /** Never throws. False when it is off or did not go. */
  async send(n: Notice): Promise<boolean> {
    const { topic } = this;
    if (!topic) return false;
    let error = await this.post(topic, n);
    if (error) {
      await (this.d.wait ?? ((ms) => new Promise<void>((ok) => setTimeout(ok, ms))))(AGAIN_MS);
      error = await this.post(topic, n);
    }
    if (this.topic === topic) this.last = { at: (this.d.now ?? Date.now)(), error };
    return !error;
  }

  private async post(topic: string, n: Notice): Promise<string | null> {
    try {
      const r = await this.d.fetch(SERVER, {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({ topic, title: n.title, message: n.message, priority: n.urgent ? 5 : 4 }),
      });
      if (r.ok) return null;
      return r.status === 429 ? "O ntfy recusou: passou do limite gratuito de avisos." : `O ntfy recusou o aviso (erro ${r.status}).`;
    } catch {
      return "Sem resposta do ntfy. Confira a internet.";
    }
  }

  view(): PhoneView {
    return { topic: this.topic, last: this.last };
  }
}

const POINT: Record<Asset, number> = { WIN: 0.2, WDO: 10 };
const VALID_MS = 60_000;
const sign = (x: number) => (x < 0 ? "−" : "+");
const reais = (x: number) => `${sign(x)}R$ ${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(Math.abs(x))}`;

/** "Stop 169.100: −490 pontos, −R$ 490 com 5 contratos". Gold: dollars an ounce, and no contracts. */
export function levelText(market: Asset | "XAU", label: string, price: number, points: number, contracts: number | null): string {
  const digits = market === "WIN" ? 0 : market === "WDO" ? 1 : 2;
  const number = (x: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x);
  const moved = `${label} ${number(price)}: ${sign(points)}${number(Math.abs(points))}`;
  return market === "XAU" || contracts === null ? `${moved} dólares por onça` : `${moved} pontos, ${reais(points * POINT[market] * contracts)} com ${contracts} ${contracts === 1 ? "contrato" : "contratos"}`;
}

export class SignalNotices {
  private told = new Set<string>();
  constructor(
    private send: (n: Notice) => void,
    private most: () => number = () => DEFAULTS.contracts,
  ) {}

  tick(signals: LiveView, team: TeamView): void {
    for (const { method, name, asset, watch, signal: s } of signals.rules) {
      if (watch || !s?.invite || s.entry === null) continue;
      const key = `${method} ${s.signalAt}`;
      if (this.told.has(key)) continue;
      this.told.add(key);

      const digits = asset === "WIN" ? 0 : 1;
      const number = (x: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x);
      const bee = team.bees.find((b) => b.method === method)?.last.find((x) => x.signalAt === s.signalAt);
      if (bee?.skipped === PAUSED) continue;
      const n = bee?.contracts || Math.min(this.most(), Math.max(1, s.size?.contracts ?? 1));
      const contracts = `${n} ${n === 1 ? "contrato" : "contratos"}`;
      const end = (label: string, price: number, points: number) => levelText(asset, label, price, points, n);
      this.send({
        title: `${s.side > 0 ? "▲ COMPRA" : "▼ VENDA"} · ${asset} · ${name}`, urgent: true,
        message: [
          `Entrada a mercado, perto de ${number(s.entry)}`,
          end("Stop", s.stop, s.stopPoints ?? 0),
          s.target === null || s.targetPoints === null ? "Alvo: fim do pregão" : end("Alvo", s.target, s.targetPoints),
          ...(bee ? [bee.skipped ? `A abelha não entrou: ${bee.skipped}.` : `A abelha entrou com ${contracts} ${n === 1 ? "fictício" : "fictícios"}.`] : []),
          `Sinal das ${bothClocks(s.signalAt)}: só vale até ${clockHere(s.signalAt + VALID_MS)}. Valores antes dos custos. Regra ainda sem prova.`,
        ].join("\n"),
      });
    }
  }
}
