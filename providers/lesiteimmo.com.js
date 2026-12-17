(() => {
// Fournisseur « lesiteimmo.com » (le nom du fichier = le domaine du site, sans www).
// Lit la fiche d'annonce Lesiteimmo : commune, terrain (quand la description le donne), surface habitable, DPE et GES.

const liText = el => (el?.textContent || '').replace(/\s+/g, ' ').trim()

// Lettre DPE ou GES : la case (« D », « C »…) placée juste avant le libellé « DPE » ou « GES ».
const liLetter = (doc, label) => {
  const title = [...doc.querySelectorAll('div')].find(d => d.children.length === 0 && liText(d) === label)
  const v = liText(title?.parentElement?.previousElementSibling)
  return /^[A-G]$/.test(v) ? v : undefined
}

// Données structurées de la page (type Accommodation : adresse et surface habitable).
const liAccommodation = doc => [...doc.querySelectorAll('script[type="application/ld+json"]')]
  .map(s => { try { return JSON.parse(s.textContent) } catch (e) { return null } })
  .find(j => j?.['@type'] === 'Accommodation' && j.address) || null

window.adresseCacheeProvider = {
  name: 'Lesiteimmo',
  read(doc) {
    const fields = {}
    const acc = liAccommodation(doc)

    // Commune : « Bollène (84500) » sous le titre « Localisation », sinon les données structurées de la page.
    let loc = liText(doc.querySelector('#location-title')?.nextElementSibling).match(/^(.+?)\s*\((\d{5})\)/)
    if (!loc && acc?.address?.addressLocality && acc.address.postalCode) {
      loc = [null, acc.address.addressLocality, acc.address.postalCode]
    }
    if (loc) fields.cityText = `${loc[1]} ${loc[2]}`

    // Surface habitable : données structurées (floorSize), en m²
    const hab = Number(acc?.floorSize?.value)
    if (Number.isFinite(hab) && hab > 0) fields.houseSurface = String(hab)

    // Surface du terrain : la description indique « parcelle de N m² » ou « terrain de N m² ».
    // On ne lit que la description pour ne pas confondre avec les autres annonces de la page.
    const description = liText(doc.querySelector('#description-title')?.parentElement)
    const terrain = description.match(/\b(?:terrain|parcelle)\b[^.]{0,40}?(\d[\d\s.]*)\s*m\s*[²2]/i)
    if (terrain) {
      const surface = terrain[1].replace(/\D/g, '')
      if (surface) fields.surface = surface
    }

    // DPE et GES : la lettre affichée dans le bloc « Performance énergétique ».
    fields.energyClass = liLetter(doc, 'DPE')
    fields.emissionsClass = liLetter(doc, 'GES')

    for (const k of Object.keys(fields)) if (fields[k] === undefined) delete fields[k]
    return fields
  },
}
})()
