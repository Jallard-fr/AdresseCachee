(() => {
// Fournisseur « bienici.com » (le nom du fichier = le domaine du site).
window.adresseCacheeProvider = {
  name: "Bien'ici",
  read(doc) {
    return {
      cityText: doc.querySelector('.fullAddress')?.textContent,
      surface: doc.querySelectorAll('.allDetails > div')?.[4]?.textContent?.replaceAll(' ', '')?.replace('m² de terrain', ''),
      energyClass: doc.querySelector('.dpe-line__classification > span > div')?.textContent
        ?? doc.querySelector('.energy-diagnostic__dpe .energy-diagnostic-rating__classification')?.textContent ?? undefined,
      emissionsClass: doc.querySelector('.ges-line__classification')?.textContent
        ?? doc.querySelector('.energy-diagnostic__ges .energy-diagnostic-rating__classification')?.textContent ?? undefined,
    }
  },
}
})()
