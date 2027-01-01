// Which AI speaks for each bee in the hive's talk: the one that the owner chose or, without a choice, the ones that have
// a key take turns. It changes no rule: a bee without a voice trades just the same.
import { WHO, type Who } from "../opinion/brains.js";
import { FROZEN } from "../scalp/frozen.js";

const parentIn = (method: string): string => method.split("~")[0]!;

/** Null: nobody. A chosen AI without a key is not replaced by another. `able`: those that have a key. */
export function voiceOf(method: string, chosen: (method: string) => Who | null, able: readonly Who[]): Who | null {
  const own = chosen(method) ?? chosen(parentIn(method));
  if (own) return able.includes(own) ? own : null;
  const at = FROZEN.rules.findIndex((r) => r.method === parentIn(method));
  return able.length && at >= 0 ? WHO.filter((w) => able.includes(w))[at % able.length]! : null;
}
