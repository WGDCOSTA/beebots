// Late rejections of requests that were already given up.
import { log } from "./log.js";
import { safeError } from "./redact.js";

// When a Jev call times out while its answer is still arriving, @typesafe-ai/sdk 0.6.0 can leave the aborted response's
// body promise without a handler. The call itself has already failed and been handled (the bunny holds), so that late
// rejection is harmless, but Node would stop the whole engine for it and every bunny would pause while Docker restarts
// it (seen 2026-10-01 22:21 and 2026-10-02 00:00 UTC). Only an AbortError is let go, with a log line; any other
// unhandled rejection still stops the process as before.
export function letGoOfAborted(reason: unknown): void {
  if (reason instanceof Error && reason.name === "AbortError") {
    log.warn("ignored a late rejection from an aborted request", { err: safeError(reason) });
    return;
  }
  throw reason;
}
