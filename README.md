# Pandou — films & séries similaires

Une web app minimaliste, pensée pour le mobile, qui suggère des films et des séries proches de ceux que tu aimes, grâce à l'API [TMDB](https://www.themoviedb.org/).

## Fonctionnement

- Deux catégories, **Films** et **Séries**, chacune avec sa propre liste.
- Cherche un titre et ajoute-le à **Ma liste**.
- La section **Pour toi** affiche aussitôt les titres similaires, **triés par note**, les mieux notés en premier.
- Les titres avec moins de 80 votes sont écartés, et un badge `×N` indique qu'un titre est recommandé par plusieurs éléments de ta liste.
- La liste est sauvegardée dans le navigateur (localStorage).

## Lancer

Aucune installation ni build : ouvre `index.html` dans un navigateur, ou envoie les 3 fichiers sur n'importe quel hébergement statique.

Au premier lancement, l'app demande une clé API TMDB (clé v3 ou jeton v4), à créer gratuitement sur <https://www.themoviedb.org/settings/api>. La clé reste uniquement dans ton navigateur.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Structure de la page |
| `style.css` | Design, pensé d'abord pour mobile |
| `app.js` | Appels TMDB, liste, recommandations et tri |

---

Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB.
