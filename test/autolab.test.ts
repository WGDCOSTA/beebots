import { describe, expect, it } from "vitest";
import { AutoLab, type LabCommand } from "../src/autolab.js";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 9, 1, 12);

class MetaStore {
  values = new Map<string, string>();
  getMeta(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setMeta(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function lab(db: MetaStore, run: (args: LabCommand) => Promise<void>, now: () => number, overrides: Partial<ConstructorParameters<typeof AutoLab>[0]> = {}) {
  return new AutoLab({
    db,
    intervalHours: 24,
    scalpIntervalHours: 168,
    startDelayMin: 5,
    instruments: ["BTC-USDT-SWAP", "ETH-USDT-SWAP"],
    scalpCoins: ["BTC-USDT-SWAP"],
    scalpEnabled: true,
    run,
    now,
    ...overrides,
  });
}

describe("autonomous lab", () => {
  it("refreshes exact dynamic contracts on the engine endpoint and scopes the ranking", async () => {
    const commands: LabCommand[] = [];
    const db = new MetaStore();
    const contracts = ["BTC-USD_UM_XPERP-310404"];
    const auto = lab(db, async (args) => { commands.push(args); }, () => NOW, { instruments: () => contracts, historyBase: "https://eea.okx.com", scalpEnabled: false });
    expect(await auto.runDue()).toEqual(["ranking"]);
    expect(commands[0]).toEqual(["fetch", "--inst", contracts[0], "--bar", "1H", "--days", "365", "--base", "https://eea.okx.com", "--strict"]);
    expect(commands[1]).toEqual(["contracts", "--bar", "1H", "--inst", contracts[0]]);
    contracts[0] = "ETH-USD_UM_XPERP-310404";
    await auto.runDue(NOW + 24 * HOUR);
    expect(commands[2]).toContain(contracts[0]);
  });
  it("refreshes ranking and scalp evidence, then follows their independent durable schedules", async () => {
    const db = new MetaStore();
    const commands: LabCommand[] = [];
    let clock = NOW;
    const auto = lab(db, async (args) => { commands.push(args); }, () => clock);

    expect(await auto.runDue(clock)).toEqual(["ranking", "scalp"]);
    expect(commands).toEqual([
      ["fetch", "--inst", "BTC-USDT-SWAP,ETH-USDT-SWAP", "--bar", "1H", "--days", "365"],
      ["run", "--bar", "1H"],
      ["fetch", "--inst", "BTC-USDT-SWAP", "--bar", "1m", "--days", "14"],
      ["scalp", "--inst", "BTC-USDT-SWAP"],
    ]);
    expect(db.getMeta("autolab_ranking_success_at")).toBe(String(NOW));
    expect(db.getMeta("autolab_scalp_success_at")).toBe(String(NOW));

    clock = NOW + HOUR;
    expect(await auto.runDue(clock)).toEqual([]);
    clock = NOW + 24 * HOUR;
    expect(await auto.runDue(clock)).toEqual(["ranking"]);
    expect(auto.state(clock).scalp.due).toBe(false);
  });

  it("backs off a failed job and still runs the other job", async () => {
    const db = new MetaStore();
    let clock = NOW;
    let rankingFailures = 0;
    const auto = lab(db, async (args) => {
      if (args.includes("1H") && rankingFailures++ === 0) throw new Error("temporary history failure");
    }, () => clock);

    expect(await auto.runDue(clock)).toEqual(["scalp"]);
    expect(db.getMeta("autolab_ranking_success_at")).toBeNull();
    expect(db.getMeta("autolab_ranking_attempt_at")).toBe(String(NOW));

    clock = NOW + 30 * 60_000;
    expect(await auto.runDue(clock)).toEqual([]);
    clock = NOW + HOUR;
    expect(await auto.runDue(clock)).toEqual(["ranking"]);
  });

  it("does nothing when autonomous maintenance is disabled", async () => {
    const db = new MetaStore();
    let calls = 0;
    const auto = lab(db, async () => { calls++; }, () => NOW, { intervalHours: 0, scalpIntervalHours: 0 });
    expect(await auto.runDue()).toEqual([]);
    expect(calls).toBe(0);
  });

  it("rotates a live scalp universe durably and keeps passing instruments pinned", async () => {
    const db = new MetaStore();
    const commands: LabCommand[] = [];
    let clock = NOW;
    const universe = ["BTC-USDT-SWAP", "ETH-USDT-SWAP", "SOL-USDT-SWAP", "ARB-USDT-SWAP"];
    const auto = lab(db, async (args) => { commands.push(args); }, () => clock, {
      intervalHours: 0,
      scalpIntervalHours: 1,
      scalpCoins: () => universe,
      scalpBatchSize: 2,
      scalpPinned: () => ["HYPE-USDT-SWAP"],
    });

    expect(await auto.runDue()).toEqual(["scalp"]);
    expect(commands[0]).toContain("HYPE-USDT-SWAP,BTC-USDT-SWAP,ETH-USDT-SWAP");
    clock += HOUR;
    expect(await auto.runDue()).toEqual(["scalp"]);
    expect(commands[2]).toContain("HYPE-USDT-SWAP,SOL-USDT-SWAP,ARB-USDT-SWAP");
  });

  it("retries the same persisted scalp batch and advances only after the report callback succeeds", async () => {
    const db = new MetaStore();
    const fetched: string[] = [];
    let clock = NOW;
    let fail = true;
    const make = () => lab(db, async (args) => { if (args[0] === "fetch") fetched.push(args[2]!); }, () => clock, {
      intervalHours: 0,
      scalpIntervalHours: 1,
      scalpCoins: () => ["BTC-USDT-SWAP", "ETH-USDT-SWAP", "SOL-USDT-SWAP"],
      scalpBatchSize: 1,
      onScalpReport: () => { if (fail) throw new Error("ledger busy"); },
    });
    expect(await make().runDue()).toEqual([]);
    expect(db.getMeta("autolab_scalp_cursor")).toBeNull();
    fail = false;
    clock += HOUR;
    expect(await make().runDue()).toEqual(["scalp"]);
    expect(fetched).toEqual(["BTC-USDT-SWAP", "BTC-USDT-SWAP"]);
    expect(db.getMeta("autolab_scalp_cursor")).toBe("1");
  });
});
