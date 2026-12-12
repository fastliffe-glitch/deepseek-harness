# FASTLIFE CODE — Gemini V2 : état technique et plan de livraison

Date : 2026-12-12
Branche : `fastlife-code-developer-intelligence`

## Découverte vérifiée dans le code V4

La base DSH possède déjà une intégration pi-ai multi-fournisseurs dans `packages/llm/llm-pi-ai/`.

Éléments lus directement dans le dépôt :

- `src/provider-data.generated.ts` déclare le fournisseur `google`, la variable d'environnement `GEMINI_API_KEY` et l'endpoint par défaut `https://generativelanguage.googleapis.com/v1beta`.
- `src/provider.ts` enregistre le protocole `google-generative-ai`.
- `tests/gemini-protocol.spec.ts` contient des tests avec serveur simulé : streaming, appel et rejeu d'outil, et paramètres de raisonnement.
- `README.md` décrit la configuration des routes par profil et le champ `retryPolicy`. La politique normale par défaut est de cinq retries si aucune valeur n'est fournie.
- Le dépôt contient une suite headless dédiée dans `apps/cli/tests/profiles/headless/`.

Conclusion : Gemini V2 doit être une configuration d'exploitation FASTLIFE au-dessus des composants existants, pas un nouvel adaptateur Gemini. Le choix de conception reste : DSH headless + route Gemini pi-ai. Le Gemini CLI officiel n'est pas ajouté.

## État de livraison sur la branche Developer Intelligence

Les fichiers suivants sont maintenant présents sur cette branche :

- `deploy/fastlife/gemini-v2.patch.yml` : insère explicitement le plugin `@deepseek-ai/dsh-llm-pi-ai` dans le profil headless, déclare la route Google, référence `GEMINI_API_KEY` et borne les retries à deux en mode normal.
- `deploy/fastlife/gemini-headless.sh` : exige la clé et le modèle par variables d'environnement, puis appelle le DSH headless natif. Il impose `workspace-write` et `approval-policy ask`, et refuse les arguments qui tentent de remplacer ces barrières.
- `deploy/fastlife/usage-log.mjs` : relais JSONL DSH qui conserve le flux original et n'enregistre que les compteurs d'usage fournis par le fournisseur ; aucun prompt, argument d'outil ou résultat d'outil n'est journalisé. Le fichier d'usage est facultatif via `FASTLIFE_USAGE_LOG`.
- `deploy/fastlife/gemini-headless.test.sh` : test de contrat hors ligne pour les variables manquantes, le modèle mal formé, le refus d'une neutralisation des approbations, les arguments, le flux JSONL, les compteurs simulés et le code de sortie.
- `.github/workflows/fastlife-ci.yml` : syntaxe shell, vérification syntaxique Node, test de contrat et étape `--dump-config` du profil Gemini (sans appel réseau).

Le format d'événement d'usage a été vérifié dans `packages/bundle/headless/src/json-stream.ts` : DSH émet `status/step_end` avec `usage` dérivé de `TokenUsage` (`inputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`, `reasoningTokens`) lorsque l'ensemble des tentatives est connu. `usage-log.mjs` lit ces champs et les écrit uniquement si `FASTLIFE_USAGE_LOG` est défini. Le test hors ligne couvre un événement représentatif simulé ; il ne remplace pas un test de bout en bout avec le vrai DSH.

Le contrat shell a été exécuté dans un environnement isolé avec un faux exécutable DSH : transmission des arguments, refus des variables manquantes et des overrides de permissions, flux JSONL, enregistrement des compteurs simulés et propagation du code de sortie ont réussi. La vérification `node --check` du logger a également réussi dans cet environnement. Le workflow GitHub Actions est actif, mais il n'a encore fourni aucun run sur cette branche. Aucun build complet DSH, résultat de `--dump-config`, chargement réel du plugin dans une session, ni appel réseau Gemini n'est donc validé.

## Architecture cible

1. Un profil de configuration FASTLIFE ajoute/active la route Google via le plugin pi-ai existant.
2. Le modèle est choisi depuis le catalogue pi-ai réellement installé, ou depuis une entrée de modèle explicite et validée. Aucun identifiant de modèle supposé n'est inscrit avant vérification du catalogue verrouillé.
3. Le secret reste uniquement dans l'environnement du serveur, sous le nom `GEMINI_API_KEY`. Il ne doit jamais être commité, renvoyé au navigateur, inclus dans un log ou ajouté à un fichier de configuration versionné.
4. Le lanceur appelle le mode headless natif DSH. Il ne lance pas un second moteur.
5. Les paramètres de retries sont explicites et bornés en mode normal. Ne pas utiliser un mode de retries illimités.
6. Les événements d'usage proviennent de `status/step_end` dans le flux JSON DSH. Le logger conserve uniquement les compteurs réellement présents et affiche « non disponible » lorsqu'aucun échantillon complet n'est fourni.
7. Le mode actuel n'est pas lecture seule : il autorise les modifications dans le workspace, mais conserve les approbations DSH. Les opérations sensibles restent soumises à l'approbation et le lanceur refuse les overrides de politique.

## Tests obligatoires avant de dire « Gemini V2 prêt »

### Tests sans clé réseau
- Le `--dump-config` du profil headless inclut le plugin pi-ai et la route Google sans modifier le profil Web par défaut.
- Le fournisseur est présent dans la composition réelle ; le modèle configuré est vérifié contre le catalogue pi-ai lors du premier lancement réel (le dump de configuration seul ne prouve pas cette résolution).
- Une route Gemini simulée traite le streaming.
- Un appel d'outil Gemini simulé est correctement rejoué.
- Une clé absente est rejetée par le lanceur avant le démarrage DSH ; la résolution réelle des credentials est aussi testée sans fuite de secret.
- Une clé factice est masquée dans tous les logs.
- Les retries respectent le nombre configuré et ne deviennent jamais illimités par défaut.
- Le lanceur transmet correctement les arguments et propage les codes de sortie DSH.
- Le lanceur conserve `workspace-write` + `approval-policy ask` et refuse toute tentative de les remplacer par des flags d'appel.
- Le logger n'enregistre aucun prompt, argument d'outil, résultat d'outil ou secret.

### Tests nécessitant une clé réelle
- Appel minimal au modèle choisi.
- Streaming et fin de tour.
- Appel d'outil si le modèle le prend en charge.
- Mesure de latence et consommation seulement si les métadonnées retournées sont disponibles.
- Vérification qu'aucune donnée sensible ne fuit dans les journaux.

Ces tests réseau restent « non exécutés » tant qu'une clé de test n'est pas configurée par l'utilisateur dans les secrets de l'hébergeur. Ne jamais demander de coller la clé dans une conversation.

## Coûts et sécurité

- Aucun abonnement, quota, clé, service ou GPU n'est créé automatiquement.
- La disponibilité d'un niveau gratuit dépend du compte/projet Google, du modèle et des conditions tarifaires du moment ; elle n'est pas garantie par ce dépôt.
- Ajouter des limites de taille, de durée, de concurrence et de retries.
- Afficher clairement le fournisseur, le modèle, l'état de connexion et les données de consommation réellement disponibles. Le logger ne calcule aucun coût monétaire et ne prétend pas connaître le tarif effectif du compte.
- L'exécution de code reste limitée au workspace via `workspace-write` et aux approbations DSH via `ask` ; la sélection de Gemini ne doit pas élargir les permissions.

## Critère de sortie

Gemini V2 est « implémenté » quand le profil et le lanceur sont commités et que les tests unitaires associés passent. Il est « validé en conditions réelles » seulement après un appel avec une vraie clé configurée côté serveur. Il est « déployé » uniquement après un déploiement et une vérification HTTP réels. Ces trois statuts doivent rester distincts.
