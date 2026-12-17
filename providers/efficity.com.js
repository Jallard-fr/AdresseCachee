(() => {
// Fournisseur « efficity.com » (le nom du fichier = le domaine du site, sans www).
// Lit la fiche d'annonce efficity : commune, terrain (quand l'annonce le donne dans le texte), DPE et GES.

const efText = el => (el?.textContent || '').replace(/\s+/g, ' ').trim()

// Lettre marquée comme active dans un bloc (classe « active » sur le conteneur de la lettre).
const efActiveLetter = root => {
  const v = efText(root?.querySelector('.active .dpe-item'))
  return /^[A-G]$/.test(v) ? v : undefined
}

window.adresseCacheeProvider = {
  name: 'efficity',
  read(doc) {
    const fields = {}

    // Commune : « Pierrelatte (26700) » sous le titre de la fiche
    const loc = efText(doc.querySelector('.program-details-location')).match(/^(.+?)\s*\((\d{5})\)/)
    if (loc) fields.cityText = `${loc[1]} ${loc[2]}`

    // Surface du terrain : efficity ne l'affiche pas dans une case dédiée, seulement dans le texte.
    // On ne prend que « terrain » ou « parcelle » suivi d'une surface, pour ne pas confondre avec la surface habitable.
    const description = efText(doc.querySelector('#default-presentation')) + ' ' + efText(doc.querySelector('.moar-content'))
    const terrain = description.match(/\b(?:terrain|parcelle)\b[^.]{0,40}?(\d[\d\s.]*)\s*m\s*[²2]/i)
    if (terrain) {
      const surface = terrain[1].replace(/\D/g, '')
      if (surface) fields.surface = surface
    }

    // DPE et GES : seulement le bloc détaillé « Classe énergie » / « Classe climat »,
    // pas le bilan global, pour lire la lettre réellement affichée pour chaque indice.
    const dpe = doc.querySelector('.dpe-wrapper')
    fields.energyClass = efActiveLetter(dpe?.querySelector('.energy-class-container'))
    fields.emissionsClass = efActiveLetter(dpe?.querySelector('.climate-class-container'))

    // Surface habitable : dans le titre « Maison 6 pièces - 212 m² »
    const hab = efText(doc.querySelector('.program-details-title')).match(/(\d[\d\s]*)\s*m\s*[²2]/)
    if (hab) { const s = hab[1].replace(/\D/g, ''); if (s) fields.houseSurface = s }

    for (const k of Object.keys(fields)) if (fields[k] === undefined) delete fields[k]
    return fields
  },
}
})()
