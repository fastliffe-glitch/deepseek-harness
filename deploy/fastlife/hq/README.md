# FASTLIFE QG local

Lancez `bash deploy/fastlife/hq/launch-mac.sh` depuis la racine du dépôt sur un Mac avec Ollama installé. Le lanceur vérifie Node 24, Qwen3 4B et le serveur Ollama local. Gardez le Terminal ouvert. Le lien privé change à chaque démarrage.

Ce compagnon autonome utilise directement Ollama. Il ne pilote pas encore les sessions DSH. Les dix rôles partagent un modèle. Le plan du MASTER précède les spécialistes ; les contributions indépendantes DEV/TEST et RESEARCH/DATA sont envoyées simultanément, dans la limite de deux requêtes. Les dépendances restent séquentielles ; le MASTER synthétise après les réponses. Ollama peut mettre les requêtes en file selon ses ressources. Un appui sur un poste permet de choisir le spécialiste. Le parcours automatique dépend des mots de la mission. Le journal conserve toutes les missions en clair sur le Mac, dans un fichier remplacé atomiquement. Les robots attendent tant que le modèle n’envoie pas de contenu ; seuls les flux réellement commencés sont animés. Une mission terminée peut être exportée en Markdown. Ces états et rapports ne prouvent pas l’exécution d’outils. Évitez les secrets. Aucun ordre réel, déploiement ou commande shell n’est exécuté par le modèle.

Ouvrir index.html directement lance la simulation. Les flèches du décor restent statiques. Le tracé pointillé et les avatars superposés indiquent les étapes. Tests hors ligne avec `node --test test.mjs`.

Accès iPhone facultatif : le serveur doit rester lié à 127.0.0.1 et être servi uniquement depuis Tailscale Serve HTTPS privé, jamais Funnel. Configurez FASTLIFE_TAILNET_LOGIN (identité Tailscale du propriétaire) et FASTLIFE_TAILNET_HOST (nom DNS exact, sans https://). Le serveur utilise l’identité ajoutée par Serve sur loopback, refuse les autres utilisateurs et exige l’origine HTTPS exacte pour les mutations. N’inscrivez jamais de valeur personnelle dans Git. Sans ces variables le lien privé local reste requis.

Lorsque l’accès HTTPS privé fonctionne sur Safari iPhone, utilisez Partager → Sur l’écran d’accueil pour ajouter le QG. Le moteur et les missions nécessitent toujours le Mac en ligne.
