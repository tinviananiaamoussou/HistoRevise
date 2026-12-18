"use strict";
/* HistoRévise — rendu Markdown sûr des réponses de l'IA.
   Remplace l'ancien mdLite (gras/italique seulement). Même nom de fonction : mdLite(texte) → HTML.
   Sécurité : tout le texte est échappé AVANT d'ajouter des balises ; seuls les liens http(s) sont autorisés. */

(function injectMarkdownStyles() {
  if (document.getElementById("md-styles")) return;
  const st = document.createElement("style");
  st.id = "md-styles";
  st.textContent = `
    .md { white-space: normal; overflow-wrap: anywhere; line-height: 1.5; }
    .md > :first-child { margin-top: 0; }
    .md > :last-child { margin-bottom: 0; }
    .md p { margin: .5em 0; }
    .md h3, .md h4, .md h5 { margin: .8em 0 .35em; line-height: 1.25; }
    .md h3 { font-size: 1.08em; } .md h4 { font-size: 1.02em; } .md h5 { font-size: .98em; }
    .md ul, .md ol { margin: .45em 0; padding-left: 1.35em; }
    .md li { margin: .2em 0; }
    .md li.md-sub { margin-left: 1.1em; list-style: circle; }
    .md blockquote { margin: .6em 0; padding: .2em .8em; border-left: 3px solid rgba(128,128,128,.55); opacity: .92; }
    .md hr { border: 0; border-top: 1px solid rgba(128,128,128,.4); margin: .8em 0; }
    .md code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .92em; padding: .08em .3em; border-radius: 4px; background: rgba(128,128,128,.18); }
    .md pre { margin: .6em 0; padding: .6em .7em; border-radius: 8px; background: rgba(128,128,128,.16); overflow-x: auto; white-space: pre; }
    .md pre code { padding: 0; background: none; }
    .md a { color: inherit; text-decoration: underline; word-break: break-all; }
    .md .md-table-wrap { margin: .6em 0; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .md table { border-collapse: collapse; min-width: 100%; font-size: .94em; }
    .md th, .md td { border: 1px solid rgba(128,128,128,.4); padding: .3em .55em; text-align: left; vertical-align: top; }
    .md th { background: rgba(128,128,128,.14); font-weight: 700; }
  `;
  document.head.appendChild(st);
})();

/* Mise en forme en ligne : code, liens, gras, italique (le texte est échappé ici). */
function mdInline(raw) {
  const stash = [];
  const keep = (html) => "\u0000" + (stash.push(html) - 1) + "\u0000";
  let s = String(raw ?? "");
  s = s.replace(/`([^`\n]+)`/g, (_, c) => keep("<code>" + esc(c) + "</code>"));
  const link = (t, u) => keep('<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(t) + "</a>");
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => link(t, u));
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]*[^\s<).,;:!?])/g, (_, p, u) => p + link(u, u));
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\s][^*\n]*?)\*(?!\*)/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[+i]);
}

/* Markdown → HTML sûr (titres, listes, tableaux, citations, code, liens, gras, italique). */
function mdLite(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const LIST = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;
  const HEAD = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
  const QUOTE = /^\s*>\s?(.*)$/;
  const FENCE = /^\s*```/;
  const isSep = (l) => !!l && l.includes("|") && l.includes("-") && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const cells = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const startsBlock = (k) => {
    const l = lines[k];
    return FENCE.test(l) || HEAD.test(l) || HR.test(l) || LIST.test(l) || QUOTE.test(l) || (l.includes("|") && isSep(lines[k + 1]));
  };

  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (FENCE.test(line)) {
      const code = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) code.push(lines[i++]);
      i++; // fence fermante (ou fin du texte)
      out.push("<pre><code>" + esc(code.join("\n")) + "</code></pre>");
      continue;
    }

    let m = HEAD.exec(line);
    if (m) {
      const tag = "h" + Math.min(m[1].length + 2, 5);
      out.push(`<${tag}>${mdInline(m[2])}</${tag}>`);
      i++;
      continue;
    }

    if (HR.test(line)) { out.push("<hr>"); i++; continue; }

    if (line.includes("|") && isSep(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) rows.push(cells(lines[i++]));
      const n = head.length;
      out.push(
        '<div class="md-table-wrap"><table><thead><tr>' +
        head.map((c) => `<th>${mdInline(c)}</th>`).join("") +
        "</tr></thead><tbody>" +
        rows.map((r) => "<tr>" + Array.from({ length: n }, (_, k) => `<td>${mdInline(r[k] ?? "")}</td>`).join("") + "</tr>").join("") +
        "</tbody></table></div>"
      );
      continue;
    }

    if (LIST.test(line)) {
      const ordered = /\d/.test(LIST.exec(line)[2]);
      const items = [];
      while (i < lines.length && LIST.test(lines[i])) {
        const mm = LIST.exec(lines[i++]);
        const sub = mm[1].replace(/\t/g, "  ").length >= 2;
        items.push(`<li${sub ? ' class="md-sub"' : ""}>${mdInline(mm[3])}</li>`);
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }

    if (QUOTE.test(line)) {
      const q = [];
      while (i < lines.length && QUOTE.test(lines[i])) q.push(mdInline(QUOTE.exec(lines[i++])[1]));
      out.push("<blockquote>" + q.join("<br>") + "</blockquote>");
      continue;
    }

    const para = [];
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !startsBlock(i))) para.push(mdInline(lines[i++]));
    out.push("<p>" + para.join("<br>") + "</p>");
  }
  return `<div class="md">${out.join("")}</div>`;
}
