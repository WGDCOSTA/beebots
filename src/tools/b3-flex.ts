// The workshop's test, in a process of its own: a recipe comes in as JSON, its numbers go out as JSON. Started by the engine.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { loadB3Config } from "../b3/config.js";
import { RECIPE } from "../b3/flex/recipe.js";
import { tryOut } from "../b3/flex/trial.js";
import { fromStore } from "../b3/scalp/lab.js";
import { ScalpStore } from "../b3/scalp/store.js";
import { B3Store } from "../b3/store.js";

const { dir } = loadB3Config(process.env);
text(process.stdin).then(
  (body) => {
    const [bars, lab] = [join(dir, "b3.sqlite"), join(dir, "scalp.sqlite")];
    const hidden = existsSync(lab) ? (new ScalpStore(lab, true).vaultPeriod()?.to ?? null) : null;
    process.stdout.write(JSON.stringify(tryOut(RECIPE.parse(JSON.parse(body)), { dir, candles: existsSync(bars) ? fromStore(new B3Store(bars)) : null, hidden })));
  },
).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
