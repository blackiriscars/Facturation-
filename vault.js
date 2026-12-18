// Only ciphertext leaves the browser. The encryption phrase is never persisted.
const utf8 = new TextEncoder();
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const ivSize = 12;
export async function derive(secret, salt) {
  const raw = await crypto.subtle.importKey(
    "raw",
    utf8.encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(key, bytes, context) {
  const iv = random(ivSize);
  return new Blob(
    [
      iv,
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: utf8.encode(context) },
        key,
        bytes,
      ),
    ],
    { type: "application/octet-stream" },
  );
}
export async function openBytes(key, data, context) {
  const buf = await data.arrayBuffer();
  return crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: buf.slice(0, ivSize),
      additionalData: utf8.encode(context),
    },
    key,
    buf.slice(ivSize),
  );
}
const request = async (path, body, etag) => {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "PUT",
          headers: {
            "X-Iris-Write": "1",
            [etag ? "If-Match" : "If-None-Match"]: etag || "*",
          },
          body,
          redirect: "error",
        }
      : { cache: "no-store", redirect: "error" },
  );
  if (!body && res.status === 404) return null;
  if (res.status === 412)
    throw Error(
      "Une autre facture a été enregistrée. Actualisez l’historique et vérifiez le numéro avant de réessayer.",
    );
  if (
    !res.ok ||
    !res.headers.get("etag") ||
    (!body && !res.headers.get("content-type")?.includes("octet-stream"))
  )
    throw Error(
      "Espace indisponible. Vérifiez votre connexion puis réessayez.",
    );
  return res;
};
export const blank = () => ({ invoices: [], contacts: [], cars: [] });
export class Vault {
  static async connect() {
    const res = await request("archive");
    return res
      ? { data: await res.blob(), tag: res.headers.get("etag") }
      : null;
  }
  async unlock(remote, secret) {
    this.salt = remote
      ? new Uint8Array(await remote.data.slice(0, 16).arrayBuffer())
      : random(16);
    this.key = await derive(secret, this.salt);
    if (remote) await this.read(remote);
    else await this.write(blank());
  }
  async read(remote) {
    try {
      const bytes = await openBytes(
        this.key,
        remote.data.slice(16),
        "iris-archive-v1",
      );
      const state = JSON.parse(new TextDecoder().decode(bytes));
      if (!Array.isArray(state.invoices)) throw Error();
      this.state = state;
      this.tag = remote.tag;
      this.backup = remote.data;
    } catch {
      throw Error(
        "Impossible de déchiffrer les données. Vérifiez la phrase de passe.",
      );
    }
  }
  async refresh() {
    const remote = await Vault.connect();
    if (!remote) throw Error("Historique indisponible. Réessayez plus tard.");
    if (remote.tag !== this.tag) await this.read(remote);
  }
  async write(state) {
    const data = new Blob(
      [
        this.salt,
        await seal(
          this.key,
          utf8.encode(JSON.stringify(state)),
          "iris-archive-v1",
        ),
      ],
      { type: "application/octet-stream" },
    );
    const res = await request("archive", data, this.tag);
    this.tag = res.headers.get("etag");
    this.state = state;
    this.backup = data;
  }
  async storePdf(id, pdf) {
    await request(
      "pdf/" + id,
      await seal(this.key, await pdf.arrayBuffer(), id),
    );
  }
  async getPdf(id) {
    const res = await request("pdf/" + id);
    if (!res) throw Error("PDF introuvable.");
    return new Blob([await openBytes(this.key, await res.blob(), id)], {
      type: "application/pdf",
    });
  }
}

// A non-exportable browser key protects optional local-only recovery in manual mode.
async function localKey() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("iris-facturation", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = async () => {
      try {
        const fresh = await crypto.subtle.generateKey(
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"],
        );
        const db = open.result,
          tx = db.transaction("keys", "readwrite"),
          store = tx.objectStore("keys"),
          q = store.get("draft");
        q.onsuccess = () => {
          if (!q.result) store.put(fresh, "draft");
        };
        tx.oncomplete = () => {
          resolve(q.result || fresh);
          db.close();
        };
        tx.onabort = () => reject(tx.error);
      } catch (e) {
        reject(e);
      }
    };
  });
}
export async function drafts(key) {
  const name = key ? "iris-private-draft" : "iris-manual-draft";
  const k = key || (await localKey());
  let version = 0;
  return {
    clear() {
      version++;
      localStorage.removeItem(name);
    },
    async save(data) {
      const ticket = ++version;
      const bytes = await seal(k, utf8.encode(JSON.stringify(data)), name);
      const str = btoa(
        Array.from(new Uint8Array(await bytes.arrayBuffer()), (x) =>
          String.fromCharCode(x),
        ).join(""),
      );
      if (ticket === version) localStorage.setItem(name, str);
    },
    async read() {
      const raw = localStorage.getItem(name);
      if (!raw) return null;
      const blob = new Blob([
        Uint8Array.from(atob(raw), (x) => x.charCodeAt(0)),
      ]);
      return JSON.parse(
        new TextDecoder().decode(await openBytes(k, blob, name)),
      );
    },
  };
}
