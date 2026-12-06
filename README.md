# 🎄 Cadeaux de Noël

Petite page pour savoir qui offre à qui dans la famille (cadeaux communs compris) et vérifier que tout le monde a au moins un cadeau. Les cadeaux eux-mêmes ne sont pas listés, pour garder la surprise.

- Ajouter ou retirer des membres de la famille
- Ajouter un cadeau : une ou plusieurs personnes qui offrent → une personne qui reçoit
- Mode « Je suis… » : cache les cadeaux qu'on va recevoir
- Sauvegarde en direct dans Firebase Realtime Database (projet `xmas-family`, chemin `/noel`) : tout le monde voit la même liste
- Sans base (`DB_URL` vide dans `app.js`) : sauvegarde dans le navigateur + lien à partager

Mise en ligne : Settings → Pages → Deploy from branch → `main` / `(root)`.
