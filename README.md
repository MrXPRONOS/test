# GW Suivi — Greatness Winner V1.10

**Production :** https://gw-suivi.pages.dev — **V1.10 déployée avec succès le 7 décembre 2026**, déploiement Cloudflare Pages `f6643ba9-a249-47de-964a-ba7eec679b32`. Le Worker utilise la base Cloudflare D1 `gw-suivi-production` et le stockage privé KV `gw-suivi-private-attachments-v1`, sans modifier les comptes et tâches existants.

## Soumettre une tâche avec ou sans livrable

Dans une tâche attribuée à ton compte : cliquer **Soumettre le travail**, cocher **« C’est fait — le travail est terminé »**, puis au besoin ajouter une note et/ou plusieurs fichiers originaux. Le message écrit et les fichiers sont **facultatifs**. Après soumission, la personne qui a demandé le travail voit les **livrables déposés** dans la tâche et peut utiliser **Télécharger** pour récupérer chaque fichier. Le demandeur reçoit une notification interne (et une notification Push si autorisée).

Le transfert binaire n'effectue **aucune conversion, compression ni réduction de résolution**. Le test V1.10 compare les empreintes SHA-256 de fichiers PNG et PDF avant envoi/après téléchargement. Le stockage Cloudflare KV est éventuellement cohérent : dans certains cas un fichier ne sera pas disponible immédiatement depuis une autre région ; réessayer après quelques instants.

**Limites :** 8 Mo par fichier, 12 fichiers et 48 Mo par tâche, fichiers de référence et livrables confondus. La remise de fichiers nécessite Internet. La case « C’est fait » et une note sans fichier peuvent être synchronisées après reconnexion. La migration `cloudflare/migration-v1.10.sql` a **déjà été appliquée en production** : ne pas la rejouer.

**Tests :** `node --experimental-sqlite test-v20-deliveries.mjs`, `node test-v20-ui.cjs` et `node --experimental-sqlite test-v20-migration.mjs`. Les tests antérieurs V1.3–V1.9 restent dans le projet. Les parcours réels entre deux téléphones ou PC restent à valider.

---

# GW Suivi — Greatness Winner · V1.10

Application PWA de gestion des employés, tâches, responsabilités permanentes, incidents et notifications. Déploiement : **https://gw-suivi.pages.dev**. GitHub : **https://github.com/MrXPRONOS/test**.

**État de publication :** V1.10 **déployée avec succès en production** sur Cloudflare Pages le 7 décembre 2026 (projet `gw-suivi`, domaine `gw-suivi.pages.dev`, déploiement `34c611b4-6ae7-4810-9033-59c711556418`). La migration additive V1.9 et la liaison KV `TASK_FILES` sont appliquées, et les 5 membres, 4 comptes actifs et 2 tâches existantes sont conservés. V1.8 avait été déployée le 6 décembre 2026 (projet `gw-suivi`, domaine `gw-suivi.pages.dev`, déploiement `1900c58a-48c6-430d-b393-1b0034da9b35`). La migration additive V1.8 a été appliquée dans D1 et les quatre membres existants sont conservés. Les essais sur navigateur et les livraisons Push réelles sur les différents appareils restent à vérifier.



## V1.8 — Mon profil (nouveauté)

- **Mon profil** est une vraie page accessible à tous via le menu burger « Mon compte » et l'avatar de la barre latérale.
- Prénom, nom, nom d’utilisateur unique facultatif (`@identifiant`), adresse e-mail, téléphone WhatsApp, genre facultatif et privé (Homme, Femme, Autre, Préfère ne pas préciser, ou vide).
- Le prénom et le nom alimentent le nom affiché. Les comptes historiques sont préremplis à partir de leur ancien nom complet à titre indicatif : chaque utilisateur doit vérifier leur découpage avant de sauvegarder.
- Connexion par e-mail, téléphone ou nom d’utilisateur ; l'ancienne connexion reste compatible. Le nom d’utilisateur commence par une lettre, contient 3 à 24 caractères ASCII (lettres, chiffres, `.`, `_`, `-`) et est unique sans distinction de casse.
- Toute mise à jour des coordonnées et du profil requiert le mot de passe actuel, et l’adresse e-mail ou le numéro WhatsApp doit rester renseigné. La mise à jour ne permet pas de changer son rôle ni les données d'un autre utilisateur.
- **Changer de mot de passe** dans un formulaire distinct. Après modification, les autres sessions sont invalidées ; la session courante reste active.
- Genre visible uniquement par le propriétaire du profil, même dans le répertoire partagé. Aucun genre n'est imposé.
- Le formulaire est connecté à D1 via `/api/profile` et `/api/profile/password`. Migration additive `cloudflare/migration-v1.8.sql` **déjà appliquée** (4 nouvelles colonnes + index unique), sans suppression de données. Ne pas relancer les instructions `ALTER TABLE` sur cette base.
- Tests : `node --experimental-sqlite test-v18-profile.mjs` et `node test-v18-ui.cjs`, plus les tests antérieurs.


## V1.7 — Navigation clarifiée et mini-audit

- **Menu burger** dans l'en-tête sur PC et mobile, et accès **Toutes les rubriques** dans la barre latérale PC. Panneau organisé : **Mon travail** (Accueil, Tâches, Permanentes, Incidents, Notifications), **Gestion et supervision** (selon les rôles : Équipe, Supervision, Responsables, Journal technique), **Mon compte** (Paramètres), puis outils de synchronisation et déconnexion.
- **Accès rapides sur PC :** Accueil, Tâches, Permanentes, Incidents. **Barre mobile :** Accueil, Tâches, Continues, Incidents, Menu (5 éléments de largeur égale).
- La cloche de notifications reste **visible en haut sur téléphone**, avec le compteur de messages non lus. Le bouton **Nouvelle tâche** reste présent sur PC ; le tableau de bord ajoute trois raccourcis : Nouvelle tâche, Mission permanente et Signaler un incident.
- Navigation accessible : titres de groupes, état de la page courante, menu avec intitulés explicites, bouton Fermer, sortie par **Échap**, cycle de tabulation dans le panneau, retour du focus sur l'ouverture/fermeture et mise en évidence du focus clavier. Le panneau est absent des interactions quand fermé.
- Le Super administrateur a désormais accès à **Équipe** dans son menu en plus de Supervision, Responsables et Erreurs. Les employés ne voient pas les rubriques administrateur.
- Libellé de synchronisation plus exact : un cache ancien est indiqué **« À actualiser »**, pas indéfiniment « À jour ».
- Cache PWA versionné pour assurer le chargement des nouveaux fichiers après actualisation. Aucune migration D1 : toutes les modifications V1.7 sont dans la navigation, les styles et les tests.

### Audit réalisé

| Problème constaté | Correctif |
| --- | --- |
| Barre mobile anciennement surchargée : 7 boutons et risque de débordement | 5 boutons à largeur égale avec « Menu » |
| Cloche et actualisation masquées en vue mobile | Cloche maintenue dans la barre haute, actualisation accessible depuis le burger |
| Rubriques essentielles inaccessibles immédiatement dans certains rôles | Accès rapides communs + menu complet filtré selon le rôle |
| Absence de bouton burger et de navigation organisée | Menu par catégories sur PC et mobile |
| Absence d'actions d'accueil secondaires | Raccourcis pour les missions permanentes et les incidents |
| Etat « Synchronisé » trompeur sans synchronisation récente | « Connexion en cours » / « À actualiser » / « À jour » selon l'état |
| Menu non utilisable facilement au clavier | Échap, focus et attributs d'accessibilité |

**Vérification :** tests de navigation pour les rôles employé, responsable et Super admin + tests V1.6 de la migration, des tâches, du profil et du Web Push réussis. La validation visuelle dans un navigateur automatisé n'a pas pu être menée à terme car l'environnement refuse l'accès HTTP local (`ERR_BLOCKED_BY_ADMINISTRATOR`). Un contrôle manuel PC et téléphone est recommandé. La livraison des notifications système reste soumise aux permissions du navigateur.


## Nouvelles fonctionnalités V1.6

### Responsabilités / tâches permanentes

Depuis **Tâches** ou **Permanentes**, tout membre actif peut créer une responsabilité permanente pour un autre membre, par exemple « Assistance clientèle », « Accueil des clients » ou « Suivi des demandes WhatsApp ». Ces responsabilités n'ont **pas de date de fin**, ni de prime ponctuelle : elles restent visibles dans une rubrique dédiée jusqu'à leur mise en pause. Le titulaire peut inscrire des **comptes rendus d'intervention** successifs. Seul le demandeur ou un administrateur peut mettre la mission en pause ou la réactiver. Les tâches ponctuelles continuent d'avoir une échéance obligatoire. Le calcul et la validation des primes existants sont préservés.

### Notifications intégrées, WhatsApp, e-mail

À la création d'une mission, un **message personnalisé** peut être rédigé pour le destinataire. Les cases sont cochées par défaut pour **notification dans GW Suivi** et **WhatsApp**, tandis que **e-mail** est facultatif, non coché par défaut.

- **Dans GW Suivi** : notification créée sur le serveur pour le destinataire, visible dans sa rubrique **Notifications** avec un badge rouge « prioritaire ». Une actualisation ciblée vérifie les nouveaux messages périodiquement. Les informations restent limitées au destinataire, indépendamment du rôle du créateur.
- **WhatsApp** : le bouton **Ouvrir WhatsApp** ouvre une discussion vers le numéro actuel du destinataire avec un message prérempli utilisant `*gras*`, `_italique_`, emojis et sections lisibles. **L'utilisateur doit cliquer sur Envoyer dans WhatsApp.** Une notification WhatsApp automatisée exigerait une API Business externe et des autorisations associées.
- **E-mail** : le bouton **Préparer l’e-mail** ouvre la messagerie via `mailto:` avec un objet clair et un texte structuré. Ce brouillon est **en texte brut** ; le rendu HTML riche ne peut pas être garanti par `mailto:`. **L'utilisateur confirme l'envoi.** L'envoi automatique d'e-mails HTML nécessiterait un service d'e-mails transactionnels.
- L’action **Partager** sur chaque tâche permet de rouvrir WhatsApp ou l'e-mail après la création.
- Le numéro et l'e-mail d'un responsable ne sont pas révélés par l'annuaire à tous les employés : le Worker prépare les liens de partage après vérification des droits.

### Notifications Push et installation

Les notifications système sont une fonctionnalité distincte : la PWA contient un Service Worker qui reçoit les événements Push même lorsque l'interface est fermée, si l'appareil, le navigateur et les réglages les autorisent. La livraison est **chiffrée AES128GCM (RFC 8291)**, avec **VAPID ES256 (RFC 8292)**, et demande la priorité HTTP `Urgency: high`. La clé privée est une variable secrète **`GW_VAPID_PRIVATE_KEY`**, jamais dans GitHub ; la clé publique est dans **`GW_VAPID_PUBLIC_KEY`**. Les abonnements sont liés à l'utilisateur dans `push_subscriptions` en D1.

**L'installation seule n'accorde pas la permission de notification.** Chaque collaborateur doit ouvrir **Paramètres → Activer les notifications**, puis autoriser l'affichage. Sur iPhone/iPad, l'application doit être ajoutée à l'écran d'accueil et exécutée comme app installée, avec iOS/iPadOS 16.4 ou supérieur. Les restrictions d'alimentation, les modes Ne pas déranger, les paramètres système ou le navigateur peuvent retarder/supprimer l'alerte ; l'« urgence haute » est une indication au service Push, **pas une garantie d'affichage immédiat ou prioritaire à l'écran**. Sans abonnement, les notifications restent visibles dans l'application après synchronisation. Un refus d'autorisation ne bloque pas la création des tâches.

### Profil

Chaque collaborateur peut aller dans **Paramètres → Mes coordonnées** pour modifier son nom, son adresse e-mail et/ou son numéro WhatsApp. Un e-mail **ou** un numéro suffit ; les deux sont possibles. Le mot de passe **actuel** est exigé pour les modifications ; les doublons sont refusés côté Worker ; les tables `accounts` et `people` sont modifiées ensemble. Après la mise à jour, les liens de partage utilisent la nouvelle coordonnée. La propriété du nouveau numéro par OTP / la nouvelle adresse par e-mail de confirmation n'est pas encore vérifiée.

## Déploiement sur Cloudflare

- Site existant : Cloudflare Pages `gw-suivi` (`gw-suivi.pages.dev`).
- Compte Cloudflare : compte utilisateur `Primary` qui gère GW Suivi ; base D1 dédiée : `gw-suivi-production`, ID `6babb811-f459-45ba-958c-0762bcd7f1af`, liaison `DB`.
- Migration **additive** : appliquer **une seule fois** `cloudflare/migration-v1.6.sql` à D1. Elle ajoute `tasks.assignment_message` et crée `permanent_tasks`, `permanent_updates`, `notifications`, `push_subscriptions`. Elle **ne supprime ni ne reconstruit** les comptes, tâches existantes ou incidents. Vérifier le schéma D1 avant de l'appliquer si vous relancez un déploiement.
- Générer une paire VAPID P-256 côté environnement Cloudflare et l'enregistrer dans les variables de production (`GW_VAPID_PUBLIC_KEY` comme texte, `GW_VAPID_PRIVATE_KEY` comme *secret* contenant une JWK privée complète). **Ne jamais mettre la clé privée dans le dépôt GitHub ou dans le JavaScript client.** Le Worker n'envoie pas de Push si les clés sont absentes, mais conserve l'inbox.
- Exécuter `python cloudflare/build-bundle.py` pour reconstruire `cloudflare/asset-bundle.js`, `_worker.js` et `cloudflare/worker-bundled.js` avant de déployer en Pages (avancé). L'API, la PWA et le Service Worker sont contenus dans le même déploiement.
- Les réponses privées de `/api/*` sont exclues du cache du Service Worker ; des snapshots hors ligne de l'utilisateur courant restent présents dans IndexedDB. Ne pas partager la session sur un appareil public.

## Tests

Depuis le dossier du projet, avec Node 22+ et l'API SQLite intégrée :

```sh
node --experimental-sqlite --no-warnings test-v16-migration.mjs
node --experimental-sqlite --no-warnings test-v16.mjs
node test-v16-ui.cjs
node test-v16-push.mjs
node --check app.js
node --check cloudflare/worker.js
node --check sw.js
```

Le test WebPush signe le JWT ES256 et **déchiffre réellement** le message `aes128gcm` dans une simulation. Les tests ne remplacent pas un essai réel avec permissions sur navigateur Android, iOS et Windows, ni les tests manuels de WhatsApp/e-mail.

## Organisation et sécurité

Rôles : Super administrateur, administrateur, employé. Tous peuvent confier une tâche à un collègue ; les primes ponctuelles restent réservées aux administrateurs pour les employés. Chaque incident demeure privé (auteur, personne concernée et administrateurs). Les informations de suivi permanent sont visibles aux membres impliqués et aux administrateurs. Les abonnements Push et coordonnées sont privés, et les règles d'autorisation sont appliquées côté serveur. Les notifications système ne peuvent être garanties contre les restrictions de l'OS et des services Push.

## V1.9 — Pièces jointes et briefs intégrés aux tâches (7 décembre 2026)

- Dans **Créer une tâche** (ponctuelle ou permanente), les demandeurs peuvent renseigner séparément **le texte exact à reproduire**, **les consignes / le plan**, et **ajouter plusieurs fichiers** : images PNG/JPG/WebP/GIF, PDF, Office, TXT/CSV, ZIP, PSD, AI, SVG. L'ajout est facultatif et fait partie du même formulaire.
- Chaque utilisateur autorisé sur la tâche peut utiliser **Copier le brief** (titre, échéance, description, texte, consignes, message, noms des fichiers). Pour les tâches de design, **Copier le texte exact** reproduit uniquement le texte de la création, sans les métadonnées.
- Chaque fichier possède **Voir** (images usuelles) et **Télécharger**. Le demandeur et les administrateurs peuvent ajouter et retirer des fichiers ultérieurement, sans recréer la tâche.
- **Limites** : 8 Mio par fichier, 12 fichiers par tâche, 48 Mio par tâche, formats autorisés contrôlés côté serveur. Aucun code exécutable ni page HTML ne sont acceptés. Les fichiers sont retournés comme **téléchargements** avec un jeton de session et `Cache-Control: no-store` ; aucun lien public ou clé de stockage n'est exposé.
- **Infrastructure** : table D1 `task_attachments` (métadonnées) + espace Workers KV privé **`gw-suivi-private-attachments-v1`** (contenu binaire), lié au Pages Worker en tant que `TASK_FILES`. L'accès serveur dépend du rôle et de la participation à la tâche. L'API est `/api/files/upload` et `/api/files/{id}` ; le service worker PWA ne cache jamais ces routes.
- **Pourquoi KV** : Cloudflare R2 n'était pas activé sur le compte pendant cette livraison. Workers KV est adapté à ces références de taille limitée comme solution transitoire, mais il est **éventuellement cohérent** : un fichier peut mettre quelque temps à être disponible sur un autre point du réseau. Le code renvoie alors « réessaie dans quelques instants ». Pour les gros fichiers et volumes réguliers, activer R2, puis migrer les objets en conservant les identifiants de fichiers de D1.
- **Hors connexion** : les textes des tâches et la liste des fichiers consultés restent visibles depuis le cache applicatif ; les *octets des pièces jointes* ne sont ni conservés dans ce cache ni téléchargeables hors ligne. Une tâche sans fichier peut toujours être créée hors ligne ; si des fichiers sont sélectionnés, la connexion est exigée avant la création pour ne pas perdre silencieusement les références.
- **Sécurité** : pas de scan antivirus intégré ; ne télécharge que les documents attendus, et ne les exécute pas sans vérification. Les fichiers KV sont privés ; vérification d'accès côté Worker pour les lectures et suppressions. Les comptes et historiques ne sont pas recréés.
- **Déploiement** : la migration additive `cloudflare/migration-v1.9.sql` a **déjà été exécutée** dans la base de production le 7 décembre 2026 ; la liaison KV `TASK_FILES` et le déploiement du nouveau `_worker.js` sont confirmés. Ne pas relancer les `ALTER TABLE` sur cette base. Ne pas supprimer ou recréer les tables historiques.
- **Tests** : `node --experimental-sqlite --no-warnings test-v19-files.mjs` (upload, refus non autorisé, téléchargement, suppression, tâches ponctuelles/permanentes), `node test-v19-ui.cjs` (formulaire et boutons dans les trois rôles), `node --experimental-sqlite --no-warnings test-v19-migration.mjs` (préservation des anciens comptes/tâches). Les tests de profil et les tests des versions précédentes restent disponibles.

**Réserve V1.8 toujours en vigueur** : l'e-mail et le téléphone peuvent être modifiés avec le mot de passe actuel, mais la propriété des nouvelles coordonnées n'est pas encore vérifiée par OTP ; l'intégration d'un service d'envoi et de vérification devra être faite avant de considérer cela comme une authentification forte des coordonnées. Le transfert WhatsApp/e-mail de tâches continue d'ouvrir un message prérempli sans envoi automatique.

## V1.11 — Validation par le demandeur et notes vocales (7 décembre 2026)

### Circuit de validation final

1. Le **destinataire/exécutant** reçoit la tâche, réalise le travail et clique sur **Soumettre le travail**. Il coche **C'est fait** et peut joindre une note, des fichiers et/ou une note vocale.
2. La tâche passe à **À valider** et le **demandeur (créateur `tasks.created_by`)** reçoit une notification.
3. **Seul le demandeur**, qu'il soit employé, responsable ou Super admin, dispose de **Valider** et **Demander une modification** sur cette tâche. Un administrateur qui n'est pas le demandeur ne peut pas remplacer son jugement. Cela est imposé dans l'API D1, pas seulement dans l'interface.
4. Si le demandeur réclame des modifications, il renseigne un commentaire, joint un **audio**, ou les deux. L'exécutant est notifié, retrouve les consignes écrites/vocales et peut soumettre de nouveau. Le demandeur est également notifié lors de la nouvelle soumission.
5. Si le travail convient, le demandeur le valide. Le destinataire en est notifié. Les règles de primes facultatives demeurent calculées côté serveur ; seule une personne ayant les droits d'administration peut autoriser une dérogation de prime.

### Notes vocales

- Les trois formulaires **Créer une tâche**, **Soumettre le travail** et **Demander une modification** incluent un enregistreur **Démarrer / Arrêter** (microphone demandé uniquement après clic), une écoute avant envoi et un import alternatif de fichier audio.
- L'enregistrement est limité à **90 secondes**. Les fichiers audio `webm`, `ogg`, `mp3`, `m4a`, `wav`, `aac`, `opus`, `mp4` sont acceptés dans la limite de **8 Mo par fichier**, et comptent dans le plafond existant de **12 fichiers / 48 Mo** par tâche.
- Aucun encodage, recompression ni conversion serveur : le fichier binaire d'origine est stocké dans l'espace KV privé existant. Un bouton **Écouter** est affiché sur la tâche. L'option **Télécharger** reste disponible.
- Les métadonnées sont enregistrées avec le champ nullable `task_attachments.voice_context` (`brief`, `submission`, `correction`) ; les fichiers historiques ont la valeur `NULL` et restent intacts.
- La note vocale de correction, si elle remplace le texte, doit avoir été envoyée par le demandeur **après la soumission concernée**, et la tâche doit être en état `submitted` au moment de l'ajout.
- Les enregistrements requièrent un navigateur HTTPS compatible avec `MediaRecorder` et une autorisation explicite du microphone. Sur un navigateur non compatible, l'utilisateur peut **importer un fichier audio** ; cela ne garantit pas la compatibilité de lecture de tous les codecs sur tous les appareils.
- Les fichiers audio, les notes écrites et les fichiers joints ne sont visibles que par les collaborateurs autorisés sur la tâche, ainsi que les responsables ayant accès à la supervision des tâches. **La validation elle-même est réservée au demandeur.**

### Déploiement V1.11

- Appliquer **une seule fois** `cloudflare/migration-v1.11.sql` sur la D1 `gw-suivi-production`, puis déployer `cloudflare/worker-bundled.js` comme `_worker.js` dans le projet Pages `gw-suivi`.
- Conserver le binding D1 `DB`, le binding Workers KV `TASK_FILES` et les variables Push existantes.
- Reconstruire les assets avant le déploiement : `python cloudflare/build-bundle.py`.
- Tests dédiés : `node --experimental-sqlite test-v21-review-voice.mjs`, `node --experimental-sqlite test-v21-migration.mjs`, `node test-v21-ui.cjs`. Les suites V1.10 et V1.8 restent compatibles.