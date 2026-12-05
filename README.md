# AdresseCachée
Extension Chrome gratuite : retrouve l'adresse d'une maison ou d'un terrain en vente, cachée dans l'annonce, grâce à la surface et au DPE. Compare les prix, évite les visites inutiles et négocie mieux, en connaissance de cause. Fonctionne sur les principaux sites d'annonces.

☕ [Offrir un café](https://buymeacoffee.com/jallard)

## Installation

### Depuis le dépôt
1. Télécharge le dépôt : bouton « Code » → « Download ZIP », puis décompresse le fichier.
2. Ouvre Chrome et va sur `chrome://extensions`.
3. Active le « Mode développeur » (interrupteur en haut à droite).
4. Clique sur « Charger l'extension non empaquetée » et choisis le dossier décompressé (celui qui contient `manifest.json`).
5. Épingle l'icône Adresse Cachée dans la barre d'outils pour la retrouver facilement.

Aucun réglage préalable : à la première recherche, les données de la commune sont téléchargées automatiquement.

### Mettre à jour
Télécharge à nouveau le dépôt, remplace le dossier, puis clique sur le bouton de rechargement de l'extension dans `chrome://extensions`.

## Utilisation
1. Ouvre la page d'une annonce sur un site compatible.
2. Clique sur l'icône Adresse Cachée. Un panneau s'ouvre à droite, la page se décale vers la gauche.
3. Vérifie la commune, la surface du terrain et, si l'annonce les indique, les lettres DPE et GES. Les champs sont préremplis quand le site est reconnu.
4. Clique sur « Chercher ». La carte affiche les parcelles de la taille demandée, numérotées, et les maisons correspondant au DPE choisi.
5. Dans la liste « Choix trouvés », choisis une combinaison de parcelles voisines : seules ses parcelles sont étiquetées sur la carte.

### Réglages
- **Largeur** : glisse le bord gauche du panneau. La largeur est mémorisée.
- **Masquer** : la languette `‹ / ›`, ou un nouveau clic sur l'icône.
- **Tolérance ±5 %** : élargit la recherche si la surface de l'annonce est un peu inexacte.
- **Nombre de parcelles** : de 1 à 5 parcelles voisines.
- **Sans DPE ni GES** : si aucune lettre n'est choisie, la recherche se fait sur la surface seule.

### Changer d'annonce
Quand tu passes à une autre annonce sans recharger la page, le panneau se met à jour tout seul : les anciennes valeurs et parcelles sont effacées.

### Communes
Tu peux saisir un nom ou un code postal. Les données d'une commune sont gardées dans le navigateur et mises à jour au plus tard tous les 2 jours, à la recherche suivante. La liste des communes suit la même règle.

## Pour quels biens ?
Maisons (maison, villa, mas, ferme, propriété) et terrains, dès que l'annonce indique la surface du terrain. L'outil ne convient pas aux appartements.

## Sites compatibles
Leboncoin, Bien'ici, SeLoger, PAP et Notaires (immobilier.notaires.fr). Chaque site a son fichier dans `providers/`.

## Ajouter un site (sans toucher au reste du code)
Le nom du fichier est le domaine du site, sans « www. », suivi de `.js` : `leboncoin.fr.js` pour www.leboncoin.fr, `pap.fr.js` pour www.pap.fr.

1. Copie `providers/_modele.js` et renomme la copie avec le domaine du site (par exemple `exemple.fr.js`).
2. Remplace les sélecteurs (les `querySelector`) par ceux de la page du site. Un champ introuvable est simplement ignoré.
3. Recharge l'extension dans `chrome://extensions`, puis clique sur l'icône sur une annonce du site.

Le fichier `_modele.js` n'est jamais chargé : il ne sert qu'à être copié.

## Mode débogage
Quand l'outil ne lit pas une annonce :
1. Coche « Mode débogage » sous le formulaire.
2. Clique sur l'icône sur l'annonce : le panneau affiche ce qui a été lu et ce qui manque.
3. Clique sur « Copier le diagnostic » et envoie ce texte pour corriger le fournisseur du site.

Les numéros de téléphone et les adresses e-mail sont masqués dans ce texte. Le bloc de diagnostic n'apparaît que lorsque le mode débogage est actif.

## Confidentialité
Aucune donnée personnelle n'est envoyée. Le contenu des annonces reste dans ton navigateur. Seuls des téléchargements de données publiques (parcelles, DPE, communes) sont effectués.

## Structure du projet
- `manifest.json`, `background.js`, `content-script.js` : l'extension et son injection dans les pages.
- `index.html`, `main.js`, `style.css` : le panneau et la carte.
- `data.js`, `store.js`, `groups.js` : téléchargement, mémorisation et combinaisons de parcelles.
- `providers/` : un fichier par site d'annonces.
- `leaflet/` : la bibliothèque de carte (sa licence est incluse).

## Soutenir le projet
Cet outil est gratuit et développé sur mon temps libre. Si il t'a aidé à trouver ta maison, tu peux offrir un café : [buymeacoffee.com/jallard](https://buymeacoffee.com/jallard). Merci pour ton soutien !

## Licence
MIT : voir le fichier [LICENSE](LICENSE).
