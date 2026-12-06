# CinéRadar 🎬

Une web app minimaliste, pensée pour le mobile, qui suggère des films et des séries proches de ceux que tu aimes, grâce à l'API [TMDB](https://www.themoviedb.org/).

## Fonctionnement

- Deux catégories, **Films** et **Séries**, chacune avec sa propre liste.
- Cherche un titre et ajoute-le à **Ma liste**.
- La section **Pour toi** affiche aussitôt les titres similaires, **triés par note**, les mieux notés en premier.
- Les titres avec moins de 80 votes sont écartés, et un badge `×N` indique qu'un titre est recommandé par plusieurs éléments de ta liste.
- La liste est sauvegardée dans le navigateur (localStorage).
- **Mes amis** (menu du compte) : chacun choisit un pseudo unique (après la connexion Google ou depuis le profil, modifiable s'il est libre). On ajoute un ami avec son pseudo pour voir les films et séries qu'il a aimés, et les ajouter à sa propre liste.

## Lancer

Aucune installation ni build : ouvre `index.html` dans un navigateur, ou envoie les fichiers sur n'importe quel hébergement statique.

### Clé API TMDB

Crée une clé gratuite sur <https://www.themoviedb.org/settings/api>, puis au choix :

- **Rien à faire :** l'app la demande au premier lancement et la garde dans ton navigateur.
- **Fichier de config :** copie `config.example.js` en `config.js` et colle ta clé dedans. `config.js` est dans le `.gitignore` et n'est jamais publié sur GitHub.

> Attention : si tu mets `config.js` en ligne sur ton hébergement, la clé sera lisible par les visiteurs du site (c'est le cas de toute clé utilisée côté navigateur). Une clé TMDB en lecture seule ne présente pas de gros risque, mais sans `config.js` chaque visiteur utilise sa propre clé.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Structure de la page |
| `style.css` | Design, pensé d'abord pour mobile |
| `src/*.js` | Code de l'appli, par thème (base, rendu, fiche, gestes, agenda, import, compte et synchro, notifications) |
| `app.js` | Fichier servi au navigateur, **généré** à partir de `src/` : `node build.cjs` |
| `api.php` | Compte Google, synchro des listes, notifications (tâche planifiée de 9 h) |
| `sw.js` | Cache hors ligne et réception des notifications |
| `tests/` | Tests dans Chrome sans fenêtre avec un faux serveur : `node tests/run.cjs` |
| `config.example.js` | Modèle de configuration (clé TMDB) |

Après une modification dans `src/`, lancer `node build.cjs` puis `node tests/run.cjs`.

---

Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB.
