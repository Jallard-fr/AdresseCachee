(() => {
// Fournisseur « seloger.com » (le nom du fichier = le domaine du site).
// Les données sont lues dans le HTML embarqué de la page (fonction pure, testable hors navigateur).
window.adresseCacheeProvider = {
  name: 'SeLoger',
  read(doc) {
    return extractSeLogerFields(doc.documentElement.outerHTML)
  },
}

function extractSeLogerFields(rawHtml) {
  const html = rawHtml.replace(/\\"/g, '"')
  const out = {}

  // Terrain : « 2025 m² de terrain » (aperçu) ou « Terrain de 2025m² » (description)
  const terrain = html.match(/(\d[\d\s]*)\s*m²\s*de terrain/i) || html.match(/Terrain de\s*(\d[\d\s]*)\s*m²/i)
  if (terrain) out.surface = terrain[1].replace(/\s/g, '')

  // Commune : « "city":"Pierrelatte","zipCode":"26700" » dans la section localisation
  const loc = html.match(/"city":"([^"]+)"\s*,\s*"zipCode":"(\d{5})"/)
  if (loc) out.cityText = `${loc[1]} ${loc[2]}`
  else {
    const title = html.match(/<title>[^<]*?(?:\(|\s)(\d{5})\)?<\/title>/)
    if (title) out.cityText = title[1]
  }

  // Étiquettes : on lit la « efficiencyClass » qui précède chaque nom d'échelle
  const ratingBefore = namePattern => {
    const m = html.match(namePattern)
    if (!m) return undefined
    const before = html.slice(0, m.index)
    const all = [...before.matchAll(/"efficiencyClass":\{"index":\d+,"rating":"([A-G])"\}/g)]
    return all.length ? all[all.length - 1][1] : undefined
  }
  out.energyClass = ratingBefore(/"name":"Diagnostic de performance énergétique \(DPE\)"/)
    ?? ratingBefore(/Diagnostic de performance énergétique \(DPE\)/)
  out.emissionsClass = ratingBefore(/"name":"Indice d['’&#x27;]émission de gaz à effet de serre \(GES\)"/)
    ?? ratingBefore(/Indice d['’&#x27;]émission de gaz/)

  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return out
}
})()
