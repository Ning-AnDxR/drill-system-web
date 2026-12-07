import {
  getNodeSize,
  getNodeWeight,
  getNominalVoltage
} from '../config/topologyVisuals.js'

const TAU = Math.PI * 2
const EPSILON = 1e-7
// 同心圆上相邻节点的目标弧间距（px），scorePlacement 的重叠阈值与此保持一致
const NODE_SPACING = 50
// 相邻两层环半径的最小差值，避免人数差异让外圈反而套在内圈里
const MIN_RING_GAP = 20
// 叶子局部避让：候选点距父站中心的挂出距离在两者半径之外再留 15px
const LEAF_OFFSET_PADDING = 22
// 候选角每 15° 采一个样，两侧对称共 24 个（含正后方）
const LEAF_CANDIDATE_STEP = Math.PI / 12
const LEAF_CANDIDATE_SIDE_STEPS = 11 // 0° 与 180° 之外，左右各 11 个
// 主干环与叶子挂出距离接近时，内环可能被相邻主干或先放的兄弟叶子占满；
// 此时沿同一组角度向外再扩几环，保证每片叶子都能落进真正的视觉空隙
const LEAF_RING_STEPS = 5
const LEAF_RING_STEP_DISTANCE = 28
// 评分权重：与占用边相交 >> 与其他节点过近 >> 偏离向外辐射方向
const LEAF_CROSSING_WEIGHT = 1000
const LEAF_OVERLAP_WEIGHT = 50
const LEAF_OVERLAP_DISTANCE = 42
const LEAF_DIRECTION_WEIGHT = 10

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function computeTopologyLayout(nodes, edges, options = {}) {
  const safeNodes = (nodes || []).filter((node) => node?.name)
  if (safeNodes.length === 0) {
    return new Map()
  }

  const width = Math.max(Number(options.width) || 1040, 520)
  const height = Math.max(Number(options.height) || 680, 400)
  const voltageTier = Number(options.voltageTier) || 0
  const nodeByName = new Map(safeNodes.map((node) => [node.name, node]))
  const adjacency = buildAdjacency(safeNodes, edges, nodeByName)
  const components = findComponents(safeNodes, adjacency, nodeByName)
  const sortedComponents = [...components].sort((a, b) => {
    if (b.length !== a.length) {
      return b.length - a.length
    }
    return a[0].name.localeCompare(b[0].name, 'zh-CN')
  })
  const gap = Math.max(16, Math.min(32, Math.min(width, height) * 0.035))
  const boxes = componentBoxes(sortedComponents, width, height, gap)
  const result = new Map()

  sortedComponents.forEach((component, index) => {
    const positions = layoutComponent(
      component,
      adjacency,
      nodeByName,
      boxes[index],
      options
    )
    positions.forEach((position, name) => result.set(name, position))
  })

  const centered = centerPositions(result, width, height)
  const expanded = expandPositions(centered, width, height)
  const finalPositions = centerPositionsByMean(expanded, 0, 0, width, height)
  sortedComponents.forEach((component, index) => {
    const names = new Set(component.map((node) => node.name))
    const componentEdges = []
    component.forEach((node) => {
      adjacency.get(node.name)?.forEach((neighbor) => {
        if (names.has(neighbor) && node.name < neighbor) {
          componentEdges.push([node.name, neighbor])
        }
      })
    })
    const componentProfile = getTopologyLayoutProfile(
      component.length,
      componentEdges.length,
      options
    )
    const box = boxes[index]
    let refined = new Map(
      component.map((node) => [
        node.name,
        { ...finalPositions.get(node.name) }
      ])
    )
    refined = spreadBackboneNodes(refined, component, box)
    refined = compactRevealedLeaves(
      refined,
      component,
      componentEdges,
      box
    )
    refined = reduceBackboneCrossings(
      refined,
      componentEdges,
      box,
      componentProfile.crossingRounds
    )
    refined = reduceCrossingsByLocalOrbits(
      refined,
      componentEdges,
      box,
      component.length > 120 ? 0 : (component.length <= 80 ? 8 : 1)
    )
    refined = repairOutlierEdgePositions(
      refined,
      componentEdges,
      component,
      box,
      { maxMoves: 12 }
    )
    refined = spreadHubBranches(
      refined,
      component,
      componentEdges,
      box
    )
    // Hub fan-out may rotate a leaf subtree. Reapply the leaf length cap
    // afterwards so the green terminals keep the established short length.
    refined = compactRevealedLeaves(
      refined,
      component,
      componentEdges,
      box
    )
    refined = expandVoltageTierPositions(refined, box, voltageTier)
    if (voltageTier === 330) {
      refined = spreadBackboneNodes(refined, component, box, {
        minimumDistance: Math.min(box.width, box.height) * 0.16
      })
    }
    refined.forEach((position, name) => {
      if (names.has(name)) {
        finalPositions.set(name, position)
      }
    })
  })
  return separateNodeCollisions(finalPositions, safeNodes, {
    left: 0,
    top: 0,
    width,
    height
  })
}

export function expandVoltageTierPositions(positions, box, voltageTier) {
  if (Number(voltageTier) !== 330 || positions.size < 8) {
    return positions
  }
  const values = [...positions.values()]
  const minX = Math.min(...values.map((point) => point.x))
  const maxX = Math.max(...values.map((point) => point.x))
  const minY = Math.min(...values.map((point) => point.y))
  const maxY = Math.max(...values.map((point) => point.y))
  const spanX = Math.max(maxX - minX, EPSILON)
  const spanY = Math.max(maxY - minY, EPSILON)
  const centerX = box.left + box.width / 2
  const centerY = box.top + box.height / 2
  const sourceCenterX = (minX + maxX) / 2
  const sourceCenterY = (minY + maxY) / 2
  values.forEach((point) => {
    point.x += centerX - sourceCenterX
    point.y += centerY - sourceCenterY
  })
  const scaleX = Math.min(1.5, Math.max(1, (box.width * 0.92) / spanX))
  const scaleY = Math.min(1.5, Math.max(1, (box.height * 0.86) / spanY))
  values.forEach((point) => {
    point.x = centerX + (point.x - centerX) * scaleX
    point.y = centerY + (point.y - centerY) * scaleY
  })
  return positions
}

/**
 * Select a deterministic solver profile from the active component size.
 *
 * Small graphs can afford a full local search and force relaxation. Medium
 * graphs keep one ordering pass. Large graphs use the stable ring placement and
 * leaf attachment only, which avoids spending seconds on marginal reorderings.
 */
export function getTopologyLayoutProfile(nodeCount, edgeCount, options = {}) {
  const nodes = Math.max(0, Number(nodeCount) || 0)
  const edges = Math.max(0, Number(edgeCount) || 0)
  if (String(options.layoutProfile || '').toLowerCase() === 'overview') {
    return {
      name: 'overview',
      localSearchPasses: 0,
      pairSwapBudget: 0,
      pairSwapPasses: 0,
      meshIterations: 0,
      stressIterations: 36,
      crossingRounds: 0,
      hardRepairMoves: 5,
      relaxIterations: 24,
      leafSideSteps: 5,
      leafRingSteps: 3
    }
  }
  const fullNodeLimit = Math.max(1, Number(options.fullNodeLimit ?? 120))
  const fullEdgeLimit = Math.max(1, Number(options.fullEdgeLimit ?? 260))
  const balancedNodeLimit = Math.max(
    fullNodeLimit,
    Number(options.balancedNodeLimit ?? 260)
  )
  const balancedEdgeLimit = Math.max(
    fullEdgeLimit,
    Number(options.balancedEdgeLimit ?? 520)
  )

  if (nodes <= fullNodeLimit && edges <= fullEdgeLimit) {
    return {
      name: 'full',
      localSearchPasses: 4,
      pairSwapBudget: 320,
      pairSwapPasses: 3,
      meshIterations: 72,
      stressIterations: 220,
      crossingRounds: 8,
      hardRepairMoves: 12,
      relaxIterations: 150,
      leafSideSteps: 11,
      leafRingSteps: 5
    }
  }
  if (nodes <= balancedNodeLimit && edges <= balancedEdgeLimit) {
    return {
      name: 'balanced',
      localSearchPasses: 1,
      pairSwapBudget: 140,
      pairSwapPasses: 2,
      meshIterations: 36,
      stressIterations: 90,
      crossingRounds: 5,
      hardRepairMoves: 8,
      relaxIterations: 70,
      leafSideSteps: 8,
      leafRingSteps: 4
    }
  }
  return {
    name: 'overview',
    localSearchPasses: 0,
    pairSwapBudget: 0,
    pairSwapPasses: 0,
    meshIterations: 0,
    stressIterations: 36,
    crossingRounds: 0,
    hardRepairMoves: 5,
    relaxIterations: 24,
    leafSideSteps: 5,
    leafRingSteps: 3
  }
}

function componentBoxes(components, width, height, gap) {
  if (components.length <= 1) {
    return [{
      left: gap / 2,
      top: gap / 2,
      width: width - gap,
      height: height - gap
    }]
  }

  if (components.length === 2) {
    const totalNodes = components[0].length + components[1].length

    if (height > width * 1.12) {
      const mainHeightShare = Math.max(
        0.7,
        Math.min(0.8, components[0].length / totalNodes)
      )
      const contentHeight = height - gap * 2
      return [
        {
          left: gap / 2,
          top: gap / 2,
          width: width - gap,
          height: contentHeight * mainHeightShare
        },
        {
          left: gap / 2,
          top: gap / 2 + contentHeight * mainHeightShare + gap,
          width: width - gap,
          height: contentHeight * (1 - mainHeightShare)
        }
      ]
    }

    const mainWidthShare = Math.max(
      0.74,
      Math.min(0.82, components[0].length / totalNodes)
    )
    const contentWidth = width - gap * 2
    return [
      {
        left: gap / 2,
        top: gap / 2,
        width: contentWidth * mainWidthShare,
        height: height - gap
      },
      {
        left: gap / 2 + contentWidth * mainWidthShare + gap,
        top: gap / 2,
        width: contentWidth * (1 - mainWidthShare),
        height: height - gap
      }
    ]
  }

  const [mainComponent, ...subComponents] = components
  const innerGap = Math.max(8, gap / 2)
  const totalNodes = components.reduce((sum, component) => sum + component.length, 0)
  const mainShare = Math.max(
    0.74,
    Math.min(0.84, 0.58 + (mainComponent.length / totalNodes) * 0.3)
  )

  if (width >= height * 1.05) {
    const contentWidth = width - gap * 2
    const mainWidth = contentWidth * mainShare
    const trayLeft = gap / 2 + mainWidth + gap
    const trayWidth = contentWidth - mainWidth - gap
    const trayHeight = height - gap
    const columns = Math.max(
      1,
      Math.min(
        subComponents.length,
        Math.ceil(Math.sqrt(subComponents.length * (trayWidth / trayHeight)))
      )
    )
    const rows = Math.ceil(subComponents.length / columns)
    const cellWidth = (trayWidth - innerGap * (columns - 1)) / columns
    const cellHeight = (trayHeight - innerGap * (rows - 1)) / rows
    return [
      {
        left: gap / 2,
        top: gap / 2,
        width: mainWidth,
        height: trayHeight
      },
      ...subComponents.map((_, index) => {
        const column = index % columns
        const row = Math.floor(index / columns)
        return {
          left: trayLeft + column * (cellWidth + innerGap),
          top: gap / 2 + row * (cellHeight + innerGap),
          width: cellWidth,
          height: cellHeight
        }
      })
    ]
  }

  const contentHeight = height - gap * 2
  const mainHeight = contentHeight * mainShare
  const trayTop = gap / 2 + mainHeight + gap
  const trayHeight = contentHeight - mainHeight - gap
  const trayWidth = width - gap
  const columns = Math.max(
    1,
    Math.min(
      subComponents.length,
      Math.ceil(Math.sqrt(subComponents.length * (trayWidth / trayHeight)))
    )
  )
  const rows = Math.ceil(subComponents.length / columns)
  const cellWidth = (trayWidth - innerGap * (columns - 1)) / columns
  const cellHeight = (trayHeight - innerGap * (rows - 1)) / rows

  return [
    {
      left: gap / 2,
      top: gap / 2,
      width: trayWidth,
      height: mainHeight
    },
    ...subComponents.map((_, index) => {
      const column = index % columns
      const row = Math.floor(index / columns)
      return {
        left: gap / 2 + column * (cellWidth + innerGap),
        top: trayTop + row * (cellHeight + innerGap),
        width: cellWidth,
        height: cellHeight
      }
    })
  ]
}

function centerPositions(positions, width, height) {
  return centerPositionsByMean(positions, 0, 0, width, height)
}

function centerPositionsByMean(positions, left, top, width, height) {
  const values = [...positions.values()]
  if (values.length === 0) {
    return positions
  }
  const meanX = values.reduce((sum, position) => sum + position.x, 0)
    / values.length
  const meanY = values.reduce((sum, position) => sum + position.y, 0)
    / values.length
  const targetX = left + width / 2
  const targetY = top + height / 2
  values.forEach((position) => {
    position.x += targetX - meanX
    position.y += targetY - meanY
  })

  const minX = Math.min(...values.map((position) => position.x))
  const maxX = Math.max(...values.map((position) => position.x))
  const minY = Math.min(...values.map((position) => position.y))
  const maxY = Math.max(...values.map((position) => position.y))
  const padding = Math.min(12, Math.min(width, height) * 0.02)
  const scale = Math.min(
    1,
    (targetX - left - padding)
      / Math.max(targetX - minX, EPSILON),
    (left + width - padding - targetX)
      / Math.max(maxX - targetX, EPSILON),
    (targetY - top - padding)
      / Math.max(targetY - minY, EPSILON),
    (top + height - padding - targetY)
      / Math.max(maxY - targetY, EPSILON)
  )
  if (scale < 1) {
    values.forEach((position) => {
      position.x = targetX + (position.x - targetX) * scale
      position.y = targetY + (position.y - targetY) * scale
    })
  }
  return positions
}

function expandPositions(positions, width, height) {
  const values = [...positions.values()]
  if (values.length < 2) {
    return positions
  }

  const minX = Math.min(...values.map((position) => position.x))
  const maxX = Math.max(...values.map((position) => position.x))
  const minY = Math.min(...values.map((position) => position.y))
  const maxY = Math.max(...values.map((position) => position.y))
  const spanX = Math.max(maxX - minX, 1)
  const spanY = Math.max(maxY - minY, 1)
  const centerX = (minX + maxX) / 2
  const centerY = (minY + maxY) / 2
  // 等比缩放：纵横比由 aspectRatio 决定，若横纵各自独立拉伸会把椭圆形状抹掉
  const scaleX = Math.min(2, (width * 0.94) / spanX)
  const scaleY = Math.min(2, (height * 0.94) / spanY)
  // Component layout already balances itself inside its allocated box.
  // Only shrink here when the result exceeds the canvas; expanding again
  // would invalidate the final hard edge and crossing constraints.
  const scale = Math.min(1, scaleX, scaleY)

  values.forEach((position) => {
    position.x = centerX + (position.x - centerX) * scale
    position.y = centerY + (position.y - centerY) * scale
  })
  return positions
}

/**
 * Fill each component's allocated box independently. The transform may stretch
 * the two axes by different amounts, which preserves straight-line crossing
 * relationships while preventing a component from bunching into one corner.
 */
export function balancePositionsToBox(positions, box, options = {}) {
  const values = [...positions.values()]
  if (values.length === 0) {
    return positions
  }
  if (values.length === 1) {
    values[0].x = box.left + box.width / 2
    values[0].y = box.top + box.height / 2
    return positions
  }
  const minNodesToStretch = Math.max(1, Number(options.minNodesToStretch) || 1)
  if (values.length < minNodesToStretch) {
    const minX = Math.min(...values.map((position) => position.x))
    const maxX = Math.max(...values.map((position) => position.x))
    const minY = Math.min(...values.map((position) => position.y))
    const maxY = Math.max(...values.map((position) => position.y))
    const offsetX = box.left + box.width / 2 - (minX + maxX) / 2
    const offsetY = box.top + box.height / 2 - (minY + maxY) / 2
    values.forEach((position) => {
      position.x += offsetX
      position.y += offsetY
    })
    return positions
  }
  if (values.length >= 3 && options.alignMajorAxis !== false) {
    const meanX = values.reduce((sum, position) => sum + position.x, 0) / values.length
    const meanY = values.reduce((sum, position) => sum + position.y, 0) / values.length
    let covarianceX = 0
    let covarianceY = 0
    let covarianceXY = 0
    values.forEach((position) => {
      const dx = position.x - meanX
      const dy = position.y - meanY
      covarianceX += dx * dx
      covarianceY += dy * dy
      covarianceXY += dx * dy
    })
    const majorAngle = 0.5 * Math.atan2(
      2 * covarianceXY,
      covarianceX - covarianceY
    )
    const cos = Math.cos(-majorAngle)
    const sin = Math.sin(-majorAngle)
    values.forEach((position) => {
      const dx = position.x - meanX
      const dy = position.y - meanY
      position.x = meanX + dx * cos - dy * sin
      position.y = meanY + dx * sin + dy * cos
    })
  }
  const margin = Math.max(
    16,
    Math.min(Number(options.margin) || 24, Math.min(box.width, box.height) * 0.06)
  )
  const targetWidth = Math.max(1, box.width - margin * 2)
  const targetHeight = Math.max(1, box.height - margin * 2)
  const minX = Math.min(...values.map((position) => position.x))
  const maxX = Math.max(...values.map((position) => position.x))
  const minY = Math.min(...values.map((position) => position.y))
  const maxY = Math.max(...values.map((position) => position.y))
  const spanX = maxX - minX
  const spanY = maxY - minY
  const maxScale = Math.max(1, Number(options.maxScale) || 3)
  const scaleX = spanX > EPSILON
    ? clamp(targetWidth / spanX, 0.35, maxScale)
    : 1
  const scaleY = spanY > EPSILON
    ? clamp(targetHeight / spanY, 0.35, maxScale)
    : 1
  const sourceCenterX = (minX + maxX) / 2
  const sourceCenterY = (minY + maxY) / 2
  const targetCenterX = box.left + box.width / 2
  const targetCenterY = box.top + box.height / 2
  values.forEach((position) => {
    position.x = targetCenterX + (position.x - sourceCenterX) * scaleX
    position.y = targetCenterY + (position.y - sourceCenterY) * scaleY
  })
  return positions
}

function centerPositionsInBox(positions, box) {
  return centerPositionsByMean(
    positions,
    box.left,
    box.top,
    box.width,
    box.height
  )
}

function buildAdjacency(nodes, edges, nodeByName) {
  const adjacency = new Map(nodes.map((node) => [node.name, new Set()]))
  ;(edges || []).forEach((edge) => {
    if (
      !nodeByName.has(edge?.source)
      || !nodeByName.has(edge?.target)
      || edge.source === edge.target
    ) {
      return
    }
    adjacency.get(edge.source)?.add(edge.target)
    adjacency.get(edge.target)?.add(edge.source)
  })
  return adjacency
}

function findComponents(nodes, adjacency, nodeByName) {
  const visited = new Set()
  const components = []

  nodes.forEach((node) => {
    if (visited.has(node.name)) {
      return
    }
    const component = []
    const queue = [node.name]
    visited.add(node.name)

    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const name = queue[cursor]
      component.push(nodeByName.get(name))
      adjacency.get(name)?.forEach((neighbor) => {
        if (!visited.has(neighbor)) {
          visited.add(neighbor)
          queue.push(neighbor)
        }
      })
    }
    components.push(component)
  })

  return components
}

function layoutComponent(component, adjacency, nodeByName, box, options) {
  if (component.length === 1) {
    return new Map([[
      component[0].name,
      {
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
        depth: 0
      }
    ]])
  }

  const componentNames = new Set(component.map((node) => node.name))
  const fullComponentEdges = []
  component.forEach((node) => {
    adjacency.get(node.name)?.forEach((neighbor) => {
      if (componentNames.has(neighbor) && node.name < neighbor) {
        fullComponentEdges.push([node.name, neighbor])
      }
    })
  })
  // 末端站不占同心圆的角度槽位：从分层集合里剔除，
  // 等主干布局完成后再逐个做局部避让挂载。
  const leafNames = new Set(
    component
      .filter((node) => Number(node.degree) === 1)
      .map((node) => node.name)
  )
  const coreNodes = component.filter((node) => !leafNames.has(node.name))
  const leafNodes = component.filter((node) => leafNames.has(node.name))

  // 连通分量只有末端站时没有枝干可挂，整组按原流程布局
  const hasCore = coreNodes.length > 0
  const layoutNodes = hasCore ? [...coreNodes] : [...component]
  const layoutNames = new Set(layoutNodes.map((node) => node.name))

  // 权重模式决定谁当中心根节点：电压模式高压站在中心，连接数模式枢纽站在中心
  const roots = chooseRoots(layoutNodes, options.weightMode)
  const layers = buildLayers(layoutNodes, roots, adjacency, nodeByName)
  const layerKeys = [...layers.keys()].sort((a, b) => a - b)
  const orders = new Map(
    layerKeys.map((depth) => [
      depth,
      [...layers.get(depth)].sort((a, b) => compareNodes(a, b))
    ])
  )
  const componentEdges = []

  layoutNodes.forEach((node) => {
    adjacency.get(node.name)?.forEach((neighbor) => {
      if (layoutNames.has(neighbor) && node.name < neighbor) {
        componentEdges.push([node.name, neighbor])
      }
    })
  })
  const solverProfile = getTopologyLayoutProfile(
    layoutNodes.length,
    componentEdges.length,
    options
  )

  orderLayersByParents(layerKeys, orders, adjacency, nodeByName)

  let placement = createPlacement(box, layerKeys, orders, adjacency, nodeByName, options)
  if (solverProfile.name === 'overview' && component.length > 120) {
    const placedEdges = fullComponentEdges
      .map(([source, target]) => ({
        a: placement.positions.get(source),
        b: placement.positions.get(target)
      }))
      .filter((edge) => edge.a && edge.b)
    if (hasCore) {
      placeGreedyLeaves(
        leafNodes,
        placement.positions,
        placement.center,
        placedEdges,
        adjacency,
        nodeByName,
        componentNames,
        leafNames,
        solverProfile
      )
    }
    const unplacedLeaves = leafNodes.filter(
      (node) => !placement.positions.has(node.name)
    )
    if (unplacedLeaves.length > 0) {
      placeGreedyLeaves(
        unplacedLeaves,
        placement.positions,
        placement.center,
        placedEdges,
        adjacency,
        nodeByName,
        componentNames,
        leafNames,
        solverProfile
      )
    }
    return placement.positions
  }
  const scoreCandidate = (positions) => scorePlacement(
    positions,
    componentEdges,
    layoutNodes,
    box,
    options.labelNames
  )
  if (solverProfile.localSearchPasses > 0) {
    // 局部搜索返回最优排列对应的坐标；此前返回值被丢弃，
    // 渲染的一直是优化前的坐标，这里修正为采用优化结果
    const optimized = optimizeLayerOrders(
      layerKeys,
      orders,
      (candidateOrders) => createPlacement(
        box,
        layerKeys,
        candidateOrders,
        adjacency,
        nodeByName,
        options
      ),
      scoreCandidate,
      solverProfile.localSearchPasses
    )
    if (optimized) {
      placement = { positions: optimized, center: placement.center }
    }
  }
  const pairOptimized = optimizeLayerPairSwaps(
    layerKeys,
    orders,
    (candidateOrders) => createPlacement(
      box,
      layerKeys,
      candidateOrders,
      adjacency,
      nodeByName,
      options
    ),
    scoreCandidate,
    solverProfile.pairSwapBudget,
    solverProfile.pairSwapPasses
  )
  if (pairOptimized) {
    placement = { positions: pairOptimized, center: placement.center }
  }
  const meshPositions = relaxTriangularBackbone(
    placement.positions,
    componentEdges,
    box,
    {
      meshIterations: solverProfile.meshIterations
    }
  )
  if (meshPositions) {
    placement = { positions: meshPositions, center: placement.center }
  }
  placement.positions = reduceBackboneCrossings(
    placement.positions,
    componentEdges,
    box,
    solverProfile.crossingRounds
  )
  placement.positions = repairOutlierEdgePositions(
    placement.positions,
    componentEdges,
    layoutNodes,
    box,
    {
      maxMoves: solverProfile.hardRepairMoves,
      score: scoreCandidate
    }
  )
  // 力导向微调：在同心圆坐标上做局部斥力迭代，打散中心拥挤。
  // 叶子还没有坐标，不参与迭代，避免把"枝干"拉变形。
  relaxPlacement(placement.positions, componentEdges, {
    ...options,
    relaxIterations: options.relaxIterations ?? solverProfile.relaxIterations
  })
  // 同心圆与局部力导向都可能把图上的近邻留在画布两端。应力嵌入按
  // 全图最短路距离重新约束主干，使电气上相邻的站真正聚集，而不是
  // 只靠“长边权重”在局部迭代里抵消。
  const stressPositions = relaxGraphStress(
    placement.positions,
    componentEdges,
    box,
    {
      iterations: options.stressIterations ?? solverProfile.stressIterations,
      aspectRatio: options.aspectRatio
    }
  )
  if (stressPositions) {
    placement.positions = stressPositions
  }
  placement.positions = reduceBackboneCrossings(
    placement.positions,
    componentEdges,
    box,
    solverProfile.crossingRounds
  )
  placement.positions = repairOutlierEdgePositions(
    placement.positions,
    componentEdges,
    layoutNodes,
    box,
    {
      maxMoves: solverProfile.hardRepairMoves,
      score: scoreCandidate
    }
  )

  // 此时只剩主干节点有坐标；把主干与主干之间的连线收集为已占用边，
  // 供叶子局部避让时做相交检测。
  const placedEdges = componentEdges
    .map(([source, target]) => ({
      a: placement.positions.get(source),
      b: placement.positions.get(target)
    }))
    .filter((edge) => edge.a && edge.b)

  // 叶子挂到各自父节点外侧：父节点为枝，叶子为果。
  // 每片叶子在父站周围 360° 采样，优先选不穿越已占用边、朝外且不重叠的位置。
  if (hasCore) {
    placeGreedyLeaves(
      leafNodes,
      placement.positions,
      placement.center,
      placedEdges,
      adjacency,
      nodeByName,
      componentNames,
      leafNames,
      solverProfile
    )
  }

  // 极端合成数据兜底：仍未拿到坐标的叶子按普通叶子再避让一次，保证不丢点
  const unplacedLeaves = leafNodes.filter(
    (node) => !placement.positions.has(node.name)
  )
  if (unplacedLeaves.length > 0) {
    placeGreedyLeaves(
      unplacedLeaves,
      placement.positions,
      placement.center,
      placedEdges,
      adjacency,
      nodeByName,
      componentNames,
      leafNames,
      solverProfile
    )
  }

  // 叶子挂载后不再做全图应力嵌入。全图距离模型会把末端当作普通节点，
  // 很容易把刚挂好的局部枝叶重新拉开成长线；主干应力已经在挂叶前完成。
  placement.positions = reduceBackboneCrossings(
    placement.positions,
    fullComponentEdges,
    box,
    solverProfile.crossingRounds
  )

  const balancedPositions = balancePositionsToBox(placement.positions, box, {
    minNodesToStretch: 8
  })
  let repairedPositions = repairOutlierEdgePositions(
    balancedPositions,
    fullComponentEdges,
    component,
    box,
    {
      maxMoves: solverProfile.hardRepairMoves,
      score: scoreCandidate
    }
  )
  // Final crossing pass runs after the hard edge correction. It may not
  // increase any edge length, so a final repair keeps both constraints.
  repairedPositions = reduceBackboneCrossings(
    repairedPositions,
    fullComponentEdges,
    box,
    solverProfile.crossingRounds
  )
  repairedPositions = repairOutlierEdgePositions(
    repairedPositions,
    fullComponentEdges,
    component,
    box,
    {
      maxMoves: solverProfile.hardRepairMoves,
      score: scoreCandidate
    }
  )
  repairedPositions = reduceCrossingsByLocalOrbits(
    repairedPositions,
    fullComponentEdges,
    box,
    layoutNodes.length > 120 ? 0 : (layoutNodes.length <= 80 ? 8 : 1)
  )
  return centerPositionsInBox(repairedPositions, box)
}

// 叶子局部避让：父节点位置定好后再挂叶子。
// 每片叶子在父站周围 360° 采 24 个候选角度，按「与已占用边相交 >> 与其他节点重叠
// >> 偏离向外辐射方向」依次打分，取最低分作为最终位置，并把新边计入占用边。
// 候选角度会由内向外扩几环；内环已被占满时分数自然把叶子推向更外一圈。
function placeGreedyLeaves(
  leaves,
  positions,
  center,
  placedEdges,
  adjacency,
  nodeByName,
  componentNames,
  leafNames,
  solverProfile
) {
  let remaining = [...leaves].sort((a, b) => compareNodes(a, b))

  while (remaining.length > 0) {
    const ready = []
    const deferred = []

    remaining.forEach((leaf) => {
      const parentName = findPlacedLeafParent(
        leaf.name,
        positions,
        adjacency,
        componentNames,
        leafNames
      )
      if (parentName) {
        ready.push({ leaf, parentName })
      } else {
        deferred.push(leaf)
      }
    })

    if (ready.length === 0) {
      // 合成数据可能把叶子接成闭环；给剩余节点一个确定的环形兜底，保证不丢点
      const baseDepth = Math.max(
        1,
        ...[...positions.values()].map((position) => Number(position.depth) || 0)
      )
      const sortedDeferred = [...deferred].sort((a, b) => compareNodes(a, b))
      sortedDeferred.forEach((leaf, index) => {
        const angle = -Math.PI / 2
          + (index * TAU) / Math.max(sortedDeferred.length, 1)
        positions.set(leaf.name, {
          x: center.x + Math.cos(angle) * NODE_SPACING,
          y: center.y + Math.sin(angle) * NODE_SPACING,
          depth: baseDepth
        })
        placedEdges.push({
          a: { x: center.x, y: center.y },
          b: positions.get(leaf.name)
        })
      })
      return
    }

    ready
      .sort((a, b) => compareNodes(a.leaf, b.leaf))
      .forEach(({ leaf, parentName }) => {
        const parentPosition = positions.get(parentName)
        const parentNode = nodeByName.get(parentName)
        const position = chooseLeafPosition(
          leaf,
          parentNode,
          parentPosition,
          positions,
          center,
          placedEdges,
          solverProfile
        )
        positions.set(leaf.name, {
          x: position.x,
          y: position.y,
          depth: (Number(parentPosition.depth) || 0) + 1
        })
        placedEdges.push({ a: parentPosition, b: position })
      })

    remaining = deferred.sort((a, b) => compareNodes(a, b))
  }
}

// 叶子优先挂到已有坐标的主干邻居上；合成数据里叶子接叶子时退而求其次
function findPlacedLeafParent(name, positions, adjacency, componentNames, leafNames) {
  const neighbors = [...(adjacency.get(name) || [])]
    .filter((neighbor) => componentNames.has(neighbor) && positions.has(neighbor))
  if (neighbors.length === 0) {
    return null
  }
  const coreParent = neighbors.find((neighbor) => !leafNames.has(neighbor))
  if (coreParent) {
    return coreParent
  }
  return [...neighbors].sort((a, b) => a.localeCompare(b, 'zh-CN'))[0]
}

function nodeFootprint(node) {
  const customSize = Number(node?.layoutSize)
  return Number.isFinite(customSize) && customSize > 0
    ? customSize
    : getNodeSize(node)
}

/**
 * Resolve remaining station-symbol overlaps after the structural layout.
 *
 * The structural passes optimize rings, crossings and edge lengths, but a few
 * dense pairs can still be closer than their rendered circles. This final
 * deterministic pass pushes only those pairs apart, keeps every node inside the
 * viewport, and leaves well-spaced nodes untouched.
 */
export function separateNodeCollisions(positions, nodes, box, options = {}) {
  if (!(positions instanceof Map) || !box) {
    return positions
  }
  const result = new Map(
    [...positions].map(([name, position]) => [name, { ...position }])
  )
  const nodeByName = new Map(
    (nodes || []).filter((node) => node?.name).map((node) => [node.name, node])
  )
  const names = [...result.keys()].filter((name) => nodeByName.has(name))
  if (names.length < 2) {
    return result
  }

  const padding = Math.max(0, Number(options.padding ?? 4))
  const iterations = Math.max(1, Math.round(Number(options.iterations ?? 160)))
  const footprintByName = new Map(
    names.map((name) => [name, nodeFootprint(nodeByName.get(name))])
  )
  const halfByName = new Map(
    names.map((name) => [name, footprintByName.get(name) / 2])
  )
  const boxLeft = Number(box.left) || 0
  const boxTop = Number(box.top) || 0
  const boxWidth = Math.max(Number(box.width) || 0, 0)
  const boxHeight = Math.max(Number(box.height) || 0, 0)
  const clampPosition = (position, name) => {
    const half = Math.min(halfByName.get(name), boxWidth / 2, boxHeight / 2)
    position.x = clamp(position.x, boxLeft + half, boxLeft + boxWidth - half)
    position.y = clamp(position.y, boxTop + half, boxTop + boxHeight - half)
  }

  for (let round = 0; round < iterations; round += 1) {
    let moved = false
    for (let first = 0; first < names.length; first += 1) {
      for (let second = first + 1; second < names.length; second += 1) {
        const firstName = names[first]
        const secondName = names[second]
        const firstPosition = result.get(firstName)
        const secondPosition = result.get(secondName)
        let dx = secondPosition.x - firstPosition.x
        let dy = secondPosition.y - firstPosition.y
        let distance = Math.hypot(dx, dy)
        const requiredDistance = (
          footprintByName.get(firstName) + footprintByName.get(secondName)
        ) / 2 + padding
        if (distance >= requiredDistance - EPSILON) {
          continue
        }
        if (distance < EPSILON) {
          const angle = (first * 2.399963 + second * 0.618034) % TAU
          dx = Math.cos(angle)
          dy = Math.sin(angle)
          distance = EPSILON
        }

        const ux = dx / distance
        const uy = dy / distance
        const push = (requiredDistance - distance) * 0.52
        const firstMobility = 1
          - getNodeWeight(nodeByName.get(firstName), 'voltage') * 0.45
        const secondMobility = 1
          - getNodeWeight(nodeByName.get(secondName), 'voltage') * 0.45
        const totalMobility = firstMobility + secondMobility
        firstPosition.x -= ux * push * firstMobility / totalMobility
        firstPosition.y -= uy * push * firstMobility / totalMobility
        secondPosition.x += ux * push * secondMobility / totalMobility
        secondPosition.y += uy * push * secondMobility / totalMobility
        clampPosition(firstPosition, firstName)
        clampPosition(secondPosition, secondName)
        moved = true
      }
    }
    if (!moved) {
      break
    }
  }
  return result
}

function chooseLeafPosition(
  leaf,
  parentNode,
  parentPosition,
  positions,
  center,
  placedEdges,
  solverProfile
) {
  const dirBase = radialAngle(parentPosition, center)
  const offset = nodeFootprint(parentNode) + nodeFootprint(leaf) + LEAF_OFFSET_PADDING
  const candidateAngles = leafCandidateAngles(
    dirBase,
    solverProfile?.leafSideSteps
  )
  const ringSteps = Number(solverProfile?.leafRingSteps ?? LEAF_RING_STEPS)
  let best = null
  let bestScore = Number.POSITIVE_INFINITY
  let bestCrossings = Number.POSITIVE_INFINITY

  // 内环优先：只有内环候选的分数更差（交叉/重叠）时，外环才会胜出；
  // 同分时保留更靠近父节点的位置，避免无谓地把叶子推远
  for (let ring = 0; ring <= ringSteps + 6; ring += 1) {
    if (ring > ringSteps && bestCrossings === 0) {
      break
    }
    const radius = offset + ring * LEAF_RING_STEP_DISTANCE
    candidateAngles.forEach((angle) => {
      const candidate = {
        x: parentPosition.x + Math.cos(angle) * radius,
        y: parentPosition.y + Math.sin(angle) * radius
      }
      const { score, crossings } = scoreLeafCandidate(
        parentPosition,
        candidate,
        angle,
        dirBase,
        positions,
        placedEdges
      )
      if (
        crossings < bestCrossings
        || (crossings === bestCrossings && score < bestScore - EPSILON)
      ) {
        bestCrossings = crossings
        bestScore = score
        best = candidate
      }
    })
  }

  return best || {
    x: parentPosition.x + Math.cos(dirBase) * offset,
    y: parentPosition.y + Math.sin(dirBase) * offset
  }
}

// 从向外辐射方向开始，左右交替采样，最后补上正后方
function leafCandidateAngles(dirBase, sideSteps = LEAF_CANDIDATE_SIDE_STEPS) {
  const deltas = [0]
  for (let index = 1; index <= sideSteps; index += 1) {
    deltas.push(index * LEAF_CANDIDATE_STEP, -index * LEAF_CANDIDATE_STEP)
  }
  deltas.push(Math.PI)
  return deltas.map((delta) => dirBase + delta)
}

function scoreLeafCandidate(
  parentPosition,
  candidate,
  angle,
  baseAngle,
  positions,
  placedEdges
) {
  let crossings = 0
  placedEdges.forEach((edge) => {
    if (segmentsIntersect(parentPosition, candidate, edge.a, edge.b)) {
      crossings += 1
    }
  })

  const deviation = angularDistance(angle, baseAngle) / Math.PI
  let score = crossings * LEAF_CROSSING_WEIGHT + deviation * LEAF_DIRECTION_WEIGHT

  positions.forEach((position) => {
    const distance = Math.hypot(
      position.x - candidate.x,
      position.y - candidate.y
    )
    if (distance < LEAF_OVERLAP_DISTANCE) {
      // 50 为基准权重，再叠加「越近越挤」的细分，
      // 避免重叠惩罚和相邻 15° 候选打平时选不出真正空出来的缝隙
      score += LEAF_OVERLAP_WEIGHT + (LEAF_OVERLAP_DISTANCE - distance)
    }
  })

  return { score, crossings }
}

// 父节点恰好在分量中心时没有径向可言，统一朝上挂
function radialAngle(position, center) {
  const dx = position.x - center.x
  const dy = position.y - center.y
  return Math.hypot(dx, dy) < EPSILON ? -Math.PI / 2 : Math.atan2(dy, dx)
}

// 按权重模式比较：'degree' 先比连接数再比电压；'voltage' 沿用电压优先
function compareNodesByMode(a, b, weightMode) {
  if (weightMode === 'degree') {
    const degreeDifference = (Number(b.degree) || 0) - (Number(a.degree) || 0)
    if (Math.abs(degreeDifference) > EPSILON) {
      return degreeDifference
    }
  }
  return compareNodes(a, b)
}

function chooseRoots(component, weightMode = 'voltage') {
  if (component.length === 0) {
    return []
  }
  // 全图只保留一个中心：按权重模式取最高分，
  // 同分时 degree → voltageKv → 站名升序，保证同样的数据永远选到同一个根。
  const sorted = [...component].sort(
    (a, b) => compareNodesByMode(a, b, weightMode)
  )
  return [sorted[0]]
}


function hierarchyStepCost(fromNode, toNode) {
  const fromVoltage = getNominalVoltage(fromNode?.voltageKv)
  const toVoltage = getNominalVoltage(toNode?.voltageKv)
  if (!fromVoltage || !toVoltage) {
    return 1.4
  }
  // Traversing from high voltage to low voltage has a higher structural cost,
  // so the radial backbone follows high-voltage corridors first.
  const voltageDrop = Math.max(0, fromVoltage - toVoltage) / fromVoltage
  return 1 + Math.min(1.8, voltageDrop * 2)
}

/**
 * Build the backbone hierarchy as a weighted shortest-path tree.
 *
 * Hop count remains the radial depth, but path selection prefers high-voltage
 * corridors over low-voltage detours. This keeps the electrical backbone close
 * to the center without introducing a random force simulation.
 */
export function computeTopologyHierarchy(component, roots, adjacency, nodeByName) {
  const componentNames = new Set(component.map((node) => node.name))
  const pending = new Set(componentNames)
  const distances = new Map()
  const parents = new Map()
  const sortedRoots = [...(roots || [])].sort((a, b) => compareNodes(a, b))

  sortedRoots.forEach((root) => {
    distances.set(root.name, 0)
    parents.set(root.name, null)
  })

  while (pending.size > 0) {
    let currentName = ''
    let currentCost = Number.POSITIVE_INFINITY
    pending.forEach((name) => {
      const cost = distances.get(name) ?? Number.POSITIVE_INFINITY
      if (
        cost < currentCost - EPSILON
        || (
          Math.abs(cost - currentCost) <= EPSILON
          && (!currentName || name.localeCompare(currentName, 'zh-CN') < 0)
        )
      ) {
        currentName = name
        currentCost = cost
      }
    })
    if (!currentName || !Number.isFinite(currentCost)) {
      break
    }
    pending.delete(currentName)

    const currentNode = nodeByName.get(currentName)
    ;[...(adjacency.get(currentName) || [])]
      .filter((neighbor) => componentNames.has(neighbor))
      .sort((first, second) => compareNodes(
        nodeByName.get(first),
        nodeByName.get(second)
      ))
      .forEach((neighbor) => {
        const neighborNode = nodeByName.get(neighbor)
        const candidate = currentCost + hierarchyStepCost(currentNode, neighborNode)
        const previous = distances.get(neighbor) ?? Number.POSITIVE_INFINITY
        const previousParent = parents.get(neighbor)
        const preferParent = previousParent
          ? currentName.localeCompare(previousParent, 'zh-CN') < 0
          : false
        if (
          candidate < previous - EPSILON
          || (Math.abs(candidate - previous) <= EPSILON && preferParent)
        ) {
          distances.set(neighbor, candidate)
          parents.set(neighbor, currentName)
        }
      })
  }

  const depthByName = new Map()
  const visiting = new Set()
  const resolveDepth = (name) => {
    if (depthByName.has(name)) {
      return depthByName.get(name)
    }
    const parent = parents.get(name)
    if (!parent || visiting.has(name)) {
      depthByName.set(name, 0)
      return 0
    }
    visiting.add(name)
    const depth = resolveDepth(parent) + 1
    visiting.delete(name)
    depthByName.set(name, depth)
    return depth
  }
  component.forEach((node) => resolveDepth(node.name))

  return {
    depths: depthByName,
    parents,
    distances
  }
}

function buildLayers(component, roots, adjacency, nodeByName) {
  const { depths } = computeTopologyHierarchy(
    component,
    roots,
    adjacency,
    nodeByName
  )
  const layers = new Map()
  component.forEach((node) => {
    const depth = depths.get(node.name) ?? 0
    if (!layers.has(depth)) {
      layers.set(depth, [])
    }
    layers.get(depth).push(node)
  })
  return layers
}

function compareNodes(a, b) {
  const voltageDifference = (Number(b.voltageKv) || 0) - (Number(a.voltageKv) || 0)
  if (Math.abs(voltageDifference) > EPSILON) {
    return voltageDifference
  }
  const degreeDifference = (Number(b.degree) || 0) - (Number(a.degree) || 0)
  return degreeDifference || a.name.localeCompare(b.name, 'zh-CN')
}

function orderLayersByParents(layerKeys, orders, adjacency, nodeByName) {
  const angleByNode = new Map()
  layerKeys.forEach((depth) => {
    if (depth === 0) {
      assignEvenAngles(orders.get(depth), angleByNode, -Math.PI / 2)
      return
    }

    const current = orders.get(depth)
    current.sort((a, b) => {
      const aAngle = parentAngle(a.name, adjacency, angleByNode, nodeByName)
      const bAngle = parentAngle(b.name, adjacency, angleByNode, nodeByName)
      return normalizeAngle(aAngle) - normalizeAngle(bAngle) || compareNodes(a, b)
    })

    const parentAngles = current.map((node) => (
      parentAngle(node.name, adjacency, angleByNode, nodeByName)
    ))
    assignAlignedAngles(current, angleByNode, parentAngles, current.length)
  })
}

function assignEvenAngles(order, angleByNode, offset) {
  const count = order.length
  order.forEach((node, index) => {
    angleByNode.set(node.name, offset + (index * TAU) / Math.max(count, 1))
  })
}

function assignAlignedAngles(order, angleByNode, parentAngles, parentCount) {
  const count = order.length
  if (count === 1) {
    angleByNode.set(
      order[0].name,
      parentCount > 0 ? parentAngles[0] : -Math.PI / 2
    )
    return
  }

  let bestOffset = 0
  let bestDistance = Number.POSITIVE_INFINITY
  for (let step = 0; step < 48; step += 1) {
    const offset = (step * TAU) / 48
    let distance = 0
    order.forEach((_, index) => {
      const candidate = offset + (index * TAU) / count
      distance += angularDistance(candidate, parentAngles[index])
    })
    if (distance < bestDistance) {
      bestDistance = distance
      bestOffset = offset
    }
  }

  order.forEach((node, index) => {
    angleByNode.set(node.name, bestOffset + (index * TAU) / count)
  })
}

function parentAngle(name, adjacency, angleByNode, nodeByName) {
  const angles = []
  adjacency.get(name)?.forEach((neighbor) => {
    const angle = angleByNode.get(neighbor)
    if (Number.isFinite(angle) && nodeByName.has(neighbor)) {
      angles.push(angle)
    }
  })

  if (angles.length === 0) {
    return -Math.PI / 2
  }

  let x = 0
  let y = 0
  angles.forEach((angle) => {
    x += Math.cos(angle)
    y += Math.sin(angle)
  })
  return Math.atan2(y, x)
}

function angularDistance(a, b) {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
}

function normalizeAngle(angle) {
  const normalized = angle % TAU
  return normalized < 0 ? normalized + TAU : normalized
}

function createPlacement(box, layerKeys, orders, adjacency, nodeByName, options = {}) {
  const center = {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2
  }
  const maxDepth = Math.max(...layerKeys)
  const spacingFactor = clamp(Number(options.spacingFactor ?? 1.4), 0.6, 2)
  // 椭圆纵横比由 aspectRatio 直接决定（横半轴 = 纵半轴 × aspectRatio）：
  // 1 = 正圆；> 1 横向拉扁贴合宽屏
  const aspectRatio = clamp(Number(options.aspectRatio ?? 2), 0.5, 3)
  const availableRadiusX = Math.max(box.width / 2 - 40, 1)
  const availableRadiusY = Math.max(box.height / 2 - 28, 1)
  const radiusLimitX = Math.min(availableRadiusX, availableRadiusY * aspectRatio)
  // 等比椭圆周长 ≈ 2π·a·sqrt((1+k²)/2)（k = b/a = 1/aspectRatio），
  // 按周长反解横半轴，让节点多的层保持椭圆形状，而不是被撑成正圆
  const stretch = Math.sqrt((1 + 1 / (aspectRatio * aspectRatio)) / 2)

  // 第一遍：逐层取「层级基础半径」与本层排下所有人所需最小半径的较大者。
  // ringRadiusFactor 只决定层级基础半径，真正把圈撑开的是本层节点数；
  // 再强制外圈半径 ≥ 内圈 + MIN_RING_GAP，避免人数少的层反而套在外面那一圈里
  const radii = []
  layerKeys.forEach((depth, index) => {
    const order = orders.get(depth)
    const needRadius = (order.length * NODE_SPACING * spacingFactor) / TAU
    const countRadiusX = needRadius / stretch
    const baseRadiusX = radiusLimitX * ringRadiusFactor(depth, maxDepth, options)
    let radiusX = Math.max(baseRadiusX, countRadiusX)
    if (index > 0) {
      radiusX = Math.max(radiusX, radii[index - 1] + MIN_RING_GAP)
    }
    radii.push(radiusX)
  })

  // 第二遍：全部层算完后，若最外圈超出画布可用半径，整体等比压缩一次，
  // 保证整图落在 box 内；压缩是统一比例，圈层关系与形状都不变
  const maxRadiusX = radii.length > 0 ? radii[radii.length - 1] : 0
  const maxRadiusY = maxRadiusX / aspectRatio
  const scale = Math.min(
    1,
    availableRadiusX / Math.max(maxRadiusX, EPSILON),
    availableRadiusY / Math.max(maxRadiusY, EPSILON)
  )

  const angleByNode = new Map()
  const positions = new Map()

  layerKeys.forEach((depth, index) => {
    const order = orders.get(depth)
    if (depth === 0) {
      assignEvenAngles(order, angleByNode, -Math.PI / 2)
    } else {
      const parentAngles = order.map((node) => (
        parentAngle(node.name, adjacency, angleByNode, nodeByName)
      ))
      assignAlignedAngles(order, angleByNode, parentAngles, order.length)
    }

    const radiusX = radii[index] * scale
    const radiusY = radiusX / aspectRatio

    order.forEach((node) => {
      const angle = angleByNode.get(node.name)
      positions.set(node.name, {
        x: center.x + Math.cos(angle) * radiusX,
        y: center.y + Math.sin(angle) * radiusY,
        depth
      })
    })
  })

  return { positions, center }
}

// 力导向微调：以 BFS 同心圆坐标为锚点做少量迭代——
// 1) 距离过近的节点对互相推开（解决中心拥挤/遮挡）；
// 2) 过长的连线轻微收紧（缓解跨圈连线拉长）；
// 3) 每个节点始终被拉回初始位置的锚定力 + 逐轮降温，保证圈层结构不被破坏。
// 纯确定性计算（无随机数），同样的输入永远得到同样的布局。
function relaxPlacement(positions, componentEdges, options = {}) {
  const iterations = clamp(Math.round(Number(options.relaxIterations ?? 150)), 0, 400)
  // 节点排斥力：决定过近节点对的推开力度，0 = 关闭微调
  const strength = clamp(Number(options.repulsionForce ?? 5), 0, 6)
  if (iterations === 0 || strength === 0 || positions.size < 2) {
    return positions
  }

  const names = [...positions.keys()]
  const count = names.length
  const indexByName = new Map(names.map((name, index) => [name, index]))
  const px = new Float64Array(count)
  const py = new Float64Array(count)
  names.forEach((name, index) => {
    px[index] = positions.get(name).x
    py[index] = positions.get(name).y
  })
  const anchorX = Float64Array.from(px)
  const anchorY = Float64Array.from(py)
  const links = []
  componentEdges.forEach(([source, target]) => {
    const a = indexByName.get(source)
    const b = indexByName.get(target)
    if (a !== undefined && b !== undefined) {
      links.push([a, b])
    }
  })
  const fx = new Float64Array(count)
  const fy = new Float64Array(count)
  const minDist = NODE_SPACING
  const repulseRange = minDist * 1.8  // 只对邻近节点施加斥力，避免整体膨胀
  const repulseRange2 = repulseRange * repulseRange
  const restLength = 150              // 连线长度超过它才轻微收紧
  const anchorPull = 0.12             // 锚定强度：越大越贴近原始同心圆
  const springPull = 0.012 * clamp(strength / 3, 0.3, 1.5)

  for (let iter = 0; iter < iterations; iter += 1) {
    const cooling = 1 - iter / iterations
    fx.fill(0)
    fy.fill(0)

    // 局部斥力：只推开距离小于 repulseRange 的节点对
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        const dx = px[j] - px[i]
        const dy = py[j] - py[i]
        const d2 = dx * dx + dy * dy
        if (d2 >= repulseRange2 || d2 === 0) {
          continue
        }
        const d = Math.sqrt(d2)
        const push = ((repulseRange - d) / repulseRange) * strength
        const ux = dx / d
        const uy = dy / d
        fx[i] -= ux * push
        fy[i] -= uy * push
        fx[j] += ux * push
        fy[j] += uy * push
      }
    }

    // 弱弹簧：只收长边，不推短边，避免把外圈节点拽向中心
    for (let index = 0; index < links.length; index += 1) {
      const [a, b] = links[index]
      const dx = px[b] - px[a]
      const dy = py[b] - py[a]
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01
      if (d <= restLength) {
        continue
      }
      const pull = (d - restLength) * springPull
      const ux = dx / d
      const uy = dy / d
      fx[a] += ux * pull
      fy[a] += uy * pull
      fx[b] -= ux * pull
      fy[b] -= uy * pull
    }

    // 锚定力：把每个节点拉回 BFS 初始位置
    for (let i = 0; i < count; i += 1) {
      fx[i] += (anchorX[i] - px[i]) * anchorPull
      fy[i] += (anchorY[i] - py[i]) * anchorPull
    }

    // 积分：单步位移限幅 + 线性降温，保证收敛且不抖动
    const maxStep = 1.5 + 6 * cooling
    for (let i = 0; i < count; i += 1) {
      const magnitude = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i])
      if (magnitude > maxStep) {
        px[i] += (fx[i] / magnitude) * maxStep
        py[i] += (fy[i] / magnitude) * maxStep
      } else {
        px[i] += fx[i]
        py[i] += fy[i]
      }
    }
  }

  // 写回坐标。不做盒边裁剪：半径越界的外圈节点一旦被夹到盒子边缘，
  // 同心圆就退化成"四条边挤满节点"的方形；越界交给 expandPositions
  // 的等比缩放统一收回画布，形状保持椭圆。
  names.forEach((name, index) => {
    const position = positions.get(name)
    position.x = px[index]
    position.y = py[index]
  })
  return positions
}

// 半径比例 = f(层级)，核心圈/第一圈起点/增长斜率均可由 options 覆盖
// rootRadius: 核心圈半径占比；maxDepthRadius: 最外圈撑满的比例；
// baseRadius: 第一圈起点占比；radiusGrowth: 内圈收拢程度
function ringRadiusFactor(depth, maxDepth, options = {}) {
  if (maxDepth === 0) return 0
  const rootRadius = Number(options.rootRadius ?? 0.1)
  const maxRadius = Number(options.maxDepthRadius ?? 0.9)
  const baseRadius = Number(options.baseRadius ?? 0.2)
  const growth = Number(options.radiusGrowth ?? 2.5)
  if (depth === 0) return rootRadius
  if (maxDepth === 1) return maxRadius
  // 归一化：整体系数保证最外圈恰好落在 maxRadius × 可用半径处。
  // 旧公式 base + growth×t 会远超 1（growth=2 时外圈=2.25），外圈节点
  // 被压到盒子四条边上变成"方形"。现在 growth 只调节各圈的相对间距，
  // 任何参数下同心圆都不会越出画布。
  const span = Math.max(baseRadius + growth, EPSILON)
  return (baseRadius + growth * (depth / maxDepth)) * (maxRadius / span)
}

export function countEdgeCrossings(positions, componentEdges) {
  const segments = componentEdges
    .map(([source, target]) => ({
      source,
      target,
      a: positions.get(source),
      b: positions.get(target)
    }))
    .filter(({ a, b }) => a && b)
  let crossings = 0
  for (let first = 0; first < segments.length; first += 1) {
    const current = segments[first]
    for (let second = first + 1; second < segments.length; second += 1) {
      const next = segments[second]
      if (
        !sharesEndpoint(
          current.source,
          current.target,
          next.source,
          next.target
        )
        && segmentsIntersect(current.a, current.b, next.a, next.b)
      ) {
        crossings += 1
      }
    }
  }
  return crossings
}

/**
 * Re-embed a connected backbone from graph-theoretic distances.
 *
 * Circular layer placement preserves voltage depth, but cross-layer edges can
 * still put two graph neighbours on opposite sides of the canvas. Stress
 * majorization minimizes the difference between screen distance and shortest
 * path distance, so dense electrical clusters stay compact before leaves are
 * attached.
 */
export function relaxGraphStress(positions, componentEdges, box, options = {}) {
  const iterations = clamp(
    Math.round(Number(options.iterations ?? 0)),
    0,
    400
  )
  const names = [...positions.keys()].sort(
    (first, second) => first.localeCompare(second, 'zh-CN')
  )
  if (
    iterations === 0
    || names.length < 6
    || componentEdges.length < names.length
  ) {
    return null
  }

  const indexByName = new Map(names.map((name, index) => [name, index]))
  const adjacency = names.map(() => [])
  componentEdges.forEach(([source, target]) => {
    const first = indexByName.get(source)
    const second = indexByName.get(target)
    if (first === undefined || second === undefined || first === second) {
      return
    }
    adjacency[first].push(second)
    adjacency[second].push(first)
  })

  const count = names.length
  const sourceX = new Float64Array(count)
  const sourceY = new Float64Array(count)
  names.forEach((name, index) => {
    const position = positions.get(name)
    sourceX[index] = position.x
    sourceY[index] = position.y
  })
  const distances = Array.from({ length: count }, () => (
    new Uint16Array(count).fill(65535)
  ))
  for (let root = 0; root < count; root += 1) {
    const row = distances[root]
    const queue = new Int32Array(count)
    let head = 0
    let tail = 0
    row[root] = 0
    queue[tail] = root
    tail += 1
    while (head < tail) {
      const current = queue[head]
      head += 1
      adjacency[current].forEach((neighbor) => {
        if (row[neighbor] !== 65535) {
          return
        }
        row[neighbor] = row[current] + 1
        queue[tail] = neighbor
        tail += 1
      })
    }
  }

  const finitePairs = []
  for (let first = 0; first < count; first += 1) {
    for (let second = first + 1; second < count; second += 1) {
      const distance = distances[first][second]
      if (distance !== 65535 && distance > 0) {
        finitePairs.push({
          first,
          second,
          distance,
          weight: 1 / (distance * distance)
        })
      }
    }
  }
  if (finitePairs.length === 0) {
    return null
  }

  const aspectRatio = clamp(Number(options.aspectRatio ?? 2), 0.5, 3)
  const columns = Math.max(2, Math.ceil(Math.sqrt(count * aspectRatio)))
  const rows = Math.ceil(count / columns)
  const px = new Float64Array(count)
  const py = new Float64Array(count)
  names.forEach((_, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    px[index] = column - (columns - 1) / 2
    py[index] = row - (rows - 1) / 2
  })
  const nextX = new Float64Array(count)
  const nextY = new Float64Array(count)
  const weightSums = new Float64Array(count)
  finitePairs.forEach(({ first, second, weight }) => {
    weightSums[first] += weight
    weightSums[second] += weight
  })

  const sourcePositions = clonePositions(positions)
  const checkpoints = new Set(
    [24, 48, 90, 220].filter((value) => value <= iterations)
  )
  checkpoints.add(iterations)
  const centerX = box.left + box.width / 2
  const centerY = box.top + box.height / 2
  const margin = Math.max(24, Math.min(box.width, box.height) * 0.04)

  const buildCandidate = () => {
    let minX = Math.min(...px)
    let maxX = Math.max(...px)
    let minY = Math.min(...py)
    let maxY = Math.max(...py)
    let spanX = Math.max(maxX - minX, EPSILON)
    let spanY = Math.max(maxY - minY, EPSILON)
    const sourceSpanX = Math.max(...sourceX) - Math.min(...sourceX)
    const sourceSpanY = Math.max(...sourceY) - Math.min(...sourceY)
    let meanX = 0
    let meanY = 0
    for (let index = 0; index < count; index += 1) {
      meanX += px[index]
      meanY += py[index]
    }
    meanX /= count
    meanY /= count
    let covarianceX = 0
    let covarianceY = 0
    let covarianceXY = 0
    for (let index = 0; index < count; index += 1) {
      const dx = px[index] - meanX
      const dy = py[index] - meanY
      covarianceX += dx * dx
      covarianceY += dy * dy
      covarianceXY += dx * dy
    }
    const eigenvalueOffset = Math.sqrt(
      ((covarianceX - covarianceY) / 2) ** 2 + covarianceXY ** 2
    )
    const majorVariance = (covarianceX + covarianceY) / 2 + eigenvalueOffset
    const minorVariance = (covarianceX + covarianceY) / 2 - eigenvalueOffset

    const normalizedX = new Float64Array(count)
    const normalizedY = new Float64Array(count)
    if (
      (
        Math.min(spanX, spanY) < Math.max(spanX, spanY) * 0.08
        || minorVariance < majorVariance * 0.08
      )
      && sourceSpanX > EPSILON
      && sourceSpanY > EPSILON
    ) {
      const sourceCenterX = (Math.min(...sourceX) + Math.max(...sourceX)) / 2
      const sourceCenterY = (Math.min(...sourceY) + Math.max(...sourceY)) / 2
      const outputCenterX = (minX + maxX) / 2
      const outputCenterY = (minY + maxY) / 2
      const outputRadius = Math.max(spanX, spanY) / 2
      const sourceRadiusX = sourceSpanX / 2
      const sourceRadiusY = sourceSpanY / 2
      for (let index = 0; index < count; index += 1) {
        const stressX = (px[index] - outputCenterX) / outputRadius
        const stressY = (py[index] - outputCenterY) / outputRadius
        const radialX = (sourceX[index] - sourceCenterX) / sourceRadiusX
        const radialY = (sourceY[index] - sourceCenterY) / sourceRadiusY
        normalizedX[index] = stressX * 0.35 + radialX * 0.65
        normalizedY[index] = stressY * 0.35 + radialY * 0.65
      }
      minX = Math.min(...normalizedX)
      maxX = Math.max(...normalizedX)
      minY = Math.min(...normalizedY)
      maxY = Math.max(...normalizedY)
      spanX = Math.max(maxX - minX, EPSILON)
      spanY = Math.max(maxY - minY, EPSILON)
    } else {
      const outputCenterX = (minX + maxX) / 2
      const outputCenterY = (minY + maxY) / 2
      for (let index = 0; index < count; index += 1) {
        normalizedX[index] = px[index] - outputCenterX
        normalizedY[index] = py[index] - outputCenterY
      }
    }

    const scale = Math.min(
      (box.width - margin * 2) / spanX,
      (box.height - margin * 2) / spanY
    )
    const candidate = new Map()
    names.forEach((name, index) => {
      candidate.set(name, {
        ...positions.get(name),
        x: centerX + normalizedX[index] * scale,
        y: centerY + normalizedY[index] * scale
      })
    })
    return candidate
  }

  const scoreCandidate = (candidate) => {
    const centerX = box.left + box.width / 2
    const centerY = box.top + box.height / 2
    const quadrants = [0, 0, 0, 0]
    candidate.forEach((position) => {
      quadrants[(position.x >= centerX ? 1 : 0)
        + (position.y >= centerY ? 2 : 0)] += 1
    })
    const target = count / 4
    const quadrantPenalty = quadrants.reduce(
      (sum, value) => sum + (value - target) ** 2,
      0
    )
    return countEdgeCrossings(candidate, componentEdges) * 1000
      + quadrantPenalty * 4
      + computeHardEdgePenalty(candidate, componentEdges, box) * 12
  }

  let bestCandidate = sourcePositions
  let bestScore = scoreCandidate(bestCandidate)
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    nextX.set(px)
    nextY.set(py)
    finitePairs.forEach(({ first, second, distance, weight }) => {
      const dx = px[first] - px[second]
      const dy = py[first] - py[second]
      const screenDistance = Math.hypot(dx, dy) || EPSILON
      const targetX = distance * dx / screenDistance
      const targetY = distance * dy / screenDistance
      nextX[first] += weight * (px[second] + targetX)
      nextY[first] += weight * (py[second] + targetY)
      nextX[second] += weight * (px[first] - targetX)
      nextY[second] += weight * (py[first] - targetY)
    })

    let motion = 0
    for (let index = 0; index < count; index += 1) {
      const solvedX = nextX[index] / (weightSums[index] || 1)
      const solvedY = nextY[index] / (weightSums[index] || 1)
      const blendedX = px[index] * 0.1 + solvedX * 0.9
      const blendedY = py[index] * 0.1 + solvedY * 0.9
      motion = Math.max(
        motion,
        Math.abs(blendedX - px[index]),
        Math.abs(blendedY - py[index])
      )
      px[index] = blendedX
      py[index] = blendedY
    }
    if (checkpoints.has(iteration + 1)) {
      const candidate = buildCandidate()
      const candidateScore = scoreCandidate(candidate)
      if (candidateScore + EPSILON < bestScore) {
        bestCandidate = candidate
        bestScore = candidateScore
      }
    }
    if (motion < 0.0005) {
      break
    }
  }

  bestCandidate.forEach((candidate, name) => {
    positions.set(name, candidate)
  })
  return positions
}

// Fill the empty faces of the backbone with triangular springs while applying
// global repulsion and crossing-separation forces. This moves away from a
// strictly circular layout without introducing random positions.
export function relaxTriangularBackbone(positions, componentEdges, box, options = {}) {
  const iterations = clamp(
    Math.round(Number(options.meshIterations ?? 0)),
    0,
    160
  )
  if (iterations === 0 || positions.size < 3) {
    return positions
  }
  const original = clonePositions(positions)
  const working = clonePositions(positions)
  const names = [...working.keys()]
  const indexByName = new Map(names.map((name, index) => [name, index]))
  const count = names.length
  const px = new Float64Array(count)
  const py = new Float64Array(count)
  const anchorX = new Float64Array(count)
  const anchorY = new Float64Array(count)
  names.forEach((name, index) => {
    const position = working.get(name)
    // A sub-pixel deterministic asymmetry prevents perfectly symmetric
    // crossings from remaining locked in a local equilibrium.
    px[index] = position.x + (index % 2 === 0 ? -0.75 : 0.75)
    py[index] = position.y
      + (Math.floor(index / 2) % 2 === 0 ? -0.6 : 0.6)
    anchorX[index] = position.x
    anchorY[index] = position.y
  })

  const adjacency = new Map(names.map((name) => [name, new Set()]))
  const actualPairs = new Set()
  const springs = []
  componentEdges.forEach(([source, target]) => {
    if (!working.has(source) || !working.has(target)) {
      return
    }
    adjacency.get(source).add(target)
    adjacency.get(target).add(source)
    const key = source < target ? `${source}\u0000${target}` : `${target}\u0000${source}`
    if (!actualPairs.has(key)) {
      actualPairs.add(key)
      springs.push({ source, target, rest: 132, strength: 0.018 })
    }
  })

  const trianglePairs = new Set()
  names.forEach((center) => {
    const neighbors = [...(adjacency.get(center) || [])]
      .sort((first, second) => first.localeCompare(second, 'zh-CN'))
      .slice(0, 10)
    for (let first = 0; first < neighbors.length; first += 1) {
      for (let second = first + 1; second < neighbors.length; second += 1) {
        const a = neighbors[first]
        const b = neighbors[second]
        const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`
        if (actualPairs.has(key) || trianglePairs.has(key)) {
          continue
        }
        trianglePairs.add(key)
        springs.push({ source: a, target: b, rest: 108, strength: 0.004 })
      }
    }
  })

  const edges = componentEdges
    .map(([source, target]) => ({
      source,
      target,
      a: indexByName.get(source),
      b: indexByName.get(target)
    }))
    .filter(({ a, b }) => a !== undefined && b !== undefined)
  const fx = new Float64Array(count)
  const fy = new Float64Array(count)
  const repulsionRange = 190
  const repulsionRange2 = repulsionRange * repulsionRange
  const margin = 28

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const cooling = 1 - iteration / iterations
    fx.fill(0)
    fy.fill(0)

    for (let first = 0; first < count; first += 1) {
      for (let second = first + 1; second < count; second += 1) {
        const dx = px[second] - px[first]
        const dy = py[second] - py[first]
        const distance2 = dx * dx + dy * dy
        if (distance2 >= repulsionRange2 || distance2 === 0) {
          continue
        }
        const distance = Math.sqrt(distance2)
        const push = ((repulsionRange - distance) / repulsionRange) * 2.2
        const ux = dx / distance
        const uy = dy / distance
        fx[first] -= ux * push
        fy[first] -= uy * push
        fx[second] += ux * push
        fy[second] += uy * push
      }
    }

    springs.forEach(({ source, target, rest, strength }) => {
      const first = indexByName.get(source)
      const second = indexByName.get(target)
      if (first === undefined || second === undefined) {
        return
      }
      const dx = px[second] - px[first]
      const dy = py[second] - py[first]
      const distance = Math.sqrt(dx * dx + dy * dy) || 0.01
      if (distance <= rest) {
        return
      }
      const pull = (distance - rest) * strength
      const ux = dx / distance
      const uy = dy / distance
      fx[first] += ux * pull
      fy[first] += uy * pull
      fx[second] -= ux * pull
      fy[second] -= uy * pull
    })

    for (let first = 0; first < edges.length; first += 1) {
      const current = edges[first]
      for (let second = first + 1; second < edges.length; second += 1) {
        const next = edges[second]
        if (
          current.source === next.source
          || current.source === next.target
          || current.target === next.source
          || current.target === next.target
        ) {
          continue
        }
        const a = { x: px[current.a], y: py[current.a] }
        const b = { x: px[current.b], y: py[current.b] }
        const c = { x: px[next.a], y: py[next.a] }
        const d = { x: px[next.b], y: py[next.b] }
        if (!segmentsIntersect(a, b, c, d)) {
          continue
        }
        const separate = (edge, otherMid, seed) => {
          const dx = px[edge.b] - px[edge.a]
          const dy = py[edge.b] - py[edge.a]
          const length = Math.hypot(dx, dy) || 1
          const normalX = -dy / length
          const normalY = dx / length
          const midX = (px[edge.a] + px[edge.b]) / 2
          const midY = (py[edge.a] + py[edge.b]) / 2
          const side = Math.sign(
            normalX * (otherMid.x - midX)
            + normalY * (otherMid.y - midY)
          ) || seed
          const push = 2.6
          fx[edge.a] += normalX * side * push
          fy[edge.a] += normalY * side * push
          fx[edge.b] += normalX * side * push
          fy[edge.b] += normalY * side * push
        }
        separate(
          current,
          { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 },
          1
        )
        separate(
          next,
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          -1
        )
      }
    }

    for (let index = 0; index < count; index += 1) {
      fx[index] += (anchorX[index] - px[index]) * 0.008
      fy[index] += (anchorY[index] - py[index]) * 0.008
      const magnitude = Math.hypot(fx[index], fy[index])
      const maxStep = 1.2 + 5 * cooling
      if (magnitude > maxStep) {
        px[index] += (fx[index] / magnitude) * maxStep
        py[index] += (fy[index] / magnitude) * maxStep
      } else {
        px[index] += fx[index]
        py[index] += fy[index]
      }
      const footprint = nodeFootprint(working.get(names[index])) / 2
      px[index] = clamp(px[index], box.left + margin + footprint, box.left + box.width - margin - footprint)
      py[index] = clamp(py[index], box.top + margin + footprint, box.top + box.height - margin - footprint)
    }
  }

  names.forEach((name, index) => {
    const position = working.get(name)
    position.x = px[index]
    position.y = py[index]
  })
  return countEdgeCrossings(working, componentEdges)
    <= countEdgeCrossings(original, componentEdges)
    ? working
    : original
}

export function reduceBackboneCrossings(positions, componentEdges, box, rounds = 3) {
  if (rounds <= 0) {
    return positions
  }
  const working = clonePositions(positions)
  let currentCrossings = countEdgeCrossings(working, componentEdges)
  if (currentCrossings === 0) {
    return working
  }
  const neighbors = new Map([...working.keys()].map((name) => [name, new Set()]))
  componentEdges.forEach(([source, target]) => {
    neighbors.get(source)?.add(target)
    neighbors.get(target)?.add(source)
  })
  for (let round = 0; round < rounds && currentCrossings > 0; round += 1) {
    let bestPositions = null
    let bestCrossings = currentCrossings
    working.forEach((position, name) => {
      const adjacent = [...(neighbors.get(name) || [])]
        .map((neighbor) => working.get(neighbor))
        .filter(Boolean)
      if (adjacent.length === 0) {
        return
      }
      const centroid = {
        x: adjacent.reduce((sum, point) => sum + point.x, 0) / adjacent.length,
        y: adjacent.reduce((sum, point) => sum + point.y, 0) / adjacent.length
      }
      ;[0.25, 0.5, 0.75].forEach((ratio) => {
        const candidate = clonePositions(working)
        const point = candidate.get(name)
        const footprint = nodeFootprint(point) / 2
        point.x = clamp(
          point.x + (centroid.x - point.x) * ratio,
          box.left + footprint,
          box.left + box.width - footprint
        )
        point.y = clamp(
          point.y + (centroid.y - point.y) * ratio,
          box.top + footprint,
          box.top + box.height - footprint
        )
        const crossings = countEdgeCrossings(candidate, componentEdges)
        if (crossings < bestCrossings) {
          bestCrossings = crossings
          bestPositions = candidate
        }
      })
    })
    if (!bestPositions) {
      break
    }
    bestPositions.forEach((position, name) => {
      working.set(name, position)
    })
    currentCrossings = bestCrossings
  }
  return working
}

export function reduceCrossingsByLocalOrbits(
  positions,
  componentEdges,
  box,
  rounds = 3
) {
  const working = clonePositions(positions)
  if (working.size < 4 || componentEdges.length < 2 || rounds <= 0) {
    return working
  }
  const neighbors = new Map([...working.keys()].map((name) => [name, new Set()]))
  componentEdges.forEach(([source, target]) => {
    neighbors.get(source)?.add(target)
    neighbors.get(target)?.add(source)
  })
  let currentCrossings = countEdgeCrossings(working, componentEdges)
  if (currentCrossings === 0) {
    return working
  }
  const limit = getHardEdgeLimit(box)
  const offsets = [15, -15, 30, -30, 45, -45, 60, -60, 90, -90]
  const scales = [0.85, 1, 1.15]

  for (let round = 0; round < rounds && currentCrossings > 0; round += 1) {
    const movingNames = new Set()
    for (let first = 0; first < componentEdges.length; first += 1) {
      const [source, target] = componentEdges[first]
      for (
        let second = first + 1;
        second < componentEdges.length;
        second += 1
      ) {
        const [nextSource, nextTarget] = componentEdges[second]
        if (
          sharesEndpoint(source, target, nextSource, nextTarget)
          || !segmentsIntersect(
            working.get(source),
            working.get(target),
            working.get(nextSource),
            working.get(nextTarget)
          )
        ) {
          continue
        }
        movingNames.add(source)
        movingNames.add(target)
        movingNames.add(nextSource)
        movingNames.add(nextTarget)
      }
    }

    let bestPositions = null
    let bestCrossings = currentCrossings
    movingNames.forEach((name) => {
      if ((neighbors.get(name)?.size || 0) <= 1) {
        return
      }
      const point = working.get(name)
      const adjacent = [...(neighbors.get(name) || [])]
        .map((neighbor) => working.get(neighbor))
        .filter(Boolean)
      if (!point || adjacent.length === 0) {
        return
      }
      const center = {
        x: adjacent.reduce((sum, item) => sum + item.x, 0) / adjacent.length,
        y: adjacent.reduce((sum, item) => sum + item.y, 0) / adjacent.length
      }
      const dx = point.x - center.x
      const dy = point.y - center.y
      const radius = Math.hypot(dx, dy)
      if (radius < EPSILON) {
        return
      }
      const angle = Math.atan2(dy, dx)
      offsets.forEach((degrees) => {
        scales.forEach((scale) => {
          const candidate = clonePositions(working)
          const candidatePoint = candidate.get(name)
          candidatePoint.x = center.x
            + Math.cos(angle + degrees * Math.PI / 180) * radius * scale
          candidatePoint.y = center.y
            + Math.sin(angle + degrees * Math.PI / 180) * radius * scale
          const longest = componentEdges.reduce((result, [source, target]) => (
            Math.max(
              result,
              Math.hypot(
                candidate.get(source).x - candidate.get(target).x,
                candidate.get(source).y - candidate.get(target).y
              )
            )
          ), 0)
          if (longest > limit) {
            return
          }
          const crossings = countEdgeCrossings(candidate, componentEdges)
          if (crossings < bestCrossings) {
            bestCrossings = crossings
            bestPositions = candidate
          }
        })
      })
    })
    if (!bestPositions) {
      break
    }
    bestPositions.forEach((position, name) => {
      working.set(name, position)
    })
    currentCrossings = bestCrossings
  }
  return working
}

export function spreadBackboneNodes(positions, component, box, options = {}) {
  const working = clonePositions(positions)
  const nodeByName = new Map((component || []).map((node) => [node.name, node]))
  const backbone = (component || []).filter((node) => (
    getNominalVoltage(node.voltageKv) >= 330
    || (Number(node.degree) || 0) >= 4
  ))
  if (backbone.length < 2) {
    return working
  }
  const minimumDistance = Number(options.minimumDistance) || clamp(
    Math.min(box.width, box.height) * 0.14,
    50,
    90
  )
  const mobility = (node) => (
    Math.max(0.18, 1 - getNodeWeight(node, 'voltage') * 0.85)
  )

  for (let round = 0; round < 30; round += 1) {
    let moved = false
    for (let first = 0; first < backbone.length; first += 1) {
      const firstNode = backbone[first]
      const firstPosition = working.get(firstNode.name)
      if (!firstPosition) {
        continue
      }
      for (let second = first + 1; second < backbone.length; second += 1) {
        const secondNode = backbone[second]
        const secondPosition = working.get(secondNode.name)
        if (!secondPosition) {
          continue
        }
        const dx = secondPosition.x - firstPosition.x
        const dy = secondPosition.y - firstPosition.y
        const distance = Math.hypot(dx, dy)
        if (distance >= minimumDistance || distance < EPSILON) {
          continue
        }
        const firstMobility = mobility(firstNode)
        const secondMobility = mobility(secondNode)
        const totalMobility = firstMobility + secondMobility
        const push = (minimumDistance - distance) * 0.42
        const ux = dx / distance
        const uy = dy / distance
        firstPosition.x -= ux * push * firstMobility / totalMobility
        firstPosition.y -= uy * push * firstMobility / totalMobility
        secondPosition.x += ux * push * secondMobility / totalMobility
        secondPosition.y += uy * push * secondMobility / totalMobility
        moved = true
      }
    }
    working.forEach((position, name) => {
      const footprint = nodeFootprint(nodeByName.get(name)) / 2
      position.x = clamp(
        position.x,
        box.left + footprint,
        box.left + box.width - footprint
      )
      position.y = clamp(
        position.y,
        box.top + footprint,
        box.top + box.height - footprint
      )
    })
    if (!moved) {
      break
    }
  }
  return working
}

export function compactRevealedLeaves(
  positions,
  component,
  componentEdges,
  box
) {
  const working = clonePositions(positions)
  const nodeByName = new Map((component || []).map((node) => [node.name, node]))
  const neighbors = new Map(
    (component || []).map((node) => [node.name, []])
  )
  ;(componentEdges || []).forEach(([source, target]) => {
    neighbors.get(source)?.push(target)
    neighbors.get(target)?.push(source)
  })
  const targetLength = clamp(
    Math.min(box.width, box.height) * 0.16,
    54,
    104
  )
  const visibleLeafCountByParent = new Map()
  ;(component || []).forEach((node) => {
    if (
      Number(node.degree) !== 1
      || (neighbors.get(node.name)?.length || 0) !== 1
    ) {
      return
    }
    const parent = neighbors.get(node.name)[0]
    visibleLeafCountByParent.set(
      parent,
      (visibleLeafCountByParent.get(parent) || 0) + 1
    )
  })
  ;(component || []).forEach((node) => {
    if (
      Number(node.degree) !== 1
      || (neighbors.get(node.name)?.length || 0) !== 1
    ) {
      return
    }
    const parentName = neighbors.get(node.name)[0]
    if ((visibleLeafCountByParent.get(parentName) || 0) > 1) {
      return
    }
    const leaf = working.get(node.name)
    const parent = working.get(parentName)
    if (!leaf || !parent) {
      return
    }
    const dx = leaf.x - parent.x
    const dy = leaf.y - parent.y
    const distance = Math.hypot(dx, dy)
    if (distance <= targetLength || distance < EPSILON) {
      return
    }
    const ratio = targetLength / distance
    leaf.x = parent.x + dx * ratio
    leaf.y = parent.y + dy * ratio
  })
  return working
}

export function spreadHubBranches(positions, component, componentEdges, box) {
  const working = clonePositions(positions)
  const nodeByName = new Map((component || []).map((node) => [node.name, node]))
  const neighbors = new Map(
    (component || []).map((node) => [node.name, new Set()])
  )
  ;(componentEdges || []).forEach(([source, target]) => {
    neighbors.get(source)?.add(target)
    neighbors.get(target)?.add(source)
  })
  const backboneNames = new Set(
    (component || [])
      .filter((node) => (
        getNominalVoltage(node.voltageKv) >= 330
        || (Number(node.degree) || 0) >= 4
      ))
      .map((node) => node.name)
  )
  const priority = (node) => getNodeWeight(node, 'voltage')
  const edgeLength = (map, source, target) => Math.hypot(
    map.get(source).x - map.get(target).x,
    map.get(source).y - map.get(target).y
  )
  let currentCrossings = countEdgeCrossings(working, componentEdges)
  const hubs = (component || [])
    .filter((node) => backboneNames.has(node.name))
    .sort((first, second) => (
      (Number(second.degree) || 0) - (Number(first.degree) || 0)
      || compareNodes(first, second)
    ))

  hubs.forEach((hub) => {
    const hubPoint = working.get(hub.name)
    const adjacentNames = [...(neighbors.get(hub.name) || [])]
    const branches = adjacentNames
      .map((name) => nodeByName.get(name))
      .filter((node) => (
        node
        && !backboneNames.has(node.name)
        && priority(node) < priority(hub)
      ))
    if (branches.length < 2) {
      return
    }
    const branchNames = new Set(branches.map((node) => node.name))
    const fixedAngles = adjacentNames
      .filter((name) => !branchNames.has(name))
      .map((name) => {
        const point = working.get(name)
        const angle = Math.atan2(point.y - hubPoint.y, point.x - hubPoint.x)
        return normalizeAngle(angle)
      })
      .sort((first, second) => first - second)
    if (fixedAngles.length === 0) {
      return
    }
    const largestGap = fixedAngles
      .map((angle, index) => {
        const next = index + 1 < fixedAngles.length
          ? fixedAngles[index + 1]
          : fixedAngles[0] + TAU
        return { start: angle, size: next - angle }
      })
      .sort((first, second) => second.size - first.size)[0]
    const branchesInGap = branches
      .map((node) => {
        const point = working.get(node.name)
        let angle = Math.atan2(point.y - hubPoint.y, point.x - hubPoint.x)
        if (angle < largestGap.start) {
          angle += TAU
        }
        return { node, angle, offset: angle - largestGap.start }
      })
      .filter((item) => (
        item.offset > EPSILON && item.offset < largestGap.size
      ))
      .sort((first, second) => first.offset - second.offset)
    if (branchesInGap.length < 2) {
      return
    }
    if (branchesInGap.length > 3) {
      return
    }
    const clusterSpan = branchesInGap[branchesInGap.length - 1].offset
      - branchesInGap[0].offset
    if (clusterSpan > 70 * Math.PI / 180) {
      return
    }

    const candidate = clonePositions(working)
    const meanOffset = branchesInGap.reduce(
      (sum, item) => sum + item.offset,
      0
    ) / branchesInGap.length
    const minimumGap = 40 * Math.PI / 180
    const startOffset = meanOffset
      - minimumGap * (branchesInGap.length - 1) / 2
    const minimumRadius = Math.min(box.width, box.height) * 0.22
    branchesInGap.forEach((item, index) => {
      const targetAngle = largestGap.start + startOffset + index * minimumGap
      const delta = targetAngle - item.angle
      const currentPoint = working.get(item.node.name)
      const currentRadius = Math.hypot(
        currentPoint.x - hubPoint.x,
        currentPoint.y - hubPoint.y
      )
      const radiusScale = Math.max(
        1,
        minimumRadius / Math.max(currentRadius, EPSILON)
      )
      const boundedRadiusScale = Math.min(2.2, radiusScale)
      const subtree = new Set([item.node.name])
      const queue = [item.node.name]
      for (let cursor = 0; cursor < queue.length; cursor += 1) {
        const current = queue[cursor]
        neighbors.get(current)?.forEach((neighbor) => {
          if (
            neighbor === hub.name
            || backboneNames.has(neighbor)
            || branchNames.has(neighbor)
            || subtree.has(neighbor)
          ) {
            return
          }
          subtree.add(neighbor)
          queue.push(neighbor)
        })
      }
      subtree.forEach((name) => {
        const point = candidate.get(name)
        const dx = point.x - hubPoint.x
        const dy = point.y - hubPoint.y
        point.x = hubPoint.x
          + (dx * Math.cos(delta) - dy * Math.sin(delta))
            * boundedRadiusScale
        point.y = hubPoint.y
          + (dx * Math.sin(delta) + dy * Math.cos(delta))
            * boundedRadiusScale
      })
    })

    candidate.forEach((point, name) => {
      const half = nodeFootprint(nodeByName.get(name)) / 2
      point.x = clamp(
        point.x,
        box.left + half,
        box.left + box.width - half
      )
      point.y = clamp(
        point.y,
        box.top + half,
        box.top + box.height - half
      )
    })
    const candidateCrossings = countEdgeCrossings(candidate, componentEdges)
    const currentMax = Math.max(
      ...componentEdges.map(([source, target]) => (
        edgeLength(working, source, target)
      ))
    )
    const candidateMax = Math.max(
      ...componentEdges.map(([source, target]) => (
        edgeLength(candidate, source, target)
      ))
    )
    if (
      candidateCrossings <= currentCrossings + 10
      && candidateMax <= Math.max(currentMax, getHardEdgeLimit(box) * 1.05)
    ) {
      candidate.forEach((point, name) => {
        working.set(name, point)
      })
      currentCrossings = candidateCrossings
    }
  })
  return working
}

function optimizeLayerOrders(layerKeys, orders, createCandidate, score, maxPasses = 4) {
  let currentPositions = createCandidate(orders).positions
  let currentScore = score(currentPositions)
  let improved = true
  let passes = 0

  while (improved && passes < maxPasses) {
    improved = false
    passes += 1

    layerKeys.forEach((depth) => {
      const order = orders.get(depth)
      if (order.length < 2) {
        return
      }
      for (let index = 0; index < order.length - 1; index += 1) {
        ;[order[index], order[index + 1]] = [order[index + 1], order[index]]
        const candidatePositions = createCandidate(orders).positions
        const candidateScore = score(candidatePositions)
        if (candidateScore + EPSILON < currentScore) {
          currentScore = candidateScore
          currentPositions = candidatePositions
          improved = true
        } else {
          ;[order[index], order[index + 1]] = [order[index + 1], order[index]]
        }
      }
    })
  }

  return currentPositions
}

// Adjacent swaps can get stuck when two nodes need to move past several
// neighbours. This pass tries deterministic same-ring pair swaps and keeps only
// moves that improve the global crossing/length/overlap score.
function optimizeLayerPairSwaps(
  layerKeys,
  orders,
  createCandidate,
  score,
  maxEvaluations,
  maxPasses
) {
  if (maxEvaluations <= 0 || maxPasses <= 0) {
    return null
  }
  let currentPositions = createCandidate(orders).positions
  let currentScore = score(currentPositions)
  const pairs = []
  layerKeys.forEach((depth, layerIndex) => {
    const order = orders.get(depth)
    for (let first = 0; first < order.length; first += 1) {
      for (let second = first + 1; second < order.length; second += 1) {
        pairs.push({
          order,
          first,
          second,
          layerIndex,
          gap: second - first
        })
      }
    }
  })
  pairs.sort((first, second) => (
    second.gap - first.gap
    || first.layerIndex - second.layerIndex
    || first.first - second.first
  ))

  let evaluations = 0
  let pass = 0
  let improved = true
  while (improved && pass < maxPasses && evaluations < maxEvaluations) {
    improved = false
    pass += 1
    for (let index = 0; index < pairs.length; index += 1) {
      if (evaluations >= maxEvaluations) {
        break
      }
      const { order, first, second } = pairs[index]
      ;[order[first], order[second]] = [order[second], order[first]]
      const candidate = createCandidate(orders).positions
      const candidateScore = score(candidate)
      evaluations += 1
      if (candidateScore + EPSILON < currentScore) {
        currentScore = candidateScore
        currentPositions = candidate
        improved = true
      } else {
        ;[order[first], order[second]] = [order[second], order[first]]
      }
    }
  }
  return currentPositions
}

function percentile(values, ratio) {
  if (values.length === 0) {
    return 0
  }
  const sorted = [...values].sort((first, second) => first - second)
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * ratio) - 1)
  )
  return sorted[index]
}

export function computeOutlierEdgePenalty(positions, componentEdges, component) {
  const nodeByName = new Map((component || []).map((node) => [node.name, node]))
  const edges = (componentEdges || [])
    .map(([source, target]) => ({
      source,
      target,
      a: positions.get(source),
      b: positions.get(target)
    }))
    .filter(({ a, b }) => a && b)
  if (edges.length === 0) {
    return 0
  }
  const lengths = edges.map(({ a, b }) => Math.hypot(b.x - a.x, b.y - a.y))
  const threshold = Math.max(140, percentile(lengths, 0.85))
  return edges.reduce((sum, { source, target, a, b }) => {
    const excess = Math.max(0, Math.hypot(b.x - a.x, b.y - a.y) - threshold)
    if (excess === 0) {
      return sum
    }
    const voltage = Math.max(
      getNominalVoltage(nodeByName.get(source)?.voltageKv),
      getNominalVoltage(nodeByName.get(target)?.voltageKv)
    )
    return sum + excess ** 2 * (1 + voltage / 750)
  }, 0)
}

export function getHardEdgeLimit(box) {
  return Math.max(
    110,
    Math.min(Number(box?.width) || 0, Number(box?.height) || 0) * 0.35
  )
}

function computeHardEdgePenalty(positions, componentEdges, box) {
  const limit = getHardEdgeLimit(box)
  return (componentEdges || []).reduce((sum, [source, target]) => {
    const a = positions.get(source)
    const b = positions.get(target)
    if (!a || !b) {
      return sum
    }
    const excess = Math.max(0, Math.hypot(b.x - a.x, b.y - a.y) - limit)
    return sum + excess ** 2
  }, 0)
}

function clonePositions(positions) {
  return new Map(
    [...positions].map(([name, position]) => [name, { ...position }])
  )
}

export function repairOutlierEdgePositions(
  positions,
  componentEdges,
  component,
  box,
  options = {}
) {
  const limit = getHardEdgeLimit(box)
  const nodeByName = new Map((component || []).map((node) => [node.name, node]))
  const maxMoves = Math.max(0, Number(options.maxMoves ?? 12))
  const working = clonePositions(positions)
  const mobility = (name) => (
    Math.max(0.12, 1 - getNodeWeight(nodeByName.get(name), 'voltage') * 0.88)
  )
  const footprint = (name) => nodeFootprint(nodeByName.get(name)) / 2
  const clampPoint = (name, point) => {
    const half = footprint(name)
    point.x = clamp(
      point.x,
      box.left + half,
      box.left + box.width - half
    )
    point.y = clamp(
      point.y,
      box.top + half,
      box.top + box.height - half
    )
    return point
  }
  const hardPenalty = (candidate) => (
    computeHardEdgePenalty(candidate, componentEdges, box)
  )

  if (maxMoves === 0) {
    return working
  }
  const measuredEdges = (componentEdges || [])
    .map(([source, target]) => {
      const first = working.get(source)
      const second = working.get(target)
      return {
        source,
        target,
        length: first && second
          ? Math.hypot(second.x - first.x, second.y - first.y)
          : 0
      }
    })
    .filter((edge) => edge.length > limit)
  const longestEdge = measuredEdges.reduce(
    (longest, edge) => Math.max(longest, edge.length),
    0
  )
  // A small uniform overshoot is best corrected by one topology-preserving
  // scale. Endpoint contraction is reserved for genuinely anomalous edges,
  // because applying it to a globally scaled graph would flatten the layout.
  if (
    measuredEdges.length >= 3
    && longestEdge <= limit * 1.45
  ) {
    const scale = (limit * 0.98) / longestEdge
    const centerX = box.left + box.width / 2
    const centerY = box.top + box.height / 2
    working.forEach((position) => {
      position.x = centerX + (position.x - centerX) * scale
      position.y = centerY + (position.y - centerY) * scale
    })
    return working
  }
  const initialOutliers = (componentEdges || []).filter(([source, target]) => {
    const first = working.get(source)
    const second = working.get(target)
    return first
      && second
      && Math.hypot(second.x - first.x, second.y - first.y) > limit
  })
  // A majority of oversized links means the graph is globally scaled, not
  // carrying a few anomalous edges. Contracting every endpoint in that case
  // collapses regular rings and stars into a line.
  if (
    componentEdges.length >= 8
    && initialOutliers.length / componentEdges.length > 0.7
  ) {
    return working
  }

  // Pull both endpoints toward each other. Moving only one endpoint creates
  // new long edges around that station; distributing the correction keeps the
  // surrounding neighbourhood coherent.
  const rounds = Math.max(24, maxMoves * 4)
  for (let round = 0; round < rounds; round += 1) {
    const deltas = new Map(
      [...working.keys()].map((name) => [name, { x: 0, y: 0, count: 0 }])
    )
    let overlong = false
    ;(componentEdges || []).forEach(([source, target]) => {
      const first = working.get(source)
      const second = working.get(target)
      if (!first || !second) {
        return
      }
      const dx = second.x - first.x
      const dy = second.y - first.y
      const distance = Math.hypot(dx, dy)
      if (distance <= limit || distance < EPSILON) {
        return
      }
      overlong = true
      const excess = distance - limit
      const sourceMobility = mobility(source)
      const targetMobility = mobility(target)
      const totalMobility = sourceMobility + targetMobility
      const step = Math.min(excess, limit * 0.22)
      const ux = dx / distance
      const uy = dy / distance
      const firstDelta = deltas.get(source)
      const secondDelta = deltas.get(target)
      firstDelta.x += ux * step * sourceMobility / totalMobility
      firstDelta.y += uy * step * sourceMobility / totalMobility
      firstDelta.count += 1
      secondDelta.x -= ux * step * targetMobility / totalMobility
      secondDelta.y -= uy * step * targetMobility / totalMobility
      secondDelta.count += 1
    })
    if (!overlong) {
      break
    }

    deltas.forEach(({ x, y, count }, name) => {
      if (count === 0) {
        return
      }
      const position = working.get(name)
      const next = clampPoint(name, {
        x: position.x + x / count,
        y: position.y + y / count
      })
      position.x = next.x
      position.y = next.y
    })
  }

  // Exact fallback for edges that could not reach the limit because one
  // endpoint was pinned by the canvas boundary. Search around the higher
  // priority endpoint and choose the nearest valid placement that also keeps
  // the other incident edges short.
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false
    ;(componentEdges || [])
      .map(([source, target], index) => {
        const first = working.get(source)
        const second = working.get(target)
        return {
          source,
          target,
          index,
          length: first && second
            ? Math.hypot(second.x - first.x, second.y - first.y)
            : 0
        }
      })
      .filter((edge) => edge.length > limit + EPSILON)
      .sort((first, second) => (
        second.length - first.length
        || first.index - second.index
      ))
      .forEach((edge) => {
        const moveSource = mobility(edge.source) > mobility(edge.target)
        const movableName = moveSource ? edge.source : edge.target
        const fixedName = moveSource ? edge.target : edge.source
        const movable = working.get(movableName)
        const fixed = working.get(fixedName)
        if (!movable || !fixed) {
          return
        }
        const oldPoint = { x: movable.x, y: movable.y }
        const oldScore = hardPenalty(working)
        const angle = Math.atan2(
          movable.y - fixed.y,
          movable.x - fixed.x
        )
        let best = null
        let bestScore = oldScore
        for (let step = 0; step < 24; step += 1) {
          const offset = step === 0
            ? 0
            : (Math.ceil(step / 2) * TAU / 24) * (step % 2 ? 1 : -1)
          const candidate = clampPoint(movableName, {
            x: fixed.x + Math.cos(angle + offset) * limit * 0.98,
            y: fixed.y + Math.sin(angle + offset) * limit * 0.98
          })
          if (
            Math.hypot(candidate.x - fixed.x, candidate.y - fixed.y)
              > limit
          ) {
            continue
          }
          movable.x = candidate.x
          movable.y = candidate.y
          const candidateScore = hardPenalty(working)
          if (candidateScore + EPSILON < bestScore) {
            best = candidate
            bestScore = candidateScore
          }
        }
        movable.x = best?.x ?? oldPoint.x
        movable.y = best?.y ?? oldPoint.y
        changed = changed || Boolean(best)
      })
    if (!changed) {
      break
    }
  }
  const originalValues = [...positions.values()]
  const repairedValues = [...working.values()]
  const originalSpanX = Math.max(...originalValues.map((point) => point.x))
    - Math.min(...originalValues.map((point) => point.x))
  const originalSpanY = Math.max(...originalValues.map((point) => point.y))
    - Math.min(...originalValues.map((point) => point.y))
  const repairedSpanX = Math.max(...repairedValues.map((point) => point.x))
    - Math.min(...repairedValues.map((point) => point.x))
  const repairedSpanY = Math.max(...repairedValues.map((point) => point.y))
    - Math.min(...repairedValues.map((point) => point.y))
  const originalMinorSpan = Math.min(originalSpanX, originalSpanY)
  const repairedMinorSpan = Math.min(repairedSpanX, repairedSpanY)
  let result = working
  if (
    (
      originalMinorSpan > EPSILON
      && repairedMinorSpan < originalMinorSpan * 0.45
    )
    || (
      originalSpanX * originalSpanY > EPSILON
      && repairedSpanX * repairedSpanY
        < originalSpanX * originalSpanY * 0.5
    )
  ) {
    result = clonePositions(positions)
  }
  const repairedLengths = (componentEdges || [])
    .map(([source, target]) => {
      const first = result.get(source)
      const second = result.get(target)
      return first && second
        ? Math.hypot(second.x - first.x, second.y - first.y)
        : 0
    })
    .filter((length) => length > limit)
  if (repairedLengths.length > 0) {
    const longestRepaired = Math.max(...repairedLengths)
    if (longestRepaired <= limit * 1.5) {
      const scale = (limit * 0.98) / longestRepaired
      const centerX = box.left + box.width / 2
      const centerY = box.top + box.height / 2
      result.forEach((position) => {
        position.x = centerX + (position.x - centerX) * scale
        position.y = centerY + (position.y - centerY) * scale
      })
    }
  }
  return result
}

function scorePlacement(positions, componentEdges, component, box, labelNames = null) {
  const segments = componentEdges
    .map(([source, target]) => [positions.get(source), positions.get(target)])
    .filter(([source, target]) => source && target)
  let crossingCount = 0
  let totalLength = 0

  segments.forEach(([source, target], index) => {
    totalLength += Math.hypot(target.x - source.x, target.y - source.y)
    for (let next = index + 1; next < segments.length; next += 1) {
      const [nextSource, nextTarget] = segments[next]
      if (
        sharesEndpoint(source, target, nextSource, nextTarget)
        || !segmentsIntersect(source, target, nextSource, nextTarget)
      ) {
        continue
      }
      crossingCount += 1
    }
  })

  let overlapPenalty = 0
  let labelPenalty = 0
  const centerX = box.left + box.width / 2
  const labelNodes = labelNames
    ? component.filter((node) => labelNames.has(node.name))
    : component
  const labels = labelNodes.map((node) => {
    const position = positions.get(node.name)
    const labelWidth = estimateLabelWidth(node.name)
    const isLeftSide = position.x < centerX
    return {
      left: isLeftSide ? position.x + 10 : position.x - labelWidth - 10,
      right: isLeftSide ? position.x + labelWidth + 10 : position.x - 10,
      top: position.y - 11,
      bottom: position.y + 11
    }
  })

  for (let first = 0; first < component.length; first += 1) {
    const firstPosition = positions.get(component[first].name)
    for (let second = first + 1; second < component.length; second += 1) {
      const secondPosition = positions.get(component[second].name)
      const distance = Math.hypot(
        secondPosition.x - firstPosition.x,
        secondPosition.y - firstPosition.y
      )
      if (distance < 46) {
        overlapPenalty += (46 - distance) ** 2
      }
    }
  }

  for (let first = 0; first < labels.length; first += 1) {
    for (let second = first + 1; second < labels.length; second += 1) {
      if (rectanglesOverlap(labels[first], labels[second])) {
        labelPenalty += 1
      }
    }
  }

  return crossingCount * 1600
    + totalLength * 0.08
    + computeOutlierEdgePenalty(positions, componentEdges, component) * 0.008
    + computeHardEdgePenalty(positions, componentEdges, box) * 0.05
    + overlapPenalty * 8
    + labelPenalty * 420
}

function estimateLabelWidth(name) {
  return Math.min(184, 34 + String(name).length * 10)
}

function sharesEndpoint(source, target, nextSource, nextTarget) {
  return source === nextSource
    || source === nextTarget
    || target === nextSource
    || target === nextTarget
}

function segmentsIntersect(a, b, c, d) {
  const direction1 = crossProduct(a, b, c)
  const direction2 = crossProduct(a, b, d)
  const direction3 = crossProduct(c, d, a)
  const direction4 = crossProduct(c, d, b)
  return (
    ((direction1 > EPSILON && direction2 < -EPSILON)
      || (direction1 < -EPSILON && direction2 > EPSILON))
    && ((direction3 > EPSILON && direction4 < -EPSILON)
      || (direction3 < -EPSILON && direction4 > EPSILON))
  )
}

function crossProduct(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function rectanglesOverlap(first, second) {
  return (
    first.left < second.right
    && first.right > second.left
    && first.top < second.bottom
    && first.bottom > second.top
  )
}
