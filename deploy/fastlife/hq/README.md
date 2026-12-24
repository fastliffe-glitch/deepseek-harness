# FASTLIFE QG local

Lancez `bash deploy/fastlife/hq/launch-mac.sh` depuis la racine du dépôt sur un Mac avec Ollama installé. Le lanceur vérifie Node 24, Qwen3 4B et le serveur Ollama local. Gardez le Terminal ouvert. Le lien privé change à chaque démarrage.

## Travail en équipe

Les dix rôles partagent un modèle local. Sélectionnez un poste pour choisir un spécialiste ou utilisez « Équipe auto ». Pour une mission de développement, MASTER prépare le plan. CODER et DEV reçoivent le même plan en parallèle. TEST reçoit ensuite les deux contributions, puis MASTER produit la synthèse. Le QG traite une mission à la fois. Si une requête échoue, le QG annule sa partenaire et interrompt la mission.

Le QG affiche les requêtes en cours. Ollama peut les mettre en attente selon la mémoire disponible. Le lanceur demande deux traitements simultanés lorsqu’il démarre Ollama. Pour réduire la consommation mémoire, lancez `OLLAMA_NUM_PARALLEL=1 bash deploy/fastlife/hq/launch-mac.sh`. Un serveur Ollama déjà actif conserve sa configuration.

Le QG interroge directement Ollama et produit du texte. Il ne pilote pas les sessions DSH et n’exécute aucune commande, opération financière ou mise en production. Ouvrir `index.html` directement lance une simulation hors ligne.

## Journal local

Le bouton Journal affiche les 20 missions récentes. « Missions précédentes » charge les archives par groupes de 20. Au premier démarrage, le QG importe les missions encore présentes dans `missions.json`. Les missions déjà effacées sont irrécupérables.

Dans le dossier du QG, `missions.json.journal/` contient un fichier JSONL par mission. Chaque ligne ajoute un état horodaté en UTC. Les demandes et réponses restent en clair sur le disque sans suppression automatique. Évitez les secrets et surveillez l’espace disponible. Pour effacer tout l’historique, arrêtez le QG et retirez à la fois le cache `missions.json` et le dossier `missions.json.journal/`.

Depuis `deploy/fastlife/hq/`, lancez les tests hors ligne avec `node --test test.mjs`.
