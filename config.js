// Réglages simples. Pour activer le bouton « Offrir un café », colle ici ton lien de don
// (ex. 'https://buymeacoffee.com/ton-pseudo' ou 'https://ko-fi.com/ton-pseudo').
var DONATE_URL = 'https://buymeacoffee.com/jallard'

function openDonate(onMissing) {
  if (!DONATE_URL) { onMissing?.('Lien de don pas encore configuré (fichier config.js).'); return }
  window.open(DONATE_URL, '_blank', 'noopener')
}
