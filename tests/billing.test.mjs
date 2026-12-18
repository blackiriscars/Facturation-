import test from "node:test";
import assert from "node:assert/strict";
import { suggest, code, latest, monthOf, filename } from "../billing.js";
test("Numbering remains editable, preserves zeros and skips used numbers by year", () => {
  const row = (number) => ({ number, date: "8 février 2026" });
  assert.equal(monthOf("8 août 2026"), "2026-08");
  assert.equal(suggest([row("87")], "2026"), "88");
  assert.equal(suggest([row("99"), row("87")], "2026"), "100");
  assert.equal(
    suggest([row("FACT-2026-0087"), row("FACT-2026-0088")], "2026"),
    "FACT-2026-0089",
  );
  assert.equal(suggest([row("99")], "2027"), "");
  assert.equal(code(row("0088")), code(row("88")));
  assert.notEqual(code(row("1001")), code(row("101")));
  assert.equal(
    filename({ number: "89", client: { name: "Exemple / SARL" } }),
    "89 - Exemple - SARL.pdf",
  );
});
test("Monthly totals exclude superseded revisions", () => {
  assert.deepEqual(latest([{ id: "b", previous: "a" }, { id: "a" }]), [
    { id: "b", previous: "a" },
  ]);
});
