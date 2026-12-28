import { describe, expect, it } from "vitest";
import { b3Date, calendarWarnings, phaseAt, sessionOn, turnAhead } from "../src/b3/calendar.js";
import { rootOf } from "../src/b3/types.js";

const at = (s: string) => Date.parse(`${s}-03:00`);

describe("B3 calendar", () => {
  it("opens and closes each kind at its own time", () => {
    expect(sessionOn("win", "2026-12-28")).toEqual({ status: "open", date: "2026-12-28", openMs: at("2026-12-28T09:00:00"), closeMs: at("2026-12-28T18:25:00") });
    expect(sessionOn("wdo", "2026-12-28")).toMatchObject({ closeMs: at("2026-12-28T18:30:00") });
    expect(sessionOn("stock", "2026-12-28")).toMatchObject({ openMs: at("2026-12-28T10:00:00"), closeMs: at("2026-12-28T17:55:00") });
  });

  it("is closed on holidays and weekends", () => {
    for (const d of ["2026-12-27", "2026-12-31", "2027-01-01", "2027-02-08"]) expect(sessionOn("win", d).status).toBe("closed");
  });

  it("opens at 13:00 on Ash Wednesday", () => {
    expect(sessionOn("stock", "2027-02-10")).toMatchObject({ status: "open", openMs: at("2027-02-10T13:00:00"), closeMs: at("2027-02-10T17:55:00") });
  });

  it("never guesses beyond its rules", () => {
    expect(sessionOn("win", "2027-03-15").status).toBe("unknown");
    expect(phaseAt("win", at("2027-03-15T10:00:00"))).toBe("unknown");
  });

  it("knows a listed holiday is closed even past its hours", () => {
    expect(sessionOn("win", "2027-04-21").status).toBe("closed");
  });

  it("treats open as inclusive and close as exclusive", () => {
    expect(phaseAt("win", at("2026-12-28T08:59:59"))).toBe("before");
    expect(phaseAt("win", at("2026-12-28T09:00:00"))).toBe("open");
    expect(phaseAt("win", at("2026-12-28T18:25:00"))).toBe("after");
    expect(phaseAt("win", at("2026-12-27T12:00:00"))).toBe("closed");
  });

  it("warns 15 days before the rules end", () => {
    expect(calendarWarnings(at("2027-02-24T12:00:00"))).toEqual([]);
    expect(calendarWarnings(at("2027-02-25T12:00:00"))[0]).toContain("12/03/2027");
    expect(calendarWarnings(at("2027-03-20T12:00:00"))[0]).toContain("12/03/2027");
  });

  it("says when the session closes, or when the next one opens", () => {
    expect(turnAhead("win", at("2026-12-28T12:00:00"))).toEqual({ open: true, at: at("2026-12-28T18:25:00"), off: null });
    expect(turnAhead("wdo", at("2026-12-28T18:27:00"))).toEqual({ open: true, at: at("2026-12-28T18:30:00"), off: null });
    expect(turnAhead("win", at("2026-12-28T08:00:00"))).toEqual({ open: false, at: at("2026-12-28T09:00:00"), off: null });
    expect(turnAhead("win", at("2026-12-28T18:25:00"))).toEqual({ open: false, at: at("2026-12-29T09:00:00"), off: null });
  });

  it("skips the days without a session, and says why today has none", () => {
    expect(turnAhead("win", at("2026-12-30T20:00:00"))).toEqual({ open: false, at: at("2027-01-04T09:00:00"), off: null });
    expect(turnAhead("win", at("2026-12-31T10:00:00"))).toEqual({ open: false, at: at("2027-01-04T09:00:00"), off: "Véspera de Ano-Novo" });
  });

  it("does not guess the next opening beyond its rules", () => {
    expect(turnAhead("win", at("2027-03-12T20:00:00"))).toEqual({ open: false, at: null, off: null });
  });

  it("dates by the Brasilia day", () => {
    expect(b3Date(Date.parse("2026-12-29T02:59:00Z"))).toBe("2026-12-28");
    expect(b3Date(Date.parse("2026-12-29T03:00:00Z"))).toBe("2026-12-29");
  });
});

it("maps symbols to roots", () => {
  expect(["WING27", "WDOF27", "WIN$N", "PETR4", "ABCD3", "WINX"].map(rootOf)).toEqual(["WIN", "WDO", "WIN", "PETR4", null, null]);
});
