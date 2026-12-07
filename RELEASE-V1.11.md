# GW Suivi V1.11 — Dernière étape du circuit de tâches

- Le destinataire remet son travail ; seul le demandeur peut valider ou réclamer des modifications. Cette règle est vérifiée dans le Worker et dans les écrans.
- Notes vocales dans les formulaires de création, soumission et correction. Enregistrement après consentement, 90 secondes maximum, ou import audio manuel.
- Fichiers vocaux originaux dans le KV privé ; écoute authentifiée, téléchargement, aucun transcodage.
- Demande de modification : texte, note vocale ou les deux. Notifications dans GW Suivi et Push pour le destinataire.
- Nouvelle colonne `task_attachments.voice_context`, sans altérer les anciennes données.
- Tests : rôles, permissions, fichiers audio identiques à l’original, prime facultative, cycles de correction et migration.
- Les appareils doivent autoriser explicitement leur microphone ; l'enregistrement vocal n'est pas garanti sur tous les navigateurs.
**Production vérifiée :** 7 décembre 2026, Cloudflare Pages `gw-suivi.pages.dev`, déploiement `165cd24c-27f4-4939-8d0c-19f2521332cd`, statut `success`. Migration D1 appliquée, base D1 et espace privé KV conservés, 5 membres / 4 comptes / 2 tâches. Les enregistrements réels de microphone restent à vérifier sur chaque appareil.
