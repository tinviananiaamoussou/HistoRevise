# HistoRévise — état du projet (à coller en début de conversation)

Web app installable (HTML/CSS/JS sans framework) sur GitHub Pages. Backend : Supabase (edge functions `chat`, `generate-qcm`, `grade-qcm`). IA : Gemini avec repli Groq → Cerebras. Public : étudiants de la FSS (Cotonou). Cible actuelle : bugs + qualité du contenu, **pas de nouvelle fonction**.

## Fichiers (tous à la racine du dépôt)
| Fichier | Rôle |
|---|---|
| `index.html` | Charge les scripts dans l'ordre : config → core → render → coffre → chat → qcm → suivi → app → atlas |
| `version.js` | `APP_VERSION` : seul fichier à changer à chaque déploiement (nom du cache du service worker) |
| `sw.js` | Service worker ; lit `version.js` ; liste `ASSETS` à mettre à jour si on AJOUTE un fichier |
| `config.js` | URL et clé publique Supabase |
| `core.js` | Client Supabase, constantes, utilitaires (`esc`, `qs`, `toast`, `openModal`…), `Vault`, `shellHTML`, `navHTML` |
| `render.js` | `mdLite(texte)` : Markdown → HTML sûr pour les réponses de l'IA (titres, listes, tableaux, code, liens https) |
| `coffre.js` | Écran Coffre-fort LOCAL (IndexedDB) + récupération des anciens documents |
| `chat.js` | Écran Chat IA + recherche dans les discussions + réglage WhatsApp |
| `qcm.js` | Écran QCM |
| `suivi.js` | Écran Suivi + flashcards |
| `app.js` | Routeur (`render()`) + enregistrement du service worker |
| `atlas.js`, `atlas-3d.html` | Onglet Atlas (2D + 3D) — non modifiés par le découpage |
| `style.css`, `manifest.json`, icônes | Apparence et installation |

**Depuis v9 :** les documents sont stockés dans le téléphone (IndexedDB, `Vault` dans `core.js`), jamais sur Supabase. Le chat envoie seulement les passages pertinents (`docs`) à l'edge function ; `generate-qcm` reçoit l'empreinte du cours puis le texte si la banque ne suffit pas. Scores, flashcards, banque de QCM, Atlas, avis restent sur Supabase.

Tout est en scripts classiques : les fonctions et constantes sont globales, donc **ne jamais déclarer deux fois le même nom** dans deux fichiers.

## Déployer une mise à jour
1. Modifier uniquement les fichiers concernés.
2. Incrémenter `APP_VERSION` dans `version.js` (v7 → v8…).
3. Envoyer sur GitHub ; les utilisateurs reçoivent la nouvelle version au rechargement suivant (parfois au 2e rechargement).
4. Si un nouveau fichier est ajouté : l'ajouter aussi à `ASSETS` dans `sw.js`.

## Règles de travail (à respecter)
- Ne livrer que les fichiers modifiés ou nouveaux, complets (jamais de fragments à coller).
- Aucun déploiement ni écriture Supabase de production sans accord explicite ; scripts SQL fournis pour revue.
- Aucune clé secrète côté client. Les secrets restent dans le Vault Supabase.
- Les tests réellement exécutés sont rapportés tels quels ; jamais de test prétendu.

## Pour signaler un bug (évite les allers-retours)
Écran concerné · ce qui devait se passer · ce qui se passe · capture d'écran · message d'erreur exact · téléphone/navigateur. N'envoyer que le fichier concerné.

## Bugs / demandes ouverts (à mettre à jour par Anania)
- Ajout de document impossible pour certains téléphones (sélecteur limité à Appareil photo / Photos)
- Chat : barre de saisie qui masque la zone « Pas clair »
- Atlas 3D : zone tactile à agrandir ; barre de recherche demandée
- Récupération par code 🔑 : à tester avec le vrai Supabase
- Qualité : QCM à faire relire par l'assistant du Professeur ; Atlas sans sources citées (contenu issu de manuels, à confronter au cours)

*(État de livraison de ces points non vérifié au moment de la rédaction : à confirmer.)*
