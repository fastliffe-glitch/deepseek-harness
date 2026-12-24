# FASTLIFE QG local

Lancez `bash deploy/fastlife/hq/launch-mac.sh` depuis la racine du dépôt sur un Mac avec Ollama installé. Le lanceur vérifie Node 24, Qwen3 4B et le serveur Ollama local. Gardez le Terminal ouvert. Le lien privé change à chaque démarrage.

Ce compagnon autonome utilise directement Ollama. Il ne pilote pas encore les sessions DSH. Les dix rôles partagent un modèle et interviennent successivement. Un appui sur un poste permet de choisir le spécialiste. Le parcours automatique dépend des mots de la mission. Le journal conserve les vingt dernières missions en clair sur le Mac. Évitez les secrets. Aucun ordre réel, déploiement ou commande shell n’est exécuté par le modèle.

Ouvrir index.html directement lance la simulation. Les flèches du décor restent statiques. Le tracé pointillé et les avatars superposés indiquent les étapes. Tests hors ligne avec `node --test test.mjs`.
