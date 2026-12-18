import { Vault, drafts } from "./vault.js";
import {
  norm,
  filename,
  yearOf,
  total,
  code,
  suggest,
  monthOf,
  latest,
  warnings,
  excel,
} from "./billing.js";
const $ = (id) => document.getElementById(id),
  ui = window.invoiceUI,
  bar = document.querySelector(".no-print"),
  shared = document.documentElement.hasAttribute("data-private");
const vault = shared ? new Vault() : null;
const space = "https://black-iris-factures.oakenlily4096.chatgpt.site/";
const pop = document.createElement("dialog");
pop.id = "invoice-pop";
document.body.append(pop);
const state = () => vault?.state;
const status = (t) => ($("draft-state").textContent = t);
const esc = (s) =>
  String(s ?? "").replace(/[<>&"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const safe =
  (f) =>
  async (...args) => {
    try {
      await f(...args);
    } catch (e) {
      alert(e.message || "Opération impossible. Vérifiez votre connexion.");
    }
  };
function show(title, body, wide = false) {
  pop.className = wide ? "wide" : "";
  pop.innerHTML =
    "<header><h2>" +
    esc(title) +
    '</h2><button aria-label="Fermer" type="button" id="quit-box">×</button></header><section>' +
    body +
    "</section>";
  $("quit-box").onclick = () => pop.close();
  if (!pop.open) pop.showModal();
}
function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 45000);
}
const text = (k) => $("in_" + k).value.trim();
const set = (k, v) => ($("in_" + k).value = v ?? "");
const activeKeys = (type) => [
  "type",
  "name",
  "address",
  ...(type === "entreprise" ? ["ice", "rc"] : ["id_type", "id_val", "permis"]),
];
const getClient = () =>
  Object.fromEntries(
    activeKeys(text("client_type")).map((k) => [k, text("client_" + k)]),
  );
function putClient(c) {
  for (const k of [
    "type",
    "name",
    "address",
    "ice",
    "rc",
    "id_type",
    "id_val",
    "permis",
  ])
    set("client_" + k, c[k] ?? (k === "id_type" ? "CIN" : ""));
  window.toggleClientType();
  window.renderInvoice();
  $("scan-result").textContent = "Lecture sur cet appareil";
}
let previous = null,
  dirty = false,
  recovery,
  issued = null,
  ready = false,
  saving = false,
  initialClient = null;
const read = () => ({
  number: text("facture"),
  date: text("date"),
  due: text("date_ech"),
  mode: text("mode_reg"),
  client: getClient(),
  vehicles: structuredClone(ui.vehicles),
  previous,
});
function addPair({ name, plate }) {
  if (!name || !plate) return;
  const plates = (ui.FLEET[name] ??= []);
  if (!plates.includes(plate)) plates.push(plate);
}
function put(row) {
  previous = row.previous || null;
  issued = null;
  set("facture", row.number);
  set("date", row.date);
  set("date_ech", row.due);
  set("mode_reg", row.mode || "Virement bancaire");
  row.vehicles.forEach(addPair);
  ui.vehicles = structuredClone(row.vehicles);
  putClient(row.client);
  bar.scrollTop = 0;
}
const pref = (k) => "iris-v2-" + k;
const saved = (k) => {
  try {
    return JSON.parse(localStorage.getItem(pref(k)) || "[]");
  } catch {
    return [];
  }
};
const store = (k, v) => localStorage.setItem(pref(k), JSON.stringify(v));
const ledger = () => state()?.invoices ?? saved("numbers");
const year = () => String(new Date().getFullYear());
function changed() {
  if (!ready || saving) return;
  dirty = true;
  if (issued) {
    previous = issued;
    issued = null;
  }
  status(previous ? "Correction · original conservé" : "");
  if (recovery && $("auto-draft").checked)
    recovery.save(read()).catch(() => status("Brouillon non sauvegardé"));
}
function begin(kind, row = read()) {
  if (dirty && !confirm("Remplacer le brouillon en cours ?")) return;
  const y = kind === "new" ? year() : yearOf(row);
  const number = $("auto-number").checked ? suggest(ledger(), y) : "";
  const name = Object.keys(ui.FLEET)[0];
  put({
    ...row,
    number,
    previous: null,
    ...(kind === "copy"
      ? {}
      : {
          date: "",
          due: "",
          mode: "Virement bancaire",
          vehicles: [
            {
              name,
              plate: ui.FLEET[name][0],
              start: "",
              end: "",
              qty: 1,
              ttc: 0,
            },
          ],
        }),
    client: kind === "new" ? { type: row.client.type } : row.client,
  });
  if (kind === "new" && shared) $("remember-client").checked = false;
  initialClient = kind === "new" ? null : row.client;
  recovery?.clear();
  dirty = false;
  status("");
  if (kind !== "new") changed();
  pop.close();
  $("in_facture").focus();
}
function verify(row) {
  if (!row.number) throw Error("Indiquez un numéro de facture.");
  const checks = warnings(row);
  const old = initialClient;
  if (
    old &&
    old.name !== row.client.name &&
    ((old.address && old.address === row.client.address) ||
      (old.id_val && old.id_val === row.client.id_val) ||
      (old.ice && old.ice === row.client.ice))
  )
    checks.push(
      "Le nom a changé mais certaines coordonnées du client précédent sont encore présentes.",
    );
  const a4 = $("invoice_page"),
    footer = a4.querySelector(".footer"),
    sign = a4.querySelector(".signatures");
  if (
    a4.scrollHeight > Math.ceil((297 * 96) / 25.4) ||
    a4.scrollWidth > a4.clientWidth + 1 ||
    sign.getBoundingClientRect().bottom > footer.getBoundingClientRect().top
  )
    checks.push("Le contenu risque de dépasser la page A4.");
  if (
    text("words") !== window.NumberToLetter(total(row)) + " dirhams" ||
    Math.abs(
      Number(
        $("out_total_ttc")
          .innerText.replace(/[^\d,-]/g, "")
          .replace(",", "."),
      ) - total(row),
    ) > 0.005
  )
    checks.push("Vérifiez les totaux et le montant en lettres.");
  return (
    !checks.length ||
    confirm(
      "Vérification de la facture\n\n• " +
        checks.join("\n• ") +
        "\n\nContinuer malgré ces avertissements ?",
    )
  );
}
async function refresh() {
  if (!shared) return;
  await vault.refresh();
  state().cars.forEach(addPair);
}
function series(row, rows) {
  const ids = new Set();
  while (row) {
    ids.add(row.id);
    row = rows.find((r) => r.id === row.previous);
  }
  return ids;
}
window.issueInvoice = safe(async () => {
  if (!ready || saving) return;
  saving = true;
  bar.inert = true;
  try {
    status("Vérification…");
    const row = read();
    if (shared && issued) {
      const original = ledger().find((r) => r.id === issued);
      download(await vault.getPdf(issued), filename(original));
      return;
    }
    await refresh();
    const rows = ledger();
    const last = latest(rows).find((r) => r.id === previous);
    if (previous && !last)
      throw Error(
        "Une autre correction existe déjà. Ouvrez la dernière version dans l’historique.",
      );
    const related = series(last, rows);
    if (rows.some((r) => code(r) === code(row) && !related.has(r.id))) {
      if (shared)
        throw Error(
          "Ce numéro existe déjà pour cette année. Utilisez Corriger ou choisissez un autre numéro.",
        );
      if (
        !confirm(
          "Numéro déjà utilisé sur cet appareil. Télécharger une nouvelle copie ?",
        )
      )
        return;
    }
    if (!verify(row)) return;
    if (
      previous &&
      shared &&
      !confirm(
        "Enregistrer une correction ? L’original restera dans l’historique.",
      )
    )
      return;
    status("Création du PDF…");
    const id = crypto.randomUUID(),
      pdf = await ui.exportPdf(filename(row)).outputPdf("blob");
    if (shared) {
      const record = {
        ...row,
        id,
        stamp: new Date().toISOString(),
        saved: $("remember-client").checked,
      };
      status("Enregistrement chiffré…");
      await vault.storePdf(id, pdf);
      await vault.write({ ...state(), invoices: [record, ...rows] });
      issued = id;
    } else {
      store("numbers", [
        { number: row.number, date: row.date, id, previous },
        ...rows,
      ]);
      issued = id;
    }
    dirty = false;
    initialClient = row.client;
    recovery?.clear();
    download(pdf, filename(row));
    status(
      shared
        ? "Facture enregistrée · PDF téléchargé"
        : "PDF téléchargé · mode manuel",
    );
    $("followups").scrollIntoView({ block: "nearest" });
  } finally {
    saving = false;
    bar.inert = false;
    if ($("draft-state").textContent.endsWith("…"))
      status(previous ? "Correction · original conservé" : "");
  }
});
function contacts() {
  const map = new Map();
  for (const r of latest(ledger())) {
    if (!r.saved) continue;
    const c = r.client,
      k = norm(c.ice || c.id_val || c.name);
    if (!map.has(k)) map.set(k, r);
  }
  return Array.from(map.values());
}
async function history(clients = false) {
  if (saving) return;
  await refresh();
  const people = contacts();
  show(
    clients ? "Clients enregistrés" : "Historique des factures",
    '<div class="filters"><input type="search" id="search-archive" placeholder="' +
      (clients ? "Nom, société ou identifiant" : "N° de facture ou client") +
      '">' +
      (clients
        ? ""
        : '<input type="month" id="month" aria-label="Mois"><button id="xls">Excel</button><button id="backup">Sauvegarde</button>') +
      "</div>" +
      '<div id="archive-list"></div><small>' +
      (clients
        ? "Cochez « Retenir ce client » avant l’enregistrement d’une facture."
        : "Seules les versions les plus récentes figurent dans Excel. La sauvegarde chiffrée contient les données, sans les PDF.") +
      "</small>",
    true,
  );
  const list = $("archive-list"),
    search = $("search-archive");
  let filtered = [];
  function draw() {
    const q = norm(search.value),
      m = $("month")?.value;
    filtered = (clients ? people : latest(ledger())).filter(
      (r) =>
        (!m || monthOf(r.date) === m) &&
        norm(
          [r.number, r.client.name, r.client.ice, r.client.id_val].join(" "),
        ).includes(q),
    );
    list.replaceChildren();
    for (const r of filtered) {
      const line = document.createElement("article");
      line.innerHTML =
        "<div><b>" +
        esc(clients ? r.client.name : r.number + " · " + r.client.name) +
        "</b><small>" +
        esc(
          (clients
            ? (r.client.ice ? "Entreprise" : "Particulier") + " · "
            : window.formatDH(total(r)) + " · ") + r.date,
        ) +
        (r.previous ? " · Corrigée" : "") +
        "</small></div>";
      const action = (title, fn) => {
        const b = document.createElement("button");
        b.textContent = title;
        b.onclick = safe(fn);
        line.append(b);
      };
      if (clients)
        action("Utiliser", () => {
          putClient(r.client);
          initialClient = r.client;
          changed();
          pop.close();
        });
      else {
        action("PDF", async () =>
          download(await vault.getPdf(r.id), filename(r)),
        );
        action("Dupliquer", () => begin("copy", r));
        action("Corriger", () => {
          if (dirty && !confirm("Remplacer le brouillon en cours ?")) return;
          put({ ...r, previous: r.id });
          initialClient = r.client;
          $("remember-client").checked = r.saved;
          changed();
          pop.close();
        });
        if (r.previous)
          action("Versions", () => {
            const box = document.createElement("div");
            box.className = "versions";
            for (const id of series(r, ledger())) {
              const v = ledger().find((x) => x.id === id);
              const btn = document.createElement("button");
              btn.textContent =
                v.number +
                " · " +
                new Date(v.stamp).toLocaleString("fr-FR") +
                " · PDF";
              btn.onclick = safe(async () =>
                download(await vault.getPdf(id), filename(v)),
              );
              box.append(btn);
            }
            line.querySelector(".versions")?.remove();
            line.append(box);
          });
      }
      list.append(line);
    }
    if (!filtered.length) list.textContent = "Aucun résultat.";
  }
  if (!clients) {
    $("month").oninput = draw;
    $("xls").onclick = safe(async () => {
      if (!filtered.length) return;
      download(
        await excel(filtered),
        "Locations-" + ($("month").value || "toutes") + ".xlsx",
      );
    });
    $("backup").onclick = () =>
      download(
        vault.backup,
        "Facturation-" + new Date().toISOString().slice(0, 10) + ".iris",
      );
  }
  search.oninput = draw;
  draw();
  search.focus();
}
function newModel() {
  show(
    "Nouveau véhicule",
    '<form id="add-model"><label>Modèle<input required maxlength="50" name="model"></label><label>Immatriculation<input name="plate" required maxlength="30"></label><button class="accept">Ajouter à la liste</button></form>',
  );
  $("add-model").onsubmit = safe(async (e) => {
    e.preventDefault();
    const data = new FormData(e.target);
    const pair = {
      name: data.get("model").trim().toUpperCase(),
      plate: data.get("plate").trim().toUpperCase(),
    };
    if (!pair.name || !pair.plate) return;
    await refresh();
    if (Object.values(ui.FLEET).some((plates) => plates.includes(pair.plate)))
      throw Error("Cette plaque existe déjà.");
    if (shared)
      await vault.write({ ...state(), cars: [...state().cars, pair] });
    else store("cars", [...saved("cars"), pair]);
    addPair(pair);
    window.renderVehiclesList();
    pop.close();
    status("Véhicule disponible dans la liste.");
  });
}
async function enableDrafts() {
  if (!$("auto-draft").checked) return;
  try {
    recovery = await drafts(vault?.key);
    const old = await recovery.read();
    if (old) {
      show(
        "Brouillon retrouvé",
        '<p>Reprendre la facture inachevée sur cet appareil ?</p><div class="filters"><button id="discard">Nouvelle facture</button><button class="accept" id="resume">Reprendre</button></div>',
      );
      $("quit-box").hidden = true;
      pop.oncancel = (e) => e.preventDefault();
      $("resume").onclick = () => {
        put(old);
        dirty = true;
        pop.oncancel = null;
        pop.close();
      };
      $("discard").onclick = () => {
        pop.oncancel = null;
        begin("new");
      };
    }
  } catch {
    recovery = null;
    status("Brouillon indisponible sur cet appareil.");
  }
}
async function init() {
  const prefLoad = (id) => {
    $(id).checked = localStorage.getItem(pref(id)) !== "off";
    $(id).onchange = safe(async () => {
      localStorage.setItem(pref(id), $(id).checked ? "on" : "off");
      if (id === "auto-draft") {
        if (!$(id).checked) {
          recovery?.clear();
          recovery = null;
        } else {
          await enableDrafts();
          if (dirty) changed();
        }
      }
    });
  };
  prefLoad("auto-number");
  prefLoad("auto-draft");
  const nav = $("iris-nav");
  if (shared) {
    nav.innerHTML =
      '<button id="history">Historique</button><button id="contacts">Clients</button><button id="lock">Verrouiller</button>';
    $("history").onclick = safe(() => history());
    $("contacts").onclick = safe(() => history(true));
    $("lock").onclick = () => location.reload();
    $("contact-tools").innerHTML =
      '<label class="pref"><input type="checkbox" id="remember-client"> Retenir ce client pour les prochaines factures</label>';
    $("contact-tools").hidden = false;
  } else {
    nav.innerHTML =
      '<a href="' +
      space +
      '" target="_blank" rel="noopener">Espace partagé · Clients et historique</a>';
  }
  nav.hidden = false;
  for (const pair of state()?.cars ?? saved("cars")) addPair(pair);
  window.renderVehiclesList();
  const next = suggest(ledger(), year());
  if (shared || ledger().length) {
    put({
      number: $("auto-number").checked ? next : "",
      client: { type: "entreprise" },
      vehicles: [
        {
          name: ui.vehicles[0].name,
          plate: ui.vehicles[0].plate,
          start: "",
          end: "",
          qty: 1,
          ttc: 0,
        },
      ],
    });
  }
  $("followups").hidden = false;
  $("followups").onclick = (e) => {
    if (e.target.dataset.new) {
      begin(e.target.dataset.new);
    }
  };
  $("new-model").onclick = newModel;
  await enableDrafts();
  ready = true;
  bar.addEventListener("input", (e) => {
    if (e.target.matches('[id^="in_"],.vehicle-card input')) changed();
  });
  bar.addEventListener("change", (e) => {
    if (
      e.target.id === "in_date" &&
      !text("facture") &&
      $("auto-number").checked
    )
      set("facture", suggest(ledger(), yearOf(read())));
    if (e.target.matches("select")) changed();
  });
  bar.addEventListener("click", (e) => {
    if (e.target.closest(".btn-add,.btn-delete")) changed();
  });
  window.addEventListener("client-edit", () => {
    if (shared) $("remember-client").checked = false;
    initialClient = getClient();
    changed();
  });
}
async function unlock() {
  show("Facturation privée", "<p>Connexion à votre espace…</p>");
  $("quit-box").hidden = true;
  pop.oncancel = (e) => e.preventDefault();
  let remote;
  try {
    remote = await Vault.connect();
  } catch {
    pop.querySelector("section").innerHTML =
      '<p>Connexion impossible. Aucune donnée modifiée.</p><button id="retry-cloud">Réessayer</button>';
    $("retry-cloud").onclick = unlock;
    return;
  }
  show(
    remote ? "Déverrouiller la facturation" : "Protéger la facturation",
    '<form id="signin"><p>' +
      (remote
        ? "Utilisez la même phrase de passe sur tous les appareils autorisés."
        : "Créez une phrase de passe commune pour chiffrer les factures et les clients. Conservez-la en lieu sûr. Aucune récupération possible en cas de perte.") +
      '</p><label>Phrase de passe<input type="password" name="phrase" required minlength="12" autocomplete="' +
      (remote ? "current-password" : "new-password") +
      '" placeholder="12 caractères minimum"></label>' +
      (remote
        ? ""
        : '<label>Confirmer<input name="confirm" type="password" required autocomplete="new-password"></label>') +
      '<button class="accept">Ouvrir mon espace</button><p id="unlock-error" role="alert"></p></form>',
  );
  $("quit-box").hidden = true;
  $("signin").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target,
      d = new FormData(form),
      btn = form.querySelector("button");
    if (!remote && d.get("confirm") !== d.get("phrase")) {
      $("unlock-error").textContent = "Les phrases sont différentes.";
      return;
    }
    btn.disabled = true;
    try {
      await vault.unlock(remote, d.get("phrase"));
      form.reset();
      pop.oncancel = null;
      pop.close();
      pop.replaceChildren();
      await init();
    } catch (err) {
      btn.disabled = false;
      $("unlock-error").textContent =
        err.message + " Si nécessaire, actualisez la page.";
    }
  };
}
if (shared) unlock();
else
  init().catch((e) => {
    status("Stockage local indisponible.");
    ready = true;
  });
