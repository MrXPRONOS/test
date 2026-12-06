# Mini-audit UX et navigation — GW Suivi V1.7

Réalisé le 6 décembre 2026 sur le code V1.6, avant publication V1.7.

## Problèmes corrigés

1. **Surcharge des onglets mobiles** : 7 onglets ou plus se partageaient une barre mobile étroite et certains pouvaient devenir illisibles. Nouvelle barre fixe de cinq actions : Accueil, Tâches, Continues, Incidents et Menu.
2. **Cloche de notification invisible sur mobile** : la règle CSS masquait les boutons de l'en-tête. La cloche et son compteur restent visibles ; l'actualisation est accessible dans le menu burger.
3. **Navigation Super admin incomplète** : certains écrans, notamment Équipe, n'étaient pas présents dans la navigation, bien qu'autorisés. Ajout dans la rubrique Gestion. Les permissions serveur ne changent pas.
4. **Pas de menu burger ni de hiérarchie claire** : rubriques ordonnées en Mon travail, Gestion/supervision, Mon compte et Outils.
5. **Pas de raccourci direct pour certaines actions fréquentes** : nouvelle rangée de boutons sur l'accueil permettant d'assigner une tâche ponctuelle, une responsabilité permanente ou de signaler un incident.
6. **Clarté de la synchronisation** : le badge « À jour » pouvait rester affiché longtemps après la dernière synchronisation. Il bascule sur « À actualiser » après deux minutes sans synchronisation.
7. **Accessibilité du nouveau menu** : fermeture par Échap et par clic sur le fond, affichage de l'état actif, focus clavier visible, maintien du focus dans le menu tant qu'il est ouvert.

## Tests exécutés

- `node test-v17-nav.cjs` — rôle employé, responsable et Super admin, menu, clics/routes, accessibilité de base.
- `node --experimental-sqlite --no-warnings test-v16-migration.mjs` — conservation des données historiques.
- `node --experimental-sqlite --no-warnings test-v16.mjs` — règles métiers et permissions.
- `node test-v16-ui.cjs` — création de tâche, notifications, profil, permanence.
- `node test-v16-push.mjs` — chiffrement, signature et priorité Web Push.
- `node --check app.js` et `node --check _worker.js` — syntaxe JavaScript.

## Reste à vérifier en conditions réelles

- Affichage sur téléphone étroit et grand écran ; le navigateur automatisé de l'environnement bloque l'URL locale (`ERR_BLOCKED_BY_ADMINISTRATOR`).
- Notifications Push sur un appareil ayant accordé l'autorisation, y compris application installée.
- Envoi WhatsApp et e-mail par le responsable ; les messages restent à confirmer depuis l'application de messagerie.

**Impact sur les données :** aucun changement de schéma ou migration D1 en V1.7. Les données et les droits d'accès existants sont conservés.