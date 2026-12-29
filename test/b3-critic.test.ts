import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BrainError } from "../src/brains/llm.js";
import { ANSWER, Critic, NEEDS, promptOf, type Opinion } from "../src/b3/news/critic.js";
import { NewsKey, CLAUDE_KEY } from "../src/b3/news/finnhub.js";
import type { Market } from "../src/b3/news/topics.js";

const MIN = 60_000;
const NOON = Date.parse("2027-01-06T15:00:00Z");
const KEY = `sk-ant-api03-${"a".repeat(40)}`;
const WAR = { id: "guerra", name: "Guerra ou ataque militar", markets: ["WIN", "WDO", "XAU"] as Market[] };
const news = (over: object = {}) => ({ outlet: "CNBC", title: "US attacks Cuba", link: "https://www.cnbc.com/a", at: NOON - MIN, topic: WAR, ...over });

class Scene {
  now = NOON;
  key: string | null = KEY;
  prices: Partial<Record<Market, number>> = { WIN: 160_000, WDO: 5600, XAU: 3600 };
  asked: string[] = [];
  answer: () => Promise<Opinion> = async () => ({ notes: { WIN: -0.5, WDO: 0.5, XAU: 1 }, why: "Fuga do risco.", model: "m" });
  path = join(mkdtempSync(join(tmpdir(), "critic-")), "alertas.sqlite");
  critic = this.open();
  open() {
    return new Critic({ path: this.path, key: () => this.key, now: () => this.now, log: () => {}, price: (m) => this.prices[m] ?? null, check: async () => null, ask: (_key, prompt) => (this.asked.push(prompt), this.answer()) });
  }
  /** A note, and the price fifteen minutes later. */
  async round(win: number, topic = "guerra") {
    this.prices.WIN = 160_000;
    await this.critic.consider(news({ topic: { ...WAR, id: topic } }));
    this.now += 15 * MIN;
    this.prices.WIN = 160_000 * (1 + win);
    this.critic.tick();
    this.now += 76 * MIN;
  }
}

describe("the note of impact", () => {
  it("is written down with the price of when it was ready, and measured fifteen minutes later", async () => {
    const s = new Scene();
    s.answer = async () => ((s.now += 10_000), (s.prices.WIN = 159_000), { notes: { WIN: -0.5, WDO: 0.5, XAU: 1 }, why: "Fuga do risco.", model: "m" });
    await s.critic.consider(news());
    expect(s.critic.view().latest).toMatchObject([{ title: "US attacks Cuba", notes: { WIN: -0.5, WDO: 0.5, XAU: 1 }, why: "Fuga do risco.", after: null }]);
    s.now += 15 * MIN;
    s.prices = { WIN: 158_205, WDO: 5600 };
    s.critic.tick();
    const { latest, score } = s.critic.view();
    expect(latest[0]!.after!.WIN).toBeCloseTo(-0.005);
    expect(latest[0]!.after).not.toHaveProperty("XAU");
    expect(score.WIN).toMatchObject({ n: 1, hits: 1, verdict: null });
    // A price that did not move says neither yes nor no.
    expect(score.WDO.n).toBe(0);
  });
  it("too late to measure: it stays without a measure", async () => {
    const s = new Scene();
    await s.critic.consider(news());
    s.now += 25 * MIN;
    s.critic.tick();
    expect(s.critic.view().latest[0]!.after).toEqual({});
  });
  it("asks once for a happening, also after a restart, and only for markets with a price", async () => {
    const s = new Scene();
    s.prices = { XAU: 3600 };
    await Promise.all([s.critic.consider(news()), s.critic.consider(news({ outlet: "InfoMoney", link: "https://x/2" }))]);
    expect(s.asked).toHaveLength(1);
    expect(Object.keys(s.critic.view().latest[0]!.notes)).toEqual(["XAU"]);
    s.critic.stop();
    s.critic = s.open();
    await s.critic.consider(news());
    expect(s.asked).toHaveLength(1);
    s.prices = {};
    s.now += 61 * MIN;
    await s.critic.consider(news());
    expect(s.asked).toHaveLength(1);
  });
  it("knows how much it spent today and in the last thirty days", async () => {
    const s = new Scene();
    s.answer = async () => ({ notes: { WIN: 1 }, why: "", model: "m", usd: 0.01 });
    await s.round(0);
    s.now += 24 * 60 * MIN;
    await s.round(0);
    expect(s.critic.spent()).toMatchObject({ today: { n: 1, usd: 0.01 }, month: { n: 2 } });
    expect(s.open().spent().month.usd).toBeCloseTo(0.02);
    s.now += 31 * 24 * 60 * MIN;
    expect(s.critic.spent().month).toEqual({ n: 0, usd: 0 });
  });
  it("without a key it asks nothing, and the past stays", async () => {
    const s = new Scene();
    await s.critic.consider(news());
    s.key = null;
    s.now += 61 * MIN;
    await s.critic.consider(news());
    expect([s.asked.length, s.critic.view().on, s.critic.view().latest.length]).toEqual([1, false, 1]);
  });
  it("spends at most twenty questions a day, failures too", async () => {
    const s = new Scene();
    s.answer = async () => { throw new BrainError("claude", 529, "overloaded"); };
    for (let i = 0; i < 25; i++) await s.critic.consider(news());
    expect(s.asked).toHaveLength(20);
    expect(s.critic.view()).toMatchObject({ error: expect.stringMatching(/529/), latest: [] });
    s.now += 24 * 60 * MIN;
    await s.critic.consider(news());
    expect(s.asked).toHaveLength(21);
  });
  it("a refused key and an empty account are told in plain words, never with the key", async () => {
    const s = new Scene();
    for (const [status, text, said] of [[401, `bad ${KEY}`, /recusou a chave/], [400, "Your credit balance is too low", /crédito/], [429, "x", /limite/]] as const) {
      s.answer = async () => { throw new BrainError("claude", status, text); };
      await s.critic.consider(news());
      expect(s.critic.view().error).toMatch(said);
      expect(JSON.stringify(s.critic.view())).not.toContain(KEY);
    }
    s.answer = async () => ({ notes: { WIN: 0 }, why: "", model: "m" });
    await s.critic.consider(news());
    expect(s.critic.view().error).toBeNull();
  });
});

describe("the verdict", () => {
  it("thirty-three of fifty is what luck gives less than once in twenty for the three markets together", () => {
    const tail = (k: number) => { let [c, sum] = [1, 0]; for (let i = 0; i <= 50; i++) { if (i >= k) sum += c; c = (c * (50 - i)) / (i + 1); } return sum / 2 ** 50; };
    expect(NEEDS).toEqual({ notes: 50, hits: 33 });
    expect(3 * tail(NEEDS.hits)).toBeLessThan(0.05);
    expect(3 * tail(NEEDS.hits - 1)).toBeGreaterThan(0.05);
  });
  it("comes once, from the first fifty, and later notes do not change it", async () => {
    const s = new Scene();
    for (let i = 0; i < 49; i++) await s.round(i < 33 ? -0.001 : 0.001);
    expect(s.critic.view().score.WIN).toMatchObject({ n: 49, hits: 33, verdict: null });
    await s.round(0.001);
    expect(s.critic.view().score.WIN).toMatchObject({ n: 50, hits: 33, verdict: "acerta" });
    for (let i = 0; i < 10; i++) await s.round(0.001);
    expect(s.critic.view().score.WIN).toMatchObject({ n: 60, hits: 33, verdict: "acerta" });
    expect(s.critic.view().score.WDO.verdict).toBeNull();
  });
  it("two subjects in the same minutes count as one", async () => {
    const s = new Scene();
    await s.critic.consider(news());
    await s.critic.consider(news({ topic: { ...WAR, id: "petroleo" } }));
    s.now += 15 * MIN;
    s.prices.WIN = 150_000;
    s.critic.tick();
    expect(s.critic.view().latest).toHaveLength(2);
    expect(s.critic.view().score.WIN.n).toBe(1);
  });
});

describe("what goes out and what comes back", () => {
  it("sends the headline, who wrote it and when, and nothing of the owner", () => {
    expect(JSON.parse(promptOf(news(), ["WIN"]))).toEqual({ headline: "US attacks Cuba", outlet: "CNBC", published: "2027-01-06T14:59:00.000Z", subject: WAR.name, markets: ["WIN"] });
  });
  it("a note outside the scale is refused", () => {
    expect(ANSWER.safeParse({ WIN: -1, WDO: 0.5, XAU: 0, why: "x" }).success).toBe(true);
    for (const bad of [{ WIN: 3, WDO: 0, XAU: 0, why: "x" }, { WIN: 0, WDO: 0, why: "x" }, { WIN: "1", WDO: 0, XAU: 0, why: "x" }]) expect(ANSWER.safeParse(bad).success).toBe(false);
  });
  it("takes a Claude key, and not one that manages the account", () => {
    const key = new NewsKey(mkdtempSync(join(tmpdir(), "key-")), CLAUDE_KEY);
    expect([key.set("abcdefghij0123456789"), key.set(`sk-ant-admin01-${"a".repeat(40)}`), key.set(KEY), key.get()]).toEqual([false, false, true, KEY]);
  });
});
