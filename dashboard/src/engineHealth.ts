// Is the crypto engine well? Fresh prices are not enough: it can be up while the decisions fail. No React, so it is tested from the root suite.
export interface Recent {
  /** Decisions of the last hour, and how many of them got no answer. */
  n: number;
  errors: number;
  last: string | null;
}
const BAD_SHARE = 0.2;

export function healthOf(h: { ok: boolean; marketAgeMs: number }, recent: Recent | undefined): { tone: "good" | "bad"; text: string; why: string | null } {
  if (!h.ok) return { tone: "bad", text: "■ stale data", why: `market data is ${Math.round(h.marketAgeMs / 1000)} s old` };
  if (recent && recent.errors > 0 && recent.errors >= recent.n * BAD_SHARE) return { tone: "bad", text: "▲ decisions failing", why: `${recent.errors} of ${recent.n} decisions failed in the last hour${recent.last ? `: ${recent.last}` : ""}` };
  return { tone: "good", text: "● healthy", why: null };
}
