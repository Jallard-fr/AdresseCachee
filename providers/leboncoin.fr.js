(() => {
// Fournisseur « leboncoin.fr » (le nom du fichier = le domaine du site).
// Repères de la fiche : critères « criteria_item_* » (surface du terrain, DPE, GES) et
// lien de commune « /cl/ventes_immobilieres/cp_<ville>_<code postal> ».

const lbcText = el => (el?.textContent || '').replace(/\s+/g, ' ').trim()

// Lettre active d'une échelle (A à G) : c'est la lettre dont le style est agrandi (classe border-md).
const lbcActiveLetter = (doc, qaId) => {
  const block = doc.querySelector(`[data-qa-id="${qaId}"]`)
  if (!block) return undefined
  const active = block.querySelector('div[class~="border-md"]')
  const v = lbcText(active)
  return /^[A-G]$/.test(v) ? v : undefined
}

// Commune : « Cessy 01170 » (lien vers la commune, code postal à la fin)
const lbcCity = doc => {
  const a = [...doc.querySelectorAll('a[href*="/ventes_immobilieres/cp_"], a[href*="/cp_"]')]
    .map(lbcText).find(t => /\d{5}$/.test(t))
  return a || undefined
}

// Surface du terrain : « 850 m² »
const lbcLand = doc => {
  const v = doc.querySelector('[data-qa-id="criteria_item_land_plot_surface"] p[title]')?.getAttribute('title')
    || lbcText(doc.querySelector('[data-qa-id="criteria_item_land_plot_surface"] p'))
  return v?.match(/(\d[\d\s]*)\s*m²/)?.[1]?.replace(/\s/g, '')
}

window.adresseCacheeProvider = {
  name: 'Leboncoin',
  read(doc) {
    const fields = {
      cityText: lbcCity(doc),
      surface: lbcLand(doc),
      energyClass: lbcActiveLetter(doc, 'criteria_item_energy_rate'),
      emissionsClass: lbcActiveLetter(doc, 'criteria_item_ges'),
    }
    for (const k of Object.keys(fields)) if (fields[k] === undefined) delete fields[k]
    return fields
  },
  // Diagnostic : ce qui a été trouvé et où.
  debug(doc) {
    return {
      cityLinks: [...doc.querySelectorAll('a[href*="cp_"]')].map(lbcText).slice(0, 5),
      landBlock: lbcText(doc.querySelector('[data-qa-id="criteria_item_land_plot_surface"]')),
      energyBlock: lbcText(doc.querySelector('[data-qa-id="criteria_item_energy_rate"]')),
      gesBlock: lbcText(doc.querySelector('[data-qa-id="criteria_item_ges"]')),
      energyActive: lbcActiveLetter(doc, 'criteria_item_energy_rate') || null,
      gesActive: lbcActiveLetter(doc, 'criteria_item_ges') || null,
    }
  },
}
})()
