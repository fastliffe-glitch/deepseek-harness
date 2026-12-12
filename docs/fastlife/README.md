# FASTLIFE CODE

Interface de développement IA accessible depuis Safari (iPhone), construite sur le
moteur **DeepSeek Harness original, non modifié**. Branche : `fastlife-code`.
`master` n'est jamais modifié.

> **Plateforme recommandée : Northflank** — guide pas à pas pour iPhone :
> [`NORTHFLANK_DEPLOY.md`](../../NORTHFLANK_DEPLOY.md). La configuration Render
> ci-dessous reste disponible comme alternative.

## Architecture

```
Safari (HTTPS) ──► Render (TLS) ──► passerelle FASTLIFE (0.0.0.0:$PORT)
                                     │  mot de passe, limitation, en-têtes de sécurité,
                                     │  identité FASTLIFE CODE injectée dans le HTML
                                     ▼
                                   dsh web (moteur original, 127.0.0.1:3080)
                                     agent, sessions, terminal, fichiers, Git
```

Pourquoi une passerelle : `dsh web` refuse volontairement d'écouter sur `0.0.0.0`,
alors que Render l'exige. Le moteur reste sur la boucle locale ; la passerelle est le
seul point d'entrée public (voir `docs/user/guide/public-deployments.md` du moteur).

| Fichier | Rôle |
|---|---|
| `deploy/fastlife/proxy.mjs` | Passerelle sans dépendance : mot de passe, cookie signé HMAC 30 j, limitation des échecs (10 / 15 min par IP, 200 global), 413 au-delà de 4 Ko, CSP/HSTS/nosniff/DENY, WebSocket, Host préservé, jeton de lancement DSH jamais journalisé, reconnexion automatique après redémarrage du moteur (avec anti-boucle). |
| `deploy/fastlife/public/` | Identité FASTLIFE, thème sombre, adaptation tactile iPhone et habillage des panneaux natifs Sous-agents / Mission à partir de données réelles. |
| `deploy/fastlife/skills/` | 18 skills natifs DSH : rôles initiaux + Product Clarifier, TDD, Systematic Debugging, Verification Gate, Code Review, Skill Discovery, Context Efficiency, n8n Workflows et Webapp Testing. Docker copie tout le dossier dans `~/.agents/skills/`. |
| `deploy/fastlife/fastlife.patch.yml` | Active Agent Teams et déclare trois serveurs MCP facultatifs : vidéo, Token Savior et n8n-MCP. Les deux derniers sont désactivés par défaut. |
| `deploy/fastlife/video_mcp/` | Outils ComfyUI authentifiés (vidéo, avatars, lip-sync, séries) ; serveur désactivé tant que le worker n'est pas configuré. |
| `deploy/fastlife/start.sh` | Connexion GitHub facultative, sondes sandbox, chargement du patch FASTLIFE et démarrage de `dsh web`. |
| `Dockerfile.fastlife` | node:24, git, gh, bubblewrap ; build du moteur ; runtimes Token Savior et n8n-MCP installés mais désactivés par défaut ; utilisateur non root (uid 10001). |
| `render.yaml` | Blueprint Render (plan free). |
| `.env.example` | Liste des variables, sans aucune valeur réelle. |
| `.github/workflows/fastlife-ci.yml` | Tests passerelle, build + typecheck, tests unitaires du moteur (4 shards), image Docker + tests du conteneur réel. |
| `docs/fastlife/DEVELOPER_INTELLIGENCE_AUDIT.md` | Audit des sept dépôts, compatibilité DSH, risques et étapes d'intégration. |
| `docs/fastlife/UPSTREAM_MANIFEST.md` | SHAs upstream, licences, chemins examinés et état réel de chaque intégration. |
| `docs/fastlife/GEMINI_V2_READINESS.md` | État de Gemini V2, logger d'usage et validations restantes. |

## Developer Intelligence

La branche `fastlife-code-developer-intelligence` ajoute neuf skills DSH natifs pour
la clarification, le TDD, le débogage systématique, la revue, la vérification,
la découverte de skills, l'efficacité du contexte, les tests web et n8n.

Deux serveurs MCP sont inclus dans l'image, mais **désactivés par défaut** :

- **Token Savior** : activation avec `FASTLIFE_TOKEN_SAVIOR_ENABLED=1`. Il accède aux
  racines de travail FASTLIFE via `WORKSPACE_ROOTS`. Les hooks Bash et réécritures
  de commandes ne sont pas activés par cette intégration.
- **n8n-MCP** : activation avec `FASTLIFE_N8N_MCP_ENABLED=1`. Sans `N8N_API_URL`
  et `N8N_API_KEY`, seuls les outils de documentation/validation sont disponibles.
  Une instance n8n distincte reste nécessaire pour créer, modifier ou exécuter des
  workflows. Le serveur MCP ne fournit pas d'hébergement n8n.

Les serveurs MCP ne sont pas démarrés tant que leurs variables d'activation ne sont
pas définies. Les opérations de modification, exécution de workflows, gestion de
credentials et déploiement doivent rester soumises à approbation. Le test de
conteneur CI tente un vrai handshake MCP stdio et vérifie la liste d'outils ;
tant que GitHub Actions n'a pas exécuté ce job, cette validation reste en attente.

Voir `DEVELOPER_INTELLIGENCE_AUDIT.md`, `UPSTREAM_MANIFEST.md` et
`GEMINI_V2_READINESS.md` pour les licences, SHAs, dépendances et validations
restantes.

## Fonctionnalités du moteur (réelles, non simulées)

Conversation avec l'agent DeepSeek, sessions persistantes (SQLite), explorateur de
fichiers avec recherche et coloration, terminaux persistants (xterm), Git via
l'agent (`git`, `gh` présents dans l'image), skills.
**Pas d'éditeur de fichiers intégré** dans l'interface Web du moteur : les fichiers
sont modifiés par l'agent ou dans le terminal. FASTLIFE CODE ne simule pas d'éditeur.

## Équipe de huit

Le runtime DSH dispose par défaut d'une capacité de huit sous-agents actifs par
équipe (le lead n'est pas compté dans cette limite). FASTLIFE vise une équipe de
**huit rôles au total : un lead et sept enfants**. Le skill
`fastlife-orchestrator` demande au lead, pour les missions complexes, de créer
sept enfants spécialisés : Architect, UI, Backend, Video, QA, Security et DevOps.
Il vérifie d'abord les places disponibles et n'annonce un agent qu'après son
acceptation réelle par le runtime.

Les enfants communiquent avec les outils natifs `send_message`, `list_agents`
et `wait_agent`. Agent Teams est activé par défaut pour les nouvelles Sessions ;
le tableau de tâches partagé apparaît dans le panneau natif. Les Sessions déjà
existantes conservent leur choix de mode.

Le panneau FASTLIFE habille les projections natives **Sous-agents** et **Mission** :
les noms, états, durées et tâches viennent du runtime DSH. Les compteurs sont
calculés à partir des Sessions et tâches réellement présentes. Aucune animation
ne fabrique un agent ou un statut.

Cette couche visuelle n'est pas encore le cockpit autonome complet : une timeline
indépendante de tous les messages inter-agents et un bouton unique d'interruption
de toute l'équipe restent à finaliser. Le preset Web désactive actuellement
`interrupt_agent` ; le skill Orchestrator ne prétend pas pouvoir interrompre
toute l'équipe si le runtime ne l'expose pas.

## Vidéo IA réaliste

Le bridge MCP vidéo est intégré de façon **facultative**. Quand
`ARTEX_VIDEO_WORKER_URL` et `ARTEX_VIDEO_WORKER_TOKEN` sont tous les deux
présents dans les secrets de l'hébergeur, le profil Web active le serveur
`fastlife-video`. Sans ces deux variables, le serveur reste désactivé.

Les outils exposés sont `video_worker_status`, `video_workflows_list`,
`video_generate`, `video_avatar_speak`, `video_job_status`,
`video_create_series` et `video_series_list`. Ils couvrent les profils LTX,
FastVideo, Wan2.2/S2V, MuseTalk, avatar parlant et DiffSynth-Studio.

Au premier démarrage, FASTLIFE copie le manifeste d'exemple dans
`video-workflows/manifest.json`. Les IDs de nœuds sont des placeholders :
il faut exporter les graphes API réels depuis ComfyUI, les placer dans l'espace
de travail et mapper les vrais IDs/inputs. Le skill Video vérifie la présence
des graphes et le statut du worker avant de lancer un job.

**Le studio vidéo plein écran avec galerie/éditeur dédié n'est pas encore terminé.**
Pour l'instant, l'agent peut appeler les outils vidéo depuis la conversation.
Le worker GPU, les modèles/poids, custom nodes et workflows restent externes ;
le TTS doit être inclus dans le workflow avatar. Aucun GPU ou service payant
ne sera créé sans autorisation explicite. Sans worker et vrai rendu vérifié,
la génération n'est pas considérée opérationnelle.

## GitHub

Avec `GH_TOKEN` (token *fine-grained*, limité aux dépôts choisis, permission
Contents read/write), l'agent peut cloner, lire, créer et modifier des fichiers,
gérer des branches, commiter, afficher les diffs et l'historique avec `git`/`gh`.
Le moteur demande une approbation pour les commandes sensibles. Règle des skills :
aucun push sur `master`/`main` sans confirmation explicite. Le token n'est jamais
dans le dépôt ; il est saisi dans Render, puis retiré de l'environnement au démarrage.

## Configuration Render (champ par champ)

| Champ | Valeur |
|---|---|
| Type | Web Service (ou Blueprint avec `render.yaml`) |
| Name | `fastlife-code` |
| Repository | `fastliffe-glitch/deepseek-harness` |
| Branch | `fastlife-code` |
| Root Directory | *(vide)* |
| Runtime / Language | Docker |
| Dockerfile Path | `./Dockerfile.fastlife` |
| Docker Build Context | `.` |
| Start Command / Docker Command | *(vide : le `CMD` de l'image est utilisé)* |
| Health Check Path | `/__fastlife/health` |
| Instance Type | Free (démo) ; Starter conseillé |
| Port | 10000 (variable `PORT` fournie par Render) |

Variables (onglet Environment) :

| Clé | Valeur | Secret |
|---|---|---|
| `FASTLIFE_ACCESS_PASSWORD` | votre mot de passe, 12 caractères minimum | oui, saisi dans Render |
| `DEEPSEEK_API_KEY` | votre clé DeepSeek | oui, saisi dans Render |
| `FASTLIFE_GATE_SECRET` | généré par Render (Blueprint) ou chaîne aléatoire longue | oui |
| `GH_TOKEN` | optionnel, token GitHub fine-grained | oui |

Persistent Disk : impossible sur le plan Free. Sur un plan payant, monter un disque
sur `/data` (contient `DSH_HOME=/data/dsh` et les projets `/data/workspaces`).

## Limites connues

- **Plan Free** : mise en veille après inactivité (réveil d'environ 1 minute),
  512 Mo de RAM (le moteur peut manquer de mémoire), aucun disque : sessions,
  projets clonés et historique perdus à chaque redémarrage ou redéploiement.
  Le cookie FASTLIFE survit si `FASTLIFE_GATE_SECRET` est fixé ; la session DSH est
  recréée automatiquement.
- **Sandbox** : le moteur exécute les commandes de l'agent via bwrap, sinon Landlock,
  et **refuse** (`SANDBOX_UNAVAILABLE`) plutôt que d'exécuter sans isolation. Le
  conteneur Render peut interdire les espaces de noms utilisateur ; la ligne
  `sandbox probe` des logs Render indique le résultat réel. Aucune protection n'est
  désactivée pour contourner cela. Alternative si refusé : VM/hôte Docker avec
  user namespaces (Fly.io Machines, VPS) avec la même image.
- **Un seul utilisateur** : un mot de passe partagé, pas de comptes multiples.

## Retour arrière

Tout est sur `fastlife-code`. Supprimer le service Render, ou revenir à un commit
précédent de la branche. `master` reste intact.
