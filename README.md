# GW Suivi — Greatness Winner (V1.4)

Application PWA de gestion des employés, missions, échéances et primes.

## Statut de la V1.4

- **Code source V1.4 publié** sur https://github.com/MrXPRONOS/test (branche `main`).
- **Mise en production Cloudflare en attente** : le connecteur Cloudflare est momentanément déconnecté et la migration V1.4 n'a pas encore été appliquée dans D1. Le site https://gw-suivi.pages.dev conserve sa dernière version effectivement déployée tant que ces opérations ne sont pas réalisées.
- Déploiement cible : Cloudflare Pages `gw-suivi`, fichier `_worker.js` (API et front-end embarqués), base D1 `gw-suivi-production`, binding `DB`.
- **Ordre obligatoire** : appliquer une seule fois `cloudflare/migration-v1.4.sql` dans D1, puis déployer `_worker.js`/le dossier de projet sur Cloudflare Pages. Ne jamais déployer la V1.4 avant la migration.
- La connexion Cloudflare doit être réautorisée dans ChatGPT (Paramètres → Plugins → Cloudflare) pour permettre à l’assistant d’exécuter ces deux étapes. Il ne faut pas renommer ni supprimer les ressources existantes.

## Tâches collaboratives V1.4

- **Tous les membres actifs**, employés, responsables et Super administrateur, peuvent créer une tâche et l’attribuer à **n’importe quel membre actif**, y compris un responsable ou le Super admin.
- `tasks.created_by` mémorise **côté serveur** l’identité du demandeur, indépendante de `employee_id` (nom historique de la personne qui effectue la tâche). Le navigateur ne peut pas falsifier cette colonne.
- Les tâches reçues apparaissent dans « À faire pour moi », et les demandes créées dans « Demandes envoyées ». Le tableau de bord montre les tâches à réaliser en priorité.
- L’employé voit ses tâches reçues et ses demandes créées, ainsi qu’un annuaire réduit aux noms et rôles de l’équipe. Les coordonnées privées des collègues ne sont pas rendues publiques.
- Le destinataire peut commencer et soumettre la tâche. Le **demandeur** peut valider ou demander une correction pour une tâche **sans prime** confiée à quelqu’un d’autre ; les administrateurs conservent le contrôle des modifications et des primes.
- **Un employé ne peut pas créer de prime**. Les primes ne peuvent être décidées que par les administrateurs, pour une tâche attribuée à un employé. Aucune prime n’est payée automatiquement.
- Les anciennes tâches restent présentes avec `created_by = NULL` : leur auteur n’est pas inventé.
- Migration sans perte de données : `cloudflare/migration-v1.4.sql`. **Appliquer la migration avant le déploiement du Worker V1.4**.
- Une tâche créée hors connexion reste dans la file locale et est envoyée au retour du réseau ; le destinataire la verra après synchronisation (actualisation manuelle ou à l’ouverture). Il n’y a **pas encore de notification push/WhatsApp automatique** pour les nouvelles demandes.

## Création de comptes et partage des accès

- Trois modes : **e-mail seul**, **numéro WhatsApp seul** (sans boîte Gmail), ou **les deux**.
- Sur la page « Responsables », seul le Super admin peut inviter un administrateur.
- Sur la page « Employés », chaque responsable peut ajouter un employé.
- Dans les deux cas, il faut un nom et au moins un contact.
- Cloudflare génère un **lien d'activation personnel** valable 7 jours, renouvelable. Le lien comprend un jeton aléatoire dans le fragment `#invite=…` ; seule l'empreinte est stockée dans D1.
- Après la création, cliquer sur **Envoyer via WhatsApp** ou **Envoyer par e-mail** pour ouvrir une conversation ou un brouillon prérempli. **L'expéditeur doit confirmer l'envoi** dans WhatsApp ou dans son application de messagerie. L'application n'envoie pas automatiquement les messages et ne prétend pas disposer d'une API WhatsApp Business / SMTP configurée.
- Le destinataire ouvre le lien et définit un mot de passe (12 caractères minimum). L'activation ne fonctionne qu'une fois.
- La connexion accepte l'e-mail ou le téléphone ; les numéros togolais à 8 chiffres sont interprétés comme +228, sinon renseigner l'indicatif international.
- Un responsable peut regénérer le lien d'un employé non activé (« Envoyer l’accès »). Le Super admin peut régénérer un lien d'administrateur en attente. Les anciens liens sont invalidés.

## Modèle de données et migration

L'ancienne base D1 avait `email NOT NULL UNIQUE`. Pour conserver les comptes et les clés étrangères existants sans reconstruction destructive, un compte exclusivement téléphonique reçoit une **adresse interne technique non distribuable** (`phone-<num>@gw-suivi.invalid`). Elle n'est **jamais présentée à l'utilisateur** comme une adresse e-mail et n'est **jamais utilisée pour envoyer des messages**. Les coordonnées réelles sont dans `phone` et dans `email` uniquement quand une adresse existe.

Migration : `cloudflare/migration-v1.3.sql`. Les nouvelles colonnes `phone`, `invite_code_hash`, `invite_expires_at` et les index d'unicité assurent la coexistence avec les comptes V1.2. Les codes d'invitation historiques continuent d'être acceptés pendant la transition.

## Sécurité et réserves

- Validation des rôles et des jetons côté Cloudflare, sessions aléatoires, PBKDF2-SHA256, D1 préparé.
- Un lien d'activation est un secret : le partager **uniquement à la personne prévue**. La possession du lien permet l'activation ; sans vérification indépendante des coordonnées, une interception du lien est un risque.
- La livraison effective des messages WhatsApp et e-mail dépend de l'utilisateur, du téléphone et de l'application de messagerie.
- L'application ne vérifie pas encore la propriété du numéro par OTP, ni celle de l'adresse e-mail par un lien de confirmation indépendant. Une API WhatsApp Business ou un service d'envoi e-mail serait nécessaire pour envoyer de façon totalement automatique.
- La PWA continue de conserver les tâches hors connexion. **Créer un compte ou un lien exige Internet**, car le secret doit être généré côté serveur.
- Les réponses API ne sont pas stockées dans le cache Service Worker.

## Développement et vérification

Les sources sont `app.js`, `styles.css`, `cloudflare/worker.js`, `cloudflare/schema.sql`, `cloudflare/migration-v1.3.sql`. Reconstruire le Worker embarqué avec `python cloudflare/build-bundle.py`. Tests de parcours : `node --experimental-sqlite test-v13.mjs`, `node --experimental-sqlite test-v14.mjs` et `node --experimental-sqlite test-v14-migration.mjs` ; interface hors navigateur : `node test-v14-ui.cjs` ; démonstration : `node TESTS-simulation.cjs`.

Un premier contrôle de l’interface en navigateur réel et un test de synchronisation entre deux appareils restent à réaliser après le déploiement Cloudflare.