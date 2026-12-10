# FASTLIFE CODE

FASTLIFE CODE est DeepSeek Harness (`dsh`), **moteur original inchangé**, déployé dans le cloud et utilisable depuis Safari sur iPhone.

## Ce que la branche `fastlife-code` ajoute (aucun fichier original modifié)
| Fichier | Rôle |
|---|---|
| `deploy/fastlife/proxy.mjs` | Passerelle publique sur `0.0.0.0:$PORT`. Elle protège l'accès par mot de passe, puis transmet la connexion au jeton de lancement de DSH. Elle relaie HTTP et WebSocket vers `127.0.0.1:3080`. |
| `deploy/fastlife/proxy.test.mjs` | Tests automatisés de la passerelle (`node --test`). |
| `deploy/fastlife/start.sh` | Point d'entrée du conteneur : connexion de `gh`, puis lancement de `dsh web` en boucle locale (loopback). |
| `Dockerfile.fastlife` | Image Node 24 + git + gh + bubblewrap. Build du dépôt avec `pnpm run build:artifacts`. |
| `render.yaml` | Blueprint Render (plan gratuit, Docker, branche `fastlife-code`). |
| `.github/workflows/fastlife-ci.yml` | CI : tests de la passerelle, installation, build et tests unitaires du moteur, image Docker et test de démarrage. |
| `.dockerignore` | Exclut `node_modules` et les sorties de build de l'image. |
| `docs/fastlife/` | Cette documentation et le rapport d'audit. |

## Pourquoi une passerelle
`dsh web` refuse volontairement d'écouter sur `0.0.0.0`, pour ne pas exposer l'exécution de code au réseau. Render exige pourtant une écoute sur `0.0.0.0:$PORT`. La passerelle suit le guide officiel `docs/user/guide/public-deployments.md` : elle conserve l'en-tête `Host`, relaie les WebSocket, ajoute `Secure` aux cookies, et DSH est lancé avec `--public-url` et `--trusted-host`. Le jeton de lancement de DSH est lu au démarrage et n'est jamais écrit dans les logs.

## Variables d'environnement (à saisir dans Render, jamais dans le dépôt)
| Variable | Obligatoire | Rôle |
|---|---|---|
| `FASTLIFE_ACCESS_PASSWORD` | oui (12 caractères minimum) | Mot de passe de la page de connexion |
| `DEEPSEEK_API_KEY` | oui pour l'agent | Clé du modèle DeepSeek, utilisée côté serveur uniquement |
| `GH_TOKEN` | non | Jeton GitHub (fine-grained, limité à vos dépôts) pour `gh` et `git push`. Il est retiré de l'environnement après la connexion. |
| `FASTLIFE_GATE_SECRET` | généré automatiquement par Render | Signature du cookie de la passerelle |
| `DSH_HOME` | non (`/data/dsh` par défaut) | Données DSH : sessions, réglages |

## Lancement local (avec Docker)
```sh
docker build -f Dockerfile.fastlife -t fastlife-code .
docker run -p 10000:10000 -e FASTLIFE_ACCESS_PASSWORD='un-long-mot-de-passe' -e DEEPSEEK_API_KEY=... fastlife-code
# puis ouvrir http://localhost:10000
```

## Limites connues (honnêtes)
- **Plan gratuit de Render :** le service se met en veille en cas d'inactivité, et les fichiers, sessions et dépôts clonés sont effacés à chaque redémarrage ou redéploiement. La persistance demande un plan payant avec disque monté sur `/data`.
- **Bac à sable :** DSH isole les commandes avec bwrap ou Landlock. Si le conteneur Render ne les permet pas, DSH refuse d'exécuter les commandes (fail-closed). À vérifier au premier déploiement ; le test Docker de la CI indique si bwrap fonctionne.
- **Logiciel expérimental :** DSH est en developer preview, sans audit de sécurité (voir `SAFETY.md`).
- **Mémoire :** la mémoire du plan gratuit de Render peut être insuffisante pour ce monorepo. À confirmer au déploiement.

## Retour arrière
- Aucun fichier original n'est modifié : supprimer la branche `fastlife-code` revient à l'état initial. `master` n'est jamais touché.
- Les ajouts sont répartis en petits commits séparés (passerelle, conteneur, Render, docs, CI), chacun annulable avec `git revert`.
- Sur Render : suspendre ou supprimer le service `fastlife-code`.
