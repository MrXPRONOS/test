# GW Suivi V1.10 — Soumission et livrables

- ✅ Case **C’est fait** obligatoire avant l’envoi.
- ✅ Note facultative, **aucun fichier obligatoire** : une simple tâche peut être terminée sans document.
- ✅ Plusieurs fichiers livrables : PNG, JPG, PDF, PSD, ZIP, DOCX, XLSX, etc.
- ✅ Fichiers binaires sauvegardés et téléchargés **octet pour octet** (sans compression, sans redimensionnement).
- ✅ Livrables séparés des références de la tâche.
- ✅ Le demandeur et le destinataire peuvent télécharger les fichiers ; autres utilisateurs sans accès refusés côté serveur.
- ✅ Notification de soumission à l’auteur de la tâche dans GW Suivi, et Push si autorisé.
- ✅ Anciennes pièces jointes considérées comme références automatiquement, aucune suppression de données.
- ⚠️ Limites de stockage héritées de V1.9 : 8 Mo par fichier, 12 fichiers et 48 Mo par tâche, références et livrables confondus. Le stockage KV est privé mais la disponibilité immédiate peut varier.
- ⚠️ Pièces jointes nécessitent Internet ; la case C’est fait et la note peuvent être soumises hors ligne et synchronisées après reconnexion.

Déploiement : appliquer `cloudflare/migration-v1.10.sql` à D1 puis déployer `_worker.js` sur Cloudflare Pages `gw-suivi`.