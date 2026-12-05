// MODÈLE pour ajouter un site d'annonces.
//
// 1. Copie ce fichier dans le dossier « providers » et renomme-le avec le domaine du site
//    (sans « www. ») suivi de .js : par exemple  exemple-annonces.fr.js  pour www.exemple-annonces.fr
//    (un nom commençant par « _ » n'est jamais chargé : ce modèle ne sert qu'à copier).
// 2. Remplace les sélecteurs ci-dessous par ceux du site. Un champ absent ou vide est simplement ignoré.
// 3. Recharge l'extension dans chrome://extensions, puis clique sur l'icône sur une annonce.
//
// Champs possibles :
//   cityText       : commune et code postal, par ex. « Pierrelatte 26700 » ou « 26700 »
//   surface        : surface du terrain en m², chiffres seuls, par ex. « 2025 »
//   energyClass    : étiquette DPE, une lettre de A à G
//   emissionsClass : étiquette GES, une lettre de A à G
window.adresseCacheeProvider = {
  name: 'Modèle',
  read(doc) {
    return {
      cityText: doc.querySelector('.exemple-ville')?.textContent,
      surface: doc.querySelector('.exemple-terrain')?.textContent?.match(/\d+/)?.[0],
      energyClass: doc.querySelector('.exemple-dpe')?.textContent?.trim(),
      emissionsClass: doc.querySelector('.exemple-ges')?.textContent?.trim(),
    }
  },
}
