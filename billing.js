export function nextNumber(n) {
  return n
    .trim()
    .replace(/\d+$/, (m) =>
      (BigInt(m) + 1n).toString().padStart(m.length, "0"),
    );
}
export const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
export const numberKey = (n) =>
  norm(n)
    .replace(/\s/g, "")
    .replace(/\d+$/, (d) => BigInt(d).toString());
export function monthOf(s) {
  const months =
    "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split(
      " ",
    );
  const m = norm(s).match(
    /^\d{1,2}[\s./-]+([a-z]+|\d{1,2})\.?[\s./-]+(\d{2}|\d{4})$/,
  );
  if (!m) return "";
  const num = Number(m[1]) || months.findIndex((n) => n.startsWith(m[1])) + 1;
  return num > 0 && num <= 12
    ? (m[2].length === 2 ? "20" : "") +
        m[2] +
        "-" +
        String(num).padStart(2, "0")
    : "";
}
export function yearOf(row) {
  return (
    monthOf(row.date).slice(0, 4) ||
    row.number.match(/\b20\d\d\b/)?.[0] ||
    String(new Date().getFullYear())
  );
}
export const code = (r) => yearOf(r) + "/" + numberKey(r.number);
export const total = (r) =>
  r.vehicles.reduce((s, v) => s + Number(v.ttc || 0), 0);
export const filename = (r) =>
  [r.number, r.client.name]
    .filter(Boolean)
    .join(" - ")
    .replace(/[\x00-\x1F<>:"/\\|?*]+/g, "-")
    .trim()
    .slice(0, 160) + ".pdf";
export const latest = (rows) => {
  const replaced = new Set(rows.map((r) => r.previous));
  return rows.filter((r) => !replaced.has(r.id));
};
export function suggest(rows, year) {
  const r = rows.find((r) => !r.previous && yearOf(r) === year);
  if (!r) return "";
  const used = new Set(
    rows.filter((x) => yearOf(x) === year).map((x) => numberKey(x.number)),
  );
  let n = r.number;
  for (let i = 0; i <= used.size; i++) {
    const next = nextNumber(n);
    if (n === next) return "";
    n = next;
    if (!used.has(numberKey(n))) return n;
  }
  return "";
}
function date(v) {
  const m = v.trim().match(/^(\d\d?)[/-](\d\d?)[/-](\d\d|\d{4})$/);
  if (!m) return null;
  const y = Number(m[3]) + (m[3].length === 2 ? 2000 : 0);
  const d = new Date(y, m[2] - 1, +m[1]);
  return d.getDate() === +m[1] && d.getMonth() === m[2] - 1 ? d : null;
}
export function warnings(r) {
  const c = r.client,
    w = [];
  if (!c.name || !c.address) w.push("Nom ou adresse à compléter.");
  if (
    c.name === "Parti Politique / Client Pro" ||
    c.id_val === "A123456" ||
    c.ice === "009876543000012" ||
    c.address === "45 Avenue des Forces Armées Royales, Rabat" ||
    c.permis === "987654/12"
  )
    w.push("Des coordonnées d’exemple sont encore présentes.");
  if (c.type === "entreprise") {
    if (!/^\d{15}$/.test(c.ice)) w.push("L’ICE doit contenir 15 chiffres.");
    if (!c.rc) w.push("RC à compléter.");
  } else {
    if (!c.permis) w.push("Numéro de permis manquant.");
    if (
      !(
        c.id_type === "CIN" ? /^[a-z]{1,2}\d{3,8}$/i : /^[a-z0-9]{5,14}$/i
      ).test(c.id_val.replace(/\s/g, ""))
    )
      w.push("Vérifiez le numéro de la pièce d’identité.");
  }
  if (!monthOf(r.date) || !monthOf(r.due))
    w.push("Vérifiez les dates de la facture et de l’échéance.");
  r.vehicles.forEach((v, i) => {
    const a = date(v.start),
      b = date(v.end);
    const label = "Véhicule " + (i + 1) + " · ";
    if (!v.name || !v.plate) w.push(label + "modèle ou plaque manquant.");
    if (!a || !b || b < a)
      w.push(label + "dates absentes, invalides ou inversées.");
    else if (Math.round((b - a) / 86400000) !== +v.qty)
      w.push(label + "durée différente du nombre de jours.");
    if (!(Number(v.ttc) > 0 && Number(v.qty) > 0))
      w.push(label + "montant ou durée à vérifier.");
  });
  if (!Number.isInteger(total(r)))
    w.push(
      "Le texte actuel indique les dirhams entiers. Vérifiez les centimes.",
    );
  return w;
}

export async function excel(rows) {
  const { zipSync, strToU8 } = await import("./vendor/zip/fflate.js");
  const xml = (s) =>
    String(s)
      .replace(/[\x00-\x08\x0B-\x1F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const office =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const sheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = (type, target) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
    office +
    "/" +
    type +
    '" Target="' +
    target +
    '"/></Relationships>';
  const data = [
    [
      "Facture",
      "Date",
      "Client",
      "Modèle",
      "Plaque",
      "Début",
      "Fin",
      "Jours",
      "TTC (DH)",
    ],
    ...rows.flatMap((r) =>
      r.vehicles.map((v) => [
        r.number,
        r.date,
        r.client.name,
        v.name,
        v.plate,
        v.start,
        v.end,
        +v.qty,
        +v.ttc,
      ]),
    ),
  ];
  const cells = data
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map((x) =>
            Number.isFinite(x)
              ? "<c><v>" + x + "</v></c>"
              : '<c t="inlineStr"><is><t>' + xml(x) + "</t></is></c>",
          )
          .join("") +
        "</row>",
    )
    .join("");
  const bytes = zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(rel("officeDocument", "xl/workbook.xml")),
    "xl/workbook.xml": strToU8(
      '<workbook xmlns="' +
        sheet +
        '" xmlns:r="' +
        office +
        '"><sheets><sheet name="Locations" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      rel("worksheet", "worksheets/sheet1.xml"),
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      '<worksheet xmlns="' +
        sheet +
        '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="9" width="23" customWidth="1"/></cols><sheetData>' +
        cells +
        '</sheetData><autoFilter ref="A1:I' +
        data.length +
        '"/></worksheet>',
    ),
  });
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
