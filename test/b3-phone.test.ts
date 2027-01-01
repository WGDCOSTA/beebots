import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PAUSED } from "../src/b3/controls.js";
import { Phone, SignalNotices, type Notice } from "../src/b3/phone.js";
import type { LiveView, SignalView } from "../src/b3/scalp/live.js";
import type { TeamView } from "../src/b3/scalp/team.js";

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "fone-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the phone", () => {
  const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
  let replies: Array<number | Error> = [];
  const net = (async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init.body)) as Record<string, unknown> });
    const r = replies.shift() ?? 200;
    if (r instanceof Error) throw r;
    return new Response("", { status: r });
  }) as typeof fetch;
  const phone = () => new Phone({ dir, fetch: net, now: () => 1000, wait: async () => {} });
  beforeEach(() => {
    sent.length = 0;
    replies = [];
  });

  it("sends nothing until it is turned on", async () => {
    const p = phone();
    expect(p.view()).toEqual({ topic: null, last: null });
    expect(await p.send({ title: "a", message: "b" })).toBe(false);
    expect(sent).toEqual([]);
  });

  it("draws a channel nobody can guess, and keeps it after a restart until turned off", () => {
    const p = phone();
    p.turn(true);
    const { topic } = p.view();
    expect(topic).toMatch(/^beebots(-[2-9a-hjkmnp-z]{4}){5}$/);
    p.turn(true);
    expect(phone().view().topic).toBe(topic);
    p.turn(false);
    expect(phone().view().topic).toBeNull();
    p.turn(true);
    expect(p.view().topic).not.toBe(topic);
  });

  it("sends, tries once more after a failure, and tells how it went", async () => {
    const p = phone();
    p.turn(true);
    replies = [new Error("sem rede"), 200];
    expect(await p.send({ title: "▲ COMPRA", message: "x", urgent: true })).toBe(true);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ url: "https://ntfy.sh/", body: { topic: p.view().topic, title: "▲ COMPRA", message: "x", priority: 5 } });
    expect(p.view().last).toEqual({ at: 1000, error: null });
    replies = [429, 429];
    expect(await p.send({ title: "a", message: "b" })).toBe(false);
    expect(p.view().last!.error).toContain("limite");
    replies = [new Error("ENOTFOUND"), new Error("ENOTFOUND")];
    await p.send({ title: "a", message: "b" });
    expect(p.view().last!.error).toContain("internet");
  });

  it("a damaged file means turned off", () => {
    writeFileSync(join(dir, "celular.json"), "{");
    expect(phone().view().topic).toBeNull();
    writeFileSync(join(dir, "celular.json"), '{"topic":"../x"}');
    expect(phone().view().topic).toBeNull();
  });
});

describe("the notice of a signal", () => {
  const T = Date.parse("2026-12-28T10:05:00-03:00");
  const signal = (x: Partial<SignalView> = {}): SignalView => ({
    side: 1, signalAt: T, shownAt: T + 1500, late: false, entry: 169_805, stop: 169_305, target: 170_805, stopPoints: -500, targetPoints: 1000,
    size: { loss: 500, contracts: 5 }, atStop: -101.5, atTarget: 199.5, moved: 0, now: 0, invite: true, why: "", result: null, ...x,
  });
  const view = (s: SignalView | null, watch = false, asset: "WIN" | "WDO" = "WIN") => ({ assets: [], error: null, rules: [{ method: "m", name: "Camarilla", asset, minutes: 5, watch, waiting: "", signal: s }] }) as unknown as LiveView;
  const team = (last: object[] = []) => ({ bees: [{ method: "m", last }] }) as unknown as TeamView;
  const run = (...looks: Array<[LiveView, TeamView]>) => {
    const out: Notice[] = [];
    const n = new SignalNotices((x) => void out.push(x));
    for (const [v, t] of looks) n.tick(v, t);
    return out;
  };

  it("says side, prices, points and reais for the contracts the bee took, once", () => {
    const now: [LiveView, TeamView] = [view(signal()), team([{ signalAt: T, contracts: 4, skipped: null }])];
    const out = run(now, now);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      title: "▲ COMPRA · WIN · Camarilla", urgent: true,
      message: [
        "Entrada a mercado, perto de 169.805",
        "Stop 169.305: −500 pontos, −R$ 400 com 4 contratos",
        "Alvo 170.805: +1.000 pontos, +R$ 800 com 4 contratos",
        "A abelha entrou com 4 contratos fictícios.",
        "Sinal das 10:05: só vale até 10:06. Valores antes dos custos. Regra ainda sem prova.",
      ].join("\n"),
    });
  });

  it("says when the bee stayed out, and why", () => {
    const out = run([view(signal({ side: -1, stop: 5510, entry: 5500, stopPoints: -10, target: null, targetPoints: null, size: { loss: 500, contracts: 5 } }), false, "WDO"), team([{ signalAt: T, contracts: 0, skipped: "notícia: IPCA" }])]);
    expect(out[0]!.title).toBe("▼ VENDA · WDO · Camarilla");
    expect(out[0]!.message).toContain("Stop 5.510,0: −10,0 pontos, −R$ 500 com 5 contratos");
    expect(out[0]!.message).toContain("Alvo: fim do pregão");
    expect(out[0]!.message).toContain("A abelha não entrou: notícia: IPCA.");
  });

  it("says nothing of a bee that the owner paused", () => {
    expect(run([view(signal()), team([{ signalAt: T, contracts: 0, skipped: PAUSED }])])).toEqual([]);
  });

  it("is only for rules that invite, while they invite", () => {
    expect(run([view(null), team()], [view(signal(), true), team()], [view(signal({ invite: false })), team()])).toEqual([]);
    expect(run([view(signal()), team()], [view(signal({ signalAt: T + 300_000 })), team()])).toHaveLength(2);
  });

  it("suggests one contract at least and five at most", () => {
    expect(run([view(signal({ size: { loss: 500, contracts: 0 } })), team()])[0]!.message).toContain("−R$ 100 com 1 contrato\n");
    expect(run([view(signal({ size: { loss: 500, contracts: 12 } })), team()])[0]!.message).toContain("com 5 contratos");
  });
});
