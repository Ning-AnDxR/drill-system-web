/**
 * Collapse degree-1 terminals from the default overview.
 *
 * A terminal is hidden only when its parent has at least one other connection,
 * so isolated two-station lines remain visible. Revealed names are used for
 * search and for the selected station's direct leaves.
 */
export function buildCollapsedLeafGraph(nodes, edges, options = {}) {
  if (options.collapse === false) {
    return {
      nodes: nodes || [],
      edges: edges || [],
      hiddenLeafNames: new Set(),
      hiddenLeavesByParent: new Map(),
      nodeByName: new Map((nodes || []).map((node) => [node.name, node]))
    }
  }
  const revealedNames = options.revealedNames instanceof Set
    ? options.revealedNames
    : new Set()
  const nodeByName = new Map((nodes || []).map((node) => [node.name, node]))
  const adjacency = new Map((nodes || []).map((node) => [node.name, new Set()]))
  ;(edges || []).forEach((edge) => {
    if (
      edge?.source === edge?.target
      || !adjacency.has(edge?.source)
      || !adjacency.has(edge?.target)
    ) {
      return
    }
    adjacency.get(edge.source).add(edge.target)
    adjacency.get(edge.target).add(edge.source)
  })

  const hiddenLeafNames = new Set()
  const hiddenLeavesByParent = new Map()
  ;(nodes || []).forEach((node) => {
    if (adjacency.get(node.name)?.size !== 1 || revealedNames.has(node.name)) {
      return
    }
    const parentName = [...adjacency.get(node.name)][0]
    if ((adjacency.get(parentName)?.size || 0) <= 1) {
      return
    }
    hiddenLeafNames.add(node.name)
    if (!hiddenLeavesByParent.has(parentName)) {
      hiddenLeavesByParent.set(parentName, [])
    }
    hiddenLeavesByParent.get(parentName).push(node.name)
  })
  hiddenLeavesByParent.forEach((names) => {
    names.sort((first, second) => first.localeCompare(second, 'zh-CN'))
  })

  return {
    nodes: (nodes || []).filter((node) => !hiddenLeafNames.has(node.name)),
    edges: (edges || []).filter(
      (edge) => !hiddenLeafNames.has(edge.source) && !hiddenLeafNames.has(edge.target)
    ),
    hiddenLeafNames,
    hiddenLeavesByParent,
    nodeByName
  }
}
