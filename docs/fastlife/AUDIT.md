# FASTLIFE CODE — Rapport d'audit (Phase 1)
Date : 2026-12-10 — Source : https://github.com/fastliffe-glitch/deepseek-harness (archive de la branche par défaut, commit da0d984)

## 1. Identité du dépôt
- Fork de `deepseek-ai/deepseek-harness`, public, branche par défaut **`master`** (il n'y a pas de `main`). Une seule branche.
- DeepSeek Harness (`dsh`) 0.2.3-alpha.4, licence MIT, en « developer preview » (des changements incompatibles sont annoncés).
- 25 267 fichiers, 254 Mo, 2 853 fichiers de tests, 38 workflows GitHub Actions.

## 2. Stack technique
- Monorepo TypeScript, pnpm 11.28.5, Node `^24.22.3 || >=26.13.1`.
- Moteur : architecture « tout est plugin » sur Cordis (fourni dans `vendor/`).
- Build : tsc + tsdown + Vite (frontend Web). Tests : Vitest (unitaires, e2e, snapshots, web, bench), pytest (SDK Python).
- Lint : oxlint. Hooks : lefthook.
- Addon natif : `native/system` (lanceur Landlock).
- Persistance des sessions : SQLite (`session-persistence-sqlite`) + JSONL.
- LLM : DeepSeek (clé API `DEEPSEEK_API_KEY` ou compte DeepSeek), plus un backend optionnel pi-ai.

## 3. Applications (`apps/`)
- `cli` : le binaire `dsh` (commandes `web`, headless, profils).
- `web` : frontend Vite (`@deepseek-ai/dsh-web-frontend`).
- `desktop`, `desktop-host`, `desktop-publisher` : application Electron.
- `plugin-market-generator`.

## 4. Fonctionnalités existantes (vérifiées dans le code et les README)
| Besoin FASTLIFE CODE | Existant dans DSH | Paquet(s) |
|---|---|---|
| Interface Web | Oui (`dsh web`, port 3080) | apps/web, packages/client/*, bundle/web-app |
| Agent IA de code (lecture, écriture, bash, sous-agents, plan, todo, goals) | Oui | core, tool-*, subagent, plan, goal |
| Explorateur de fichiers + recherche | Oui | client/ui-sidebar-files |
| Coloration syntaxique | Oui (Shiki), **en aperçu seulement** | ui-sidebar-documentpreview |
| Éditeur de code manuel | **Non** (« Preview, not editing ») | — |
| Terminal intégré | Oui (xterm, terminaux persistants, panneau) | terminal, terminal-bash, experimental/terminal-panel |
| Approbations avant actions sensibles | Oui | client/ui-approval, ui-permission-presets |
| Plusieurs projets / espaces de travail | Oui | workspace, api/workspace-controller |
| Sessions persistantes + reprise | Oui | session, session-auto-resume |
| Interface mobile | Partielle (useMobile, media queries, règles responsive) | client/ui-responsive, skill dsh-responsive-ui |
| Authentification Web | Jeton de lancement → cookie signé valable 30 jours | host/authentication-token |
| GitHub : PR, commits, diff, revues, merge | Oui, **expérimental**, via la CLI `gh` connectée sur l'hôte | experimental/forge, forge-github, client-ui-forge |
| Bac à sable d'exécution | Oui : bwrap puis Landlock sous Linux ; refuse de s'exécuter s'il n'y en a aucun (fail-closed) | sandbox/sandbox-local |
| Branding | Plugin de marque officiel remplaçable | client/ui-brand-official |

## 5. Fonctionnalités manquantes ou à adapter
1. Pas de Dockerfile, de `render.yaml` ni de configuration cloud.
2. **Blocage Render** : `dsh web --host` refuse volontairement `0.0.0.0` (sécurité : « exposer l'exécution de code au réseau »), alors que Render exige d'écouter sur `0.0.0.0:$PORT`. Solution prévue : un petit proxy inverse sur `$PORT` vers `127.0.0.1:3080`, avec `--public-url` et `--trusted-host`, et une authentification supplémentaire devant. Le moteur reste inchangé.
3. Pas d'éditeur de code manuel : à ajouter sous forme de plugin client (CodeMirror 6, adapté au tactile).
4. Connexion GitHub : elle dépend de `gh auth login` sur le serveur. Il faut un mécanisme non interactif (jeton GitHub sous forme de secret Render, jamais exposé au navigateur).
5. Identité FASTLIFE CODE : à faire avec un plugin de marque dédié, sans toucher au plugin officiel.
6. Expérience iPhone : à vérifier et améliorer (barre d'outils tactile, safe-area, PWA « Ajouter à l'écran d'accueil »).

## 6. Risques et contraintes vérifiés
- SAFETY.md : logiciel expérimental, sans audit de sécurité. Il exécute du code généré par le modèle.
- bwrap a besoin des user namespaces, Landlock d'un noyau récent. Leur disponibilité dans un conteneur Render n'est **pas vérifiée**. Si aucun des deux n'est disponible, l'exécution des commandes échoue (fail-closed) et ne se fait pas en clair.
- Node 24.22.3 ou plus, et un build lourd : 1,4 Mo de lockfile, de nombreuses dépendances natives (node-pty, koffi, esbuild).

## 7. Limites de l'environnement de l'assistant (honnêteté)
- Le bac à sable initial n'a ni `git`, ni accès Docker, ni compte Render. Il dispose d'un seul CPU et d'environ 750 Mo de disque libre : **ni `pnpm install`, ni le build, ni les tests n'ont pu y être exécutés**. Aucun résultat de test n'est annoncé.
- L'audit vient de la lecture statique de l'archive complète.

## 8. Scripts clés
- `pnpm install` → `pnpm run build` → `pnpm dsh web --no-open --port 3080`
- Tests : `pnpm run test`, `test:e2e` (nécessite DEEPSEEK_API_KEY), `test:web`, `typecheck`, `lint`.

## 9. Variables d'environnement prévues
- `DEEPSEEK_API_KEY` (secret, côté serveur uniquement)
- `GH_TOKEN` (secret ; attention : DSH retire les variables contenant TOKEN avant de lancer `gh`, donc il faut passer par `gh auth login --with-token` au démarrage du conteneur)
- `PORT` (fourni par Render), `FASTLIFE_PUBLIC_URL`, `FASTLIFE_ACCESS_PASSWORD` (proxy)
- Répertoire de données DSH sur un disque persistant
