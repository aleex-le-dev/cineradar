<?php
// Copie ce fichier en "api-config.php" (ignoré par git) et remplis-le.
return [
    // Google Cloud Console > API et services > Identifiants > ID client OAuth (application Web)
    // Origine JavaScript autorisée : https://pandou.salutalex.fr
    'google_client_id' => 'XXXXXXXX.apps.googleusercontent.com',

    // Longue chaîne aléatoire (64 caractères) : signe les sessions et anonymise les fichiers de données.
    // Ne la change pas après la mise en ligne, sinon les listes existantes deviennent introuvables.
    'secret' => '',

    // Clé TMDB (v3) ou jeton de lecture (v4) : https://www.themoviedb.org/settings/api
    // Elle reste sur le serveur : l'appli passe par tmdb.php.
    'tmdb_key' => '',
];
