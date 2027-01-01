import { expect, it } from "vitest";
import { letGoOfAborted } from "../src/late-abort.js";

it("a request given up late does not stop the program, and anything else still does", () => {
  expect(() => letGoOfAborted(new DOMException("This operation was aborted", "AbortError"))).not.toThrow();
  const other = new Error("defeito");
  expect(() => letGoOfAborted(other)).toThrow(other);
});
