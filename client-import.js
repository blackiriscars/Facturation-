import { suggestions } from "./client-fields.js";

const byId = (id) => document.getElementById(id);
const panel = byId("client-import");
const picker = byId("scan-files");
const drop = byId("scan-open");
const message = byId("scan-result");
const client = (key) => byId("in_client_" + key);
const targets = ["name", "address", "id_val", "permis", "ice", "rc"];
const labels = {
  name: "Nom et prénom",
  address: "Adresse",
  id: "Pièce d’identité",
  permis: "N° de permis",
};
const keys = Object.keys(labels);
const field = (key) => byId("review-" + key);
const dialog = document.createElement("dialog");
dialog.id = "client-review";
dialog.setAttribute("aria-labelledby", "review-title");
const icon = (path, size = 18) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  path +
  '"/></svg>';
const cross = icon("M6 6l12 12M18 6L6 18");
const lock = icon("M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3", 15);

// Keep the review UI and document images outside the printable invoice tree.
dialog.innerHTML = `
<header>
 <div><small>PARTICULIER</small><h2 id="review-title">Lecture des documents</h2></div>
 <button type="button" id="review-close" aria-label="Fermer">${cross}</button>
</header>
<section id="review-progress" role="status">
 <div id="review-spinner"></div><strong id="review-status"></strong>
 <p id="review-help">Le premier chargement peut prendre un moment.</p>
 <button type="button" id="review-retry" hidden>Choisir un autre fichier</button>
</section>
<div id="review-main" hidden>
 <section class="review-source" aria-label="Documents du client">
  <div class="review-tools">
   <button type="button" id="review-prev" aria-label="Document précédent">${icon("M15 6l-6 6 6 6")}</button>
   <span id="review-index"></span>
   <button type="button" id="review-next" aria-label="Document suivant">${icon("M9 6l6 6-6 6")}</button>
   <button type="button" id="review-text-button">Texte</button>
   <button type="button" id="review-rotate" title="Tourner" aria-label="Tourner le document">${icon("M20 11a8 8 0 1 0-2 6M20 4v7h-7")}</button>
   <button type="button" id="review-zoom" title="Zoom" aria-label="Agrandir le document">${icon("M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 5 5M8 11h6M11 8v6")}</button>
  </div>
  <div id="review-viewer">
    <div id="review-paper"><img id="review-image" alt="Document en cours de vérification"></div>
    <pre id="review-text" dir="auto" hidden></pre>
  </div>
  <div id="review-pages" aria-label="Aperçus"></div>
 </section>
 <section id="review-fields">
   <p id="review-tip">Comparez les champs au document avant de confirmer.</p>
   <div id="review-selection" hidden></div>
   <form id="review-form" autocomplete="off" onsubmit="return false">
   ${keys
     .map(
       (key) => `<div class="review-line">
     <div><label for="review-${key}">${labels[key]}</label>
     <span id="review-note-${key}"></span></div>
     <div>${key === "id" ? '<select id="review-type" aria-label="Type de pièce"><option>CIN</option><option>Passeport</option></select>' : ""}
     <input type="text" id="review-${key}" dir="auto" spellcheck="false" placeholder="À compléter"></div>
     <div class="review-options" id="choices-${key}"></div>
   </div>`,
     )
     .join("")}
   </form>
   <p class="review-replace">La confirmation remplace les coordonnées du client, y compris les champs laissés vides.</p>
 </section>
</div>
<footer>
 <span>${lock} Lecture locale · Aucun envoi</span>
 <button type="button" id="review-cancel">Annuler</button>
 <button type="button" id="review-apply" hidden>Confirmer et remplir ${icon("M5 12l4 4L19 6", 16)}</button>
</footer>`;
document.body.appendChild(dialog);
let session = null;
function clearClient() {
  for (const key of targets) client(key).value = "";
  client("id_type").value = "CIN";
}
function refreshClient() {
  window.toggleClientType();
  window.renderInvoice();
}
byId("scan-clear").onclick = () => {
  if (
    targets.some((k) => client(k).value) &&
    !window.confirm(
      "Effacer les coordonnées du client ? Les véhicules, dates et montants seront conservés.",
    )
  )
    return;
  clearClient();
  refreshClient();
  message.textContent = "Coordonnées effacées";
  client("name").focus();
};
function finish() {
  if (!session) return;
  session.abort.abort();
  for (const p of session.pages) URL.revokeObjectURL(p.url);
  session = null;
  for (const key of keys) {
    field(key).value = "";
    byId("choices-" + key).replaceChildren();
    byId("review-note-" + key).replaceChildren();
  }
  field("image").removeAttribute("src");
  field("fields").scrollTop = 0;
  field("text").textContent = "";
  field("selection").replaceChildren();
  field("pages").replaceChildren();
  picker.value = "";
  dialog.close();
}
field("close").onclick = field("cancel").onclick = finish;
dialog.oncancel = (e) => {
  e.preventDefault();
  finish();
};
window.addEventListener("pagehide", finish);
field("retry").onclick = () => {
  finish();
  picker.click();
};

function apply() {
  // An import always starts with clean personal AND hidden company fields.
  const values = Object.fromEntries(
    keys.map((k) => [k, field(k).value.trim()]),
  );
  if (!session?.ready || field("apply").disabled) return;
  clearClient();
  client("type").value = "particulier";
  client("name").value = values.name;
  client("address").value = values.address;
  client("id_type").value = field("type").value;
  client("id_val").value = values.id;
  client("permis").value = values.permis;
  refreshClient();
  const missing = keys.find((k) => !values[k]);
  message.textContent = missing ? "Champs à compléter" : "Client renseigné";
  finish();
  if (missing) client(missing === "id" ? "id_val" : missing).focus();
}
field("apply").onclick = apply;
// Match the preview to the rotated paper, including while scrolling a zoomed image.
function sizePreview() {
  const img = field("image"),
    box = field("viewer"),
    paper = field("paper");
  if (!session?.ready || !img.naturalWidth || session.text || !box.clientWidth)
    return;
  const sideways = session.pages[session.index].rotation % 180 !== 0;
  const w = sideways ? img.naturalHeight : img.naturalWidth;
  const h = sideways ? img.naturalWidth : img.naturalHeight;
  const factor = session.zoom
    ? (1.85 * box.clientWidth) / w
    : Math.min(box.clientWidth / w, box.clientHeight / h);
  paper.style.width = Math.floor(w * factor) + "px";
  paper.style.height = Math.floor(h * factor) + "px";
  img.style.width = Math.floor(img.naturalWidth * factor) + "px";
  img.style.height = Math.floor(img.naturalHeight * factor) + "px";
}
field("image").onload = sizePreview;
new ResizeObserver(sizePreview).observe(field("viewer"));
function setView() {
  const { pages, index, zoom, text } = session;
  const p = pages[index];
  field("index").textContent = index + 1 + " / " + pages.length;
  field("prev").disabled = !index;
  field("next").disabled = index === pages.length - 1;
  field("paper").hidden = text;
  field("text").hidden = !text;
  field("text-button").textContent = text ? "Image" : "Texte";
  field("rotate").disabled = field("zoom").disabled = text;
  field("zoom").setAttribute("aria-pressed", String(zoom));
  field("viewer").classList.toggle("enlarged", zoom);
  field("image").src = p.url;
  field("image").style.transform = "rotate(" + p.rotation + "deg)";
  field("text").textContent = p.text.trim() || "Aucun texte détecté.";
  sizePreview();
  field("viewer").scrollTo(0, 0);
  Array.from(field("pages").children).forEach((b, i) =>
    b.setAttribute("aria-current", String(i === index)),
  );
  field("pages").children[index].scrollIntoView({
    block: "nearest",
    inline: "nearest",
  });
}
function showPage(index) {
  Object.assign(session, { index, zoom: false, text: false });
  setView();
}
field("prev").onclick = () => showPage(session.index - 1);
field("next").onclick = () => showPage(session.index + 1);
field("text-button").onclick = () => {
  session.text = !session.text;
  setView();
};
field("rotate").onclick = () => {
  session.pages[session.index].rotation += 90;
  setView();
};
field("zoom").onclick = field("image").onclick = () => {
  session.zoom = !session.zoom;
  setView();
};

function validate() {
  const incomplete = keys.some(
    (k) => session.pending.has(k) && !field(k).value.trim(),
  );
  const hasData = keys.some((k) => field(k).value.trim());
  field("apply").disabled =
    !session.pages.some((p) => p.include) || !hasData || incomplete;
}
function annotate(key, candidate) {
  const note = byId("review-note-" + key);
  note.replaceChildren();
  const value = field(key).value.trim();
  note.className = value ? "" : "missing";
  if (candidate) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent =
      (candidate.uncertain ? "À vérifier · doc. " : "Voir doc. ") +
      (candidate.page + 1);
    if (candidate.uncertain) b.classList.add("uncertain");
    b.onclick = () => showPage(candidate.page);
    note.append(b);
  } else {
    note.textContent = value
      ? "Modifié"
      : session.pending.has(key)
        ? "Choisir ou corriger"
        : "À compléter";
  }
  validate();
}
for (const k of keys) field(k).oninput = () => annotate(k);
field("type").onchange = () => annotate("id");
function choose(key, c) {
  field(key).value = c?.value || "";
  if (key === "id") field("type").value = c?.type || "CIN";
  annotate(key, c);
}
function populate() {
  const fields = suggestions(session.pages);
  session.pending = new Set(keys.filter((k) => fields[k].length > 1));
  for (const k of keys) {
    const choices = fields[k];
    const list = byId("choices-" + k);
    list.replaceChildren();
    choose(k, choices.length === 1 ? choices[0] : null);
    if (choices.length > 1)
      for (const c of choices) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = (c.type ? c.type + " · " : "") + c.value;
        b.onclick = () => {
          choose(k, c);
          showPage(c.page);
        };
        list.append(b);
      }
  }
  const mixed = !field("selection").hidden;
  const none = keys.every((k) => !fields[k].length);
  field("tip").className = mixed || none ? "notice" : "";
  field("tip").textContent = mixed
    ? "Plusieurs identités ou numéros possibles. Cochez uniquement les documents du même client avant de corriger les champs."
    : none
      ? "Aucune information reconnue. Consultez le document et complétez les champs à la main."
      : "Vérifiez les informations et corrigez-les si nécessaire.";
  validate();
}
function review() {
  session.ready = true;
  const { pages } = session;
  const options = suggestions(pages);
  const mixed = ["name", "id", "permis"].some((k) => options[k].length > 1);
  field("selection").hidden = !mixed;
  pages.forEach((p, i) => {
    const view = document.createElement("button");
    view.type = "button";
    view.title = "Document " + (i + 1);
    view.setAttribute("aria-label", view.title);
    const thumb = new Image();
    thumb.src = p.url;
    thumb.alt = "";
    view.append(thumb);
    view.onclick = () => showPage(i);
    field("pages").append(view);
    if (!mixed) return;
    p.include = false;
    const row = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    const label = p.fields.find((c) => c.field === "name") || p.fields[0];
    row.append(
      box,
      document.createTextNode(
        "Doc. " + (i + 1) + " · " + (label?.value || "Vérifier l’image"),
      ),
    );
    box.onchange = () => {
      p.include = box.checked;
      showPage(i);
      populate();
    };
    field("selection").append(row);
  });
  field("title").textContent = "Vérifier le client";
  field("progress").hidden = true;
  field("main").hidden = field("apply").hidden = false;
  dialog.classList.add("ready");
  populate();
  showPage(0);
}
async function start(files) {
  if (!files.length || session) return;
  const abort = new AbortController();
  session = { pages: [], abort };
  dialog.classList.remove("ready");
  field("title").textContent = "Lecture des documents";
  field("main").hidden = field("apply").hidden = field("retry").hidden = true;
  field("progress").hidden = field("spinner").hidden = false;
  field("help").textContent = "Le premier chargement peut prendre un moment.";
  const report = (s) => {
    if (!abort.signal.aborted) field("status").textContent = s;
  };
  report("Préparation…");
  dialog.showModal();
  dialog.scrollTop = 0;
  let error =
    "Lecture impossible. Réessayez avec un PDF ou une photo plus nette.";
  try {
    if (
      files.some(
        (f) =>
          !["application/pdf", "image/jpeg", "image/png"].includes(f.type) &&
          !/\.(pdf|jpe?g|png)$/i.test(f.name),
      )
    ) {
      error = "Choisissez des fichiers PDF, JPG ou PNG.";
      throw new Error();
    }
    if (files.reduce((sum, f) => sum + f.size, 0) > 100 * 1024 * 1024) {
      error = "Sélectionnez moins de 100 Mo de documents à la fois.";
      throw new Error();
    }
    const { scan, ScanError } = await import("./scanner.js");
    await scan(files, abort.signal, report, (p) => {
      if (!abort.signal.aborted)
        session.pages.push({
          text: p.text,
          fields: p.fields,
          url: URL.createObjectURL(p.image),
          include: true,
          rotation: 0,
        });
    }).catch((e) => {
      if (e instanceof ScanError) error = e.message;
      throw e;
    });
    if (abort.signal.aborted) return;
    if (!session.pages.length) throw new Error();
    review();
  } catch {
    if (abort.signal.aborted) return;
    abort.abort();
    dialog.classList.remove("ready");
    field("main").hidden = field("apply").hidden = true;
    field("progress").hidden = false;
    field("title").textContent = "Import interrompu";
    field("spinner").hidden = true;
    field("status").textContent = error;
    field("help").textContent = "La facture est restée inchangée.";
    field("retry").hidden = false;
  }
}
drop.onclick = () => picker.click();
picker.onchange = () => {
  const files = Array.from(picker.files);
  picker.value = "";
  start(files);
};
drop.ondragover = (e) => {
  e.preventDefault();
  drop.classList.add("over");
};
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  start(Array.from(e.dataTransfer.files));
};
// A missed drop must not navigate away from an unfinished invoice.
for (const event of ["dragover", "drop"])
  window.addEventListener(event, (e) => {
    if (e.dataTransfer.types.includes("Files")) e.preventDefault();
  });
window.addEventListener("paste", (e) => {
  const files = Array.from(e.clipboardData?.files || []);
  if (files.length && !session) {
    e.preventDefault();
    start(files);
  }
});
panel.parentElement.addEventListener("input", (e) => {
  if (e.target.id.startsWith("in_client_"))
    message.textContent = "Lecture sur cet appareil";
});
panel.hidden = false;
