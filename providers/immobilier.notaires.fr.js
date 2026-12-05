(() => {
// Fournisseur « immobilier.notaires.fr » (le nom du fichier = le domaine du site).
// Les données de l'annonce (DPE, GES, terrain, commune) sont chargées par la page depuis son API :
// le fournisseur interroge la même API (même origine) et lit les champs d'après leur nom.

const notairesIdOf = doc => {
  const attr = doc.querySelector('[url-seo-id-annonce]')?.getAttribute('url-seo-id-annonce')
  return (attr || location.pathname.match(/(\d{4,})\/?$/)?.[1] || '').trim()
}

async function notairesFetch(doc) {
  const el = doc.querySelector('[url-service-get-detail]')
  const id = notairesIdOf(doc)
  if (!el || !id) return { url: null, status: null, json: null, error: 'API de l\'annonce introuvable dans la page' }
  const url = el.getAttribute('url-service-get-detail').replace('{id}', id)
  try {
    const res = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    if (!res.ok) return { url, status: res.status, json: null, error: 'HTTP ' + res.status }
    return { url, status: res.status, json: await res.json(), error: null }
  } catch (e) {
    return { url, status: null, json: null, error: String(e && e.message || e) }
  }
}

// Aplatit l'objet en liste {path, value} (chemins en pointillés).
function notairesEntries(obj, path = '', out = []) {
  if (obj && typeof obj === 'object') {
    for (const k of Object.keys(obj)) notairesEntries(obj[k], path ? path + '.' + k : k, out)
  } else {
    out.push({ path, value: obj })
  }
  return out
}

function notairesFields(json, doc) {
  const fields = {}
  const entries = json ? notairesEntries(json) : []
  const letter = v => typeof v === 'string' && /^[A-G]$/i.test(v.trim()) ? v.trim().toUpperCase() : undefined
  const num = v => (typeof v === 'number' || (typeof v === 'string' && /^\s*\d[\d\s]*\s*$/.test(v))) ? String(v).replace(/\s/g, '') : undefined

  // DPE : lettre dont le nom contient dpe / energie (et pas GES)
  const dpe = entries.find(e => /dpe|energ/i.test(e.path) && !/ges|emission/i.test(e.path) && letter(e.value))
    // Seconde passe : étiquette ou classe rangée sous un autre nom (etiquette, classe, performance, diagnostic)
    ?? entries.find(e => /etiquette|classe|performance|diagnostic/i.test(e.path) && !/ges|emission|gaz|chauffage/i.test(e.path) && letter(e.value))
  if (dpe) fields.energyClass = letter(dpe.value)
  // GES : lettre dont le nom contient ges / emission
  const ges = entries.find(e => /ges|emission/i.test(e.path) && letter(e.value))
  if (ges) fields.emissionsClass = letter(ges.value)
  // Terrain : nombre dont le nom contient terrain
  const terrain = entries.find(e => /terrain/i.test(e.path) && num(e.value))
  if (terrain) fields.surface = num(terrain.value)
  // Commune : ville et code postal
  const ville = entries.find(e => /ville|commune|city/i.test(e.path) && typeof e.value === 'string' && e.value.trim())
  const cp = entries.find(e => /codepostal|zipcode|postal|^cp$|\.cp$/i.test(e.path) && /^\d{5}$/.test(String(e.value)))
  if (ville || cp) fields.cityText = [ville?.value?.trim(), cp?.value].filter(Boolean).join(' ')

  // Secours : titre de la page pour la commune, texte visible pour le terrain
  if (!fields.cityText) {
    const loc = (doc.title || '').match(/([A-ZÀ-Ý][A-ZÀ-Ý' -]+?)\s+(\d{5})\b/)
    if (loc) fields.cityText = `${loc[1].trim()} ${loc[2]}`
  }
  if (!fields.surface) {
    const text = (doc.body?.innerText || '').replace(/ | /g, ' ')
    const t = text.match(/Terrain\s*:?\s*([\d ]+?)\s*m²/i) || text.match(/parcelle de\s*([\d ]+?)\s*m²/i)
    if (t) fields.surface = t[1].replace(/\s/g, '')
  }
  return fields
}

window.adresseCacheeProvider = {
  name: 'Notaires',
  async read(doc) {
    const r = await notairesFetch(doc)
    return notairesFields(r.json, doc)
  },
  // Diagnostic : structure des données de l'API (chemins et valeurs courtes, sans textes longs ni coordonnées).
  async debug(doc) {
    const r = await notairesFetch(doc)
    const entries = r.json ? notairesEntries(r.json) : []
    const short = v => {
      if (v === null || typeof v !== 'string') return v
      if (v.length > 40 || /@|\+?\d[\d .-]{7,}/.test(v)) return `[texte de ${v.length} caractères]`
      return v
    }
    return {
      apiUrl: r.url,
      status: r.status,
      error: r.error,
      topKeys: r.json && typeof r.json === 'object' ? Object.keys(r.json) : null,
      fieldCount: entries.length,
      fields: entries.slice(0, 300).map(e => ({ path: e.path, value: short(e.value) })),
    }
  },
}
})()
