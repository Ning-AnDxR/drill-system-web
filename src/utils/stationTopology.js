// 单站拓扑工具：为 StationFocus.vue 提供子图构建与自我中心（ego）布局
// 注：本文件曾误删，依据 stationTopology.test.js 的行为约定重建

const TAU = Math.PI * 2
const STATION_RING_GAP = 64
const STATION_NODE_ARC = 58
const STATION_EDGE_X = 76
const STATION_EDGE_Y = 54

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function normalizeAngle(angle) {
  const value = angle % TAU
  return value < 0 ? value + TAU : value
}

function angularDistance(first, second) {
  return Math.abs(Math.atan2(
    Math.sin(first - second),
    Math.cos(first - second)
  ))
}

/**
 * 以 centerName 为中心做带深度限制的广度优先搜索，抽出单站子图。
 * options.depth      最大跳数（Infinity 表示不限制）
 * options.minVoltage 邻站最低电压等级，低于它的站不进入子图（中心站始终保留）
 * 返回 { nodes, edges, distances }，distances 为 站名 -> 跳数 的 Map
 */
export function buildStationSubgraph(nodes, edges, centerName, options = {}) {
  const nodeByName = new Map(nodes.map((node) => [node.name, node]))
  if (!nodeByName.has(centerName)) {
    return { nodes: [], edges: [], distances: new Map() }
  }

  const depthLimit = Number(options.depth)
  const minVoltage = Number(options.minVoltage) || 0

  // 无向邻接表（只包含源数据里存在的站点）
  const adjacency = new Map()
  ;(edges || []).forEach((edge) => {
    if (!nodeByName.has(edge?.source) || !nodeByName.has(edge?.target)) {
      return
    }
    if (!adjacency.has(edge.source)) {
      adjacency.set(edge.source, [])
    }
    if (!adjacency.has(edge.target)) {
      adjacency.set(edge.target, [])
    }
    adjacency.get(edge.source).push(edge.target)
    adjacency.get(edge.target).push(edge.source)
  })

  // BFS：中心站不过电压滤网，其余邻站低于 minVoltage 的直接剔除
  const kept = new Set([centerName])
  const distances = new Map([[centerName, 0]])
  const queue = [centerName]
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const name = queue[cursor]
    const depth = distances.get(name)
    if (depth >= depthLimit) {
      continue
    }
    adjacency.get(name)?.forEach((neighbor) => {
      if (kept.has(neighbor)) {
        return
      }
      const node = nodeByName.get(neighbor)
      if (!node || (Number(node.voltageKv) || 0) < minVoltage) {
        return
      }
      kept.add(neighbor)
      distances.set(neighbor, depth + 1)
      queue.push(neighbor)
    })
  }

  return {
    nodes: nodes.filter((node) => kept.has(node.name)),
    edges: (edges || []).filter(
      (edge) => kept.has(edge.source) && kept.has(edge.target)
    ),
    distances
  }
}

/**
 * 自我中心布局：中心站固定在画布正中，其余站按 BFS 跳数分层。
 * 每层按父站方向排序后铺在椭圆环上，减少跨层连线交叉；环半径同时受
 * 画布边界与同层节点最小弧长约束。options.spacing 保留给确定性测试与
 * 后续调整，业务页面固定使用默认最佳值。
 * 返回 Map：站名 -> { x, y }
 */
export function computeStationLayout(nodes, edges, centerName, options = {}) {
  const width = Math.max(Number(options.width) || 800, 360)
  const height = Math.max(Number(options.height) || 600, 420)
  const spacing = clamp(Number(options.spacing) || 1, 0.7, 1.4)
  const positions = new Map()

  if (!nodes.some((node) => node.name === centerName)) {
    return positions
  }
  positions.set(centerName, { x: width / 2, y: height / 2 })
  if (nodes.length === 1) {
    return positions
  }

  const nodeByName = new Map(nodes.map((node) => [node.name, node]))
  const adjacency = new Map(nodes.map((node) => [node.name, new Set()]))
  ;(edges || []).forEach((edge) => {
    if (!nodeByName.has(edge?.source) || !nodeByName.has(edge?.target)) {
      return
    }
    adjacency.get(edge.source)?.add(edge.target)
    adjacency.get(edge.target)?.add(edge.source)
  })

  // 与 buildStationSubgraph 相同规则的分层（重新算跳数，保证独立可用）
  const depths = new Map([[centerName, 0]])
  const parents = new Map()
  const queue = [centerName]
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const name = queue[cursor]
    const depth = depths.get(name)
    adjacency.get(name)?.forEach((neighbor) => {
      if (!depths.has(neighbor)) {
        depths.set(neighbor, depth + 1)
        parents.set(neighbor, name)
        queue.push(neighbor)
      }
    })
  }

  // 按层分组，层内确定性地排序
  const rings = new Map()
  nodes.forEach((node) => {
    if (node.name === centerName) {
      return
    }
    const depth = depths.get(node.name) ?? 1
    if (!rings.has(depth)) {
      rings.set(depth, [])
    }
    rings.get(depth).push(node)
  })
  rings.forEach((ring) => {
    ring.sort((a, b) => (
      (Number(b.voltageKv) || 0) - (Number(a.voltageKv) || 0)
      || (Number(b.degree) || 0) - (Number(a.degree) || 0)
      || a.name.localeCompare(b.name, 'zh-CN')
    ))
  })

  const center = positions.get(centerName)
  const depthsInUse = [...rings.keys()].sort((a, b) => a - b)
  const maxDepth = depthsInUse[depthsInUse.length - 1] || 1
  const aspectRatio = clamp(
    Number(options.aspectRatio) || width / height,
    1.15,
    1.9
  )
  const maxRadiusY = Math.max(height / 2 - STATION_EDGE_Y, 60)
  const maxRadiusX = Math.max(
    Math.min(width / 2 - STATION_EDGE_X, maxRadiusY * aspectRatio),
    70
  )

  // 先计算每层所需的椭圆横半轴：既容纳本层节点，也保持外圈持续扩开。
  const radiusByDepth = new Map()
  let previousRadius = 0
  depthsInUse.forEach((depth) => {
    const ring = rings.get(depth)
    const count = ring.length
    const depthProgress = maxDepth <= 1
      ? 1
      : (depth - 1) / Math.max(maxDepth - 1, 1)
    const targetRadius = maxRadiusX
      * (maxDepth <= 1 ? 0.8 : 0.46 + depthProgress * 0.5)
    const ellipseCompression = (1 + 1 / aspectRatio) / 2
    const countRadius = count > 1
      ? (count * STATION_NODE_ARC * spacing) / (TAU * ellipseCompression)
      : 0
    const radius = Math.max(
      targetRadius * spacing,
      countRadius,
      previousRadius + STATION_RING_GAP
    )
    radiusByDepth.set(depth, radius)
    previousRadius = radius
  })

  // 极端密集时统一压缩所有环，保持层间比例并让整图留在画布内。
  const outerRadius = radiusByDepth.get(maxDepth) || 0
  const fitScale = outerRadius > maxRadiusX ? maxRadiusX / outerRadius : 1
  const angleByNode = new Map([[centerName, -Math.PI / 2]])

  depthsInUse.forEach((depth) => {
    const ring = rings.get(depth)
    const parentAngles = ring.map((node) => {
      const parentName = parents.get(node.name)
      const parentPosition = positions.get(parentName)
      if (parentPosition) {
        return Math.atan2(
          parentPosition.y - center.y,
          parentPosition.x - center.x
        )
      }
      const parentAngle = angleByNode.get(parentName)
      return Number.isFinite(parentAngle) ? parentAngle : -Math.PI / 2
    })
    const desiredAngles = new Map(
      ring.map((node, index) => [node.name, parentAngles[index]])
    )
    ring.sort((a, b) => (
      normalizeAngle(desiredAngles.get(a.name))
        - normalizeAngle(desiredAngles.get(b.name))
      || (Number(b.voltageKv) || 0) - (Number(a.voltageKv) || 0)
      || (Number(b.degree) || 0) - (Number(a.degree) || 0)
      || a.name.localeCompare(b.name, 'zh-CN')
    ))

    let offset = -Math.PI / 2
    if (ring.length > 1) {
      let bestDistance = Number.POSITIVE_INFINITY
      for (let step = 0; step < 48; step += 1) {
        const candidateOffset = -Math.PI / 2 + (step * TAU) / 48
        let distance = 0
        ring.forEach((node, index) => {
          const target = candidateOffset + (index * TAU) / ring.length
          distance += angularDistance(target, desiredAngles.get(node.name))
        })
        if (distance < bestDistance) {
          bestDistance = distance
          offset = candidateOffset
        }
      }
    } else {
      offset = desiredAngles.get(ring[0].name)
    }

    const radiusX = (radiusByDepth.get(depth) || 0) * fitScale
    const radiusY = radiusX / aspectRatio
    ring.forEach((node, index) => {
      const angle = ring.length === 1
        ? offset
        : offset + (index * TAU) / ring.length
      angleByNode.set(node.name, angle)
      positions.set(node.name, {
        x: center.x + Math.cos(angle) * radiusX,
        y: center.y + Math.sin(angle) * radiusY
      })
    })
  })

  return positions
}
