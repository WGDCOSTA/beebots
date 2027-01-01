// Two separate secrets: the owner's password (stored only as a hash) opens the page; the reader's token only lets it
// deliver data. Neither has anything to do with the broker login, which lives in MetaTrader.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hashPassword, MAX_PASSWORD, MIN_PASSWORD } from "../gate.js";
import { writePrivateJson } from "../settings.js";

export interface B3Auth {
  passwordHash: string;
  ingestToken: string;
}

const file = (dir: string) => join(dir, "auth.json");

export function readAuth(dir: string): B3Auth | null {
  try {
    const a = JSON.parse(readFileSync(file(dir), "utf8")) as Partial<B3Auth>;
    return a.passwordHash && a.ingestToken ? { passwordHash: a.passwordHash, ingestToken: a.ingestToken } : null;
  } catch {
    return null;
  }
}

/** Sets the password. The reader's token is created once and survives password changes. */
export function writeAuth(dir: string, password: string): B3Auth {
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) throw new Error(`A senha precisa ter de ${MIN_PASSWORD} a ${MAX_PASSWORD} caracteres.`);
  const auth = { passwordHash: hashPassword(password), ingestToken: readAuth(dir)?.ingestToken ?? randomBytes(32).toString("base64url") };
  writePrivateJson(file(dir), auth);
  return auth;
}
