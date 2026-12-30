![Bannière de 🍿 POPCORN](docs/banniere.png)

<div align="center">

<img src="favicon.svg" width="72" alt="">

# 🍿 POPCORN

**Tes films et séries préférés, et tout ce que tu vas aimer ensuite.**

![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-E50914?style=flat-square&logo=javascript&logoColor=white)
![PHP](https://img.shields.io/badge/PHP-8-E50914?style=flat-square&logo=php&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-hors_ligne-141414?style=flat-square&logo=pwa&logoColor=white)
![Google](https://img.shields.io/badge/Connexion-Google-141414?style=flat-square&logo=google&logoColor=white)
![TMDB](https://img.shields.io/badge/TMDB-API-141414?style=flat-square&logo=themoviedatabase&logoColor=white)

[pandou.salutalex.fr](https://pandou.salutalex.fr)

</div>

---

## ✦ L'expérience

- **Films et Séries**, chacun avec sa propre liste : cherche un titre, ajoute-le à **Ma liste**
- **Pour toi** : suggestions des titres proches de ce que tu aimes, **triées par note**, badge `×N` quand plusieurs titres de ta liste les recommandent
- **À voir / Déjà vu** : classe ta liste en un geste, puis un paquet de cartes à **glisser** (J'ai aimé / Pas aimé) avec bouton Retour
- **Agenda** : les prochaines sorties de ta liste, **notifications** le jour J et ajout à Google Agenda
- **Amis** : un pseudo unique par compte, ajoutez-vous l'un l'autre pour voir vos films et séries aimés, cœur sur ceux que vous aimez tous les deux, ajout en 1 clic
- **Mes plateformes** : logos de diffusion en France sur chaque fiche, filtre « uniquement sur mes plateformes » au choix
- **Import Netflix** : ton historique CSV devient ta liste « Déjà vu »
- **Connexion Google** : liste synchronisée entre tes appareils, export et suppression de tes données à tout moment
- **Mobile d'abord** : onglets en bas, gestes de balayage, installable comme une appli, fonctionne hors ligne
- **Sur PC** : onglets en haut, **fiche au survol** des affiches (genres, note, résumé, plateformes)
- **Thème sombre** par défaut, **thème clair** au choix dans le menu du profil

## ✦ Comment ça marche

```
Navigateur ──API TMDB──▶ recherche, fiches, suggestions, plateformes
    │
    └──api.php──▶ comptes Google, listes, amis ──▶ data/ (hébergeur)
                        ▲
          tâche planifiée 9 h : notifications des sorties du jour
```

Sans connexion, la liste reste dans le navigateur. Une fois connecté, elle est synchronisée par `api.php` : les fichiers de `data/` sont nommés par empreinte, sans e-mail en clair.

## ✦ Démarrage

```powershell
Copy-Item api-config.example.php api-config.php  # ID client Google, secret, clé TMDB
node build.cjs                                   # assemble src/ en app.js
node tests/run.cjs                               # tests dans Chrome sans fenêtre
```

La clé TMDB reste sur le serveur : l'appli passe par le relais `tmdb.php`, qui n'accepte que les adresses dont elle a besoin.

## ✦ Publication

| Commande | Effet |
|---|---|
| `./deploy.sh` | Build, tests, version suivante, envoi FTPS de tout le site |
| `./deploy.sh api.php` | Seulement ces fichiers (+ `index.html`, `app.js`, `sw.js`) |
| `./deploy.sh --no-tests …` | Même chose, sans les tests |

Identifiants FTP dans `.env.deploy`. Les images (icônes, `og-image.png`) se passent explicitement en argument.

## ✦ Fichiers

| Fichier | Rôle |
|---|---|
| `src/*.js` | Code par thème : base, rendu, fiche, gestes, agenda, import, compte, notifications, amis, survol |
| `app.js` | **Généré** depuis `src/` par `node build.cjs`, ne pas modifier |
| `api.php` | Comptes, synchro, amis, notifications |
| `tmdb.php` | Relais TMDB : la clé reste sur le serveur |
| `.htaccess` | En-têtes de sécurité, fichiers privés bloqués |
| `sw.js` | Cache hors ligne et réception des notifications |
| `tests/` | `run.cjs` : l'appli dans Chrome sans fenêtre, avec un faux serveur ; `api.cjs` : le vrai `api.php` (PHP 8 requis) |

## ✦ Stack

`JavaScript` · `HTML` · `CSS` · `PHP` · `Service Worker` · `Web Push` · `Google Identity` · `API TMDB`

## ✦ Sécurité

Aucun identifiant dans le dépôt : `api-config.php`, `.env.deploy` et `data/` sont ignorés par Git. Clé TMDB uniquement côté serveur (relais `tmdb.php`). Session en cookie signé (`HttpOnly`, `Secure`), en-tête anti-CSRF sur chaque requête, « Déconnecter mes autres appareils ». En-têtes de sécurité (`.htaccess`) : HTTPS forcé (HSTS), politique de contenu (CSP), affichage dans un autre site interdit. Amis : listes visibles seulement entre amis réciproques. Ne jamais changer le `secret` après la mise en ligne : les listes existantes deviendraient introuvables.

---

<div align="center"><sub>Projet personnel · Fait par amour pour Pandou ❤️ · Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB</sub></div>
