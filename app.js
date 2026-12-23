"use strict";
/* HistoRévise — Routeur et service worker (extrait mécaniquement de l'ancien app.js, code inchangé) */
/* ---------- Routeur ---------- */
async function render() {
  if (typeof AtlasModule !== "undefined") AtlasModule.teardown(); // détruit l'iframe 3D en quittant l'Atlas
  const root = document.getElementById("app");
  const hash = (location.hash || "#/").replace(/^#/, "");
  const path = hash.split("?")[0];
  const query = new URLSearchParams(hash.split("?")[1] || "");
  if (path === "/coffre") {
    await renderCoffre(root);
  } else if (path === "/") {
    await renderChat(root);
  } else if (path === "/atlas") {
    if (typeof AtlasModule !== "undefined") await AtlasModule.render(root, query);
    else renderPlaceholder(root, "atlas");
  } else if (path === "/qcm") {
    const presetChapter = query.get("chapter") || undefined;
    const focusConcepts = query.get("focus") ? query.get("focus").split("|||") : undefined;
    await renderQcm(root, presetChapter, focusConcepts);
  } else if (path === "/suivi") {
    await renderSuivi(root);
  } else {
    location.hash = "#/";
  }
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", render);
window.addEventListener("DOMContentLoaded", render);

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
