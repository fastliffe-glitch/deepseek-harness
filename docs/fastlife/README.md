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
| `deploy/fastlife/public/` | Thème sombre, police 16 px (évite le zoom iOS), pastille d'état (hors ligne, moteur qui redémarre, session expirée). |
| `deploy/fastlife/skills/` | 6 rôles en skills natifs DSH, installés dans `~/.agents/skills`. |
| `deploy/fastlife/start.sh` | Connecte `gh` avec `GH_TOKEN` puis retire le jeton de l'environnement ; sonde bwrap ; lance `dsh web`. |
| `Dockerfile.fastlife` | node:24, git, gh, bubblewrap ; build du moteur ; utilisateur non root (uid 10001). |
| `render.yaml` | Blueprint Render (plan free). |
| `.env.example` | Liste des variables, sans aucune valeur réelle. |
| `.github/workflows/fastlife-ci.yml` | Tests passerelle, build + typecheck, tests unitaires du moteur (4 shards), image Docker + tests du conteneur réel. |

## Fonctionnalités du moteur (réelles, non simulées)

Conversation avec l'agent DeepSeek, sessions persistantes (SQLite), explorateur de
fichiers avec recherche et coloration, terminaux persistants (xterm), Git via
l'agent (`git`, `gh` présents dans l'image), skills.
**Pas d'éditeur de fichiers intégré** dans l'interface Web du moteur : les fichiers
sont modifiés par l'agent ou dans le terminal. FASTLIFE CODE ne simule pas d'éditeur.

## Agents spécialisés

Le moteur n'a pas d'orchestrateur multi-agents avec tableau de bord de statuts
(Working / Testing / Reviewing / Completed). Ce tableau **n'est pas construit**, car il
serait factice. Les rôles Architect, Developer, Debugger, Tester, Security et DevOps
sont fournis comme **skills natifs** du moteur (`fastlife-architect`, etc.) : l'agent
les charge quand la demande correspond, ou à la demande (« utilise le skill
fastlife-tester »). Leur installation est vérifiée en CI ; leur usage par l'agent
nécessite une clé DeepSeek et se vérifie après le déploiement.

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
