(() => {
// Injecté dans la page de l'annonce quand on clique sur l'icône de l'extension.
// Le fichier fournisseur (providers/<domaine>.js) a déjà défini window.adresseCacheeProvider.

// Panneau ancré à droite qui POUSSE la page (largeur ajustable) au lieu de la recouvrir.
var AC_MIN_WIDTH = 280
var AC_DEFAULT_WIDTH = 520
var AC_TAB = 26
var AC_PANEL_ID = 'adresse-cachee-panel'
var AC_MESSAGE = 'adresse-cachee'
var AC_VERSION = '2.3.9'

function acDock(px) {
  const root = document.documentElement
  if (px > 0) root.style.setProperty('margin-right', px + 'px', 'important')
  else root.style.removeProperty('margin-right')
}

function acSavePrefs(prefs) {
  try { chrome.storage.local.set({ adresseCacheePanel: prefs }) } catch (e) { /* facultatif */ }
}

async function acLoadPrefs() {
  try {
    const r = await chrome.storage.local.get('adresseCacheePanel')
    return r.adresseCacheePanel ?? {}
  } catch (e) { return {} }
}

function acBuildPanel(width) {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('style', 'width: 100%; height: 100%; border: none; display: block;')
  iframe.src = chrome.runtime.getURL('index.html')
  const wrapper = document.createElement('div')
  wrapper.id = AC_PANEL_ID
  wrapper.setAttribute('style', `position: fixed; top: 0; right: 0; height: 100%; width: ${width}px; background: white; z-index: 2147483650; box-shadow: -2px 0 6px rgba(0,0,0,.25); transition: transform .2s;`)
  wrapper.appendChild(iframe)
  const handle = document.createElement('div')
  handle.title = 'Glisser pour ajuster la largeur'
  handle.setAttribute('style', 'position: absolute; top: 0; left: -4px; width: 9px; height: 100%; cursor: col-resize; background: transparent; touch-action: none;')
  wrapper.appendChild(handle)
  const tab = document.createElement('button')
  tab.setAttribute('style', `position: absolute; top: 12px; left: -${AC_TAB}px; width: ${AC_TAB}px; height: 44px; border: 0; border-radius: 6px 0 0 6px; background: white; box-shadow: -2px 1px 5px rgba(0,0,0,.3); font-size: 18px; cursor: pointer; color: #191919; padding: 0;`)
  wrapper.appendChild(tab)
  document.body.appendChild(wrapper)
  return { iframe, wrapper, handle, tab }
}

function acSetup(prefs) {
  let width = Math.min(Math.max(prefs.width ?? AC_DEFAULT_WIDTH, AC_MIN_WIDTH), Math.round(window.innerWidth * 0.8))
  let collapsed = !!prefs.collapsed
  const { iframe, wrapper, handle, tab } = acBuildPanel(width)

  const apply = () => {
    wrapper.style.width = width + 'px'
    wrapper.style.transform = collapsed ? 'translateX(100%)' : 'none'
    tab.textContent = collapsed ? '‹' : '›'
    tab.title = collapsed ? 'Afficher Adresse Cachée' : 'Masquer Adresse Cachée (la page reprend toute la largeur)'
    acDock(collapsed ? 0 : width)
    acSavePrefs({ width, collapsed })
  }
  tab.addEventListener('click', () => { collapsed = !collapsed; apply() })

  // Redimensionnement : la capture du pointeur garde les évènements même au-dessus de l'iframe.
  handle.addEventListener('pointerdown', e => {
    e.preventDefault()
    handle.setPointerCapture(e.pointerId)
    wrapper.style.transition = 'none'
    iframe.style.pointerEvents = 'none'
  })
  handle.addEventListener('pointermove', e => {
    if (!handle.hasPointerCapture(e.pointerId)) return
    width = Math.min(Math.max(window.innerWidth - e.clientX, AC_MIN_WIDTH), Math.round(window.innerWidth * 0.8))
    wrapper.style.width = width + 'px'
    acDock(width)
  })
  const stop = e => {
    if (!handle.hasPointerCapture(e.pointerId)) return
    handle.releasePointerCapture(e.pointerId)
    iframe.style.pointerEvents = 'auto'
    wrapper.style.transition = 'transform .2s'
    apply()
  }
  handle.addEventListener('pointerup', stop)
  handle.addEventListener('pointercancel', stop)

  // Fenêtre redimensionnée : on garde le panneau dans des bornes raisonnables.
  window.addEventListener('resize', () => {
    const max = Math.max(AC_MIN_WIDTH, Math.round(window.innerWidth * 0.8))
    if (width > max) { width = max; apply() }
  })

  apply()
  return iframe
}

// Envoie à l'iframe les infos scrapées dès qu'elle signale être prête (échange par postMessage).
function sendDataToIframe(iframe, data) {
  const listener = event => {
    if (event.source !== iframe.contentWindow || event.data?.source !== AC_MESSAGE || event.data.type !== 'ready') return
    iframe.contentWindow.postMessage({ source: AC_MESSAGE, ...data }, chrome.runtime.getURL('').slice(0, -1))
  }
  window.addEventListener('message', listener)
}

// Efface les coordonnées (téléphone, e-mail) avant d'afficher ou de copier un texte.
const acRedact = s => String(s)
  .replace(/(?:\+33|\b0)[\d\s.\-]{8,}\d/g, '[téléphone]')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[e-mail]')

// Textes de la page qui parlent de terrain, DPE, surface ou commune : utiles pour corriger un fournisseur.
function acSnippets() {
  const re = /terrain|m²|m2|DPE|GES|kWh|CO₂|CO2|code postal|ville|commune|localisation/i
  const out = []
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT)
  let node
  while ((node = walker.nextNode()) && out.length < 40) {
    const parent = node.parentElement
    if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(parent.tagName)) continue
    const text = node.textContent.replace(/\s+/g, ' ').trim()
    if (text.length < 3 || text.length > 160 || !re.test(text)) continue
    const entry = acRedact(text)
    if (!out.includes(entry)) out.push(entry)
  }
  return out
}

// Lit l'annonce avec le fournisseur du site et prépare le diagnostic.
async function acRead() {
  const provider = window.adresseCacheeProvider || null
  let fields = {}, error = null, providerDebug = null
  if (provider) {
    try { fields = (await provider.read(document)) || {} } catch (e) { error = String(e && e.message || e) }
    if (typeof provider.debug === 'function') {
      try { providerDebug = await provider.debug(document) } catch (e) { providerDebug = { error: String(e && e.message || e) } }
    }
  }
  for (const k of Object.keys(fields)) {
    if (fields[k] === undefined || fields[k] === null || fields[k] === '') delete fields[k]
    else fields[k] = acRedact(fields[k]).trim()
  }
  const missing = ['cityText', 'surface', 'energyClass', 'emissionsClass'].filter(k => !fields[k])
  const diagnostic = {
    version: AC_VERSION,
    page: location.origin + location.pathname,
    title: acRedact(document.title),
    provider: provider ? provider.name : null,
    providerFound: !!provider,
    fieldsRead: fields,
    missing,
    error,
    providerDebug,
    snippets: acSnippets(),
  }
  return { ...fields, diagnostic }
}

// Relit l'annonce affichée et l'envoie au panneau déjà ouvert.
async function acRefresh() {
  const iframe = document.getElementById(AC_PANEL_ID)?.querySelector('iframe')
  if (!iframe || !iframe.contentWindow) return
  const data = await acRead()
  iframe.contentWindow.postMessage({ source: AC_MESSAGE, ...data }, chrome.runtime.getURL('').slice(0, -1))
}

// Surveille les changements d'adresse sans rechargement (site à navigation interne) et rafraîchit le panneau.
if (window.__acWatch) clearInterval(window.__acWatch)
let acLastUrl = location.href
let acTimer = null
window.__acWatch = setInterval(() => {
  if (location.href === acLastUrl) return
  acLastUrl = location.href
  if (!document.getElementById(AC_PANEL_ID)) return
  clearTimeout(acTimer)
  acTimer = setTimeout(acRefresh, 1200) // laisse à la page le temps d'afficher la nouvelle annonce
}, 500);

;(async () => {
  const existing = document.getElementById(AC_PANEL_ID)
  if (existing) {
    // Un nouveau clic sur l'icône masque / affiche le panneau.
    existing.querySelector('button').click()
  } else {
    const iframe = acSetup(await acLoadPrefs())
    sendDataToIframe(iframe, await acRead())
  }
})()
})()
