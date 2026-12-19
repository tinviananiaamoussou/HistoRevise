/* tinvi-footer.js — pied de page « Powered by Tinvi Tech ».
   Fichier autonome : n'altère aucun autre module de l'app.
   Le lien « À propos » sera ajouté quand le studio sera une entité établie. */
(function () {
  "use strict";

  function build() {
    if (document.getElementById("tinvi-footer")) return;

    var style = document.createElement("style");
    style.textContent =
      "#tinvi-footer{text-align:center;font-size:12px;line-height:1.5;opacity:.72;" +
      "padding:16px 12px calc(88px + env(safe-area-inset-bottom));}";
    document.head.appendChild(style);

    var f = document.createElement("footer");
    f.id = "tinvi-footer";
    f.textContent = "Powered by Tinvi Tech";

    var slot = document.getElementById("tinvi-footer-slot");
    if (slot) slot.appendChild(f);
    else document.body.appendChild(f);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
