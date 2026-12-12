# Sauvegarde FASTLIFE CODE du 12/12/2026

Sauvegarde faite avant toute modification, sur autorisation écrite de l'utilisateur. Aucune branche existante ni `master` n'a été modifiée.

Base commune : `master` = `da0d9842537f4ce472691d53ad9467eaa5a0b0a8`.

## Branches sauvegardées (SHA relevés sur GitHub)

| Branche | SHA |
|---|---|
| fastlife-code | 4a1bba5692b8a58fa39364825ff84273433bf68b |
| fastlife-code-ci15-pwsh-utf8-fix | 6be4faa7d14b0275cb21d5eaf3061a3a9f977c45 |
| fastlife-code-complete-review | c907d57586dcea1bfff7b105db2f4d66e9b50ec0 |
| fastlife-code-complete-review-v2 | 82e760669ade69d7591e6d6c3fcd2d42835799f1 |
| fastlife-code-phase2-orchestration | 1049f3a623080755c9ec1a0a6cc9e295d67fa1bd |
| fastlife-code-phase2-orchestration-review | be0e4d86d87ecc45b3bb5122d3b2cbdbe2106e4c |
| fastlife-code-phase2-orchestration-v2 | 7d07ea1715e97a7c427a231d1665adae386a8a97 |
| fastlife-code-video-mcp | b2cfea62cf5b45b557cba05adfa062acae67dc4b |
| fastlife-code-video-mcp-review | b2cfea62cf5b45b557cba05adfa062acae67dc4b |

La liste brute relevée sur GitHub avant l'opération est dans `REMOTE_BEFORE.txt`. Les empreintes des fichiers sont dans `SHA256SUMS.txt`.

## Contenu

Un fichier `<branche>.bundle` par branche (commits propres à la branche, `master` en prérequis). Les fichiers `.diff.patch` ne sont pas dans ce dossier : ils restent dans la copie de sauvegarde remise à l'utilisateur.

## Restauration d'une branche

```sh
git clone --depth 1 --branch master https://github.com/fastliffe-glitch/deepseek-harness restore
cd restore
git fetch backups/2026-12-12/fastlife-code.bundle refs/remotes/origin/fastlife-code:refs/heads/fastlife-code
git rev-parse fastlife-code
```

Le SHA affiché doit être celui du tableau. Pour vérifier les fichiers : `cd backups/2026-12-12 && sha256sum -c --ignore-missing SHA256SUMS.txt`. Cette restauration a été exécutée avec succès pour les 9 branches (9 sur 9) dans un dépôt neuf avant ce commit.

## Tags

Les tags de sauvegarde ont été refusés par le proxy Git de la session (HTTP 403, avec et sans `/` dans le nom). Aucun tag n'existe sur GitHub. Ce dossier les remplace.
