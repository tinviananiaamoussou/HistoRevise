"use strict";
/* HistoRévise — Coffre-fort LOCAL : les documents restent dans ce téléphone (IndexedDB), rien n'est envoyé à Supabase. */
async function renderCoffre(root) {
  root.innerHTML = `
    <div class="screen">
      ${shellHTML("coffre", "Coffre-fort", "Documents du cours")}
      <main class="main">
        <p class="muted-note" style="margin-bottom:0.6rem">🔒 Vos documents restent sur ce téléphone. Si vous effacez les données du navigateur, il faudra les ajouter de nouveau. <span id="vault-usage"></span></p>
        <div id="legacy-box"></div>
        <div class="toolbar">
          <select id="filter-chapter"><option value="">Tous les chapitres</option></select>
        </div>
        <div id="doc-list-wrap"><div class="skeleton"></div></div>
      </main>
      <button class="fab" id="btn-add" aria-label="Ajouter un document">+</button>
      ${navHTML("coffre")}
    </div>
  `;

  const state = { allDocs: [] };
  qs("#btn-add").addEventListener("click", openAddModal);
  qs("#filter-chapter").addEventListener("change", () => renderDocList(qs("#filter-chapter").value));

  async function refresh(filter) {
    state.allDocs = await Vault.list();
    renderDocList(filter ?? (qs("#filter-chapter")?.value || ""));
    const u = await Vault.usage();
    const el = qs("#vault-usage");
    if (el && u) el.textContent = `Espace utilisé par l'app : ${fmtSize(u.used)}.`;
  }
  try { await refresh(""); } catch (e) {
    console.error(e);
    qs("#doc-list-wrap").innerHTML = `<div class="screen-empty"><div class="ico">⚠️</div><h2>Stockage local indisponible</h2><p>${esc(e.message || "Ce navigateur ne permet pas le stockage local (navigation privée ?).")}</p></div>`;
  }

  async function showLegacy() {
    try {
      const { count, error } = await sb.from("documents").select("id", { count: "exact", head: true });
      const box = qs("#legacy-box");
      if (error || !count || !box) return;
      box.innerHTML = `<button class="btn secondary block" id="btn-legacy" style="margin-bottom:0.6rem">📥 Récupérer des documents de l'ancien coffre (${count})</button>`;
      qs("#btn-legacy").addEventListener("click", openLegacyModal);
    } catch (e) { /* hors-ligne : on ignore */ }
  }
  showLegacy();

  async function openLegacyModal() {
    const overlay = openModal(`<h3>Ancien coffre-fort</h3><p class="muted-note">Ces documents étaient partagés entre tous les étudiants et seront supprimés du serveur prochainement. Cochez ceux à copier dans votre coffre : ils seront téléchargés sur ce téléphone (connexion internet requise).</p><div id="lg-list"><div class="skeleton"></div></div><button class="btn block" id="lg-go" disabled>Copier la sélection</button>`);
    let olds = [];
    try {
      const { data, error } = await sb.from("documents").select("id, title, chapter, file_type, file_path").order("chapter").order("title");
      if (error) throw error;
      olds = data || [];
    } catch (e) { qs("#lg-list", overlay).innerHTML = `<p class="muted-note">Connexion impossible. Réessayez avec internet.</p>`; return; }
    qs("#lg-list", overlay).innerHTML = olds.map((d, i) => `<label class="qcm-prop"><input type="checkbox" data-i="${i}" /><span><strong>${esc(d.title)}</strong><br><span class="muted-note">${esc(d.chapter)} · ${esc(d.file_type)}</span></span></label>`).join("") || `<p class="muted-note">Rien à récupérer.</p>`;
    const go = qs("#lg-go", overlay);
    const checked = () => qsa('input[type="checkbox"]', overlay).filter((c) => c.checked);
    overlay.addEventListener("change", () => { go.disabled = checked().length === 0; go.textContent = `Copier la sélection (${checked().length})`; });
    go.addEventListener("click", async () => {
      const sel = checked().map((c) => olds[Number(c.dataset.i)]);
      go.disabled = true;
      let ok = 0, skip = 0, fail = 0;
      for (const [k, d] of sel.entries()) {
        go.innerHTML = `<span class="spinner"></span> ${k + 1}/${sel.length} : ${esc(String(d.title).slice(0, 28))}`;
        try {
          if (state.allDocs.some((x) => x.title === d.title && x.chapter === d.chapter)) { skip++; continue; }
          const resp = await fetch(d.file_path);
          if (!resp.ok) throw new Error("HTTP " + resp.status);
          const blob = await resp.blob();
          const name = decodeURIComponent(d.file_path.split("/").pop()).replace(/^\d+_/, "");
          const file = new File([blob], name, { type: blob.type });
          const pages = d.file_type === "image" ? [] : await extractPages(file, d.file_type);
          await Vault.add({ file, kind: d.file_type, title: d.title, chapter: d.chapter, pages });
          state.allDocs = await Vault.list();
          ok++;
        } catch (e) { console.error(e); fail++; }
      }
      overlay.remove();
      await refresh("");
      toast(`${ok} copié(s)` + (skip ? `, ${skip} déjà présent(s)` : "") + (fail ? `, ${fail} échec(s)` : ""), fail > 0);
    });
  }

  function renderDocList(chapterFilter) {
    const docs = state.allDocs;
    const chapters = [...new Set(docs.map((d) => d.chapter).filter(Boolean))].sort();
    const sel = qs("#filter-chapter");
    if (sel) {
      sel.innerHTML = `<option value="">Tous les chapitres</option>` +
        chapters.map((c) => `<option value="${esc(c)}" ${c === chapterFilter ? "selected" : ""}>${esc(c)}</option>`).join("");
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
          <span class="meta"><span class="chapter-badge">${esc(d.chapter)}</span>${fmtDate(d.created_at)} · ${fmtSize(d.size || 0)}${d.file_type !== "image" && !d.n_chunks ? " · ⚠️ sans texte" : ""}</span>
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
        if (!confirm(`Supprimer « ${doc.title} » de ce téléphone ?`)) return;
        try {
          await Vault.remove(doc);
          toast("Document supprimé");
          await refresh();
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
    let picked = null;
    const onPick = (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      picked = f;
      qs("#f-file-name", overlay).textContent = "✔ " + f.name + " (" + fmtSize(f.size) + ")";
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
      if (state.allDocs.some((d) => d.file_name === file.name && d.size === file.size)) {
        toast("Ce fichier est déjà dans votre coffre-fort", true); return;
      }
      if (file.size > 100 * 1048576 && !confirm(`Ce fichier pèse ${fmtSize(file.size)}. L'ajouter quand même ?`)) return;

      const btn = qs("#btn-submit", overlay);
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> Lecture du document...`;
      try {
        const pages = kind === "image" ? [] : await extractPages(file, kind, (p, n) => {
          btn.innerHTML = `<span class="spinner"></span> Lecture : page ${p}/${n}`;
        });
        const chars = pages.reduce((n, p) => n + p.text.trim().length, 0);
        await Vault.add({ file, kind, title, chapter, pages });
        overlay.remove();
        await refresh("");
        if (kind !== "image" && chars < 50) toast("Aucun texte détecté (scan ?) : le chat et les QCM ne pourront pas utiliser ce document", true);
        else toast("Document ajouté");
      } catch (err) {
        console.error(err);
        btn.disabled = false;
        btn.textContent = "Ajouter";
        toast("Échec de l'ajout : " + (err.message || "erreur inconnue"), true);
      }
    });
  }

  async function openPreview(doc) {
    if (doc.file_type === "txt") {
      const t = await doc.blob.text();
      openModal(`<h3>${esc(doc.title)}</h3><div class="preview-text">${esc(t)}</div>`);
      return;
    }
    const url = URL.createObjectURL(doc.blob);
    setTimeout(() => URL.revokeObjectURL(url), 15 * 60 * 1000);
    if (doc.file_type === "image") {
      openModal(`<h3>${esc(doc.title)}</h3><img src="${url}" alt="${esc(doc.title)}" style="max-width:100%;border-radius:8px" />`);
    } else {
      openModal(`<h3>${esc(doc.title)}</h3><iframe class="preview-frame" src="${url}"></iframe><p class="muted-note"><a href="${url}" target="_blank" rel="noopener">Ouvrir dans un nouvel onglet</a></p>`);
    }
  }
}
