import { describe, expect, it } from "vitest";
import { activeFirst, turnText } from "../dashboard/src/b3Front.js";

const at = (s: string) => Date.parse(`${s}-03:00`);
const IE = "Europe/Dublin";
const both = (open: boolean, when: string | null, off: string | null = null) => {
  const t = { open, at: when === null ? null : at(when), off };
  return { WIN: t, WDO: t };
};

describe("the countdown of the first page", () => {
  it("counts to the close of the mini index, and says the hour of each one", () => {
    const turns = { WIN: { open: true, at: at("2026-12-28T18:25:00"), off: null }, WDO: { open: true, at: at("2026-12-28T18:30:00"), off: null } };
    expect(turnText(turns, at("2026-12-28T17:00:00"), IE)).toEqual({ label: "B3 fecha em", value: "01:25:00", under: "mini índice às 21h25, mini dólar às 21h30" });
  });

  it("follows the dollar in the minutes in which only it trades", () => {
    const turns = { WIN: { open: false, at: at("2026-12-29T09:00:00"), off: null }, WDO: { open: true, at: at("2026-12-28T18:30:00"), off: null } };
    expect(turnText(turns, at("2026-12-28T18:27:00"), IE)).toEqual({ label: "Mini dólar fecha em", value: "00:03:00", under: "às 21h30; o mini índice já fechou" });
  });

  it("counts to the opening, by the day where the owner is", () => {
    expect(turnText(both(false, "2026-12-29T09:00:00"), at("2026-12-29T08:00:00"), IE)).toEqual({ label: "B3 abre em", value: "01:00:00", under: "hoje às 12h" });
    expect(turnText(both(false, "2026-12-29T09:00:00"), at("2026-12-28T19:00:00"), IE).under).toBe("amanhã às 12h");
    // Past midnight in Dublin it is still the day before in Brasília.
    expect(turnText(both(false, "2026-12-29T09:00:00"), at("2026-12-28T22:00:00"), IE).under).toBe("hoje às 12h");
  });

  it("names a day that is further away, and why today has no session", () => {
    expect(turnText(both(false, "2027-01-04T09:00:00", "Véspera de Ano-Novo"), at("2026-12-31T09:00:00"), IE)).toEqual({ label: "B3 abre em", value: "4 d 00:00:00", under: "segunda, 04/01, às 12h. Hoje: Véspera de Ano-Novo" });
  });

  it("admits that it does not know", () => {
    expect(turnText(both(false, null), at("2027-03-12T20:00:00"), IE)).toEqual({ label: "B3 abre em", value: "—", under: "horário ainda não cadastrado" });
  });
});

it("puts on top who is in a trade, then who traded today, and keeps the order of the others", () => {
  const bee = (id: string, position: object | null, trades: number) => ({ id, position, today: { trades } });
  expect(activeFirst([bee("a", null, 0), bee("b", null, 2), bee("c", {}, 0), bee("d", null, 0), bee("e", {}, 1)]).map((b) => b.id)).toEqual(["c", "e", "b", "a", "d"]);
});
