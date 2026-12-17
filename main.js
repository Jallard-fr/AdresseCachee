// Adresse Cachée — carte Leaflet (sans clé API). Données : data.js (IndexedDB), combinaisons : groups.js.
const $ = id => document.getElementById(id)
const cityInput = $('city'), citySuggest = $('city-suggest'), surfaceInput = $('surface'), toleranceInput = $('tolerance')
const houseSurfaceInput = $('house-surface'), houseToleranceInput = $('house-tolerance')
const houseTableWrap = $('house-table-wrap'), houseTable = $('house-table')
const energyClassInput = $('energy-class'), emissionsClassInput = $('emissions-class')
const maxGroupInput = $('max-group')
const resultsDiv = $('results'), countSpan = $('count'), statusDiv = $('status'), openExternalA = $('open-external')
const choicesRow = $('choices-row'), choicesSelect = $('choices')

const map = L.map('map', { zoomControl: true }).setView([44.35, 4.77], 13)
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' })
const ortho = L.tileLayer('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', { maxZoom: 19, attribution: '© IGN' })
ortho.addTo(map)
L.control.layers({ 'Photo aérienne (IGN)': ortho, 'Plan (OpenStreetMap)': osm }, null, { position: 'bottomright' }).addTo(map)
const parcelLayer = L.layerGroup().addTo(map)
const dpeLayer = L.layerGroup().addTo(map)

const setStatus = t => { statusDiv.textContent = t || '' }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

let chosen = null      // entrée d'annuaire de la commune choisie
let choices = []       // [{features, total, names}]
let current = 0
let houses = []        // [{feature, surface, delta}] : maisons du DPE dont la surface habitable est dans la tolérance
let houseMarkers = []  // marqueurs Leaflet, dans le même ordre que houses
let houseCurrent = 0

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
// ---------- Maisons (surface habitable, registre DPE) ----------
function showHouse(i) {
  if (!houses.length) return
  houseCurrent = (i + houses.length) % houses.length
  houseMarkers.forEach((m, k) => m.setStyle(k === houseCurrent
    ? { color: '#ff0000', fillColor: '#ff6b6b' } : { color: '#0050ff', fillColor: '#4d8bff' }))
  const m = houseMarkers[houseCurrent]
  map.setView(m.getLatLng(), Math.max(map.getZoom(), 17))
  m.openPopup()
  countSpan.textContent = `${houseCurrent + 1}/${houses.length}`
  const rows = houseTable.querySelectorAll('tbody tr')
  rows.forEach((tr, k) => tr.classList.toggle('active', k === houseCurrent))
  rows[houseCurrent]?.scrollIntoView({ block: 'nearest' })
}

function clearHouses() {
  houses = []; houseMarkers = []; houseCurrent = 0
  dpeLayer.clearLayers()
  houseTable.textContent = ''
  houseTableWrap.style.display = 'none'
  syncResults()
}

function renderHouses() {
  houseTable.textContent = ''
  const head = houseTable.createTHead().insertRow()
  ;['#', 'Adresse', 'Surface hab. (m²)', 'Écart', 'DPE', 'GES', 'Année'].forEach(t => {
    const th = document.createElement('th'); th.textContent = t; head.appendChild(th)
  })
  const body = houseTable.createTBody()
  houses.forEach((h, i) => {
    const p = h.feature.properties
    const tr = body.insertRow()
    tr.addEventListener('click', () => showHouse(i))
    const cells = [i + 1, p['Adresse_(BAN)'] || p['Adresse_brute'] || '—', h.surface,
      `${h.delta > 0 ? '+' : ''}${h.delta.toFixed(1)} %`, p.Etiquette_DPE || '—', p.Etiquette_GES || '—', p['Année_construction'] || '—']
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
async function search() {
  if (!chosen) chosen = resolveCommune(cityInput.value)
  if (!chosen) { setStatus('Choisis une commune dans la liste (nom ou code postal).'); return }
  parcelLayer.clearLayers(); dpeLayer.clearLayers()
  choices = []; renderChoices()
  clearHouses()
  const surface = surfaceInput.valueAsNumber
  const hasSurface = Number.isFinite(surface) && surface > 0
  const useDpe = !!(energyClassInput.value || emissionsClassInput.value)
  const houseSurface = houseSurfaceInput.valueAsNumber
  const hasHouse = Number.isFinite(houseSurface) && houseSurface > 0
  if (!hasHouse && !hasSurface && !useDpe) { setStatus('Indique la surface de la maison, celle du terrain ou une étiquette DPE / GES.'); return }
  let data
  try {
    data = await getCommune(chosen.c, setStatus)
  } catch (e) {
    setStatus('Téléchargement impossible : ' + e.message); return
  }
  if (hasHouse) {
    // Maisons du registre DPE dont la surface habitable est dans la tolérance (±5 % ou ±10 %).
    const tol = Number(houseToleranceInput.value) / 100
    const low = houseSurface * (1 - tol), high = houseSurface * (1 + tol)
    let dpe = data.dpe || []
    if (energyClassInput.value) dpe = dpe.filter(x => x.properties.Etiquette_DPE === energyClassInput.value)
    if (emissionsClassInput.value) dpe = dpe.filter(x => x.properties.Etiquette_GES === emissionsClassInput.value)
    houses = dpe
      .map(f => ({ feature: f, surface: Number(f.properties.Surface_habitable_logement), delta: 0 }))
      .filter(h => Number.isFinite(h.surface) && h.surface >= low - 1e-9 && h.surface <= high + 1e-9)
    houses.forEach(h => { h.delta = (h.surface - houseSurface) / houseSurface * 100 })
    houses.sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))
    houses.forEach(h => {
      const [lon, lat] = h.feature.geometry.coordinates
      const mk = L.circleMarker([lat, lon], { radius: 7, color: '#0050ff', weight: 2, fillColor: '#4d8bff', fillOpacity: 0.8 })
        .bindPopup(propsHtml(h.feature.properties)).addTo(dpeLayer)
      mk.on('click', () => showHouse(houses.indexOf(h)))
      houseMarkers.push(mk)
    })
    renderHouses()
    const range = `${Math.ceil(low)} à ${Math.floor(high)} m²`
    if (houses.length) showHouse(0)
    let msg = houses.length
      ? `${houses.length} maison(s) entre ${range} (±${houseToleranceInput.value} %).`
      : `Aucune maison avec DPE entre ${range} dans ${data.label}.`
    if (data.dpeError) msg += ` DPE indisponible (${data.dpeError}).`
    setStatus(msg)
    return
  }
  const notes = []
  if (hasSurface) {
    const min = toleranceInput.checked ? Math.ceil(surface * 0.95) : surface
    const max = toleranceInput.checked ? Math.floor(surface * 1.05) : surface
    setStatus('Recherche des combinaisons de parcelles…')
    await new Promise(r => setTimeout(r, 20))
    const found = findParcelChoices(data.graph, min, max, Number(maxGroupInput.value) || 3, surface)
    choices = found.map(({ ids, total }) => {
      const features = ids.map(i => data.parcelles[i])
      return { features, total, names: features.map(parcelName).join(' + ') }
    })
    renderChoices()
    if (choices.length) {
      showChoice(0)
    } else {
      notes.push(`Aucune parcelle ni regroupement de ${min === max ? surface + ' m²' : min + ' à ' + max + ' m²'} dans ${data.label}.`)
    }
  }
  if (useDpe) {
    let dpe = data.dpe || []
    if (energyClassInput.value) dpe = dpe.filter(x => x.properties.Etiquette_DPE === energyClassInput.value)
    if (emissionsClassInput.value) dpe = dpe.filter(x => x.properties.Etiquette_GES === emissionsClassInput.value)
    dpe.forEach(f => {
      const [lon, lat] = f.geometry.coordinates
      L.circleMarker([lat, lon], { radius: 7, color: '#0050ff', weight: 2, fillColor: '#4d8bff', fillOpacity: 0.8 })
        .bindPopup(propsHtml(f.properties)).addTo(dpeLayer)
    })
    notes.push(`${dpe.length} maison(s) avec DPE correspondant(s).`)
    if (data.dpeError) notes.push(`DPE indisponible (${data.dpeError}).`)
    if (!hasSurface && dpe.length) {
      const b = L.latLngBounds(dpe.map(f => [f.geometry.coordinates[1], f.geometry.coordinates[0]]))
      map.fitBounds(b, { maxZoom: 17 })
    }
  }
  if (!hasSurface && !useDpe) map.fitBounds([[data.bbox[1], data.bbox[0]], [data.bbox[3], data.bbox[2]]])
  setStatus(notes.join(' '))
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
const rerun = () => { if (chosen && (surfaceInput.value || houseSurfaceInput.value)) search() }
maxGroupInput.addEventListener('change', rerun)
toleranceInput.addEventListener('change', rerun)
houseToleranceInput.addEventListener('change', rerun)

// Reçoit les infos de l'annonce depuis le content script (page parente).
window.addEventListener('message', event => {
  if (event.source !== window.parent) return
  const m = event.data
  if (!m || m.source !== 'adresse-cachee') return
  // Nouvelle annonce : on efface les valeurs et les parcelles de la précédente.
  chosen = null
  choices = []; renderChoices()
  clearHouses()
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
