# GW Suivi V1.9 — Briefs créatifs et pièces jointes

**Fonctionnalité intégrée au formulaire de création de tâche**, pas d'application séparée.

## Exemple « Créer une affiche »

La personne qui demande le travail choisit un designer, renseigne un titre et l'échéance, puis ajoute :

- **Description** : ce qu'il faut réaliser ;
- **Texte exact à reproduire** : phrases, tarifs, dates, coordonnées, titres de l'affiche ;
- **Consignes / plan** : format, style, hiérarchie, disposition, couleurs ;
- **Fichiers de référence** : une ou plusieurs images / documents / modèles (facultatifs).

À la réception, le designer peut ouvrir la tâche, **copier uniquement le texte exact**, **copier le brief entier** et **télécharger chaque pièce jointe**. Les images PNG/JPG/WebP/GIF ont aussi un bouton « Voir ». Un créateur peut joindre des fichiers supplémentaires plus tard à une tâche déjà créée. Les tâches permanentes possèdent le même formulaire et le même support de fichiers.

## Confidentialité et limites

- Un fichier n'est **pas public** : les téléchargements exigent une session valide et l'autorisation d'accès à cette tâche.
- Les administrateurs ont accès à toutes les tâches ; un employé n'accède qu'aux tâches où il est auteur ou destinataire.
- Le stockage Cloudflare R2 n'étant pas activé, les fichiers sont enregistrés temporairement dans un **namespace Cloudflare KV dédié**, les métadonnées étant dans D1.
- Maximum **8 Mio par fichier, 12 fichiers, 48 Mio par tâche** ; formats courants images, PDF, Office, TXT, CSV, ZIP, PSD, AI, SVG. Les types exécutables ou HTML sont refusés.
- Les métadonnées restent consultables dans l'application hors connexion, mais **ouvrir/télécharger les fichiers exige Internet**. L'envoi de fichiers exige aussi Internet ; les tâches sans fichier conservent la file hors connexion.
- KV peut avoir un **délai de propagation**. En cas d'indisponibilité temporaire, réessayer quelques instants plus tard.
- Pas d'analyse antivirus intégrée ni de vérification OTP du changement de coordonnées à ce stade. Pour un usage régulier de gros fichiers de création, activer R2 et migrer le stockage.

## Déploiement

**Statut : effectué et confirmé** le 7 décembre 2026 (Cloudflare Pages `gw-suivi`, déploiement `34c611b4-6ae7-4810-9033-59c711556418`). Les étapes ci-dessous sont les instructions pour une autre base ou une nouvelle installation ; ne pas réexécuter la migration déjà appliquée sur la base de production.

1. Créer un namespace KV privé et lier au projet Pages sous `TASK_FILES`.
2. Appliquer **une seule fois** `cloudflare/migration-v1.9.sql` à la base D1.
3. Déployer `_worker.js` reconstruit depuis `python cloudflare/build-bundle.py`.
4. Vérifier `/api/health`, la synchronisation des tâches, le téléversement et le téléchargement avec deux comptes autorisés et un troisième non autorisé.

## Tests automatisés

```sh
node --experimental-sqlite --no-warnings test-v19-files.mjs
node --experimental-sqlite --no-warnings test-v19-migration.mjs
node test-v19-ui.cjs
node --experimental-sqlite --no-warnings test-v18-profile.mjs
node --experimental-sqlite --no-warnings test-v16.mjs
```

Les tests incluent autorisation serveur, retour du bon fichier binaire, refus d'un membre non concerné, taille et type de fichier, création sans prime, tâches permanentes et migration préservant les anciennes données. Les essais manuels avec vrais smartphones et la migration R2 restent à réaliser.