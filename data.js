// Données : annuaire des communes, parcelles et DPE, téléchargés puis gardés dans le navigateur.
// Tout est gardé dans IndexedDB (store.js) et rafraîchi au plus tard tous les 2 jours.
const CADASTRE_DATE = 'latest'
const DPE_DATASETS = ['dpe03existant', 'dpe-v2-logements-existants']
const REFRESH_MS = 2 * 24 * 3600 * 1000

async function fetchRetry(url, tries = 3) {
  let last
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status} sur ${url}`)
      return res
    } catch (e) { last = e; await new Promise(r => setTimeout(r, 1500 * (i + 1))) }
  }
  throw last
}

const fresh = rec => !!rec && Date.now() - rec.at < REFRESH_MS

// ---------- Annuaire des communes ----------
const normText = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
let directory = []          // [{c: code INSEE, n: nom, p: [codes postaux], x, y, pop, k: nom normalisé}]
const byCode = new Map()

async function downloadDirectory() {
  const arr = await (await fetchRetry('https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux,centre,population&format=json')).json()
  const list = arr.filter(c => c.centre).map(c => ({ c: c.code, n: c.nom, p: c.codesPostaux || [], x: c.centre.coordinates[0], y: c.centre.coordinates[1], pop: c.population || 0 }))
  if (list.length < 1000) throw new Error(`annuaire incomplet (${list.length} communes)`)
  return { at: Date.now(), list }
}

// Charge l'annuaire : mémoire, puis IndexedDB s'il a moins de 2 jours, sinon téléchargement.
// Si le téléchargement échoue, on garde l'ancien annuaire plutôt que rien.
async function loadDirectory(onStatus = () => {}) {
  let rec = await kv.get('directory')
  if (!fresh(rec)) {
    try {
      onStatus('Mise à jour de la liste des communes…')
      rec = await downloadDirectory()
      await kv.set('directory', rec)
    } catch (e) {
      if (!rec?.list) throw e
    }
  }
  directory = rec.list.map(c => ({ ...c, k: normText(c.n) }))
  directory.forEach(c => byCode.set(c.c, c))
}

// Saisie libre : nom de commune (partiel) ou code postal (partiel).
function searchCommunes(q) {
  q = normText(q)
  if (!q) return []
  const digits = q.replace(/ /g, '')
  let hits
  if (/^\d+$/.test(digits)) {
    hits = directory.filter(c => c.p.some(p => p.startsWith(digits)))
    hits.sort((a, b) => (b.p.includes(digits) - a.p.includes(digits)) || b.pop - a.pop)
  } else {
    hits = directory.filter(c => c.k.includes(q))
    hits.sort((a, b) => (b.k.startsWith(q) - a.k.startsWith(q)) || b.pop - a.pop)
  }
  return hits.slice(0, 12)
}

const communeLabel = c => `${c.n} (${c.p[0] ?? c.c})`

// ---------- Cadastre ----------
const ringsOf = g => g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []

function computeBbox(features) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const f of features) for (const ring of ringsOf(f.geometry)) for (const [x, y] of ring) {
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y
  }
  return [minX, minY, maxX, maxY]
}

async function downloadParcelles(code) {
  const url = `https://cadastre.data.gouv.fr/data/etalab-cadastre/${CADASTRE_DATE}/geojson/communes/${code.slice(0, 2)}/${code}/cadastre-${code}-parcelles.json.gz`
  const res = await fetchRetry(url)
  const json = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json()
  return json.features
}

// ---------- DPE ----------
const norm = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
let dpeCtx = null

function mapColumns(keys) {
  const find = re => keys.find(k => re.test(norm(k)))
  const cols = {
    insee: find(/^code_insee_ban$/), address: find(/^adresse_ban$/), rawAddress: find(/^adresse_brut/),
    surface: find(/^surface_habitable_logement$/), dpe: find(/^etiquette_dpe$/), ges: find(/^etiquette_ges$/),
    energy: find(/^conso_5_usages_par_m2/), emissions: find(/^emission_ges_5_usages_par_m2/),
    date: find(/^date_etablissement_dpe$/), year: find(/^annee_construction$/), type: find(/^type_batiment$/),
    geopoint: find(/^_?geopoint$/),
  }
  const missing = ['insee', 'dpe', 'ges', 'energy', 'emissions', 'type', 'geopoint'].filter(k => !cols[k])
  if (missing.length) throw new Error(`colonnes DPE introuvables (${missing.join(', ')}).`)
  return cols
}

async function loadDpeContext() {
  if (dpeCtx) return dpeCtx
  let last
  for (const ds of DPE_DATASETS) {
    try {
      const base = `https://data.ademe.fr/data-fair/api/v1/datasets/${ds}`
      const schema = await (await fetchRetry(`${base}/schema`, 1)).json()
      dpeCtx = { base, cols: mapColumns(schema.map(s => s.key)) }
      return dpeCtx
    } catch (e) { last = e }
  }
  throw last
}

function rowToFeature(row, c) {
  const [lat, lon] = String(row[c.geopoint] ?? '').split(',').map(Number)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  return {
    type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: {
      'Adresse_(BAN)': c.address ? row[c.address] : undefined,
      'Adresse_brute': c.rawAddress ? row[c.rawAddress] : undefined,
      'Surface_habitable_logement': c.surface ? row[c.surface] : undefined,
      'Etiquette_DPE': row[c.dpe], 'Etiquette_GES': row[c.ges],
      'Conso_5_usages_par_m²_é_primaire': row[c.energy],
      'Emission_GES_5_usages_par_m²': row[c.emissions],
      'Date_établissement_DPE': c.date ? row[c.date] : undefined,
      'Année_construction': c.year ? row[c.year] : undefined,
    },
  }
}

async function downloadDpe(code) {
  const { base, cols } = await loadDpeContext()
  const select = encodeURIComponent([...new Set(Object.values(cols).filter(Boolean))].join(',') + ',_id')
  const features = []
  let url = `${base}/lines?size=5000&select=${select}&${encodeURIComponent(cols.insee)}_eq=${code}`
  while (url) {
    const page = await (await fetchRetry(url)).json()
    for (const row of page.results) {
      if (!/maison/i.test(String(row[cols.type] ?? ''))) continue
      const f = rowToFeature(row, cols)
      if (f) features.push(f)
    }
    url = page.next
  }
  return features
}

// ---------- Communes en mémoire / IndexedDB ----------
// Enregistrement par commune : {at, label, bbox, parcelles, dpe, dpeError}
const communeMem = new Map()
const inFlight = new Map()

async function downloadCommune(code, onStatus) {
  const info = byCode.get(code)
  const label = info ? info.n : code
  onStatus(`${label} : téléchargement des parcelles…`)
  const parcelles = await downloadParcelles(code)
  let dpe = [], dpeError = null
  try {
    onStatus(`${label} : téléchargement des DPE…`)
    dpe = await downloadDpe(code)
  } catch (e) { dpeError = e.message }
  const rec = { at: Date.now(), label, bbox: computeBbox(parcelles), parcelles, dpe, dpeError }
  await kv.set('city:' + code, rec)
  return rec
}

// Renvoie les données de la commune, en les téléchargeant si absentes ou si elles ont plus de 2 jours.
async function getCommune(code, onStatus = () => {}) {
  const mem = communeMem.get(code)
  if (fresh(mem) && !mem.dpeError) return mem
  if (inFlight.has(code)) return inFlight.get(code)
  const job = (async () => {
    let rec = await kv.get('city:' + code)
    if (!fresh(rec) || rec.dpeError) rec = await downloadCommune(code, onStatus)
    if (!rec.graph) rec.graph = buildParcelGraph(rec.parcelles)
    communeMem.set(code, rec)
    return rec
  })()
  inFlight.set(code, job)
  try { return await job } finally { inFlight.delete(code) }
}
