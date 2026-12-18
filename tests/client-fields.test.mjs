// Run with node --test tests/client-fields.test.mjs (Node 22+).
import test from "node:test";
import assert from "node:assert/strict";
import { extractFields, suggestions } from "../client-fields.js";

const page = (text) => ({ include: true, fields: extractFields(text) });
const values = (text) =>
  Object.fromEntries(extractFields(text).map((c) => [c.field, c.value]));

test("Mixed order, licence labels, CIN, multi-line address and leading zeros", () => {
  const fields = suggestions([
    page(
      "Permis de conduire\n1. EXEMPLE\n2. Nora\n3. 01/01/1999\n5. 12/001234",
    ),
    page("Adresse : LOT 123\nRUE EXEMPLE\nRABAT\nSexe : F\nCIN : XY 000321"),
    page(
      "Carte nationale\nNom : EXEMPLE\nPrénom(s) : Nora\nN° XY000321\nScanned with CamScanner",
    ),
  ]);
  assert.deepEqual(
    fields.name.map((c) => c.value),
    ["Nora EXEMPLE"],
  );
  assert.deepEqual(
    fields.id.map((c) => c.value),
    ["XY000321"],
  );
  assert.equal(fields.address[0].value, "LOT 123 RUE EXEMPLE RABAT");
  assert.deepEqual(
    fields.permis.map((c) => c.value),
    ["12/001234"],
  );
});
test("Both directions of a licence number and a combined name label", () => {
  assert.deepEqual(
    values("Nom/Prénom : Nora EXEMPLE\nN° de permis : 001234/12"),
    { name: "Nora EXEMPLE", permis: "001234/12" },
  );
});
test("A date and unrelated invoice numbers are not identity information", () => {
  assert.deepEqual(
    extractFields("Facture n° BC098765\nDate 08/12/2026\nTotal HT 2500"),
    [],
  );
  assert.deepEqual(
    extractFields("Permis de conduire\n4a. 01/12/2026\n4b. 01/12/2036"),
    [],
  );
});
test("Passport MRZ uses the document check digit", () => {
  const lines =
    "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10";
  assert.deepEqual(values(lines), {
    name: "ANNA MARIA ERIKSSON",
    id: "L898902C3",
  });
  assert.equal(
    extractFields(lines).find((c) => c.field === "id").type,
    "Passeport",
  );
  assert.equal(values(lines.replace("C36UTO", "C37UTO")).id, undefined);
});
test("Keep differing people separate. Exclusion removes all suggestions from that scan", () => {
  const a = page("NOM : EXEMPLE\nPrénom : Paul\nCIN : TA001111");
  const b = page(
    "NOM : AUTRE\nPrénom : Laure\nCIN : TA003333\nAdresse : 34 Rue Test",
  );
  assert.equal(suggestions([a, b]).name.length, 2);
  assert.equal(suggestions([a, b]).id.length, 2);
  b.include = false;
  const left = suggestions([a, b]);
  assert.equal(left.address.length, 0);
  assert.deepEqual(
    left.id.map((c) => c.value),
    ["TA001111"],
  );
});
test("The address ends before civil details, occupation or blood group", () => {
  for (const line of [
    "Etat civil : 123/2001",
    "Profession : Salarié",
    "Groupe sanguin : O+",
    "EXTRAIT N° 51/2001",
  ]) {
    assert.deepEqual(values("Adresse : 22 rue Exemple\nRabat\n" + line), {
      address: "22 rue Exemple Rabat",
    });
  }
  assert.deepEqual(values("8. 05/11/2027"), {});
});
