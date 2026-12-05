// Au clic sur l'icône : on injecte le fichier fournisseur du site (providers/<domaine>.js) s'il existe,
// puis le script de la page. Le fichier fournisseur est trouvé par le domaine de l'onglet.
const PROVIDERS_DIR = 'providers/'

async function providerFileFor(host) {
  const labels = host.split('.')
  for (let i = 0; i < labels.length - 1; i++) {
    const file = PROVIDERS_DIR + labels.slice(i).join('.') + '.js'
    try {
      const res = await fetch(chrome.runtime.getURL(file))
      if (res.ok) return file
    } catch (e) { /* pas de fichier pour ce niveau de domaine */ }
  }
  return null
}

chrome.action.onClicked.addListener(async tab => {
  let host = ''
  try { host = new URL(tab.url).hostname } catch (e) { host = '' }
  const provider = host ? await providerFileFor(host) : null
  const files = provider ? [provider, 'content-script.js'] : ['content-script.js']
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files })
})
