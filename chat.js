"use strict";
/* HistoRévise — Chat IA (extrait mécaniquement de l'ancien app.js, code inchangé) */
/* ---------- Écran Chat IA ---------- */
function bubbleHTML(role, content, msgIndex) {
  const isUser = role === "user";
  const body = isUser ? esc(content).replace(/\n/g, "<br>") : mdLite(content);
  return `
    <div class="chat-row ${isUser ? "user" : "assistant"}" data-msg="${msgIndex}">
      <div class="chat-bubble ${isUser ? "user" : "assistant"}">${body}</div>
      ${!isUser ? `
        <div class="chat-actions" data-for="${msgIndex}">
          <button class="link-btn" data-action="unclear" data-idx="${msgIndex}">Pas clair 🤔</button>
          <div class="whatsapp-wrap" data-wa-for="${msgIndex}" hidden></div>
        </div>` : ""}
    </div>`;
}

function openWhatsappSettingsModal(currentNumber, onSaved) {
  const overlay = openModal(`
    <h3>Contact de l'assistant du Professeur</h3>
    <p class="muted-note" style="margin-bottom:0.9rem">Numéro WhatsApp utilisé par le bouton "Pas clair" dans le chat. Avec l'indicatif pays, sans espaces (ex : 22900000000).</p>
    <div class="field"><label for="f-whatsapp">Numéro WhatsApp</label>
      <input id="f-whatsapp" value="${esc(currentNumber || "")}" placeholder="22900000000" inputmode="tel" /></div>
    <button class="btn block" id="btn-save-whatsapp">Enregistrer</button>
  `);
  qs("#btn-save-whatsapp", overlay).addEventListener("click", async () => {
    const value = qs("#f-whatsapp", overlay).value.trim();
    const btn = qs("#btn-save-whatsapp", overlay);
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span> Enregistrement...`;
    try {
      const { error } = await sb.from("app_settings").upsert({ key: "whatsapp_number", value });
      if (error) throw error;
      overlay.remove();
      toast("Numéro WhatsApp enregistré");
      onSaved(value);
    } catch (e) {
      console.error(e);
      btn.disabled = false;
      btn.textContent = "Enregistrer";
      toast("Échec de l'enregistrement", true);
    }
  });
}

/* ---------- Recherche dans les discussions ---------- */
// Pliage : sans accents, minuscules, œ→oe ; `map` relie chaque caractère plié à sa position d'origine.
function chatFold(s) {
  const str = String(s);
  let out = "";
  const map = [];
  for (let i = 0; i < str.length; i++) {
    let c = str[i].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (c === "œ") c = "oe"; else if (c === "æ") c = "ae"; else if (c === "’") c = "'";
    for (let k = 0; k < c.length; k++) { out += c[k]; map.push(i); }
  }
  return { out, map };
}
function chatMatchRanges(text, words) {
  const { out, map } = chatFold(text);
  const ranges = [];
  for (const w of words) {
    let from = 0, p;
    while ((p = out.indexOf(w, from)) !== -1) {
      ranges.push([map[p], map[p + w.length - 1] + 1]);
      from = p + w.length;
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else merged.push(r.slice());
  }
  return merged;
}
function chatSnippetHTML(text, words, maxLen) {
  const flat = String(text).replace(/[*`#]/g, "").replace(/\s+/g, " ").trim();
  const ranges = words.length ? chatMatchRanges(flat, words) : [];
  const start = ranges.length ? Math.max(0, ranges[0][0] - 50) : 0;
  const end = Math.min(flat.length, start + maxLen);
  let html = start > 0 ? "…" : "";
  let pos = start;
  for (const [a, b] of ranges) {
    if (b <= start || a >= end) continue;
    const aa = Math.max(a, start), bb = Math.min(b, end);
    html += esc(flat.slice(pos, aa)) + "<mark>" + esc(flat.slice(aa, bb)) + "</mark>";
    pos = bb;
  }
  return html + esc(flat.slice(pos, end)) + (end < flat.length ? "…" : "");
}
function openChatSearch(getMessages, onPick) {
  const overlay = document.createElement("div");
  overlay.className = "chat-search";
  overlay.innerHTML = `
    <div class="chat-search-bar">
      <button type="button" class="header-action cs-close" aria-label="Fermer">←</button>
      <input id="cs-input" type="search" placeholder="Rechercher dans vos discussions…" autocomplete="off" enterkeyhint="search" />
    </div>
    <div class="chat-search-list" id="cs-list"></div>`;
  document.body.appendChild(overlay);
  const input = qs("#cs-input", overlay);
  const list = qs("#cs-list", overlay);
  const close = () => overlay.remove();
  qs(".cs-close", overlay).addEventListener("click", close);
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  function render() {
    const msgs = getMessages();
    // une « discussion » = une question de l'utilisateur + la réponse qui suit
    const pairs = [];
    msgs.forEach((m, i) => {
      if (m.role === "user") pairs.push({ q: i, a: msgs[i + 1] && msgs[i + 1].role === "assistant" ? i + 1 : -1 });
    });
    pairs.reverse(); // plus récentes d'abord
    const raw = input.value.trim();
    const words = chatFold(raw).out.split(/\s+/).filter(Boolean);
    let rows = pairs;
    if (words.length) {
      rows = pairs.filter((p) => {
        const all = chatFold(msgs[p.q].content + " " + (p.a >= 0 ? msgs[p.a].content : "")).out;
        return words.every((w) => all.includes(w));
      });
    } else {
      rows = pairs.slice(0, 15);
    }
    if (!pairs.length) { list.innerHTML = `<p class="cs-empty">Aucune discussion pour l'instant.</p>`; return; }
    if (!rows.length) { list.innerHTML = `<p class="cs-empty">Aucune discussion ne correspond à « ${esc(raw)} ».</p>`; return; }
    list.innerHTML = (words.length ? `<p class="cs-label">${rows.length} résultat${rows.length > 1 ? "s" : ""}</p>` : `<p class="cs-label">Discussions récentes</p>`) +
      rows.map((p) => {
        const date = msgs[p.q].created_at ? fmtDate(msgs[p.q].created_at) : "";
        const ans = p.a >= 0 ? chatSnippetHTML(msgs[p.a].content, words, 140) : "";
        return `<button type="button" class="cs-item" data-q="${p.q}">
          <span class="cs-title">${chatSnippetHTML(msgs[p.q].content, words, 110)}</span>
          ${ans ? `<span class="cs-snip">${ans}</span>` : ""}
          ${date ? `<span class="cs-date">${esc(date)}</span>` : ""}
        </button>`;
      }).join("");
  }
  list.addEventListener("click", (e) => {
    const b = e.target.closest(".cs-item");
    if (!b) return;
    close();
    onPick(Number(b.dataset.q));
  });
  input.addEventListener("input", render);
  render();
  input.focus();
}

async function renderChat(root) {
  const sessionId = getSessionId();
  root.innerHTML = `
    <div class="screen">
      ${shellHTML("chat", "HistoRévise", "Chat IA — votre coffre-fort d'abord", `<button class="header-action" id="btn-chat-search" aria-label="Rechercher dans les discussions">🔍</button><button class="header-action" id="btn-chat-settings" aria-label="Réglages">⚙️</button>`)}
      <main class="main chat-main">
        <div id="chat-list" class="chat-list"><div class="skeleton"></div></div>
      </main>
      <form id="chat-form" class="chat-input-bar">
        <input id="chat-input" type="text" placeholder="Posez votre question..." autocomplete="off" required />
        <button type="submit" class="btn" id="chat-send">➤</button>
      </form>
      ${navHTML("chat")}
    </div>
  `;

  let messages = [];
  let whatsappNumber = "";

  try {
    const [{ data: hist }, { data: settings }] = await Promise.all([
      sb.from("chat_messages").select("role, content, created_at").eq("session_id", sessionId).order("created_at", { ascending: true }),
      sb.from("app_settings").select("value").eq("key", "whatsapp_number").maybeSingle(),
    ]);
    messages = hist || [];
    whatsappNumber = (settings && settings.value) || "";
  } catch (e) {
    console.error(e);
  }

  renderMessages();

  qs("#btn-chat-search").addEventListener("click", () => openChatSearch(() => messages, jumpTo));
  function jumpTo(idx) {
    const row = qs(`.chat-row[data-msg="${idx}"]`, qs("#chat-list"));
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
    row.classList.add("flash");
    setTimeout(() => row.classList.remove("flash"), 2200);
  }

  qs("#btn-chat-settings").addEventListener("click", () => {
    openWhatsappSettingsModal(whatsappNumber, (newValue) => {
      whatsappNumber = newValue;
    });
  });

  function renderMessages(keepScroll) {
    const list = qs("#chat-list");
    if (messages.length === 0) {
      list.innerHTML = `<div class="screen-empty"><div class="ico">💬</div><h2>Posez votre première question</h2><p>L'IA s'appuie d'abord sur les documents de votre coffre-fort (cités), puis sur le web si besoin.</p></div>`;
      return;
    }
    list.innerHTML = messages.map((m, i) => bubbleHTML(m.role, m.content, i)).join("");
    qsa('[data-action="unclear"]', list).forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = btn.dataset.idx;
        const wrap = qs(`[data-wa-for="${idx}"]`, list);
        if (!whatsappNumber) {
          wrap.innerHTML = `<p class="muted-note">Le contact de l'assistant du Professeur n'est pas encore configuré.</p>`;
        } else {
          const q = messages[idx - 1]?.content || "";
          const a = messages[idx]?.content || "";
          const text = `Bonjour, j'ai une question sur HistoRévise.\n\nMa question : ${q}\n\nRéponse de l'IA : ${a}\n\nPouvez-vous m'aider ?`;
          wrap.innerHTML = `<a class="btn whatsapp" target="_blank" rel="noopener" href="https://wa.me/${whatsappNumber.replace(/\D/g, "")}?text=${encodeURIComponent(text)}">💬 Demander à l'assistant du Professeur</a>`;
        }
        wrap.hidden = false;
        btn.hidden = true;
        wrap.scrollIntoView({ block: "nearest" });
      });
    });
    if (!keepScroll) {
      // La page défile (pas la liste) : on amène le dernier message au-dessus de la barre de saisie.
      const rows = list.querySelectorAll(".chat-row");
      const last = rows[rows.length - 1];
      if (last) last.scrollIntoView({ block: "end" });
    }
  }

  qs("#chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = qs("#chat-input");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    const sendBtn = qs("#chat-send");
    sendBtn.disabled = true;
    messages.push({ role: "user", content: text });
    messages.push({ role: "assistant", content: "…" });
    renderMessages();

    try {
      // Passages pertinents du coffre LOCAL (aucun passage pertinent = pas de document envoyé : recherche générale)
      let docsPayload;
      try {
        const prevQ = messages.length > 2 ? messages[messages.length - 3].content : "";
        let hits = await Vault.search(text, { limit: 8, maxChars: 12000 });
        if (!hits.length && prevQ) hits = await Vault.search(prevQ + " " + text, { limit: 8, maxChars: 12000 });
        if (hits.length) {
          const g = new Map();
          hits.forEach((h) => {
            const e = g.get(h.doc_id) || { title: h.title, chapter: h.chapter, parts: [] };
            e.parts.push((h.page ? "[p." + h.page + "] " : "") + h.text);
            g.set(h.doc_id, e);
          });
          docsPayload = [...g.values()].map((e) => ({ title: e.title, chapter: e.chapter, text: e.parts.join("\n\n") }));
        }
      } catch (e) { console.warn("Recherche locale impossible :", e); }
      const resp = await fetch(EDGE_CHAT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, message: text, docs: docsPayload || [] }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Erreur serveur");
      messages[messages.length - 1] = { role: "assistant", content: data.answer };
    } catch (err) {
      console.error(err);
      messages[messages.length - 1] = { role: "assistant", content: "⚠️ Erreur : impossible d'obtenir une réponse pour le moment." };
    }
    renderMessages();
    sendBtn.disabled = false;
  });
}
