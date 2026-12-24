# FASTLIFE QG local

Lancez `bash deploy/fastlife/hq/launch-mac.sh` depuis la racine du dépôt sur un Mac avec Ollama installé. Le lanceur vérifie Node 24, Qwen3 4B et le serveur Ollama local. Gardez le Terminal ouvert. Le lien privé change à chaque démarrage.

Ce compagnon autonome utilise directement Ollama. Il ne pilote pas encore les sessions DSH. Les dix rôles partagent un modèle. Le plan du MASTER précède les spécialistes ; les contributions indépendantes DEV/TEST et RESEARCH/DATA sont envoyées simultanément, dans la limite de deux requêtes. Les dépendances restent séquentielles ; le MASTER synthétise après les réponses. Ollama peut mettre les requêtes en file selon ses ressources. Un appui sur un poste permet de choisir le spécialiste. Le parcours automatique dépend des mots de la mission. Le journal conserve toutes les missions en clair sur le Mac, dans un fichier remplacé atomiquement. Les états des robots reflètent les requêtes en cours, et non une preuve d’exécution d’outils. Évitez les secrets. Aucun ordre réel, déploiement ou commande shell n’est exécuté par le modèle.

Ouvrir index.html directement lance la simulation. Les flèches du décor restent statiques. Le tracé pointillé et les avatars superposés indiquent les étapes. Tests hors ligne avec `node --test test.mjs`.
