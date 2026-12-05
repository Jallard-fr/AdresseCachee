// Combinaisons de parcelles : une parcelle seule, ou plusieurs parcelles qui se touchent par un côté,
// dont la surface totale est comprise entre min et max (m²).

// Graphe d'adjacence sur les indices de features : deux parcelles sont voisines si elles partagent un côté.
function buildParcelGraph(features) {
  const edges = new Map()
  const rings = g => g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []
  features.forEach((f, i) => {
    for (const ring of rings(f.geometry)) {
      for (let k = 0; k < ring.length - 1; k++) {
        const a = ring[k][0].toFixed(9) + ',' + ring[k][1].toFixed(9), b = ring[k + 1][0].toFixed(9) + ',' + ring[k + 1][1].toFixed(9)
        const key = a < b ? a + '|' + b : b + '|' + a
        const l = edges.get(key)
        if (!l) edges.set(key, [i]); else if (!l.includes(i)) l.push(i)
      }
    }
  })
  const adj = features.map(() => new Set())
  for (const l of edges.values()) for (const x of l) for (const y of l) if (x !== y) adj[x].add(y)
  return { areas: features.map(f => f.properties.contenance), adj: adj.map(s => [...s]) }
}

// Renvoie toutes les combinaisons (jusqu'à maxN parcelles connexes) de surface totale dans [min, max].
// Résultat : [{ids: [indices], total}], trié par nombre de parcelles puis par écart à la surface visée.
function findParcelChoices(graph, min, max, maxN, target, cap = 300, maxStates = 400000) {
  const results = []
  const seen = new Set()
  let frontier = []
  for (let i = 0; i < graph.areas.length; i++) {
    if (graph.areas[i] > max) continue
    seen.add(String(i))
    frontier.push([i])
    if (graph.areas[i] >= min) results.push({ ids: [i], total: graph.areas[i] })
  }
  let states = 0
  for (let size = 1; size < maxN && frontier.length && results.length < cap && states < maxStates; size++) {
    const next = []
    for (const set of frontier) {
      const inSet = new Set(set)
      const sum = set.reduce((s, i) => s + graph.areas[i], 0)
      const neighbors = new Set()
      for (const i of set) for (const j of graph.adj[i]) if (!inSet.has(j)) neighbors.add(j)
      for (const j of neighbors) {
        const total = sum + graph.areas[j]
        if (total > max) continue
        const grown = [...set, j]
        const key = grown.slice().sort((a, b) => a - b).join(',')
        if (seen.has(key)) continue
        seen.add(key)
        states++
        if (total >= min) results.push({ ids: grown, total })
        next.push(grown)
        if (states >= maxStates) break
      }
      if (states >= maxStates) break
    }
    frontier = next
  }
  results.sort((a, b) => a.ids.length - b.ids.length || Math.abs(a.total - target) - Math.abs(b.total - target))
  return results.slice(0, cap)
}
