import { describe, expect, it } from "vitest";
import { beside, statusOf, type Row } from "../dashboard/src/operadorModel.js";
import type { OperatorView } from "../src/b3/operator.js";

const state = (o: object = {}) => ({ blocked: null, stops: [], open: [], orders: [], ...o }) as unknown as OperatorView["state"];
const view = (o: Partial<OperatorView> = {}): OperatorView => ({ now: 100, on: true, at: 99, pressed: false, state: state(), ...o });
const stop = (kind: string, text: string) => ({ kind, text, at: 1 });
const held = [{ id: "a", stop: 1, side: 1 }];

describe("the pretend operator on the page", () => {
  it("never looks stopped while something is open, and says when it is off with a position", () => {
    expect(statusOf(view())).toMatchObject({ text: "● Ligado", stoppable: true, again: false });
    expect(statusOf(view({ pressed: true, state: state({ open: held }) }))).toMatchObject({ text: "■ Parando", stoppable: false, again: true });
    expect(statusOf(view({ pressed: true, state: state({ open: held, stops: [stop("botao", "o botão")] }) }))).toMatchObject({ text: "■ Parando", more: "Fechando 1 posição aberta." });
    expect(statusOf(view({ state: state({ stops: [stop("botao", "o botão")] }) }))).toMatchObject({ text: "■ Parado", more: "O botão.", again: true, stoppable: false });
    expect(statusOf(view({ on: false, state: state({ open: held }) }))).toMatchObject({ text: "■ Desligado com posição aberta", tone: "bad", stoppable: true });
    expect(statusOf(view({ on: false, at: null, state: null }))).toMatchObject({ text: "○ Desligado", stoppable: true });
    expect(statusOf(view({ on: false, pressed: true }))).toMatchObject({ text: "○ Desligado, com parada pedida", again: true });
  });

  it("a limit of the day cannot be lifted, and the month has its own button", () => {
    expect(statusOf(view({ state: state({ stops: [stop("dia", "o limite")] }) }))).toMatchObject({ text: "■ Parado", again: false, month: false, stoppable: true });
    expect(statusOf(view({ state: state({ stops: [stop("mes", "o limite")] }) }))).toMatchObject({ again: false, month: true });
  });

  it("sums only what both did, by contract", () => {
    const o = (closed: number, reais: number | null, sim: number | null, volume = 1) => ({ state: reais === null ? "aberta" : "fechada", closed, reais, volume, bySim: { reais: sim } }) as Row;
    expect(beside([o(30, 40, 21, 2), o(20, 5, null), o(10, -10.1, -9.6), o(40, null, 7)])).toEqual({ at: [10, 30], operator: [-10.1, 9.9], sim: [-9.6, 11.4] });
  });
});
