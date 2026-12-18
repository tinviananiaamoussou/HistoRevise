"use strict";
/* HistoRévise — Coffre-fort (extrait mécaniquement de l'ancien app.js, code inchangé) */
/* ---------- Écran Coffre-fort ---------- */
async function renderCoffre(root) {
  const cached = Vault.cached();
  root.innerHTML = `
    <div class="screen">
      ${shellHTML("coffre", "Coffre-fort", "Documents du cours")}
      <main class="main">
        <div class="toolbar">
          <select id="filter-chapter"><option value="">Tous les chapitres</option></select>
        </div>
        <div id="doc-list-wrap">
          ${cached ? "" : `<div class="skeleton"></div><div style="height:0.6rem"></div><div class="skeleton"></div>`}
        </div>
      </main>
      <button class="fab" id="btn-add" aria-label="Ajouter un document">+</button>
      ${navHTML("coffre")}
    </div>
  `;

  qs("#btn-add").addEventListener("click", openAddModal);
  qs("#filter-chapter").addEventListener("change", () => renderDocList(state.allDocs, qs("#filter-chapter").value));

  const state = { allDocs: cached || [] };
  if (cached) renderDocList(state.allDocs, "");

  try {
    const docs = await Vault.list();
    state.allDocs = docs;
    renderDocList(docs, qs("#filter-chapter")?.value || "");
  } catch (e) {
    console.error(e);
    if (!cached) {
      qs("#doc-list-wrap").innerHTML = `<div class="screen-empty"><div class="ico">⚠️</div><h2>Connexion impossible</h2><p>Vérifiez votre connexion internet puis réessayez.</p></div>`;
    } else {
      toast("Impossible de rafraîchir la liste (hors-ligne ?)", true);
    }
  }

  function renderDocList(docs, chapterFilter) {
    const chapters = [...new Set(docs.map((d) => d.chapter).filter(Boolean))].sort();
    const sel = qs("#filter-chapter");
    if (sel) {
      const current = chapterFilter;
      sel.innerHTML = `<option value="">Tous les chapitres</option>` +
        chapters.map((c) => `<option value="${esc(c)}" ${c === current ? "selected" : ""}>${esc(c)}</option>`).join("");
    }
    const filtered = chapterFilter ? docs.filter((d) => d.chapter === chapterFilter) : docs;
    const wrap = qs("#doc-list-wrap");
    if (!wrap) return;
    if (filtered.length === 0) {
      wrap.innerHTML = `<div class="screen-empty"><div class="ico">🗂️</div><h2>Aucun document</h2><p>Ajoutez votre premier document avec le bouton "+".</p></div>`;
      return;
    }
    wrap.innerHTML = `<ul class="doc-list">${filtered.map((d) => `
      <li class="doc-row" data-id="${d.id}">
        <span class="doc-ico">${FILE_ICON[d.file_type] || "📄"}</span>
        <span class="doc-info" data-action="preview" data-id="${d.id}">
          <span class="title">${esc(d.title)}</span>
          <span class="meta"><span class="chapter-badge">${esc(d.chapter)}</span>${fmtDate(d.created_at)}</span>
        </span>
        <button class="doc-del" data-action="delete" data-id="${d.id}" aria-label="Supprimer">🗑️</button>
      </li>`).join("")}</ul>`;

    qsa('[data-action="preview"]', wrap).forEach((el) => {
      el.addEventListener("click", () => {
        const doc = docs.find((d) => d.id === el.dataset.id);
        if (doc) openPreview(doc);
      });
    });
    qsa('[data-action="delete"]', wrap).forEach((el) => {
      el.addEventListener("click", async () => {
        const doc = docs.find((d) => d.id === el.dataset.id);
        if (!doc) return;
        if (!confirm(`Supprimer « ${doc.title} » ?`)) return;
        try {
          await Vault.remove(doc);
          toast("Document supprimé");
          const fresh = await Vault.list();
          state.allDocs = fresh;
          renderDocList(fresh, qs("#filter-chapter")?.value || "");
        } catch (e) {
          console.error(e);
          toast("Échec de la suppression", true);
        }
      });
    });
  }

  function openAddModal() {
    const existingChapters = [...new Set(state.allDocs.map((d) => d.chapter).filter(Boolean))];
    const overlay = openModal(`
      <h3>Ajouter un document</h3>
      <form id="form-add">
        <div class="field"><label>Fichier</label>
          <div class="file-pick">
            <label class="btn secondary" for="f-file-doc">📄 PDF ou texte</label>
            <label class="btn secondary" for="f-file-img">🖼️ Image</label>
          </div>
          <input id="f-file-doc" type="file" accept=".pdf,application/pdf,.txt,text/plain" hidden />
          <input id="f-file-img" type="file" accept="image/*" hidden />
          <p class="muted-note" id="f-file-name">Aucun fichier choisi</p></div>
        <div class="field"><label for="f-title">Titre</label>
          <input id="f-title" required placeholder="Ex : Épithéliums — cours 3" /></div>
        <div class="field"><label for="f-chapter">Chapitre</label>
          <input id="f-chapter" required list="chapters-list" placeholder="Ex : Tissus épithéliaux" />
          <datalist id="chapters-list">${existingChapters.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
        </div>
        <button type="submit" class="btn block" id="btn-submit">Ajouter</button>
      </form>
    `);
    // Deux champs distincts : un sélecteur « documents » (sans image/*) et un sélecteur « images ».
    let picked = null;
    const onPick = (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      picked = f;
      qs("#f-file-name", overlay).textContent = "✔ " + f.name;
      const t = qs("#f-title", overlay);
      if (!t.value.trim()) t.value = f.name.replace(/\.[^.]+$/, "");
    };
    qs("#f-file-doc", overlay).addEventListener("change", onPick);
    qs("#f-file-img", overlay).addEventListener("change", onPick);
    qs("#form-add", overlay).addEventListener("submit", async (e) => {
      e.preventDefault();
      const file = picked;
      if (!file) { toast("Choisissez d'abord un fichier (PDF, texte ou image)", true); return; }
      const kind = fileKind(file);
      if (!kind) { toast("Type de fichier non pris en charge", true); return; }
      const title = qs("#f-title", overlay).value.trim();
      const chapter = qs("#f-chapter", overlay).value.trim();
      if (!title || !chapter) { toast("Titre et chapitre sont requis", true); return; }

      const btn = qs("#btn-submit", overlay);
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> Ajout en cours...`;
      try {
        const extracted_text = await extractText(file, kind);
        await Vault.add({ file, kind, title, chapter, extracted_text });
        overlay.remove();
        toast("Document ajouté");
        const fresh = await Vault.list();
        state.allDocs = fresh;
        renderDocList(fresh, "");
      } catch (err) {
        console.error(err);
        btn.disabled = false;
        btn.textContent = "Ajouter";
        toast("Échec de l'ajout : " + (err.message || "erreur inconnue"), true);
      }
    });
  }

  function openPreview(doc) {
    if (doc.file_type === "image") {
      openModal(`<h3>${esc(doc.title)}</h3><img src="${doc.file_path}" alt="${esc(doc.title)}" style="max-width:100%;border-radius:8px" />`);
    } else if (doc.file_type === "pdf") {
      openModal(`<h3>${esc(doc.title)}</h3><iframe class="preview-frame" src="${doc.file_path}"></iframe>`);
    } else if (doc.file_type === "txt") {
      if (doc.extracted_text) {
        openModal(`<h3>${esc(doc.title)}</h3><div class="preview-text">${esc(doc.extracted_text)}</div>`);
      } else {
        fetch(doc.file_path).then((r) => r.text()).then((t) => {
          openModal(`<h3>${esc(doc.title)}</h3><div class="preview-text">${esc(t)}</div>`);
        }).catch(() => toast("Impossible d'ouvrir ce fichier", true));
      }
    }
  }
}
