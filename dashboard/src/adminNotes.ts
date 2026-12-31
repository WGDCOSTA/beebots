// What the owner should look at on the general panel, for Brazil. No React, so it is tested from the root suite.
import type { AdminView } from "../../src/b3/admin.js";

export interface Note {
  /** "bad" stops something; "warn" can wait. */
  tone: "bad" | "warn";
  text: string;
}
const DAY_MS = 86_400_000;
/** A long weekend with a holiday on each side. */
const OLD_COPY_MS = 6 * DAY_MS;

export function notesOf(v: Pick<AdminView, "now" | "health" | "brains" | "note" | "jev" | "controls">): Note[] {
  const { health: h, controls } = v;
  const out: Note[] = [];
  const add = (tone: Note["tone"], text: string | null | undefined | false) => text && out.push({ tone, text });
  add("bad", controls.error);
  // With the markets closed, a reader that is off is no trouble.
  for (const w of h.warnings) add(h.open ? "bad" : "warn", h.reader.connected || h.open || !w.startsWith("Leitor parado") ? w : null);
  add("bad", h.copies.error && `Cópia de segurança: ${h.copies.error}`);
  if (!h.copies.error && !h.copies.busy) add("warn", h.copies.last === null ? "Ainda não há cópia de segurança." : v.now - h.copies.last > OLD_COPY_MS && "A última cópia de segurança tem mais de 6 dias.");
  add("bad", h.phone.on && h.phone.last?.error && `Avisos no celular: ${h.phone.last.error}`);
  for (const b of v.brains) add("warn", b.on && b.error && `${b.label}: ${b.error}`);
  add("warn", v.note.on && v.note.error && `Nota de impacto: ${v.note.error}`);
  add("warn", v.jev.on && v.jev.error && `Jev: ${v.jev.error}`);
  return out;
}
