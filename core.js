"use strict";
/* HistoRévise — noyau : Supabase, constantes, utilitaires, Vault, shell/nav (code inchangé hors mdLite déplacé dans render.js) */

/* ---------- Supabase ---------- */
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

/* ---------- Constantes de navigation ---------- */
const TABS = [
  { key: "chat", path: "#/", label: "Chat IA", icon: "💬" },
  { key: "coffre", path: "#/coffre", label: "Coffre-fort", icon: "🗂️" },
  { key: "atlas", path: "#/atlas", label: "Atlas", icon: "🫀" },
  { key: "qcm", path: "#/qcm", label: "QCM", icon: "📝" },
  { key: "suivi", path: "#/suivi", label: "Suivi", icon: "📊" },
];

const EDGE_CHAT_URL = SUPABASE_URL + "/functions/v1/chat";
const EDGE_GENERATE_QCM_URL = SUPABASE_URL + "/functions/v1/generate-qcm";
const EDGE_GRADE_QCM_URL = SUPABASE_URL + "/functions/v1/grade-qcm";
const SESSION_KEY = "histo_session_id_v1";
function getSessionId() {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

const PLACEHOLDERS = {
  atlas: {
    title: "Atlas 2D",
    icon: "🫀",
    desc: "Explorez une silhouette humaine, organe par organe, avec des coupes histologiques annotées.",
  },
};

const FILE_ICON = { pdf: "📄", txt: "📃", image: "🖼️" };
const CACHE_KEY = "histo_documents_cache_v1";

/* ---------- Utilitaires ---------- */
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function qs(sel, root = document) { return root.querySelector(sel); }
function qsa(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
function fmtDate(d) {
  return new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}
function toast(message, isError = false) {
  const root = document.getElementById("toast-root");
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " error" : "");
  el.textContent = message;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 250); }, 2600);
}
function fileKind(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (name.endsWith(".txt") || file.type === "text/plain") return "txt";
  if (file.type.startsWith("image/")) return "image";
  return null;
}
function openModal(innerHTML) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `<div class="modal-sheet">${innerHTML}</div>`;
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  return overlay;
}

/* ---------- Extraction de texte ---------- */
async function extractText(file, kind) {
  try {
    if (kind === "txt") {
      return await file.text();
    }
    if (kind === "pdf" && window.pdfjsLib) {
      const buf = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      let text = "";
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        text += content.items.map((it) => it.str).join(" ") + "\n";
      }
      return text.trim();
    }
  } catch (e) {
    console.warn("Extraction texte échouée :", e);
  }
  return null;
}

/* ---------- Coffre-fort LOCAL (IndexedDB) : les documents restent dans le téléphone ---------- */
const V_STOP = new Set(["quel","quels","quelle","quelles","comment","pourquoi","dans","avec","pour","sont","entre","cette","leurs","leur","plus","moins","quoi","quand","donne","donner","explique","expliquer","definis","definir","fait","faire","etre","avoir","chez","vers","sans","sous","dont","tout","tous","toute","toutes","cela","celui","celle","aussi","alors","ainsi"]);
function vfold(s) {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
function vchunkText(text, size = 1100) {
  const out = []; let cur = "";
  for (const w of String(text).split(/\s+/)) {
    if (!w) continue;
    if (cur && cur.length + w.length + 1 > size) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w;
  }
  if (cur) out.push(cur);
  return out;
}
// Extraction page par page (ménage la mémoire des petits téléphones) ; onProgress(page, total)
async function extractPages(file, kind, onProgress) {
  try {
    if (kind === "txt") return [{ page: null, text: await file.text() }];
    if (kind === "pdf" && window.pdfjsLib) {
      const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        pages.push({ page: i, text: content.items.map((it) => it.str).join(" ") });
        page.cleanup();
        if (onProgress) onProgress(i, pdf.numPages);
        if (i % 5 === 0) await new Promise((r) => setTimeout(r));
      }
      pdf.destroy();
      return pages;
    }
  } catch (e) { console.warn("Extraction texte échouée :", e); }
  return [];
}

const VAULT_DB = "histo_vault_v1";
function vdb() {
  if (!vdb.p) vdb.p = new Promise((res, rej) => {
    if (!window.indexedDB) { rej(new Error("Stockage local indisponible sur ce navigateur")); return; }
    const r = indexedDB.open(VAULT_DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("docs", { keyPath: "id" });
      r.result.createObjectStore("chunks", { keyPath: "id" }).createIndex("doc", "doc_id");
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return vdb.p;
}
function vtx(stores, mode, fn) {
  return vdb().then((d) => new Promise((res, rej) => {
    const tx = d.transaction(stores, mode);
    const r = fn(...stores.map((s) => tx.objectStore(s)));
    tx.oncomplete = () => res(r && "result" in r ? r.result : r);
    tx.onerror = tx.onabort = () => rej(tx.error);
  }));
}

// Recherche par pertinence (fonction pure, testable) : chunks = [{ f: texte plié, ... }]
function vscore(chunks, query, { limit = 6, maxChars = 9000 } = {}) {
  const terms = [...new Set(vfold(query).split(" ").filter((w) => w.length > 3 && !V_STOP.has(w)).map((w) => w.slice(0, 5)))];
  if (!terms.length || !chunks.length) return [];
  const df = terms.map((t) => chunks.reduce((n, c) => n + (c.f.includes(t) ? 1 : 0), 0));
  const need = Math.ceil(terms.length / 2);
  const scored = [];
  for (const c of chunks) {
    let s = 0, hit = 0;
    terms.forEach((t, i) => {
      if (!df[i]) return;
      const tf = c.f.split(t).length - 1;
      if (tf) { hit++; s += Math.log(1 + chunks.length / df[i]) * (1 + Math.log(tf)); }
    });
    if (hit >= need) scored.push({ c, s });
  }
  scored.sort((a, b) => b.s - a.s);
  const out = []; let used = 0;
  for (const x of scored) {
    if (x.s < scored[0].s * 0.4 || out.length >= limit) break;
    if (used + x.c.text.length > maxChars) continue;
    out.push(x.c); used += x.c.text.length;
  }
  return out;
}

let _vi = null; // index en mémoire, reconstruit après chaque ajout/suppression
const Vault = {
  async list() {
    const d = await vtx(["docs"], "readonly", (s) => s.getAll());
    return d.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async chapters() { return [...new Set((await Vault.list()).map((d) => d.chapter).filter(Boolean))].sort(); },
  async add({ file, kind, title, chapter, pages }) {
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random();
    const chunks = [];
    (pages || []).forEach((p) => vchunkText(p.text).forEach((t) => chunks.push({ id: id + "_" + chunks.length, doc_id: id, page: p.page, text: t })));
    const doc = { id, title, chapter, file_type: kind, file_name: file.name, size: file.size, created_at: new Date().toISOString(), n_chunks: chunks.length, blob: file };
    await vtx(["docs", "chunks"], "readwrite", (ds, cs) => { ds.put(doc); chunks.forEach((c) => cs.put(c)); });
    _vi = null;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* ignoré */ }
    return doc;
  },
  async remove(doc) {
    await vtx(["docs", "chunks"], "readwrite", (ds, cs) => {
      ds.delete(doc.id);
      const rq = cs.index("doc").openKeyCursor(IDBKeyRange.only(doc.id));
      rq.onsuccess = () => { const c = rq.result; if (c) { cs.delete(c.primaryKey); c.continue(); } };
    });
    _vi = null;
  },
  async search(query, opts) {
    if (!_vi) {
      const [chunks, docs] = await Promise.all([vtx(["chunks"], "readonly", (s) => s.getAll()), Vault.list()]);
      _vi = { chunks: chunks.map((c) => ({ ...c, f: vfold(c.text) })), docs: new Map(docs.map((d) => [d.id, d])) };
    }
    return vscore(_vi.chunks, query, opts).map((c) => {
      const d = _vi.docs.get(c.doc_id) || {};
      return { doc_id: c.doc_id, title: d.title || "", chapter: d.chapter || "", page: c.page, text: c.text };
    });
  },
  async text(docId) {
    const cs = await vtx(["chunks"], "readonly", (s) => s.index("doc").getAll(IDBKeyRange.only(docId)));
    const n = (c) => Number(c.id.slice(c.id.lastIndexOf("_") + 1));
    return cs.sort((a, b) => n(a) - n(b)).map((c) => c.text).join("\n\n");
  },
  async usage() {
    try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch { return null; }
  },
};
function fmtSize(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " Mo" : Math.max(1, Math.round(n / 1024)) + " Ko"; }

/* ---------- Rendu : shell + nav ---------- */
function shellHTML(activeKey, title, subtitle, action) {
  return `
    <header class="header">
      <div class="header-inner">
        <div style="flex:1; min-width:0">
          <h1>${esc(title)}</h1>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ""}
        </div>
        ${action || ""}
      </div>
    </header>
  `;
}
function navHTML(activeKey) {
  return `
    <nav class="bottom-nav"><div class="bottom-nav-inner">
      ${TABS.map((t) => `
        <a class="nav-item" data-active="${t.key === activeKey}" href="${t.path}">
          <span class="nav-ico">${t.icon}</span><span>${t.label}</span>
        </a>`).join("")}
    </div></nav>
  `;
}

/* ---------- Écran placeholder ---------- */
function renderPlaceholder(root, key) {
  const p = PLACEHOLDERS[key];
  root.innerHTML = `
    <div class="screen">
      ${shellHTML(key, "HistoRévise", p.title)}
      <main class="main">
        <div class="screen-empty">
          <div class="ico">${p.icon}</div>
          <h2>${esc(p.title)} — bientôt disponible</h2>
          <p>${esc(p.desc)}</p>
        </div>
      </main>
      ${navHTML(key)}
    </div>
  `;
}
