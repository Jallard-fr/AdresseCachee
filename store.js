// Petit stockage clé/valeur dans IndexedDB (partagé entre la page de téléchargement et la carte).
var kv = (() => {
  const open = () => new Promise((ok, ko) => {
    const r = indexedDB.open('adresse-cachee', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => ko(r.error)
  })
  const run = (mode, fn) => open().then(db => new Promise((ok, ko) => {
    const tx = db.transaction('kv', mode)
    const req = fn(tx.objectStore('kv'))
    tx.oncomplete = () => { db.close(); ok(req.result) }
    tx.onerror = tx.onabort = () => { db.close(); ko(tx.error) }
  }))
  return {
    get: key => run('readonly', s => s.get(key)),
    set: (key, value) => run('readwrite', s => s.put(value, key)),
  }
})()
