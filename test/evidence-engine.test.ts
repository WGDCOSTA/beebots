import { expect, it } from "vitest";
import { Engine } from "../src/engine.js";
import { Db } from "../src/db.js";
import { EventBus } from "../src/events.js";
import { Alerts } from "../src/alerts.js";
import { Jev } from "../src/jev.js";
import { SimExecutor } from "../src/exec/executor.js";
import type { ResearchReport } from "../src/brains/marketResearch.js";
import { coin, NOW, position, testConfig, view } from "./fixtures.js";

it("adopts only flat bots, scans beyond owner coin lists, and does not duplicate simultaneous entries", async () => {
  const cfg = testConfig({ AUTONOMOUS_PAPER: "true", BROAD_MARKET_SCAN: "true", BEE_START_EQUITY_USD: "1000" });
  const s = coin("TEST", { updatedAt: NOW });
  const held = coin("HELD");
  const v = view([s, held]);
  const report: ResearchReport = { at: NOW, registered: 2, ranked: 2, scanned: 1, opportunities: 1,
    rows: [{ instId: s.instId, coin: s.coin, evaluated: 2, eligible: 2, longs: 2, shorts: 0, side: "long", methods: ["a", "b"], atrPct: 1, costBps: 15, betaBtc: null, correlationBtc: null, residualPct: null, reason: "paper_candidate" }] };
  const bars = [{ ts: NOW - 3_600_000, o: 100, h: 101, l: 99, c: 100, volUsd: 1e6, confirmed: true }];
  const feed = { view: () => v, refresh: async () => {}, refreshTickers: async () => {}, lastRefreshAt: NOW, candles1h: () => bars } as never;
  let calls = 0;
  const client = { async systemOne(req: unknown) {
    calls++;
    const labels = Object.keys((req as { questions: { action: { criteria: Record<string, string> } } }).questions.action.criteria);
    const choice = labels.find((l) => l.startsWith("EVIDENCE_LONG_")) ?? labels.find((l) => ["WAIT", "HOLD", "RIDE"].includes(l)) ?? labels[0]!;
    return { model: "fake", usage: { input_tokens: 1, output_tokens: 0 }, answers: { action: { type: "choice", choice, confidence: 1, probabilities: { [choice]: 1 } }, conviction: { type: "score", score: 3, confidence: 1, legend: {}, probabilities: {} } } } as never;
  } };
  const db = new Db(":memory:");
  const engine = new Engine({ cfg, db, feed, marketResearch: () => report, jev: new Jev({ ...cfg.jev, client, now: () => NOW }), exec: new SimExecutor(() => v, cfg.risk.takerFeeRate, () => NOW), bus: new EventBus(db), alerts: new Alerts(undefined), now: () => NOW });
  await engine.start();
  engine.stop();
  try {
    cfg.slots.bee1.coins = ["BTC"];
    engine.bees.bee3.position = position(held);
    engine.bees.bee3.cap = "trade_cap";
    engine.bees.bee4.cap = "trade_cap";
    await engine.tick();
    expect(engine.bees.bee1.position?.instId).toBe(s.instId);
    expect(engine.bees.bee2.position).toBeNull();
    expect(calls).toBe(1);
    const recorded = db.raw.prepare("SELECT e.metrics_json FROM decision_evaluations e JOIN decisions d ON d.id = e.decision_id WHERE d.bee = 'bee1' ORDER BY e.id DESC LIMIT 1").get() as { metrics_json: string };
    expect(JSON.parse(recorded.metrics_json)).toMatchObject({ source: "jev", deterministicBaselineChoice: "EVIDENCE_LONG_TEST" });
    expect(db.getMeta("evidence_bee1")).toBe("v1");
    expect(db.getMeta("evidence_bee3")).toBeNull();
  } finally { engine.stop(); db.close(); }
});
