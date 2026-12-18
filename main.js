// Adresse Cachée — carte Leaflet (sans clé API). Données : data.js (IndexedDB), combinaisons : groups.js.
const $ = id => document.getElementById(id)
const cityInput = $('city'), citySuggest = $('city-suggest')
const surfaceInput = $('surface'), terrainToleranceInput = $('terrain-tolerance'), maxGroupInput = $('max-group')
const houseSurfaceInput = $('house-surface'), houseToleranceInput = $('house-tolerance')
const energyClassInput = $('energy-class'), emissionsClassInput = $('emissions-class')
const yearMinInput = $('year-min'), yearMaxInput = $('year-max'), dateFromInput = $('date-from'), dateToInput = $('date-to')
const houseTableWrap = $('house-table-wrap'), houseTable = $('house-table')
const resultsDiv = $('results'), countSpan = $('count'), statusDiv = $('status'), openExternalA = $('open-external')
const choicesRow = $('choices-row'), choicesSelect = $('choices')
const modeTabs = document.querySelectorAll('#mode-tabs .tab')

const map = L.map('map', { zoomControl: true }).setView([44.35, 4.77], 13)
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' })
const ortho = L.tileLayer('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', { maxZoom: 19, attribution: '© IGN' })
ortho.addTo(map)
L.control.layers({ 'Photo aérienne (IGN)': ortho, 'Plan (OpenStreetMap)': osm }, null, { position: 'bottomright' }).addTo(map)
const parcelLayer = L.layerGroup().addTo(map)
const dpeLayer = L.layerGroup().addTo(map)

const setStatus = t => { statusDiv.textContent = t || '' }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

let mode = 'dpe'       // 'dpe' | 'terrain' | 'both'
let chosen = null      // entrée d'annuaire de la commune choisie
let choices = []       // [{ids, features, total, names}] : combinaisons de parcelles
let current = 0
let houses = []        // [{feature, surface, delta, groups, parcelName}]
let houseMarkers = []  // marqueurs Leaflet, dans le même ordre que houses
let houseCurrent = 0

// ---------- Onglets ----------
function applyMode(m) {
  mode = m
  modeTabs.forEach(b => b.classList.toggle('active', b.dataset.mode === m))
  document.querySelectorAll('[data-modes]').forEach(el => {
    el.style.display = el.dataset.modes.split(' ').includes(m) ? '' : 'none'
  })
}
modeTabs.forEach(b => b.addEventListener('click', () => { applyMode(b.dataset.mode); clearAll(); setStatus('') }))

// ---------- Commune : saisie libre (nom ou code postal) ----------
function resolveCommune(text) {
  const t = text.trim()
  if (!t) return null
  const hits = searchCommunes(t)
  return hits.find(c => normText(c.n) === normText(t) || c.p.includes(t)) || hits[0] || null
}

cityInput.addEventListener('input', () => {
  chosen = null
  citySuggest.textContent = ''
  searchCommunes(cityInput.value).forEach(c => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sugg'
    b.textContent = communeLabel(c)
    b.addEventListener('click', () => { chosen = c; cityInput.value = communeLabel(c); citySuggest.textContent = ''; surfaceInput.focus() })
    citySuggest.appendChild(b)
  })
})

// ---------- Parcelles ----------
const parcelName = f => `${f.properties.section} ${f.properties.numero}`

// Point d'étiquette : moyenne des sommets du premier anneau, placé au-dessus de la zone.
function labelPoint(f) {
  const g = f.geometry
  const ring = g.type === 'MultiPolygon' ? g.coordinates[0][0] : g.coordinates[0]
  const pts = ring.slice(0, -1)
  const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length
  return L.latLng(lat, lon)
}

function showChoice(i) {
  if (!choices.length) return
  current = (i + choices.length) % choices.length
  const ch = choices[current]
  parcelLayer.clearLayers()
  L.geoJSON({ type: 'FeatureCollection', features: ch.features }, {
    style: { color: 'red', weight: 3, fillColor: 'white', fillOpacity: 0.3 },
    interactive: false,
  }).addTo(parcelLayer)
  ch.features.forEach(f => L.marker(labelPoint(f), {
    interactive: false,
    icon: L.divIcon({ className: 'parcel-label', html: esc(parcelName(f)), iconSize: null }),
  }).addTo(parcelLayer))
  countSpan.textContent = `${current + 1}/${choices.length}`
  choicesSelect.value = String(current)
  const b = boundsOf([ch.features])
  map.fitBounds(b, { maxZoom: 19 })
  openExternalA.href = `https://www.google.com/maps?q=${b.getCenter().lat},${b.getCenter().lng}&t=k`
}

function boundsOf(parcelles) {
  const b = L.latLngBounds([])
  parcelles.flat().forEach(p => (p.geometry.type === 'MultiPolygon' ? p.geometry.coordinates.flat() : p.geometry.coordinates).forEach(ring => ring.forEach(pt => b.extend([pt[1], pt[0]]))))
  return b
}

function propsHtml(p) {
  return '<div class="popup"><ul>' + Object.entries(p).map(([k, v]) => `<li><strong>${esc(k)}</strong> : ${esc(v ?? '')}</li>`).join('') + '</ul></div>'
}

function renderChoices() {
  choicesSelect.textContent = ''
  choices.forEach((ch, i) => {
    const o = new Option(`${ch.features.length} parcelle${ch.features.length > 1 ? 's' : ''} · ${ch.total} m² : ${ch.names}`, String(i))
    choicesSelect.add(o)
  })
  choicesRow.style.display = choices.length ? '' : 'none'
  syncResults()
}

choicesSelect.addEventListener('change', () => showChoice(Number(choicesSelect.value)))

// Combinaisons de parcelles dont la surface totale est dans la tolérance (±tol %).
function terrainChoices(data, surface, tolPct, maxN) {
  const min = Math.ceil(surface * (1 - tolPct / 100)), max = Math.floor(surface * (1 + tolPct / 100))
  const found = findParcelChoices(data.graph, min, max, maxN, surface)
  const list = found.map(({ ids, total }) => {
    const features = ids.map(i => data.parcelles[i])
    return { ids, features, total, names: features.map(parcelName).join(' + ') }
  })
  return { min, max, list }
}

// ---------- Géométrie : maison dans une parcelle ----------
const polysOf = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []

function bboxOf(f) {
  const b = [Infinity, Infinity, -Infinity, -Infinity]
  polysOf(f.geometry).forEach(poly => poly[0].forEach(([x, y]) => {
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y
  }))
  return b
}

function inRing(pt, ring) {
  const [x, y] = pt
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// Indices des parcelles de la commune qui contiennent le point [lon, lat].
function parcelIndicesAt(pt, data) {
  if (!data.bboxes) data.bboxes = data.parcelles.map(bboxOf)
  const out = []
  data.parcelles.forEach((f, i) => {
    const b = data.bboxes[i]
    if (pt[0] < b[0] || pt[0] > b[2] || pt[1] < b[1] || pt[1] > b[3]) return
    if (polysOf(f.geometry).some(poly => inRing(pt, poly[0]))) out.push(i)
  })
  return out
}

// ---------- Maisons (registre DPE) ----------
const dpeFilterActive = () => !!(energyClassInput.value || emissionsClassInput.value || yearMinInput.value || yearMaxInput.value || dateFromInput.value || dateToInput.value)

// Maisons du registre DPE qui passent les filtres DPE, GES, année de construction et date du DPE.
// Année vide : le DPE reste dans les résultats. Date vide quand une plage est saisie : le DPE est écarté.
function dpeCandidates(data) {
  const yMin = yearMinInput.valueAsNumber, yMax = yearMaxInput.valueAsNumber
  const from = dateFromInput.value, to = dateToInput.value
  return (data.dpe || []).filter(f => {
    const p = f.properties
    if (energyClassInput.value && p.Etiquette_DPE !== energyClassInput.value) return false
    if (emissionsClassInput.value && p.Etiquette_GES !== emissionsClassInput.value) return false
    const yRaw = p['Année_construction']
    if (yRaw !== undefined && yRaw !== null && yRaw !== '' && Number.isFinite(Number(yRaw))) {
      const y = Number(yRaw)
      if (Number.isFinite(yMin) && y < yMin) return false
      if (Number.isFinite(yMax) && y > yMax) return false
    }
    if (from || to) {
      const d = String(p['Date_établissement_DPE'] ?? '').slice(0, 10)
      if (!d) return false
      if (from && d < from) return false
      if (to && d > to) return false
    }
    return true
  })
}

// Garde les maisons dont la surface habitable est à ±tol % de la surface visée (sans cible : toutes).
function houseFilter(features, target, tolPct) {
  const out = []
  features.forEach(f => {
    const s = Number(f.properties.Surface_habitable_logement)
    if (!target) { out.push({ feature: f, surface: Number.isFinite(s) ? s : '—', delta: 0 }); return }
    if (!Number.isFinite(s)) return
    const d = (s - target) / target * 100
    if (Math.abs(d) > tolPct + 1e-9) return
    out.push({ feature: f, surface: s, delta: d })
  })
  return out
}

function clearHouses() {
  houses = []; houseMarkers = []; houseCurrent = 0
  dpeLayer.clearLayers()
  houseTable.textContent = ''
  houseTableWrap.style.display = 'none'
  syncResults()
}

function clearAll() {
  parcelLayer.clearLayers()
  choices = []; current = 0; renderChoices()
  clearHouses()
}

// Affiche les maisons (marqueurs bleus, tableau) et ouvre la première.
function placeHouses(list) {
  list.sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))
  houses = list.map(h => ({ groups: [], parcelName: '', ...h }))
  houseMarkers = houses.map((h, i) => {
    const [lon, lat] = h.feature.geometry.coordinates
    const mk = L.circleMarker([lat, lon], { radius: 7, color: '#0050ff', weight: 2, fillColor: '#4d8bff', fillOpacity: 0.8 })
      .bindPopup(propsHtml(h.feature.properties)).addTo(dpeLayer)
    mk.on('click', () => showHouse(i))
    return mk
  })
  renderHouses()
  if (houses.length) showHouse(0)
}

function showHouse(i) {
  if (!houses.length) return
  houseCurrent = (i + houses.length) % houses.length
  houseMarkers.forEach((m, k) => m.setStyle(k === houseCurrent
    ? { color: '#ff0000', fillColor: '#ff6b6b' } : { color: '#0050ff', fillColor: '#4d8bff' }))
  const h = houses[houseCurrent]
  if (h.groups.length) showChoice(h.groups[0])   // mode « les 2 » : affiche le regroupement qui contient la maison
  const m = houseMarkers[houseCurrent]
  map.setView(m.getLatLng(), Math.max(map.getZoom(), 17))
  m.openPopup()
  countSpan.textContent = `${houseCurrent + 1}/${houses.length}`
  const rows = houseTable.querySelectorAll('tbody tr')
  rows.forEach((tr, k) => tr.classList.toggle('active', k === houseCurrent))
  rows[houseCurrent]?.scrollIntoView({ block: 'nearest' })
}

function renderHouses() {
  houseTable.textContent = ''
  const head = houseTable.createTHead().insertRow()
  ;['#', 'Adresse', 'Surface hab. (m²)', 'Écart', 'DPE', 'GES', 'Année', 'Parcelle'].forEach(t => {
    const th = document.createElement('th'); th.textContent = t; head.appendChild(th)
  })
  const body = houseTable.createTBody()
  houses.forEach((h, i) => {
    const p = h.feature.properties
    const tr = body.insertRow()
    tr.addEventListener('click', () => showHouse(i))
    const cells = [i + 1, p['Adresse_(BAN)'] || p['Adresse_brute'] || '—', h.surface,
      h.delta === 0 && h.surface === '—' ? '—' : `${h.delta > 0 ? '+' : ''}${h.delta.toFixed(1)} %`,
      p.Etiquette_DPE || '—', p.Etiquette_GES || '—', p['Année_construction'] || '—', h.parcelName || '—']
    cells.forEach(c => { tr.insertCell().textContent = String(c) })
  })
  houseTableWrap.style.display = houses.length ? '' : 'none'
  syncResults()
}

function syncResults() {
  resultsDiv.style.display = (choices.length || houses.length) ? 'flex' : 'none'
}

function step(d) {
  if (houses.length) showHouse(houseCurrent + d)
  else if (choices.length) showChoice(current + d)
}

$('next').addEventListener('click', () => step(1))
$('previous').addEventListener('click', () => step(-1))
document.addEventListener('keydown', e => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1) }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1) }
})

// ---------- Recherche ----------
const tick = () => new Promise(r => setTimeout(r, 20))

async function searchTerrain(data, surface) {
  const tol = Number(terrainToleranceInput.value)
  setStatus('Recherche des combinaisons de parcelles…'); await tick()
  const t = terrainChoices(data, surface, tol, Number(maxGroupInput.value) || 2)
  choices = t.list; renderChoices()
  if (choices.length) {
    showChoice(0)
    setStatus(`${choices.length} combinaison(s) entre ${t.min} et ${t.max} m² (±${tol} %)${choices.length >= 300 ? ', liste limitée à 300' : ''}.`)
  } else {
    setStatus(`Aucune parcelle ni regroupement entre ${t.min} et ${t.max} m² dans ${data.label}.`)
  }
}

function searchDpe(data, target) {
  const tol = Number(houseToleranceInput.value)
  const list = houseFilter(dpeCandidates(data), target, tol)
  placeHouses(list)
  let msg = target
    ? (houses.length ? `${houses.length} maison(s) à ±${tol} % de ${target} m².` : `Aucune maison à ±${tol} % de ${target} m² dans ${data.label}.`)
    : `${houses.length} maison(s) avec DPE correspondant(s).`
  if (data.dpeError) msg += ` DPE indisponible (${data.dpeError}).`
  setStatus(msg)
}

// Maisons dans un regroupement de parcelles correspondant au terrain.
async function searchBoth(data, surface, target) {
  const tol = Number(terrainToleranceInput.value), htol = Number(houseToleranceInput.value)
  setStatus('Recherche des regroupements de parcelles…'); await tick()
  const t = terrainChoices(data, surface, tol, Number(maxGroupInput.value) || 2)
  choices = t.list; renderChoices()
  const byParcel = new Map()
  choices.forEach((ch, c) => ch.ids.forEach(i => { if (!byParcel.has(i)) byParcel.set(i, []); byParcel.get(i).push(c) }))
  const kept = []
  houseFilter(dpeCandidates(data), target, htol).forEach(h => {
    const [lon, lat] = h.feature.geometry.coordinates
    const idx = parcelIndicesAt([lon, lat], data)
    const groups = [...new Set(idx.flatMap(i => byParcel.get(i) || []))]
    if (!groups.length) return
    h.groups = groups
    h.parcelName = parcelName(data.parcelles[idx.find(i => byParcel.has(i))])
    kept.push(h)
  })
  placeHouses(kept)
  if (!choices.length) {
    setStatus(`Aucun regroupement entre ${t.min} et ${t.max} m² dans ${data.label}.`)
  } else {
    setStatus(`${houses.length} maison(s) à ±${htol} % de ${target} m², sur un regroupement de ${t.min} à ${t.max} m² (±${tol} %).`)
  }
}

async function search() {
  if (!chosen) chosen = resolveCommune(cityInput.value)
  if (!chosen) { setStatus('Choisis une commune dans la liste (nom ou code postal).'); return }
  clearAll()
  const surface = surfaceInput.valueAsNumber, hasSurface = Number.isFinite(surface) && surface > 0
  const houseSurface = houseSurfaceInput.valueAsNumber, hasHouse = Number.isFinite(houseSurface) && houseSurface > 0
  if (mode === 'terrain' && !hasSurface) { setStatus('Indique la surface de la parcelle (m²).'); return }
  if (mode === 'both' && (!hasSurface || !hasHouse)) { setStatus('Indique la surface de la parcelle et celle de la maison.'); return }
  if (mode === 'dpe' && !hasHouse && !dpeFilterActive()) { setStatus('Indique la surface de la maison, une étiquette DPE / GES, une année ou une date.'); return }
  let data
  try {
    data = await getCommune(chosen.c, setStatus)
  } catch (e) {
    setStatus('Téléchargement impossible : ' + e.message); return
  }
  if (mode === 'terrain') return searchTerrain(data, surface)
  if (mode === 'both') return searchBoth(data, surface, houseSurface)
  return searchDpe(data, hasHouse ? houseSurface : null)
}

$('controls-toggle').addEventListener('click', () => {
  const c = $('controls').classList.toggle('collapsed')
  $('controls-toggle').textContent = c ? '▴ Formulaire' : '▾ Réduire'
  setTimeout(() => map.invalidateSize(), 50)
})
window.addEventListener('resize', () => map.invalidateSize())

$('help-btn').addEventListener('click', () => { $('help').hidden = false })
$('help-close').addEventListener('click', () => { $('help').hidden = true })
$('help').addEventListener('click', e => { if (e.target === $('help')) $('help').hidden = true })
for (const id of ['donate', 'donate-form', 'help-donate', 'help-donate-bottom']) $(id).addEventListener('click', () => openDonate(setStatus))

document.querySelector('form').addEventListener('submit', e => { e.preventDefault(); search() })
// Tout changement de réglage relance la recherche, dès qu'une commune est choisie.
document.querySelector('form').addEventListener('change', e => { if (e.target !== cityInput && chosen) search() })

// Bornes du sélecteur de date : du 1er juillet 2013 à aujourd'hui.
const todayIso = new Date().toISOString().slice(0, 10)
dateFromInput.min = dateToInput.min = '2013-07-01'
dateFromInput.max = dateToInput.max = todayIso

// Reçoit les infos de l'annonce depuis le content script (page parente).
window.addEventListener('message', event => {
  if (event.source !== window.parent) return
  const m = event.data
  if (!m || m.source !== 'adresse-cachee') return
  // Nouvelle annonce : on efface les valeurs et les résultats de la précédente.
  chosen = null
  clearAll()
  parcelLayer.clearLayers(); dpeLayer.clearLayers()
  cityInput.value = ''
  surfaceInput.value = m.surface || ''
  houseSurfaceInput.value = m.houseSurface || ''
  energyClassInput.value = m.energyClass || ''
  emissionsClassInput.value = m.emissionsClass || ''
  if (m.cityText) {
    // Le nom de commune (mots entiers) prime. Le code postal ne sert que s'il désigne une seule commune.
    const t = ' ' + normText(m.cityText) + ' '
    const byName = directory.filter(c => t.includes(' ' + c.k + ' ')).sort((a, b) => b.k.length - a.k.length)
    const cps = t.match(/ \d{5} /g)?.map(s => s.trim()) || []
    const byCp = byName.length ? [] : directory.filter(c => c.p.some(p => cps.includes(p)))
    const hit = byName[0] || (byCp.length === 1 ? byCp[0] : null)
    if (hit) { chosen = hit; cityInput.value = communeLabel(hit) }
    else if (byCp.length > 1) setStatus('Plusieurs communes ont ce code postal : choisissez la bonne dans la liste.')
    else setStatus('Commune de l\'annonce non reconnue : saisissez-la dans la liste.')
  }
})

applyMode('dpe')
;(async () => {
  try {
    await loadDirectory(setStatus)
    setStatus('')
  } catch (e) {
    setStatus('Liste des communes indisponible : ' + e.message)
  }
  surfaceInput.focus()
  window.parent.postMessage({ source: 'adresse-cachee', type: 'ready' }, '*')
})()
