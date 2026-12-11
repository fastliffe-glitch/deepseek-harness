# Déployer FASTLIFE CODE sur Northflank (depuis Safari sur iPhone)

Ce guide est fait pour être suivi **sur iPhone, dans Safari**, sans écrire de code ni
modifier de fichier. Tout le travail technique est déjà sur la branche
`fastlife-code` du dépôt `fastliffe-glitch/deepseek-harness`.

- Dépôt : https://github.com/fastliffe-glitch/deepseek-harness
- Branche : https://github.com/fastliffe-glitch/deepseek-harness/tree/fastlife-code
- Tests automatiques (GitHub Actions) : https://github.com/fastliffe-glitch/deepseek-harness/actions

> Astuce iPhone : tournez le téléphone en mode paysage sur le tableau de bord
> Northflank, les menus sont plus lisibles. Si un menu est caché, touchez l'icône
> ☰ en haut à gauche.

---

## 0. À lire avant de commencer : coûts et limites (vérifiés le 10/12/2026)

| Point | Ce que dit Northflank | Conséquence pour vous |
|---|---|---|
| Offre | **Developer Sandbox** gratuite | Aucune offre payante à souscrire. |
| Carte bancaire | **Obligatoire** pour créer une ressource, même gratuite | Northflank vous demandera une carte. Elle sert de vérification ; le Sandbox reste gratuit tant que vous restez dans ses limites. |
| Limites Sandbox | 2 services, 2 jobs, 1 base de données, jusqu'à **20 $/mois** de ressources | FASTLIFE CODE utilise **1 seul service**. |
| Mise en veille | « Always on, no sleeping » | Le service reste allumé, pas de réveil lent comme sur Render. |
| Disque persistant | **Payant** : 0,11657 $ par Gio et par mois | **Non activé par défaut** (voir section 6). |
| Stockage temporaire | Gratuit, effacé à chaque redémarrage | C'est ce qui est utilisé par défaut. |
| HTTPS | Domaine gratuit `….code.run` avec certificat automatique | Rien à acheter. |

**Règle à respecter dans l'écran « Resources » : ne cochez jamais d'option marquée
d'un prix supplémentaire sans l'avoir lue.** Le plan le plus petit du tableau
officiel est `nf-compute-50` (0,5 vCPU, 1 Go de RAM, 12 $/mois), ce qui reste sous
les 20 $/mois du Sandbox : c'est le plan recommandé.

Mesures réelles de l'image FASTLIFE CODE (CI GitHub Actions, moteur original,
limites CPU/mémoire imposées par Docker) :

| Plan simulé | Démarrage jusqu'au health check | Connexion | Mémoire utilisée |
|---|---|---|---|
| `nf-compute-50` (0,5 vCPU / 1 Go) | 21 s | OK (303) | 367 Mio / 1 Gio |
| `nf-compute-20` (0,2 vCPU / 512 Mo) | 58 s | OK (303) | 391 Mio / 512 Mio |

Si le Sandbox ne vous propose que `nf-compute-20`, FASTLIFE CODE démarre, mais la
marge mémoire est faible (environ 120 Mio) : l'agent pourra manquer de mémoire sur
des tâches lourdes. Ne prenez jamais un plan plus grand que `nf-compute-50` sans
vérifier le prix affiché.

Ce que je n'ai **pas** pu vérifier (à surveiller vous-même) :

- si Northflank facture automatiquement au-delà de 20 $/mois ou bloque la ressource ;
- si les minutes de construction (build) sont décomptées dans les 20 $.

👉 Protection conseillée : dans **Billing** (ou *Team settings → Billing*),
activez une alerte de dépense à 1 $ si l'option existe. Vous verrez tout de suite
si quelque chose devient payant.

---

## 1. Créer ou ouvrir votre compte

1. Ouvrez https://app.northflank.com dans Safari.
2. Touchez **Sign up with GitHub** (ou connectez-vous si vous avez déjà un compte).
3. Autorisez Northflank sur GitHub quand GitHub le demande.
4. Si Northflank vous demande de choisir une offre, choisissez **Developer Sandbox**
   (gratuite). Ajoutez la carte uniquement si c'est exigé pour continuer.

## 2. Donner accès au dépôt

1. Menu ☰ → **Account settings** (ou *Team settings*) → **Git** → **GitHub**.
2. Touchez **Install / Configure the GitHub app**.
3. Sur la page GitHub, choisissez **Only select repositories**, puis
   `deepseek-harness`. Touchez **Install** (ou **Save**).

## 3. Créer un projet

1. Tableau de bord → bouton **Create new** (ou **+**) → **Project**.
2. Champs :

| Champ | Valeur |
|---|---|
| Name | `fastlife` |
| Hosting | **Northflank** (pas « Bring your own cloud ») |
| Region | la région européenne proposée (ex. *Europe – West*) |

3. Touchez **Create project**.

## 4. Créer le service (le seul nécessaire)

Dans le projet : **Create new** → **Service** → **Combined service**
(construction + exécution dans le même service).

Remplissez **exactement** :

| Rubrique | Champ | Valeur à saisir |
|---|---|---|
| Basic | Service name | `fastlife-code` |
| Repository | Repository | `fastliffe-glitch/deepseek-harness` |
| Repository | Branch | `fastlife-code` |
| Build options | Build type | **Dockerfile** |
| Build options | Dockerfile location | `/Dockerfile.fastlife` |
| Build options | Build context | `/` |
| Networking | Port | `10000` |
| Networking | Protocol | **HTTP** |
| Networking | Publicly expose this port | **activé** (Public) |
| Resources | Compute plan | `nf-compute-50` (voir section 0) |
| Resources | Instances | `1` |

⚠️ **Ne modifiez pas** `master` comme branche : c'est la version originale, elle ne
contient pas FASTLIFE CODE.

Si Northflank a déjà détecté le port 10000 (grâce à `EXPOSE 10000` du Dockerfile),
vérifiez simplement qu'il est en **HTTP** et **Public**.

## 5. Saisir vos secrets (variables d'environnement)

Toujours dans le formulaire (rubrique **Environment variables** → **Runtime
variables**), ou plus tard via l'onglet **Environment** du service. Touchez
**Add variable** pour chacune :

| Nom (copier exactement) | Valeur | Obligatoire |
|---|---|---|
| `FASTLIFE_ACCESS_PASSWORD` | le mot de passe que vous choisissez, **12 caractères minimum** | Oui |
| `DEEPSEEK_API_KEY` | votre clé DeepSeek (https://platform.deepseek.com → API keys) | Oui, pour l'agent IA |
| `GH_TOKEN` | jeton GitHub *fine-grained*, limité aux dépôts voulus, droit *Contents: Read and write* | Non (seulement pour que l'agent fasse `git push`) |

Ne saisissez **rien d'autre** : le port, l'adresse publique (`NF_HOSTS`, fournie
par Northflank) et la clé de signature des cookies sont gérés automatiquement.

Ces valeurs restent chez Northflank. Elles ne sont jamais dans GitHub, jamais
dans les logs. Le `GH_TOKEN` est retiré de l'environnement au démarrage, après
avoir connecté l'outil `gh`.

## 6. Stockage persistant : décision

Par défaut, **aucun disque payant n'est créé**. Conséquence :

- **Conservé** à chaque redémarrage : le code de FASTLIFE CODE, votre mot de
  passe, vos secrets, et **votre connexion** (le cookie reste valide 30 jours,
  car sa clé est dérivée du mot de passe).
- **Perdu** à chaque redémarrage ou redéploiement : les conversations, l'historique
  des sessions de l'agent, la configuration faite dans l'interface, les fichiers
  créés dans les espaces de travail.

**Solution gratuite recommandée** : travaillez dans des dépôts Git. Avec un
`GH_TOKEN`, demandez à l'agent de cloner votre projet, puis de faire `commit` et
`push` régulièrement. Votre travail vit alors sur GitHub et survit à tout.

**Option payante (non activée)** : un volume Northflank de 1 Go coûte environ
0,12 $/mois. Si vous le voulez un jour : service → **Volumes** → **Add volume** →
Access mode **Single Read/Write**, taille **1 GB**, Mount path **`/data`**. Le
service se limite alors à 1 instance (c'est le cas de toute façon). Le script de
démarrage détecte le disque et l'utilise. Je n'ai pas pu vérifier si ce montant
est compris dans les 20 $ gratuits du Sandbox : regardez le prix affiché avant de
valider.

## 7. Health checks (contrôles de santé)

Service → **Health checks** → **Add health check**, deux fois :

| Type | Protocole | Port | Path | Initial delay | Interval | Failure threshold |
|---|---|---|---|---|---|---|
| **Readiness** | HTTP | `10000` | `/__fastlife/health` | `120` s | `15` s | `5` |
| **Liveness** | HTTP | `10000` | `/__fastlife/live` | `180` s | `30` s | `5` |

- `/__fastlife/health` répond `200 ok` quand le moteur DeepSeek Harness est prêt,
  `503 starting` pendant son démarrage (Northflank n'envoie pas de trafic avant).
- `/__fastlife/live` répond `200 alive` tant que la passerelle tourne. Si elle
  plante, Northflank redémarre le conteneur automatiquement.
- Si le moteur s'arrête, la passerelle arrête le conteneur (code de sortie du
  moteur) et Northflank le redémarre. Votre connexion se rétablit ensuite sans
  redemander le mot de passe (testé en CI sur la passerelle).

## 8. Lancer le déploiement

1. Touchez **Create service**. Northflank construit l'image (premier build long :
   **15 à 30 minutes**, le moteur est volumineux).
2. Onglet **Builds** : attendez **Success**. Onglet **Containers** : attendez
   **Running** puis l'indicateur de santé vert.
3. En cas d'échec, onglet **Logs** : cherchez les lignes qui commencent par
   `[fastlife]`. Elles expliquent la cause (par exemple
   `FASTLIFE_ACCESS_PASSWORD must be at least 12 characters`).

## 9. Ouvrir FASTLIFE CODE sur l'iPhone

1. Service → **Networking** (ou en haut de la page du service) : copiez l'adresse
   `https://….code.run`.
2. Ouvrez-la dans Safari → page **FASTLIFE CODE** → saisissez votre mot de passe.
3. Pour l'utiliser comme une application : bouton **Partager** → **Sur l'écran
   d'accueil** → **Ajouter**.

Vous êtes connecté pour 30 jours sur cet iPhone.

## 10. Lignes utiles dans les logs

| Ligne | Signification |
|---|---|
| `[fastlife] public URL: https://p01--fastlife-code--….code.run/  trusted hosts: …` | le domaine Northflank est reconnu par le moteur |
| `[fastlife] WARNING: no public domain found (NF_HOSTS empty)` | le port 10000 n'est pas public : refaites l'étape 4 (Networking) puis redémarrez |
| `[fastlife] WARNING: DEEPSEEK_API_KEY is not set` | ajoutez la clé (étape 5) |
| `[fastlife] storage: fresh …` | stockage vide (normal sans volume) |
| `[fastlife] storage: existing data found …` | le volume `/data` fonctionne |
| `[fastlife] sandbox probe: bwrap NOT usable …` | voir limite « isolation » ci-dessous |
| `[fastlife] gateway listening on 0.0.0.0:10000` | la passerelle est prête |

## 11. Limites connues (honnêtes)

- **Isolation des commandes** : le moteur isole les commandes de l'agent avec
  bubblewrap ou Landlock. Dans le conteneur testé sur GitHub Actions, bubblewrap
  n'est **pas utilisable** mais Landlock est **complet** (`landlock full`,
  vérifié). Sur Northflank (conteneurs gVisor), ce n'est **pas vérifié** : la ligne `sandbox probe` des logs donne le résultat réel. Si
  l'isolation est indisponible, le moteur **refuse** les commandes confinées
  (erreur `SANDBOX_UNAVAILABLE`) au lieu de les lancer sans protection. Le
  conteneur Northflank reste, lui, isolé des autres clients.
- **Mémoire** : au repos après connexion, le conteneur utilise environ 370 à
  580 Mio. Avec 1 Go, des builds lourds lancés par l'agent peuvent manquer de
  mémoire (mesures en section 0).
- **Taille de l'image** : 2,26 Go. Le premier build Northflank est long.
- **Communication DeepSeek** : non testée en CI (aucune clé dans GitHub, c'est
  voulu). Premier test réel : votre premier message à l'agent.
- **Sans volume**, conversations et fichiers non poussés sur GitHub sont perdus au
  redémarrage (section 6).

## 12. Revenir en arrière / arrêter

- **Arrêter sans rien payer** : service → **Pause** (ou *Scale to 0*), ou
  **Delete service**.
- **Revenir à une version précédente** : service → **Builds** → choisissez un ancien
  build → **Deploy**.
- La branche `master` n'est jamais touchée. Supprimer le service n'efface rien sur
  GitHub.
