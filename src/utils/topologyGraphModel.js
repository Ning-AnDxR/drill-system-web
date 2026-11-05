function pairKey(source, target) {
  return source.localeCompare(target, 'zh-CN') <= 0
    ? `${source}\u0000${target}`
    : `${target}\u0000${source}`
}

/**
 * Build the graph model used by layout, sizing and label ranking.
 *
 * Edges are interpreted as station-to-station relationships, not individual
 * line records. Parallel or reversed edges are therefore folded into one pair,
 * while the folded count remains available as `connectionCount`.
 */
export function buildTopologyViewModel(nodes, edges) {
  const nodeByName = new Map()
  ;(nodes || []).forEach((node) => {
    const name = String(node?.name || '').trim()
    if (!name) {
      return
    }
    const current = nodeByName.get(name)
    if (
      !current
      || (Number(node.voltageKv) || 0) > (Number(current.voltageKv) || 0)
    ) {
      nodeByName.set(name, { ...node, name })
    }
  })

  const neighborsByName = new Map(
    [...nodeByName.keys()].map((name) => [name, new Set()])
  )
  const connectionCountByName = new Map(
    [...nodeByName.keys()].map((name) => [name, 0])
  )
  const edgeByPair = new Map()
  let duplicateConnectionCount = 0

  ;(edges || []).forEach((edge) => {
    const source = String(edge?.source || '').trim()
    const target = String(edge?.target || '').trim()
    if (
      !source
      || !target
      || source === target
      || !nodeByName.has(source)
      || !nodeByName.has(target)
    ) {
      return
    }

    const key = pairKey(source, target)
    const existing = edgeByPair.get(key)
    if (existing) {
      existing.connectionCount += 1
      duplicateConnectionCount += 1
      return
    }

    edgeByPair.set(key, {
      ...edge,
      source,
      target,
      connectionCount: 1
    })
    neighborsByName.get(source).add(target)
    neighborsByName.get(target).add(source)
    connectionCountByName.set(
      source,
      connectionCountByName.get(source) + 1
    )
    connectionCountByName.set(
      target,
      connectionCountByName.get(target) + 1
    )
  })

  const normalizedNodes = [...nodeByName.values()].map((node) => ({
    ...node,
    degree: neighborsByName.get(node.name)?.size || 0,
    lineCount: connectionCountByName.get(node.name) || 0
  }))

  return {
    nodes: normalizedNodes,
    edges: [...edgeByPair.values()],
    neighborsByName,
    duplicateConnectionCount
  }
}
