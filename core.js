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

/* ---------- Coffre-fort : accès données ---------- */
const Vault = {
  async list() {
    const { data, error } = await sb.from("documents").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    return data;
  },
  cached() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch { return null; }
  },
  async add({ file, kind, title, chapter, extracted_text }) {
    const path = `${Date.now()}_${file.name.replace(/[^\w.\-]/g, "_")}`;
    const { error: upErr } = await sb.storage.from("documents").upload(path, file, {
      contentType: file.type || undefined,
    });
    if (upErr) throw upErr;
    const { data: pub } = sb.storage.from("documents").getPublicUrl(path);
    const { error: dbErr } = await sb.from("documents").insert({
      title, chapter, file_type: kind, file_path: pub.publicUrl, extracted_text,
    });
    if (dbErr) throw dbErr;
  },
  async remove(doc) {
    const url = new URL(doc.file_path);
    const marker = "/object/public/documents/";
    const idx = url.pathname.indexOf(marker);
    const storagePath = idx >= 0 ? decodeURIComponent(url.pathname.slice(idx + marker.length)) : null;
    if (storagePath) {
      await sb.storage.from("documents").remove([storagePath]);
    }
    const { error } = await sb.from("documents").delete().eq("id", doc.id);
    if (error) throw error;
  },
};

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
