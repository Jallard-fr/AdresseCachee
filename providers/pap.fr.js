(() => {
// Fournisseur « pap.fr » (le nom du fichier = le domaine du site, sans www).
// Lit la fiche d'annonce PAP : commune, terrain, DPE et GES (lettre active dans chaque bloc).

const papText = el => (el?.textContent || '').replace(/\s+/g, ' ').trim()

// Lettre marquée comme active dans un bloc (classe « active » sur le <li>).
const papActiveLetter = (doc, blockSelector) => {
  const v = papText(doc.querySelector(blockSelector + ' li.active'))
  return /^[A-G]$/i.test(v) ? v.toUpperCase() : undefined
}

// Caractéristiques de la fiche : « 7 pièces », « 5 chambres », « 238 m² », « Terrain 100 m² ».
const papTags = doc => [...doc.querySelectorAll('.item-tags li')].map(papText)

window.adresseCacheeProvider = {
  name: 'PAP',
  read(doc) {
    const fields = {}

    // Commune : « Saint-Marcel-d'Ardèche (07700) » (titre de section)
    const h2 = papText(doc.querySelector('.item-description h2'))
    const loc = h2.match(/^(.+?)\s*\((\d{5})\)/)
    if (loc) fields.cityText = `${loc[1]} ${loc[2]}`

    // Surface : celle du terrain, qui sert à chercher les parcelles
    const terrain = papTags(doc).map(t => t.match(/terrain\s*([\d\s]+?)\s*m²/i)).find(Boolean)
    if (terrain) fields.surface = terrain[1].replace(/\s/g, '')

    // Surface habitable : la caractéristique « 238 m² » (sans le mot Terrain)
    const habitable = papTags(doc).map(t => t.match(/^(\d[\d\s]*)\s*m²$/i)).find(Boolean)
    if (habitable) fields.houseSurface = habitable[1].replace(/\s/g, '')

    fields.energyClass = papActiveLetter(doc, '.energy-indice')
    fields.emissionsClass = papActiveLetter(doc, '.ges-indice')
    for (const k of Object.keys(fields)) if (fields[k] === undefined) delete fields[k]
    return fields
  },
  // Diagnostic : ce qui a été trouvé et où.
  debug(doc) {
    return {
      h2: papText(doc.querySelector('.item-description h2')),
      tags: papTags(doc),
      energyBlock: papText(doc.querySelector('.energy-indice')),
      gesBlock: papText(doc.querySelector('.ges-indice')),
      energyActive: papActiveLetter(doc, '.energy-indice') || null,
      gesActive: papActiveLetter(doc, '.ges-indice') || null,
    }
  },
}
})()
