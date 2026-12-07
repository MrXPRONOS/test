# GW Suivi V1.11 — Dernière étape du circuit de tâches

- Le destinataire remet son travail ; seul le demandeur peut valider ou réclamer des modifications. Cette règle est vérifiée dans le Worker et dans les écrans.
- Notes vocales dans les formulaires de création, soumission et correction. Enregistrement après consentement, 90 secondes maximum, ou import audio manuel.
- Fichiers vocaux originaux dans le KV privé ; écoute authentifiée, téléchargement, aucun transcodage.
- Demande de modification : texte, note vocale ou les deux. Notifications dans GW Suivi et Push pour le destinataire.
- Nouvelle colonne `task_attachments.voice_context`, sans altérer les anciennes données.
- Tests : rôles, permissions, fichiers audio identiques à l’original, prime facultative, cycles de correction et migration.
- Les appareils doivent autoriser explicitement leur microphone ; l'enregistrement vocal n'est pas garanti sur tous les navigateurs.