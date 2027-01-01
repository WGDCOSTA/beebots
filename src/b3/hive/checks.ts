// The AIs check each other. A lesson of one is given to later sessions only when more of the others agree than disagree,
// and a suggestion that they contest is not tested. Who writes something never checks it, and nothing contested is erased.
import type { Who } from "../opinion/brains.js";

/** Something that an AI said in the first round, for the others to check in the second. */
export interface Claim {
  id: string;
  brain: Who;
  kind: "licao" | "ideia";
  /** A lesson's: the bee that it is about. */
  bee: string | null;
  text: string;
}
export interface Check {
  /** The claim's. */
  id: string;
  agree: boolean;
  why: string;
}
/** "espera": nobody checked it. A tie is contested. */
export type Stand = "confirmada" | "contestada" | "espera";
export interface Checked {
  state: Stand;
  checks: Array<{ brain: Who; agree: boolean; why: string }>;
}

export const lessonId = (brain: Who, bee: string | null): string => `licao ${brain}${bee ? ` ${bee}` : ""}`;
export const ideaId = (brain: Who): string => `ideia ${brain}`;

/** `said`: the answers about one session. */
export function checkedBy(id: string, said: ReadonlyArray<{ brain: Who; checks?: Check[] }>): Checked {
  const checks = said.flatMap(({ brain, checks = [] }) => checks.filter((c) => c.id === id).map(({ agree, why }) => ({ brain, agree, why })));
  const yes = checks.filter((c) => c.agree).length;
  return { state: !checks.length ? "espera" : 2 * yes > checks.length ? "confirmada" : "contestada", checks };
}
