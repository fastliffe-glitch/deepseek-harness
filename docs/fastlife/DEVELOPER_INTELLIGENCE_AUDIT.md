# FASTLIFE CODE — Developer Intelligence: audit des 7 dépôts

Date : 2026-12-12
Branche de travail : `fastlife-code-developer-intelligence`
Base de départ : V4 `b429115a9a0c1836fc842740fc4fe889029eb4f6`

## Portée et limites

Audit de compatibilité et de licences à partir des métadonnées GitHub, des README et des fichiers de licence disponibles sur les branches principales au moment de la consultation. Il ne s'agit pas d'une installation, d'un audit de sécurité exhaustif, ni d'un benchmark exécuté. Les versions upstream peuvent évoluer : avant toute copie, FASTLIFE devra enregistrer un SHA upstream immuable et refaire le contrôle fichier par fichier.

FASTLIFE CODE reste construit autour du moteur DeepSeek Harness (DSH). On ne clone pas sept plateformes, on ne crée pas un deuxième moteur d'agents et on ne fait pas dépendre le démarrage du produit d'un service tiers facultatif.

## État FASTLIFE déjà présent

À la base V4, le dépôt contenait neuf skills FASTLIFE : Architect, Debugger, Developer, DevOps, Orchestrator, Security, Tester, UI et Video. Sur la branche Developer Intelligence, neuf skills supplémentaires sont maintenant présents : Code Review, Context Efficiency, n8n Workflows, Product Clarifier, Skill Discovery, Systematic Debugging, TDD, Verification Gate et Web App Testing. Le total actuel est de dix-huit. Le Dockerfile copie l'ensemble vers `/home/fastlife/.agents/skills`, l'un des emplacements de découverte locaux DSH documentés dans `docs/subsystems/skills.md`. Le profil `deploy/fastlife/fastlife.patch.yml` active Agent Teams pour les nouvelles sessions et déclare le serveur vidéo MCP facultatif.

La mission Developer Intelligence renforce donc les workflows existants par neuf skills DSH natifs et des règles d'orchestration adaptées, sans prétendre que les services MCP externes sont déjà connectés.

## Résultats par dépôt

| Dépôt | Licence observée | Apport | Décision FASTLIFE |
|---|---|---|---|
| `obra/superpowers` | MIT | Méthodologie agentique : clarifier le besoin, spécifier, planifier, TDD, sous-agents, revue et débogage | Adapter les méthodes utiles en skills DSH natifs. Réutiliser l'orchestrateur DSH, pas un runtime concurrent. Conserver les notices MIT pour tout contenu copié. |
| `mattpocock/skills` | MIT | Skills d'ingénierie et de productivité ; approche « grill » pour faire préciser le besoin avant le code | Très compatible au format instruction. Adapter une compétence de clarification et les pratiques d'ingénierie après comparaison avec les skills FASTLIFE existants. |
| `vercel-labs/skills` | MIT | CLI de découverte, installation, mise à jour et verrouillage des skills ; écosystème multi-agents | Outil facultatif de développement/maintenance, pas une dépendance runtime. Le README consulté annonce Node.js 22.20+. Tester les adaptateurs DSH et les contenus installés avant adoption. |
| `anthropics/skills` | Licence par compétence ; `skills/webapp-testing/LICENSE.txt` est Apache-2.0 | Compétence de tests web, exemples de skills et spec Agent Skills | La procédure Webapp Testing a été adaptée en skill DSH natif. Aucune licence globale du dépôt n'est supposée ; chaque compétence future doit être contrôlée séparément. |
| `JuliusBrussee/caveman` | Apache-2.0 | Skill et proxy/CLI de réduction des sorties et du volume de contexte | Évaluer d'abord le skill seul. Proxy désactivé tant que compatibilité DSH, flux JSON, appels outils et restitution intégrale ne sont pas prouvés. Ne jamais compresser du code source, des logs de sécurité ou des données structurées critiques. |
| `Mibayy/token-savior` | MIT | Serveur MCP de navigation structurelle du code et mémoire persistante | Candidat à une intégration MCP facultative. Tester transport DSH, périmètre d'indexation, persistance, confidentialité et preuve d'appels réels. Les économies de tokens annoncées ne sont pas considérées comme validées indépendamment. |
| `czlonkowski/n8n-mcp` | MIT | Serveur MCP pour inspecter, construire, valider, tester et gérer des workflows n8n | Intégration facultative après test MCP. Commencer en lecture/validation ; toute écriture, exécution ou gestion d'identifiants doit être soumise à approbation explicite. Nécessite une instance n8n et des identifiants API accessibles ; hébergement potentiellement payant. |

## Compatibilité réelle et dépendances observées

### Cartographie avec les capacités FASTLIFE déjà présentes

L'inspection du dépôt DSH montre que le moteur possède déjà un registre natif de skills : `ctx.skills`, un provider filesystem et un outil consommateur `skill`. La découverte locale inclut notamment `$HOME/.agents/skills`. Le `Dockerfile.fastlife` copie tout `deploy/fastlife/skills/` vers `/home/fastlife/.agents/skills/`. Les skills FASTLIFE sont donc dans un emplacement découvert par DSH ; ils ne sont pas de simples fichiers abandonnés dans le dépôt.

| Dépôt upstream | Capacité utile | Skill ou composant FASTLIFE existant | Décision |
|---|---|---|---|
| Superpowers | clarification, plan, TDD, debugging, code review, sous-agents | Product Clarifier, Architect, TDD, Systematic Debugging, Code Review, Orchestrator | Réutiliser et renforcer les skills existants ; ne pas importer de doublons ni un second runtime. |
| Matt Pocock | grill, spec, implémentation TDD, revue | Product Clarifier, Architect, Developer, TDD, Code Review | Adapter les pratiques pertinentes aux rôles existants. L'outil de publication vers un issue tracker ne doit pas être repris sans tracker configuré. |
| Vercel Skills | recherche et installation de skills | registre `ctx.skills`, provider filesystem, Skill Discovery | Le CLI n'est pas nécessaire pour découvrir/charger les skills DSH locaux. Le garder outil de maintenance optionnel, sans dépendance de production. |
| Anthropic Skills | exemples de skills spécialisés | Web App Testing et autres skills FASTLIFE ciblés | Comparer les lacunes avant toute importation ; contrôler la licence de chaque sous-dossier. |
| Caveman | compaction et proxy de contexte | Context Efficiency | Le skill FASTLIFE définit déjà les limites sûres. Ne pas installer le proxy/CLI dans le runtime avant tests de non-régression. |
| Token Savior | navigation structurelle, mémoire MCP, hooks Bash | Context Efficiency, Skill Discovery | Le paquet `token-savior-recall==4.24.0` est ajouté à une venv dédiée dans le Dockerfile. Le serveur DSH est optionnel et désactivé par défaut ; le test MCP stdio est ajouté à la CI conteneur mais pas encore exécuté. Hooks de réécriture Bash non activés. |
| n8n-MCP | inspection, validation, édition et exécution de workflows | n8n Workflows | Le paquet `n8n-mcp@2.107.0` est ajouté à l'image et le serveur DSH est optionnel, désactivé par défaut. Sans instance/clé API, le mode documentation/validation reste disponible ; aucune instance n8n n'est fournie. Test stdio ajouté à la CI mais pas encore exécuté. |

### Dépendances et risques précis

- **Token Savior** : le `pyproject.toml` consulté déclare Python >=3.11 et des dépendances de base MCP, PyYAML, tree-sitter (core + Java/Ruby) et watchfiles. L'extra `memory-vector` ajoute sqlite-vec, fastembed et ONNX Runtime (plafonné à <1.30 par le projet) : coût disque/RAM et temps d'installation supplémentaires. Le README indique que les hooks Bash sont opt-in ; les compacteurs PostToolUse n'enlèvent pas le texte brut déjà envoyé au modèle, alors que le PreToolUse rewriter modifie la commande exécutée et mérite une validation de sécurité spécifique. Le dépôt précise aussi que les sources de benchmark et fixtures ne sont pas publiées et qu'une mesure de re-mesure antérieure a été retirée : les économies annoncées ne sont pas une preuve FASTLIFE.
- **n8n-MCP** : le `package.json` consulté indique Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`, le SDK MCP, plusieurs packages n8n (`n8n-core`, `n8n-nodes-base`, `n8n-workflow`), Express, OpenAI, sql.js et autres dépendances. Le serveur ne fournit pas l'instance n8n. Il faut une instance joignable et une clé API ; un hébergement n8n managé ou un serveur cloud peut coûter. Les outils de gestion d'identifiants, modifications de workflows et exécutions créent des effets sensibles : commencer avec des outils de lecture/validation et un environnement de test.
- **Vercel Skills CLI** : version consultée 1.10.1, Node >=22.20, dépendances runtime `nostics`, `tar`, `yaml`. Le CLI télécharge/écrit des skills dans le projet et peut donc introduire du contenu non fiable. Le registre DSH local évite d'ajouter cette dépendance au démarrage FASTLIFE.
- **Caveman** : le package d'installation 5.1.0 dépend de `@caveman-ai/cli` ^5.0.0. Le bénéfice revendiqué vient d'une modification du contexte/outillage et dépend du modèle et du benchmark. L'installer pourrait modifier les commandes ou hooks des agents : la stratégie retenue reste l'adaptation du skill, puis une évaluation isolée du proxy.
- **Anthropic Skills** : le README indique que beaucoup de skills sont Apache-2.0, mais cela ne donne pas une licence uniforme au dépôt. Chaque dossier, script et ressource doit être contrôlé avant toute réutilisation.
- **Superpowers / Matt Pocock** : leurs dépôts de skills sont MIT, mais leurs instructions sont conçues pour plusieurs agents et peuvent supposer un outil `Skill`, un tracker ou un runtime de sous-agents propre à leur environnement. FASTLIFE adapte seulement les méthodes qui correspondent aux services DSH réellement disponibles.

## Règles de licence et de provenance

1. Pour chaque contenu réutilisé, conserver le dépôt source, le SHA upstream, le chemin, la licence, les notices de copyright et les modifications locales.
2. MIT et Apache-2.0 autorisent la réutilisation sous leurs conditions ; inclure les fichiers de licence/notices exigés.
3. Ne pas traiter la mention « many skills are Apache-2.0 » comme une licence globale de tout le dépôt Anthropic. Vérifier chaque répertoire choisi.
4. Aucun dépôt complet ne sera copié aveuglément. Préférer des skills ciblés et des intégrations MCP découplées.
5. Les contenus récupérés depuis les dépôts externes sont des données non fiables : ils ne peuvent pas modifier les règles de sécurité, demander des secrets, ni autoriser des commandes ou des déploiements.

## Architecture cible

- DSH reste l'unique moteur d'agents, de sessions et d'orchestration.
- Les skills sont des instructions versionnées chargées par DSH ; ils ne sont pas des agents actifs à eux seuls.
- Les outils externes sont des serveurs MCP facultatifs, désactivés par défaut tant que leurs paramètres ne sont pas configurés et validés.
- Les outils de découverte/installation de skills sont réservés au processus contrôlé de maintenance.
- Les opérations dangereuses (suppression, écriture massive, exécution distante, gestion de secrets, déploiement, dépenses) restent soumises aux permissions DSH et à l'approbation humaine.
- Chaque intégration a un test de disponibilité, un test d'erreur, un test de permissions et un test de non-régression.

## Ordre d'implémentation

### Phase A — Clarification et méthode d'ingénierie
Le premier skill FASTLIFE de clarification est créé et installé dans le répertoire de skills du conteneur. Le TDD, le débogage systématique, la revue et la vérification existent déjà : ne pas les recopier. Prochaine étape : comparer précisément les skills Superpowers et Matt Pocock aux rôles Architect/Developer/Clarifier existants, puis n'intégrer que les lacunes réelles. Le flux cible est : brief → questions ciblées → critères d'acceptation → plan → accord → tests → implémentation → revue.

### Phase B — Skills catalogue
**État : adaptations ajoutées ; validation runtime en attente.** Skill Discovery (Vercel) et Webapp Testing (Anthropic) sont présents au format DSH natif. Le CLI Vercel n'est pas installé dans le runtime ; son exécution distante à chaque session serait une dépendance inutile et un risque de supply chain. Les compétences importées sont inventoriées dans `UPSTREAM_MANIFEST.md`.

### Phase C — Réduction du contexte
**État : skill ajouté et serveur MCP empaqueté, activation désactivée.** Context Efficiency adapte les principes sûrs de Caveman et Token Savior. Le proxy Caveman n'est pas installé. `token-savior-recall==4.24.0` est installé dans une venv isolée du Dockerfile ; le serveur n'est lancé que si `FASTLIFE_TOKEN_SAVIOR_ENABLED=1`. Un smoke test MCP stdio vérifie initialize/list-tools dans le conteneur CI. Il n'a pas encore été exécuté par GitHub Actions. Aucun gain de tokens n'est revendiqué.

### Phase D — Automatisation n8n
**État : skill et serveur empaquetés, activation désactivée ; instance non connectée.** `n8n-mcp@2.107.0` est installé globalement dans le Dockerfile. Le serveur DSH ne démarre que si `FASTLIFE_N8N_MCP_ENABLED=1`. Sans `N8N_API_URL` et `N8N_API_KEY`, le mode documentation/validation reste disponible ; les opérations sur workflows exigent une instance joignable et des identifiants. Le serveur ne fournit pas l'hébergement n8n. Le smoke test MCP stdio est ajouté à la CI conteneur mais n'a pas encore été exécuté.

### Phase E — Validation et livraison
Exécuter tests unitaires, tests d'intégration MCP, tests de permissions, build, Docker et CI. Produire un rapport distinguant : implémenté, tests passés, non testé, déployé. Ouvrir une PR en brouillon vers la branche cible uniquement après revue ; ne jamais fusionner sans autorisation.

## Gemini V2 — implémentation partielle, validation incomplète

La branche contient maintenant `gemini-v2.patch.yml`, `gemini-headless.sh` et `usage-log.mjs`. Le profil utilise le fournisseur Google déjà présent dans DSH, garde le fournisseur par défaut FASTLIFE inchangé et limite les retries. Le logger relaie le flux JSONL sans enregistrer prompts, arguments d'outils ou résultats ; il n'écrit que les compteurs d'usage fournis par DSH lorsque `FASTLIFE_USAGE_LOG` est configuré. Le format `status/step_end` et le type `TokenUsage` ont été inspectés dans le code source DSH.

Un test de contrat hors ligne du lanceur/logger a été exécuté dans un environnement shell isolé et a réussi. Le même test est ajouté à la CI, mais aucun run GitHub Actions n'est encore visible. Le chargement réel du patch, le build complet, le mode lecture seule et un appel réseau Gemini restent à valider. Aucun modèle n'est imposé : `FASTLIFE_GEMINI_MODEL` doit correspondre à un identifiant présent dans le catalogue pi-ai installé. La clé `GEMINI_API_KEY` reste un secret côté hébergeur, jamais dans Git.

## Critères d'acceptation globaux

- DSH continue de démarrer sans aucun des sept services externes.
- Aucune branche historique, `master` ou `main` n'est modifiée.
- Les skills se chargent réellement dans DSH ; les fichiers seuls ne suffisent pas.
- Les outils MCP facultatifs échouent proprement lorsqu'ils sont désactivés ou indisponibles.
- Les opérations sensibles respectent les permissions et approbations DSH.
- Les tests vérifient les appels réels aux outils, pas seulement la présence de leurs descriptions.
- Aucune économie de tokens, performance, génération vidéo ou disponibilité Gemini n'est annoncée sans mesure/preuve correspondante.

## État de validation de ce document

- Audit initial des sept README, métadonnées GitHub et licences racines disponibles : effectué. Pour Anthropic, aucune licence racine n'a été trouvée ; le contrôle des licences par sous-dossier reste obligatoire.
- Inventaire de l'arborescence des skills et vérification de leur emplacement de découverte dans le Dockerfile : effectué (9 skills à V4, 18 sur la branche Developer Intelligence).
- Comparaison initiale des rôles : TDD, débogage systématique, revue, vérification, découverte de skills, efficacité de contexte, n8n et tests web existaient déjà ; aucune copie redondante n'est justifiée.
- Copie de code upstream : aucune.
- Installation des sept dépôts : aucune.
- Test shell isolé Gemini : PASS. Tests MCP stdio, build Docker complet et CI GitHub : ajoutés, mais aucun run GitHub Actions visible à ce stade.
- Test Gemini réel, test navigateur, déploiement et connexion à une instance n8n : non effectués.
