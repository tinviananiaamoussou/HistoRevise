"use strict";

/* =========================================================================
   HistoRévise — Code de récupération (indépendant du navigateur)

   Les documents du coffre-fort sont LOCAUX (IndexedDB, non restaurés par ce code) ; la
   banque de QCM et le cache du chat sont sur Supabase. Ce qui dépend du navigateur, c'est l'IDENTITÉ de l'appareil
   (un identifiant aléatoire gardé dans le stockage local de Chrome) : si Chrome
   l'efface, l'historique du chat, les scores QCM et les flashcards du Suivi
   (rattachés à cet identifiant côté serveur) deviennent inaccessibles.

   Ce module affiche cet identifiant comme « code de récupération » (à copier ou
   partager vers WhatsApp/Notes) et permet de le ressaisir sur n'importe quel
   appareil pour retrouver son historique. Aucune donnée n'est dupliquée.

   Chargé APRÈS app.js : utilise sb, getSessionId, SESSION_KEY, openModal, toast,
   esc et qs d'app.js au moment de l'exécution uniquement.
   ========================================================================= */

(() => {
  const SAVED_FLAG = "histo_recovery_code_saved_v1";
  const CODE_RE = /^[A-Za-z0-9._-]{8,64}$/;
  const TABLES = [
    ["chat_messages", "message(s) de chat"],
    ["qcm_attempts", "QCM"],
    ["flashcards", "flashcard(s)"],
  ];

  /* ---------- Stockage local (défensif) ---------- */
  const flagGet = () => { try { return localStorage.getItem(SAVED_FLAG) === "1"; } catch { return false; } };
  const flagSet = () => { try { localStorage.setItem(SAVED_FLAG, "1"); } catch { /* ignoré */ } };

  /* ---------- Style (injecté ici pour ne pas toucher style.css) ---------- */
  const css = document.createElement("style");
  css.textContent = `
    #hr-recovery-btn { position: relative; }
    #hr-recovery-btn.hr-dot::after {
      content: ""; position: absolute; top: 0.1rem; right: 0.1rem;
      width: 0.6rem; height: 0.6rem; border-radius: 999px;
      background: #ff5a5a; border: 2px solid var(--header-bg, #1e2a4a);
    }
    .hr-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.82rem; word-break: break-all; user-select: all;
      background: var(--surface, #eceef3); border: 1px solid var(--border, #dde1ea);
      border-radius: var(--radius-sm, 9px); padding: 0.7rem 0.75rem; margin: 0 0 0.8rem;
    }
    .hr-note { margin: 0 0 0.8rem; color: var(--muted, #646d82); font-size: 0.85rem; line-height: 1.45; }
    .hr-sep { border: none; border-top: 1px solid var(--border, #dde1ea); margin: 1.1rem 0; }
    .hr-msg { margin: 0.7rem 0 0; font-size: 0.85rem; line-height: 1.4; }
    .hr-msg.ok { color: var(--good, #1e8e5a); }
    .hr-msg.err { color: var(--bad, #c23b3b); }
  `;
  document.head.appendChild(css);

  /* ---------- Code courant ---------- */
  function currentCode() {
    try { return getSessionId(); } catch { return ""; }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* repli ci-dessous */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch { return false; }
  }

  function shareText(code) {
    return `Mon code de récupération HistoRévise :\n${code}\n\nÀ saisir dans HistoRévise (icône 🔑) pour retrouver mon historique de chat, mes scores et mes flashcards. À ne partager avec personne.`;
  }

  /* ---------- Vérification côté serveur avant de changer d'identité ---------- */
  async function lookup(code) {
    const out = {};
    for (const [table] of TABLES) {
      const { count, error } = await sb.from(table).select("*", { count: "exact", head: true }).eq("session_id", code);
      if (error) throw new Error(error.message || "Erreur serveur");
      out[table] = count || 0;
    }
    return out;
  }

  function describe(found) {
    return TABLES.filter(([t]) => found[t] > 0).map(([t, label]) => `${found[t]} ${label}`).join(", ");
  }

  /* ---------- Interface ---------- */
  function refreshDot() {
    const b = document.getElementById("hr-recovery-btn");
    if (b) b.classList.toggle("hr-dot", !flagGet());
  }

  function openPanel() {
    const code = currentCode();
    const overlay = openModal(`
      <h3>Code de récupération</h3>
      <p class="hr-note">Vos documents sont enregistrés sur ce téléphone seulement : ce code ne les restaure pas, il faudra les ajouter de nouveau. Votre <strong>historique de chat, vos scores et vos flashcards</strong> sont rattachés au code ci-dessous, mémorisé dans Chrome. Si Chrome est effacé (ou si vous changez de téléphone), ce code est le seul moyen de les retrouver : conservez-le <strong>en dehors du navigateur</strong> (WhatsApp à vous-même, Notes…).</p>
      <div class="hr-code" id="hr-code">${esc(code)}</div>
      <button class="btn block" id="hr-copy">📋 Copier mon code</button>
      <button class="btn ghost block" id="hr-share" style="margin-top:.6rem" hidden>📤 Envoyer (WhatsApp, Notes…)</button>
      <p class="hr-note" style="margin:.7rem 0 0">⚠️ Ce code donne accès à votre historique : ne le partagez à personne.</p>
      <hr class="hr-sep" />
      <h3 style="margin-bottom:.5rem">Retrouver mon historique</h3>
      <p class="hr-note">Sur un appareil neuf ou après un effacement de Chrome : collez ici votre ancien code.</p>
      <div class="field"><label for="hr-input">Ancien code</label>
        <input id="hr-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" /></div>
      <button class="btn secondary block" id="hr-check">🔍 Vérifier ce code</button>
      <p class="hr-msg" id="hr-msg" aria-live="polite"></p>
    `);
    const msg = (t, kind) => { const el = qs("#hr-msg", overlay); el.textContent = t; el.className = "hr-msg" + (kind ? " " + kind : ""); };

    qs("#hr-copy", overlay).addEventListener("click", async () => {
      if (await copyText(code)) { flagSet(); refreshDot(); msg("Code copié. Collez-le maintenant dans WhatsApp ou Notes.", "ok"); }
      else msg("Copie impossible : sélectionnez le code ci-dessus à la main.", "err");
    });

    const shareBtn = qs("#hr-share", overlay);
    if (navigator.share) {
      shareBtn.hidden = false;
      shareBtn.addEventListener("click", async () => {
        try { await navigator.share({ title: "Code HistoRévise", text: shareText(code) }); flagSet(); refreshDot(); }
        catch (e) { if (!e || e.name !== "AbortError") msg("Partage impossible : utilisez « Copier ».", "err"); }
      });
    }

    qs("#hr-check", overlay).addEventListener("click", async () => {
      const entered = qs("#hr-input", overlay).value.trim();
      if (!CODE_RE.test(entered)) { msg("Format de code invalide. Collez le code complet, sans espace.", "err"); return; }
      if (entered === code) { msg("C'est déjà le code de cet appareil.", "err"); return; }
      const btn = qs("#hr-check", overlay);
      btn.disabled = true; msg("Vérification en cours…");
      try {
        const found = await lookup(entered);
        if (!Object.values(found).some((n) => n > 0)) {
          msg("Aucun historique trouvé pour ce code. Vérifiez-le (le copier-coller évite les fautes de frappe). Rien n'a été modifié.", "err");
          btn.disabled = false; return;
        }
        confirmSwitch(overlay, entered, found, code);
      } catch (e) {
        msg("Vérification impossible (connexion requise). Rien n'a été modifié. " + (e.message || ""), "err");
        btn.disabled = false;
      }
    });
  }

  function confirmSwitch(panel, newCode, found, oldCode) {
    panel.remove();
    const o = openModal(`
      <h3>Retrouver cet historique ?</h3>
      <p class="hr-note">Trouvé : <strong>${esc(describe(found))}</strong>.</p>
      <p class="hr-note">Cet appareil utilisera désormais ce code. Votre historique actuel reste sur le serveur sous l'ancien code ci-dessous : notez-le si vous voulez pouvoir y revenir.</p>
      <div class="hr-code">${esc(oldCode)}</div>
      <button class="btn block" id="hr-go">Retrouver mon historique</button>
      <button class="btn ghost block" id="hr-cancel" style="margin-top:.6rem">Annuler</button>
    `);
    qs("#hr-cancel", o).addEventListener("click", () => o.remove());
    qs("#hr-go", o).addEventListener("click", () => {
      try {
        localStorage.setItem(SESSION_KEY, newCode);
        flagSet();
        toast("Historique retrouvé");
        setTimeout(() => location.reload(), 400);
      } catch (e) {
        toast("Impossible d'enregistrer le code sur cet appareil", true);
      }
    });
  }

  /* ---------- Injection du bouton 🔑 dans l'en-tête (réinjecté après chaque navigation) ---------- */
  function ensureButton() {
    const bar = document.querySelector(".header-inner");
    if (!bar || bar.querySelector("#hr-recovery-btn")) return;
    const b = document.createElement("button");
    b.id = "hr-recovery-btn"; b.type = "button";
    b.className = "header-action" + (flagGet() ? "" : " hr-dot");
    b.setAttribute("aria-label", "Code de récupération");
    b.textContent = "🔑";
    b.addEventListener("click", openPanel);
    bar.appendChild(b);
  }
  new MutationObserver(ensureButton).observe(document.body, { childList: true, subtree: true });
  ensureButton();

  /* ---------- Protection contre les purges automatiques (sans effet sur un effacement manuel) ---------- */
  window.addEventListener("load", () => {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* ignoré */ }
  });
})();
